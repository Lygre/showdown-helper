import {fileURLToPath} from 'node:url';

export const bundleOptions = {
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['src/bridge.js', 'src/content.js'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'safari18',
  outdir: 'WebExtension',
  minify: true,
  legalComments: 'inline',
};
