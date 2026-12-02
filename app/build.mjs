// Builds src/ into ../v2 (served by GitHub Pages at /v2/).
//   npm install && npm run build      (or: npm run watch)
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);   // honours NODE_PATH, unlike ESM imports
const esbuild = require('esbuild');

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'v2');
const watch = process.argv.includes('--watch');
const version = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version;

mkdirSync(out, { recursive: true });

const options = {
  entryPoints: [join(here, 'src', 'main.tsx')],
  bundle: true,
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  target: ['es2020', 'safari15'],
  format: 'esm',
  outfile: join(out, 'app.js'),
  jsx: 'automatic',
  loader: { '.svg': 'text' },
  nodePaths: (process.env.NODE_PATH || '').split(':').filter(Boolean),
  define: {
    'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
    __APP_VERSION__: JSON.stringify(version),
  },
  logLevel: 'info',
};

function copyStatic() {
  // Cache-bust app.js / app.css with the build time so phones pick up new versions.
  const stamp = Date.now().toString(36);
  const html = readFileSync(join(here, 'index.html'), 'utf8').replaceAll('__BUILD__', stamp);
  writeFileSync(join(out, 'index.html'), html);
  copyFileSync(join(here, 'manifest.webmanifest'), join(out, 'manifest.webmanifest'));
  for (const f of ['icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']) copyFileSync(join(here, f), join(out, f));
}

if (watch) {
  const ctx = await esbuild.context(options);
  copyStatic();
  await ctx.watch();
  console.log('watching… open v2/index.html through a local server');
} else {
  await esbuild.build(options);
  copyStatic();
}
