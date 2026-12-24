// Runs a robot's modules: plain JavaScript as CommonJS, that gets from require
// what the app shares with it, and its own parts, and nothing else

import { moduleProblem } from '../contract/mobile';

// A module of a robot's, or a part of one (part: its name), as
// MobileModule of src/contract/mobile.ts
export interface ModuleCode {
  plugin: string | null;
  part: string | null;
  version: string;
  // Asked for when it is run
  code: () => string;
}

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

// As parts, of what is made once one of them is used
export function later<Shared extends object>(id: string, make: () => Shared): Shared {
  let made: Shared | null = null;
  const get = () => (made ??= parts(id, make()));
  return new Proxy({} as Shared, {
    // Asked of any module, before it is used
    get: (_target, key) => (key === '__esModule' ? true : Reflect.get(get(), key)),
    has: (_target, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_target, key) => {
      const own = Reflect.getOwnPropertyDescriptor(get(), key);
      return own && { ...own, configurable: true };
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(get()),
  });
}

// A module, and its parts: runs one of them (null: the module itself) when it is
// first asked for, and returns its exports
export function opened(
  files: readonly ModuleCode[],
  shared: Readonly<Record<string, unknown>>,
): (part: string | null) => unknown {
  const ran = new Map<string | null, { exports: unknown }>();
  return function runPart(part) {
    const before = ran.get(part);
    if (before) {
      return before.exports;
    }
    const file = files.find((each) => each.part === part);
    if (!file) {
      throw new Error(`There is no ${part ?? 'module'}`);
    }
    const code = file.code();
    const problem = moduleProblem(code);
    if (problem !== null) {
      throw new Error(problem);
    }
    const name = file.plugin ?? 'tassello';
    const require = (id: string): unknown => {
      if (Object.prototype.hasOwnProperty.call(shared, id)) {
        return shared[id];
      }
      if (files.some((each) => each.part !== null && `./${each.part}` === id)) {
        return runPart(id.slice(2));
      }
      throw new Error(`${name} asks for ${id}, which this app does not have`);
    };
    const module: { exports: unknown } = { exports: {} };
    // Before it runs: what it asks for may ask for it
    ran.set(part, module);
    const source = `${name}@${file.version}/${part ?? 'index.js'}`;
    try {
      // eslint-disable-next-line no-new-func
      const body = new Function('require', 'module', 'exports', `${code}\n//# sourceURL=${source}`);
      body(require, module, module.exports);
    } catch (e) {
      ran.delete(part);
      throw e;
    }
    return module.exports;
  };
}

// One without parts
export const run = (module: ModuleCode, shared: Readonly<Record<string, unknown>>): unknown =>
  opened([module], shared)(module.part);
