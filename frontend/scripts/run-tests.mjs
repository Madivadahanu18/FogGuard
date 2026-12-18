import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'node_modules', '.vite-test');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'src/lib/api/__tests__/dataLayer.test.ts')],
  outfile: path.join(outDir, 'dataLayer.test.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  alias: {
    '@': path.join(rootDir, 'src'),
  },
});

const result = spawnSync(process.execPath, ['--test', path.join(outDir, 'dataLayer.test.mjs')], {
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
