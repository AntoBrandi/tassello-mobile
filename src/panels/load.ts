// Runs what a robot gives phones: Tassello's own module, whose panels are
// shown, then the plugins'

import type { MobileEntry, MobileHost, MobilePluginModule } from '../contract/mobile';
import type { NativeModuleCode } from '../native/NativeRobot';
import { parts, run } from './run';

export interface RobotPanels {
  Panels: React.ComponentType<{ plugins: MobilePluginModule[] }>;
  plugins: MobilePluginModule[];
}

// shared: what the modules get from the app, by name. null: the robot has no
// panels for phones, its Tassello being of before.
export function load(
  modules: readonly NativeModuleCode[],
  shared: Readonly<Record<string, unknown>>,
  host: MobileHost,
): RobotPanels | null {
  const own = modules.find(({ plugin }) => plugin === null);
  if (!own) {
    return null;
  }
  const { Panels, native } = run(own, { ...shared, 'tassello/host': { host } }) as Partial<MobileEntry>;
  if (!Panels || !native) {
    throw new Error('Its Tassello has no panels in its code for phones');
  }
  const kit = { ...shared, 'tassello/native': parts('tassello/native', native) };
  const plugins = modules.flatMap((module): MobilePluginModule[] => {
    const { plugin: name, version } = module;
    if (name === null) {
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
