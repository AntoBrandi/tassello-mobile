// Puts the demo robot in the app: Tassello's panels for phones and its demo
// module (dist/mobile and dist/demo, made by its npm run build:mobile), listed
// as a robot lists them (MobileCode of src/contract/mobile.ts). From ../tassello,
// or the folder in TASSELLO. An app built without it only does not offer it.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const app = path.resolve(import.meta.dirname, '..');
const tassello = path.resolve(process.env.TASSELLO ?? path.join(app, '..', 'tassello'));
const assets = path.join(app, 'android', 'app', 'src', 'main', 'assets', 'demo');
const from = path.join(tassello, 'dist', 'mobile');
const demo = path.join(tassello, 'dist', 'demo', 'demo.js');

if (!existsSync(path.join(from, 'index.js')) || !existsSync(demo)) {
  console.error(`No demo robot in ${tassello}: run npm run build:mobile there first`);
  process.exit(1);
}
const { version } = JSON.parse(readFileSync(path.join(tassello, 'package.json'), 'utf8'));
const contract = Number(/MOBILE_CONTRACT = (\d+)/.exec(readFileSync(path.join(app, 'src', 'contract', 'mobile.ts'), 'utf8'))[1]);

rmSync(assets, { recursive: true, force: true });
mkdirSync(assets, { recursive: true });
const modules = readdirSync(from)
  .filter((name) => name.endsWith('.js'))
  .map((name) => {
    const code = readFileSync(path.join(from, name));
    cpSync(path.join(from, name), path.join(assets, name));
    const hash = createHash('sha256').update(code).digest('hex');
    return { plugin: null, part: name === 'index.js' ? null : name, version, url: name, hash, size: code.length };
  });
writeFileSync(path.join(assets, 'modules.json'), JSON.stringify({ contract, modules }));
cpSync(demo, path.join(assets, 'demo.js'));
console.log(`The demo robot of Tassello ${version}: ${modules.length + 1} files`);
