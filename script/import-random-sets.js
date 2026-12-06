// Converts a locally downloaded pkmn/randbats full-set catalog to the unweighted
// format used by the extension. See src/data/README.md for the pinned revision.
import {readFileSync, writeFileSync} from 'node:fs';
if (!process.argv[2]) throw new Error('Pass the path to data/full/gen9randombattle.json');
const source = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const lines = [];
for (const species of Object.keys(source).sort()) {
  if (!/^[a-z0-9]+$/.test(species)) throw new Error('Unexpected species ID ' + species);
  const sets = Object.keys(source[species]).map(entry => {
    const [level, ...fields] = entry.split(',');
    if (!(Number(level) > 0 && Number(level) <= 100) || fields.length < 4 ||
        !fields.every(field => /^[a-z0-9]*$/.test(field))) throw new Error('Unexpected set key ' + entry);
    return fields.join(',');
  });
  lines.push('  ' + JSON.stringify(species) + ': ' + JSON.stringify([...new Set(sets)].sort()));
}
if (!lines.length) throw new Error('The catalog is empty');
writeFileSync(new URL('../src/data/random-sets.json', import.meta.url), '{\n' + lines.join(',\n') + '\n}\n');
