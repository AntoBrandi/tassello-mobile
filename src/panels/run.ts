// Runs a module of a robot's: plain JavaScript as CommonJS, that gets from
// require what the app shares with it and nothing else. Returns its exports.

import { moduleProblem } from '../contract/mobile';
import type { NativeModuleCode } from '../native/NativeRobot';

// What a module gets by a name. A part it does not have is said where it is
// asked for: undefined would fail later, as something else.
export function parts<Shared extends object>(id: string, shared: Shared): Shared {
  const missing = new Proxy(Object.prototype, {
    get(object, key) {
      if (typeof key === 'symbol' || key in object || key === '__esModule' || key === 'default') {
        return Reflect.get(object, key);
      }
      throw new Error(`phones do not have ${key} of ${id}`);
    },
  });
  return Object.create(missing, Object.getOwnPropertyDescriptors(shared)) as Shared;
}

export function run({ plugin, version, code }: NativeModuleCode, shared: Readonly<Record<string, unknown>>): unknown {
  const problem = moduleProblem(code);
  if (problem !== null) {
    throw new Error(problem);
  }
  const name = plugin ?? 'tassello';
  const require = (id: string): unknown => {
    if (!Object.prototype.hasOwnProperty.call(shared, id)) {
      throw new Error(`${name} asks for ${id}, which this app does not have`);
    }
    return shared[id];
  };
  const module: { exports: unknown } = { exports: {} };
  // eslint-disable-next-line no-new-func
  const body = new Function('require', 'module', 'exports', `${code}\n//# sourceURL=${name}@${version}.js`);
  body(require, module, module.exports);
  return module.exports;
}
