# A small robot in a warehouse, for the tests and to try the app without one:
# its map, laser, camera, TF and footprint; it drives by /cmd_vel, and goes
# straight to /goal_pose. What it is told is printed, a line each.
#   source /opt/ros/<distro>/setup.bash; ROS_DOMAIN_ID=77 python3 test/robot.py

import array
import io
import math
import time

import numpy as np
import rclpy
from geometry_msgs.msg import (Point32, PolygonStamped, PoseStamped, PoseWithCovarianceStamped, TransformStamped,
                               Twist)
from nav_msgs.msg import OccupancyGrid, Path
from PIL import Image
from rclpy.node import Node
from rclpy.qos import DurabilityPolicy, QoSProfile
from sensor_msgs.msg import CompressedImage, LaserScan
from tf2_ros import StaticTransformBroadcaster, TransformBroadcaster

CELL = 0.05
WIDTH, HEIGHT = 400, 280  # cells: 20 m by 14 m, the origin in the middle
LEFT, BOTTOM = -WIDTH * CELL / 2, -HEIGHT * CELL / 2
ODOM = (1.0, -0.5, 0.3)  # where odom is in the map
BEAMS, REACH = 360, 12.0
FOOTPRINT = [(0.35, 0.25), (-0.35, 0.25), (-0.35, -0.25), (0.35, -0.25)]
VIEW_W, VIEW_H, VIEW_ANGLE = 640, 360, 1.2


def warehouse():
    free = np.full((HEIGHT, WIDTH), -1, np.int8)
    free[20:-20, 20:-20] = 0
    walls = np.zeros_like(free, bool)
    walls[20:23, 20:-20] = walls[-23:-20, 20:-20] = True
    walls[20:-20, 20:23] = walls[20:-20, -23:-20] = True
    for x in (80, 150, 240, 310):  # shelves, an aisle across them
        walls[50:120, x:x + 14] = walls[165:230, x:x + 14] = True
    free[walls] = 100
    return free, walls


GRID, WALLS = warehouse()


def compose(a, b):
    c, s = math.cos(a[2]), math.sin(a[2])
    return a[0] + c * b[0] - s * b[1], a[1] + s * b[0] + c * b[1], a[2] + b[2]


def inverse(a):
    c, s = math.cos(a[2]), math.sin(a[2])
    return -c * a[0] - s * a[1], s * a[0] - c * a[1], -a[2]


def wrap(angle):
    return math.atan2(math.sin(angle), math.cos(angle))


def wall_at(x, y):
    i, j = ((y - BOTTOM) / CELL).astype(int), ((x - LEFT) / CELL).astype(int)
    inside = (i >= 0) & (i < HEIGHT) & (j >= 0) & (j < WIDTH)
    return np.where(inside, WALLS[i.clip(0, HEIGHT - 1), j.clip(0, WIDTH - 1)], True)


# How far the walls are along each angle
def look(pose, angles):
    steps = np.arange(0.1, REACH, CELL * 0.8)
    x = pose[0] + np.outer(np.cos(pose[2] + angles), steps)
    y = pose[1] + np.outer(np.sin(pose[2] + angles), steps)
    hit = wall_at(x, y)
    return np.where(hit.any(1), steps[hit.argmax(1)], np.inf)


class Robot(Node):
    def __init__(self):
        super().__init__('warehouse_robot')
        self.pose = (-1.8, -0.2, 0.0)  # in the map
        self.command, self.commanded = (0.0, 0.0), 0.0
        self.goal, self.stopped = None, True
        latched = QoSProfile(depth=1, durability=DurabilityPolicy.TRANSIENT_LOCAL)
        self.map = self.create_publisher(OccupancyGrid, '/map', latched)
        self.costmap = self.create_publisher(OccupancyGrid, '/local_costmap/costmap', latched)
        self.scan = self.create_publisher(LaserScan, '/scan', 5)
        self.footprint = self.create_publisher(PolygonStamped, '/local_costmap/published_footprint', 5)
        self.plan = self.create_publisher(Path, '/plan', 5)
        self.camera = self.create_publisher(CompressedImage, '/camera/image/compressed', 5)
        self.tf, self.fixed_tf = TransformBroadcaster(self), StaticTransformBroadcaster(self)
        self.fixed_tf.sendTransform([self.placed('map', 'odom', ODOM), self.placed('base_footprint', 'laser', (0.2, 0, 0))])
        self.map.publish(self.grid('map', GRID, LEFT, BOTTOM))
        self.create_subscription(Twist, '/cmd_vel', self.drive, 10)
        self.create_subscription(PoseStamped, '/goal_pose', self.go, 10)
        self.create_subscription(PoseWithCovarianceStamped, '/initialpose', self.place, 10)
        self.create_timer(0.05, self.move)
        self.create_timer(0.1, self.sense)
        self.create_timer(1 / 15, self.film)
        self.create_timer(0.25, self.cost)
        print('ready', flush=True)

    def placed(self, parent, child, pose):
        t = TransformStamped()
        t.header.stamp, t.header.frame_id, t.child_frame_id = self.get_clock().now().to_msg(), parent, child
        t.transform.translation.x, t.transform.translation.y = float(pose[0]), float(pose[1])
        t.transform.rotation.z, t.transform.rotation.w = math.sin(pose[2] / 2), math.cos(pose[2] / 2)
        return t

    def grid(self, frame, cells, x, y):
        m = OccupancyGrid()
        m.header.stamp, m.header.frame_id = self.get_clock().now().to_msg(), frame
        m.info.resolution, (m.info.height, m.info.width) = CELL, cells.shape
        m.info.origin.position.x, m.info.origin.position.y, m.info.origin.orientation.w = float(x), float(y), 1.0
        m.data = array.array('b', cells.tobytes())
        return m

    def drive(self, m):
        moving = m.linear.x != 0 or m.linear.y != 0 or m.angular.z != 0
        if moving == self.stopped:
            print(f'drive {m.linear.x:.3f} {m.linear.y:.3f} {m.angular.z:.3f}' if moving else 'stop', flush=True)
        self.stopped, self.goal = not moving, None if moving else self.goal
        self.command, self.commanded = (m.linear.x, m.angular.z), time.monotonic()

    def go(self, m):
        p, q = m.pose.position, m.pose.orientation
        self.goal = (p.x, p.y, 2 * math.atan2(q.z, q.w))
        print('goal %s %.2f %.2f %.2f' % (m.header.frame_id, *self.goal), flush=True)

    def place(self, m):
        p, q = m.pose.pose.position, m.pose.pose.orientation
        self.pose, self.goal = (p.x, p.y, 2 * math.atan2(q.z, q.w)), None
        print('pose %s %.2f %.2f %.2f' % (m.header.frame_id, *self.pose), flush=True)

    def move(self):
        v, w = self.command if time.monotonic() - self.commanded < 0.5 else (0.0, 0.0)
        if self.goal:
            dx, dy = self.goal[0] - self.pose[0], self.goal[1] - self.pose[1]
            far = math.hypot(dx, dy)
            turn = wrap((math.atan2(dy, dx) if far > 0.1 else self.goal[2]) - self.pose[2])
            v, w = (min(0.8, far) if far > 0.1 and abs(turn) < 0.4 else 0.0), max(-1.5, min(1.5, 3 * turn))
            if far <= 0.1 and abs(turn) < 0.03:
                self.goal, v, w = None, 0.0, 0.0
                print('there', flush=True)
        x, y, yaw = compose(self.pose, (v * 0.05, 0.0, w * 0.05))
        if not wall_at(np.array([x]), np.array([y]))[0]:
            self.pose = (x, y, wrap(yaw))
        self.tf.sendTransform(self.placed('odom', 'base_footprint', compose(inverse(ODOM), self.pose)))

    def sense(self):
        m = LaserScan()
        m.header.stamp, m.header.frame_id = self.get_clock().now().to_msg(), 'laser'
        m.angle_min, m.angle_increment = -math.pi, 2 * math.pi / BEAMS
        m.angle_max, m.range_min, m.range_max = math.pi - m.angle_increment, 0.05, REACH
        angles = m.angle_min + np.arange(BEAMS) * m.angle_increment
        m.ranges = array.array('f', look(compose(self.pose, (0.2, 0, 0)), angles).astype(np.float32).tobytes())
        self.scan.publish(m)

    def cost(self):
        x, y, _ = self.pose
        size = 60
        at = np.arange(size) * CELL - size * CELL / 2
        near = np.zeros((size, size))
        for dx, dy, cost in ((0, 0, 100), *((0.25 * math.cos(a), 0.25 * math.sin(a), 60) for a in np.arange(0, 6.2, 0.4))):
            near = np.maximum(near, cost * wall_at(x + at[None, :] + dx, y + at[:, None] + dy))
        # In the map's axes, though odom's are turned: its origin says so
        m = self.grid('odom', near.astype(np.int8), *compose(inverse(ODOM), (x + at[0], y + at[0], 0))[:2])
        m.info.origin.orientation.z, m.info.origin.orientation.w = math.sin(-ODOM[2] / 2), math.cos(-ODOM[2] / 2)
        self.costmap.publish(m)
        outline = PolygonStamped()
        outline.header.stamp, outline.header.frame_id = self.get_clock().now().to_msg(), 'base_footprint'
        outline.polygon.points = [Point32(x=px, y=py) for px, py in FOOTPRINT]
        self.footprint.publish(outline)
        path = Path()
        path.header.stamp, path.header.frame_id = self.get_clock().now().to_msg(), 'map'
        for t in np.linspace(0, 1, 20) if self.goal else []:
            p = PoseStamped()
            p.pose.position.x, p.pose.position.y = (float((1 - t) * a + t * b) for a, b in zip(self.pose, self.goal[:2]))
            path.poses.append(p)
        self.plan.publish(path)

    # The walls ahead, the nearer the taller and the lighter
    def film(self):
        if self.camera.get_subscription_count() == 0:
            return
        across = np.linspace(VIEW_ANGLE / 2, -VIEW_ANGLE / 2, VIEW_W)
        far = np.minimum(look(self.pose, across), REACH) * np.cos(across)
        rows = np.abs(np.arange(VIEW_H)[:, None] - VIEW_H / 2)
        wall = rows < 150 / far
        light = 1 / (1 + 0.25 * far)
        floor = np.where(np.arange(VIEW_H)[:, None] > VIEW_H / 2, 90, 40) + rows * 0.2
        shade = [np.where(wall, c * light, floor * k) for c, k in ((240, 0.8), (150, 0.9), (60, 1.0))]
        out = io.BytesIO()
        Image.fromarray(np.stack(shade, 2).astype(np.uint8)).save(out, 'JPEG', quality=80)
        m = CompressedImage(format='jpeg', data=array.array('B', out.getvalue()))
        m.header.stamp, m.header.frame_id = self.get_clock().now().to_msg(), 'camera'
        self.camera.publish(m)


rclpy.init()
try:
    rclpy.spin(Robot())
except KeyboardInterrupt:
    pass
