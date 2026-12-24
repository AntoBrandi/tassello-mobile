// Runs what a robot gives phones: Tassello's own module, whose panels are
// shown, then the plugins'

import {
  VIEWER_PART,
  type MobileDemo,
  type MobileEntry,
  type MobileHost,
  type MobilePluginModule,
  type MobileViewer,
} from '../contract/mobile';
import { later, opened, parts, run, type ModuleCode } from './run';

export interface RobotPanels {
  Panels: React.ComponentType<{ plugins: MobilePluginModule[] }>;
  plugins: MobilePluginModule[];
}

// shared: what the modules get from the app, by name. null: the robot has no
// panels for phones, its Tassello being of before.
export function load(
  modules: readonly ModuleCode[],
  shared: Readonly<Record<string, unknown>>,
  host: MobileHost,
): RobotPanels | null {
  const own = modules.filter(({ plugin }) => plugin === null);
  if (own.length === 0) {
    return null;
  }
  const open = opened(own, { ...shared, 'tassello/host': { host } });
  const { Panels, native } = open(null) as Partial<MobileEntry>;
  if (!Panels || !native) {
    throw new Error('Its Tassello has no panels in its code for phones');
  }
  const viewer = () => open(VIEWER_PART) as MobileViewer;
  const kit = {
    ...shared,
    'tassello/native': parts('tassello/native', native),
    three: later('three', () => viewer().three),
    'tassello/viewer': later('tassello/viewer', () => viewer().viewer),
  };
  const plugins = modules.flatMap((module): MobilePluginModule[] => {
    const { plugin: name, part, version } = module;
    if (name === null || part !== null) {
      return [];
    }
    try {
      const { default: plugin } = run(module, kit) as { default?: unknown };
      return [{ name, version, plugin, error: null }];
    } catch (e) {
      // The others' widgets are there all the same
      return [{ name, version, plugin: undefined, error: e instanceof Error ? e.message : String(e) }];
    }
  });
  return { Panels: Panels as RobotPanels['Panels'], plugins };
}

// The host of the demo robot, whose module the app holds: of the phone's, but
// for what a robot answers
export const demoHost = (code: string, phone: MobileHost): MobileHost =>
  (run({ plugin: null, part: 'demo.js', version: 'demo', code: () => code }, {}) as MobileDemo).demoHost(phone);
