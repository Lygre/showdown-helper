import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {bundleOptions} from '../script/bundle-options.js';

test('checked-in Safari scripts match the current sources and the restricted manifest', async () => {
  // Xcode copies checked-in JS even on machines without Node. Compare bytes so
  // source-only tests cannot accidentally certify an older packaged extension.
  const {outputFiles} = await build({...bundleOptions, write:false, logLevel:'silent'});
  for (const output of outputFiles) {
    assert.ok((await readFile(output.path)).equals(output.contents), `Rebuild ${output.path} with pnpm run build`);
  }
  const manifest = JSON.parse(await readFile('WebExtension/manifest.json'));
  assert.deepEqual(manifest.content_scripts.map(script => script.matches), [
    ['https://play.pokemonshowdown.com/*'], ['https://play.pokemonshowdown.com/*'],
  ]);
  assert.equal(manifest.content_scripts[0].world, 'MAIN');
  assert.equal(manifest.content_scripts[1].world ?? 'ISOLATED', 'ISOLATED');
  for (const path of manifest.content_scripts.flatMap(entry => [...entry.js, ...(entry.css || [])])) {
    assert.ok((await readFile('WebExtension/' + path)).length);
  }
});
