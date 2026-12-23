// Closes what React Native’s libraries leave open to a robot’s code. The engine
// has no module that reaches the network (RobotEngine.kt), but Skia opens
// addresses, and the app’s files, on its own.

import { Skia } from '@shopify/react-native-skia';

function remove(from: object, name: string): void {
  for (let owner: object | null = from; owner; owner = Object.getPrototypeOf(owner)) {
    if (Object.prototype.hasOwnProperty.call(owner, name)) {
      Reflect.deleteProperty(owner, name);
    }
  }
  if (name in from) {
    // Better no panels than a robot’s code reading another’s
    throw new Error(`Skia keeps ${name}`);
  }
}

// React Native’s own find no module to reach the network with, and end the
// engine: said to the widget that asks instead
function closed(name: string): () => never {
  // Not an arrow function: some are called with new
  return function () {
    throw new Error(`${name} is not in a robot’s panels: a widget reaches its robot, with request() of tassello/native`);
  };
}

export function closeOpenings(): void {
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'FileReader', 'Blob', 'File', 'FormData']) {
    Object.defineProperty(globalThis, name, { value: closed(name), configurable: true, writable: true });
  }
  remove(Skia.Data, 'fromURI');
  remove(Skia, 'Video');
  // By an address in memory, any
  remove(Skia.Image, 'MakeImageFromNativeBuffer');
  remove(Skia.Image, 'MakeImageFromNativeTexture');
  remove(Skia.Image, 'MakeImageFromNativeTextureUnstable');
}
