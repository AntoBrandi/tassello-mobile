// The one robot whose panels are shown, as their engine reaches it
// (RobotModule.kt): React Native makes its Kotlin side from this file. The key
// and the addresses stay on that side.

import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export type NativeModuleCode = Readonly<{ plugin: string | null; version: string; code: string }>;
export type NativeRobotAnswer = Readonly<{ status: number; body: string }>;
// id: connect's. kind: open, text (data: the message), frame (takeFrame has it) or closed (data:
// why; code: a WebSocket's, 4401 when the robot signed the phone out)
export type NativeSocketEvent = Readonly<{ id: number; kind: string; data: string; code: number }>;

export interface Spec extends TurboModule {
  // What the robot gives phones to run, in order: each is what the robot said it
  // is
  modules(): Promise<ReadonlyArray<NativeModuleCode>>;
  // path: on the robot, nowhere else
  request(method: string, path: string, body: string | null): Promise<NativeRobotAnswer>;
  // Opens a WebSocket of the robot's, as the id: never used before
  connect(id: number, path: string): void;
  // false: not connected
  send(id: number, text: string): boolean;
  // The next binary message, null if none waits
  takeFrame(id: number): ArrayBuffer | null;
  disconnect(id: number): void;
  // In the phone's browser: a web page only
  openUrl(url: string): void;
  // Back to the list of robots
  close(): void;
  // For the log: how long the panels took
  drawn(): void;
  readonly onSocket: CodegenTypes.EventEmitter<NativeSocketEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Robot');
