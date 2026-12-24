// The native module's interface: React Native makes its Kotlin side from this
// file. The app uses it through robots.ts.

import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export type NativeReached = Readonly<{ identity: string; fingerprint: string | null; trusted: boolean }>;
export type NativeAnswer = Readonly<{ status: number; body: string }>;
export type NativeNearby = Readonly<{ id: string; name: string; address: string; contract: number }>;

// What fails is rejected with a ReachProblem as its code
export interface Spec extends TurboModule {
  phoneName(): string;
  identify(address: string): Promise<NativeReached>;
  // credentials: JSON
  signIn(id: string, address: string, fingerprint: string | null, credentials: string, phone: string): Promise<NativeAnswer>;
  request(
    id: string,
    address: string,
    fingerprint: string | null,
    method: string,
    path: string,
    body: string | null,
  ): Promise<NativeAnswer>;
  // address: null if it cannot be reached
  forget(id: string, address: string | null, fingerprint: string | null): Promise<void>;
  readRobots(): Promise<string | null>;
  writeRobots(text: string): Promise<void>;
  // Shows the robot's panels, over the app: PanelsActivity.kt
  openPanels(id: string, name: string, address: string, fingerprint: string | null): void;
  // Whether the app holds the demo robot: its panels are opened by the id 'demo'
  hasDemo(): boolean;
  // Shows the camera until it sees a robot's code; null: closed before
  scan(): Promise<string | null>;
  // The robots announced on the phone's networks, until stopped
  startDiscovery(): void;
  stopDiscovery(): void;
  // All those there are, each time that changes
  readonly onNearby: CodegenTypes.EventEmitter<Readonly<{ robots: ReadonlyArray<NativeNearby> }>>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Tassello');
