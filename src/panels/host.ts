// The robot, as its code sees it: MobileHost (src/contract/mobile.ts), over
// what the engine has of it (RobotModule.kt)

import { MOBILE_CONTRACT, type MobileHost, type MobileSocketListener } from '../contract/mobile';
import Robot from '../native/NativeRobot';

export function robotHost(robot: MobileHost['robot']): MobileHost {
  const listeners = new Map<number, MobileSocketListener>();
  let last = 0;
  Robot.onSocket(({ id, kind, data, code }) => {
    const listener = listeners.get(id);
    if (!listener) {
      return;
    }
    switch (kind) {
      case 'open':
        listener.opened();
        break;
      case 'text':
        listener.text(data);
        break;
      case 'frame':
        for (let frame = Robot.takeFrame(id); frame; frame = Robot.takeFrame(id)) {
          listener.bytes(frame);
        }
        break;
      case 'closed':
        listeners.delete(id);
        Robot.disconnect(id);
        listener.closed(code, data);
        break;
    }
  });
  return {
    contract: MOBILE_CONTRACT,
    robot,
    request: (method, path, body) => Robot.request(method, path, body),
    open(path, listener) {
      const id = ++last;
      listeners.set(id, listener);
      Robot.connect(id, path);
      return {
        send: (text) => Robot.send(id, text),
        close() {
          listeners.delete(id);
          Robot.disconnect(id);
        },
      };
    },
    openUrl: (url) => Robot.openUrl(url),
    close: () => Robot.close(),
    // Once it is on the screen
    drawn: () => requestAnimationFrame(() => requestAnimationFrame(() => Robot.drawn())),
  };
}
