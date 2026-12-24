import { MODULE_MARK, type MobileHost } from '../contract/mobile';
import { load } from './load';

const host = { robot: { name: 'Warehouse 1', address: '192.168.1.40:8080' } } as MobileHost;
const own = {
  plugin: null,
  part: null,
  version: '2.1.0',
  code: () => `${MODULE_MARK}
    const { host } = require('tassello/host');
    exports.Panels = () => host.robot.name;
    exports.native = { definePlugin: (plugin) => plugin };`,
};
const wheels = {
  plugin: 'wheels',
  part: null,
  version: '1.0.0',
  code: () => `${MODULE_MARK} exports.default = require('tassello/native').definePlugin({ widgets: [] });`,
};

test('Tassello’s module draws the panels, and gives the plugins’ what they are made with', () => {
  const panels = load([own, wheels], {}, host);
  expect((panels!.Panels as () => unknown)()).toBe('Warehouse 1');
  expect(panels!.plugins).toEqual([{ name: 'wheels', version: '1.0.0', plugin: { widgets: [] }, error: null }]);
});

test('a plugin that fails is told, and does not stop the others; it does not get the robot itself', () => {
  const nosy = { plugin: 'nosy', part: null, version: '1.0.0', code: () => `${MODULE_MARK} require('tassello/host');` };
  const { plugins } = load([own, nosy, wheels], {}, host)!;
  expect(plugins.map(({ error }) => error)).toEqual(['nosy asks for tassello/host, which this app does not have', null]);
});

test('a Tassello without panels for phones, or with others than the app knows', () => {
  expect(load([], {}, host)).toBeNull();
  expect(load([wheels], {}, host)).toBeNull();
  expect(() => load([{ ...own, code: () => `${MODULE_MARK} exports.Panels = 1;` }], {}, host)).toThrow('no panels');
});

test('a viewer’s code is run once a plugin uses it', () => {
  const ran: string[] = [];
  const viewer = {
    ...own,
    part: 'viewer.js',
    code: () => `${MODULE_MARK}
      require('log').push('viewer');
      const { native } = require('./index.js');
      exports.three = { Group: class { kind = 'group'; } };
      exports.viewer = { native };`,
  };
  const index = { ...own, code: () => `${MODULE_MARK} module.exports = require('./index.js');` };
  const display = {
    ...wheels,
    code: () => `${MODULE_MARK} const three = require('three'); require('tassello/viewer').__esModule;
      exports.default = () => new (class extends three.Group {})().kind;`,
  };
  const { plugins } = load([index, { ...own, part: 'index.js' }, viewer, display], { log: ran }, host)!;
  expect(ran).toEqual([]);
  const { plugin, error } = plugins[0];
  expect(error).toBeNull();
  expect((plugin as () => string)()).toBe('group');
  expect((plugin as () => string)()).toBe('group');
  expect(ran).toEqual(['viewer']);
});
