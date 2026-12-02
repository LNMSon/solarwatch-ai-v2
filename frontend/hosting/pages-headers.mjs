// Pages supports splats, not regex. Name the actual Vite output files, never /assets/*.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = process.env.DIST_DIR || fileURLToPath(new URL('../dist/', import.meta.url));
const base = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
const files = await readdir(join(dist, 'assets'), { withFileTypes: true });
const fingerprinted = files.filter(f => f.isFile() && /^[\w-]+-[\w-]{8}\.(?:css|js)$/.test(f.name));
const rules = fingerprinted.map(f => `/assets/${f.name}\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n`);
await writeFile(join(dist, '_headers'), [base, ...rules].join('\n'));
