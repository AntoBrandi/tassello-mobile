// Tassellos of the tests' own: a ROS domain, folders and ports of theirs, not
// announced. With ROS 2 sourced, and Tassello next to this repository (or at
// TASSELLO).

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { NodeConnection } from './node_connection';

export const TASSELLO = process.env.TASSELLO ?? path.resolve(__dirname, '..', '..', 'tassello');
const PASSWORD = 'correct horse battery';
export const ADMIN = { username: 'admin', password: PASSWORD };

export async function until<T>(what: string, read: () => Promise<T | null>, ms = 20_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 100))) {
    const value = await read().catch(() => null);
    if (value !== null) {
      return value;
    }
  }
  throw new Error(`Not in ${ms / 1000} s: ${what}`);
}

export class TestRobots {
  readonly dir = mkdtempSync(path.join(tmpdir(), 'tassello-mobile-'));
  private readonly running: ChildProcess[] = [];

  private readonly env: NodeJS.ProcessEnv;

  // domain: after the tests' first, for robots that are not to hear the others
  constructor(domain = 0) {
    const first = Number(process.env.TASSELLO_TEST_DOMAIN ?? 77);
    this.env = { ...process.env, ROS_DOMAIN_ID: String(first + domain), TASSELLO_ADMIN_PASSWORD: PASSWORD };
  }

  // A plugin's module for phones, as npm run build makes it in the plugin's folder
  build(plugin: string): void {
    const script = `import { build } from 'vite'; import { tasselloMobile } from './src/vite/index.ts';
      await build({ root: ${JSON.stringify(plugin)}, configFile: false, logLevel: 'error',
        plugins: [tasselloMobile({ entry: 'mobile.tsx' })] });`;
    execFileSync('node', ['--input-type=module', '-e', script], { cwd: TASSELLO, stdio: 'inherit' });
  }

  // Its panels are in <dir>/<name>/panels
  async start(name: string, address: string, options: string[] = []): Promise<void> {
    const folder = path.join(this.dir, name);
    const port = address.split(':').pop() ?? '';
    const args = ['--port', port, '--panels-dir', `${folder}/panels`, '--auth-dir', `${folder}/auth`, '--name', name];
    const child = spawn(
      'node',
      ['src/server/cli.ts', ...args, '--node-name', name, '--no-discover', '--no-announce', ...options],
      {
        cwd: TASSELLO,
        env: this.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data: Buffer) => (output += data.toString()));
    }
    this.running.push(child);
    await until(name, () => new NodeConnection().identify(address)).catch((e: Error) => {
      throw new Error(`${e.message}\n${output.slice(-2000)}`);
    });
  }

  // The robot itself (robot.py): the lines it prints, as they come
  simulate(): string[] {
    const child = spawn('/usr/bin/python3', [path.join(__dirname, 'robot.py')], { env: this.env });
    const said: string[] = [];
    child.stdout.on('data', (data: Buffer) => said.push(...data.toString().split('\n').filter(Boolean)));
    child.stderr.on('data', (data: Buffer) => said.push(`! ${data.toString()}`));
    this.running.push(child);
    return said;
  }

  async stop(): Promise<void> {
    await Promise.all(
      this.running.map(
        (child) =>
          new Promise((resolve) => {
            child.once('exit', resolve);
            if (child.exitCode !== null || !child.kill('SIGINT')) {
              resolve(null);
            }
          }),
      ),
    );
    rmSync(this.dir, { recursive: true, force: true });
  }
}
