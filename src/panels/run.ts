// Runs a module of a robot's: plain JavaScript as CommonJS, that gets from
// require what the app shares with it and nothing else.

import type { NativeModuleCode } from '../native/NativeRobot';

export function run({ plugin, version, code }: NativeModuleCode, shared: Readonly<Record<string, unknown>>): void {
  const name = plugin ?? 'tassello';
  const require = (id: string): unknown => {
    if (!Object.prototype.hasOwnProperty.call(shared, id)) {
      throw new Error(`${name} asks for ${id}, which this app does not have`);
    }
    return shared[id];
  };
  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  const body = new Function('require', 'module', 'exports', `${code}\n//# sourceURL=${name}@${version}.js`);
  body(require, module, module.exports);
}
