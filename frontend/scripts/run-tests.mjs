import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'node_modules', '.vite-test');

const testFiles = [
  'src/lib/api/__tests__/dataLayer.test.ts',
  'src/lib/geo/__tests__/route.test.ts',
  'src/features/drive/__tests__/hazardEngine.test.ts',
  'src/features/reports/__tests__/reporting.test.ts',
  'src/features/nearby/__tests__/nearbyUtils.test.ts',
  'src/features/sos/__tests__/sos.test.ts',
  'src/features/offline/__tests__/routePack.test.ts',
  'src/features/camera/__tests__/fogEstimatorMath.test.ts',
  'src/features/admin/__tests__/adminUtils.test.ts',
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const builtOutputs = [];

for (const file of testFiles) {
  const outfile = path.join(outDir, `${path.basename(file, '.ts')}.mjs`);
  await build({
    entryPoints: [path.join(rootDir, file)],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    alias: {
      '@': path.join(rootDir, 'src'),
    },
  });
  builtOutputs.push(outfile);
}

const result = spawnSync(process.execPath, ['--test', ...builtOutputs], {
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
