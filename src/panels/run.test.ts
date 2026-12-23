import { run } from './run';

const module = (code: string, plugin: string | null = 'wheels') => ({ plugin, version: '1.2.0', code });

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
