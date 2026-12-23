// The one robot whose panels are shown, as their engine reaches it
// (RobotModule.kt): React Native makes its Kotlin side from this file. The key
// and the addresses stay on that side.

import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export type NativeModuleCode = Readonly<{ plugin: string | null; version: string; code: string }>;
export type NativeRobotAnswer = Readonly<{ status: number; body: string }>;
// kind: open, text (data: the message) or closed (data: why; code: a
// WebSocket's, 4401 when the robot signed the phone out)
export type NativeSocketEvent = Readonly<{ kind: string; data: string; code: number }>;

export interface Spec extends TurboModule {
  // What the robot gives phones to run, in order: each is what the robot said it
  // is
  modules(): Promise<ReadonlyArray<NativeModuleCode>>;
  // path: on the robot, nowhere else
  request(method: string, path: string, body: string | null): Promise<NativeRobotAnswer>;
  // The robot's WebSocket, one at a time
  connect(): void;
  // false: not connected
  send(text: string): boolean;
  disconnect(): void;
  // For the log: how long the panels took
  drawn(): void;
  readonly onSocket: CodegenTypes.EventEmitter<NativeSocketEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Robot');
