// Copies what the app and the robots agree on from Tassello, next to this
// repository (or at TASSELLO): src/shared/mobile.ts. --check: only says whether
// the copy is the same.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(process.env.TASSELLO ?? path.join(root, '..', 'tassello'), 'src/shared/mobile.ts');
const target = path.join(root, 'src/contract/mobile.ts');
const text = `// A copy of Tassello's src/shared/mobile.ts: npm run sync-contract, not changed here\n\n${readFileSync(
  source,
  'utf8',
)}`;

if (process.argv.includes('--check')) {
  const same = readFileSync(target, 'utf8') === text;
  console.log(same ? 'The contract is Tassello’s' : 'The contract differs from Tassello’s: npm run sync-contract');
  process.exitCode = same ? 0 : 1;
} else {
  writeFileSync(target, text);
}
