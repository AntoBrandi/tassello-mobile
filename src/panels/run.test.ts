import { MODULE_MARK } from '../contract/mobile';
import { later, opened, parts, run } from './run';

const module = (code: string, plugin: string | null = 'wheels') => ({
  plugin,
  part: null as string | null,
  version: '1.2.0',
  code: () => `${MODULE_MARK}\n${code}`,
});

test('a module gets what the app shares with it, and nothing else', () => {
  const defined: unknown[] = [];
  const shared = { 'tassello/native': { defineNativeWidget: (widget: unknown) => defined.push(widget) } };
  run(
    module(
      `const { defineNativeWidget } = require('tassello/native'); defineNativeWidget({ type: 'wheels' }); exports.done = 1;`,
    ),
    shared,
  );
  expect(defined).toEqual([{ type: 'wheels' }]);
  expect(() => run(module(`require('fs');`), shared)).toThrow('wheels asks for fs, which this app does not have');
  expect(() => run(module(`require('constructor');`, null), shared)).toThrow('tassello asks for constructor');
});

test('what is wrong with a module is said by whoever runs it', () => {
  expect(() => run(module('this is no JavaScript'), {})).toThrow(SyntaxError);
  expect(() => run(module(`throw new Error('no wheels');`), {})).toThrow('no wheels');
});

test('only modules built for phones are run', () => {
  const run1 = (code: string) => () => run({ plugin: 'wheels', part: null, version: '1.2.0', code: () => code }, {});
  expect(run1('exports.done = 1;')).toThrow('its module for phones was not built with tasselloMobile()');
  expect(run1('/* tassello-mobile 99 */ exports.done = 1;')).toThrow('for a newer version of the app');
});

test('a part phones do not have is said where it is asked for', () => {
  const shared = { 'react-native': parts('react-native', { View: 'view' }) };
  // As bundlers write it: the module, or a copy of it that keeps its prototype
  const copied = `const copy = (from) => Object.defineProperties(Object.create(Object.getPrototypeOf(from)), Object.getOwnPropertyDescriptors(from));
    const native = require('react-native'); for (const it of [native, copy(native)]) { `;
  expect(
    run(module(`${copied} exports.view = it.View; exports.es = it.__esModule; exports.text = String(it); }`), shared),
  ).toEqual({
    view: 'view',
    es: undefined,
    text: '[object Object]',
  });
  expect(() => run(module(`require('react-native').Image;`), shared)).toThrow('phones do not have Image of react-native');
  expect(() => run(module(`${copied} if (it !== native) it.Image; }`), shared)).toThrow('phones do not have Image');
});

test('its parts are run when asked for, once, and may ask for each other', () => {
  const log: string[] = [];
  const part = (name: string | null, code: string) => ({ ...module(code), part: name });
  const files = [
    part(null, `require('log').push('module'); exports.later = () => require('./a.js').a();`),
    part('a.js', `require('log').push('a'); const b = require('./b.js'); exports.a = () => b.b; exports.name = 'a';`),
    part('b.js', `const a = require('./a.js'); exports.b = () => a.name;`),
    part('broken.js', `require('log').push('broken'); throw new Error('no such wheel');`),
  ];
  const open = opened(files, { log });
  const { later: ask } = open(null) as { later: () => () => string };
  expect(log).toEqual(['module']);
  expect(ask()()).toBe('a');
  ask();
  expect(log).toEqual(['module', 'a']);
  // Not kept half run
  expect(() => open('broken.js')).toThrow('no such wheel');
  expect(() => open('broken.js')).toThrow('no such wheel');
  expect(() => opened([part(null, `require('./c.js')`)], {})(null)).toThrow('wheels asks for ./c.js');
});

test('what is made later is as if it were there', () => {
  let made = 0;
  const shared = later('three', () => {
    made += 1;
    return Object.freeze({ Group: 1 });
  });
  expect((shared as { __esModule?: boolean }).__esModule).toBe(true);
  expect(made).toBe(0);
  expect(shared.Group).toBe(1);
  expect({ ...shared }).toEqual({ Group: 1 });
  expect('Group' in shared).toBe(true);
  expect(() => (shared as { Mesh?: number }).Mesh).toThrow('phones do not have Mesh of three');
  expect(made).toBe(1);
});
