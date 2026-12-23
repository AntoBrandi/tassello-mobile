import { MODULE_MARK } from '../contract/mobile';
import { parts, run } from './run';

const module = (code: string, plugin: string | null = 'wheels') => ({
  plugin,
  version: '1.2.0',
  code: `${MODULE_MARK}\n${code}`,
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
  const run1 = (code: string) => () => run({ plugin: 'wheels', version: '1.2.0', code }, {});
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
