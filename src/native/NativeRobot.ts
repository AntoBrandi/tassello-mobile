// The one robot whose panels are shown, as their engine reaches it
// (RobotModule.kt): React Native makes its Kotlin side from this file. The key
// and the addresses stay on that side.

import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

// part: null, or its name if it is run when the module first asks for it: its
// code is null, and got with part(hash)
export type NativeModuleCode = Readonly<{
  plugin: string | null;
  part: string | null;
  version: string;
  hash: string;
  code: string | null;
}>;
export type NativeRobotAnswer = Readonly<{ status: number; body: string }>;
// id: connect's. kind: open, text (data: the message), frame (takeFrame has it) or closed (data:
// why; code: a WebSocket's, 4401 when the robot signed the phone out)
export type NativeSocketEvent = Readonly<{ id: number; kind: string; data: string; code: number }>;

// file: takeFile's
export type NativeRobotFile = Readonly<{ status: number; file: number }>;
// size: -1 if not known
export type NativePickedFile = Readonly<{ id: string; name: string; size: number }>;
// bytes: so far
export type NativeTransferEvent = Readonly<{ id: number; bytes: number }>;

export interface Spec extends TurboModule {
  // What the robot gives phones to run, in order: each is what the robot said it
  // is
  modules(): Promise<ReadonlyArray<NativeModuleCode>>;
  part(hash: string): string;
  // The module that stands for the robot (MobileDemo of src/contract/mobile.ts),
  // if it is the demo's
  demo(): string | null;
  // path: on the robot, nowhere else
  request(method: string, path: string, body: string | null): Promise<NativeRobotAnswer>;
  // What it answers a GET, as it is
  bytes(path: string): Promise<NativeRobotFile>;
  // Once
  takeFile(file: number): ArrayBuffer | null;
  // A file of the robot's to where the user says; null: nowhere. id: of the
  // transfer, never used before.
  save(id: number, path: string, name: string): Promise<NativeRobotAnswer | null>;
  // false: nowhere
  saveText(text: string, name: string): Promise<boolean>;
  // Files the user chooses
  pick(): Promise<ReadonlyArray<NativePickedFile>>;
  // One of them (file), of UTF-8 text
  readText(file: string): Promise<string>;
  // One of them, as a POST
  upload(id: number, file: string, path: string): Promise<NativeRobotAnswer>;
  cancel(id: number): void;
  // Opens a WebSocket of the robot's, as the id: never used before
  connect(id: number, path: string): void;
  // false: not connected
  send(id: number, text: string): boolean;
  // The next binary message, null if none waits
  takeFrame(id: number): ArrayBuffer | null;
  disconnect(id: number): void;
  // Of the phone's secure random numbers
  random(size: number): ArrayBuffer;
  // What it had the phone keep (RobotNotes.kt); null: nothing
  kept(key: string): string | null;
  // null: no longer. false: too much
  keep(key: string, text: string | null): boolean;
  copy(text: string): void;
  paste(): Promise<string>;
  // In the phone's browser: a web page only
  openUrl(url: string): void;
  // Back to the list of robots
  close(): void;
  // For the log: how long the panels took
  drawn(): void;
  readonly onSocket: CodegenTypes.EventEmitter<NativeSocketEvent>;
  readonly onTransfer: CodegenTypes.EventEmitter<NativeTransferEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Robot');
