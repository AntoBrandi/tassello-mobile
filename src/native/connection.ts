// How the app reaches robots. The implementation is native (Android), and is all
// that holds the robots' keys: no JavaScript does, neither the app's nor what
// robots serve. It checks the certificates, and has a robot prove it is itself
// before it sends it its key:
//
//   1. GET /api/identity: another robot may have that address now
//   2. POST /api/auth/devices/<id>/proof: an HMAC only who gave the key can make
//      (proofText). Over HTTPS, of the certificate seen, or of none: behind a
//      proxy the robot does not know the proxy's, which was checked already.
//      404: the key ended, which the robot answers as 401 to what follows.
//   3. The request, with the key

import type { RobotIdentity } from '../contract/mobile';

export type ReachProblem =
  // Nothing answers there, or not this robot
  | 'unreachable'
  // Its certificate is neither trusted by the phone nor the one confirmed
  | 'certificate'
  // It says it is the robot, but cannot prove it
  | 'impostor';

export class ReachError extends Error {
  readonly problem: ReachProblem;

  constructor(problem: ReachProblem, message: string) {
    super(message);
    this.name = 'ReachError';
    this.problem = problem;
  }
}

export interface Reached {
  identity: RobotIdentity;
  // The SHA-256 of the certificate seen there, base64url; null over HTTP
  fingerprint: string | null;
  // Vouched for by an authority the phone trusts
  trusted: boolean;
}

export interface Target {
  // RobotIdentity's
  id: string;
  // As a RobotLink's: "192.168.1.40:8080", or "https://robot.example.com"
  address: string;
  // The certificate confirmed; null: only one the phone trusts
  fingerprint: string | null;
}

export type Credentials = { username: string; password: string } | { code: string };

export interface Answer {
  status: number;
  // JSON, or ''
  body: string;
}

export interface RobotConnection {
  // Which robot is there, told anyone: whatever its certificate
  identify(address: string): Promise<Reached>;
  // Signs in once and keeps the key the robot gives; the robot's answer without
  // it. phone: the name the robot lists it by.
  signIn(target: Target, credentials: Credentials, phone: string): Promise<Answer>;
  // With the robot's key, if the phone has one
  request(target: Target, method: string, path: string, body?: string): Promise<Answer>;
  // Forgets the key, and tells the robot where it can be reached
  forget(id: string, target: Target | null): Promise<void>;
}
