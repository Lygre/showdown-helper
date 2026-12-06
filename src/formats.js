// Champions, National Dex and custom formats can report generation 9 while
// using different battle mechanics. Both script worlds share this allowlist.
const singles = new Set([
  'gen9randombattle', 'gen9unratedrandombattle', 'gen9randombattleblitz',
  'gen9ou', 'gen9ubers', 'gen9uu', 'gen9ru', 'gen9nu', 'gen9pu', 'gen9zu',
  'gen9lc', 'gen9monotype', 'gen9anythinggoes',
]);
export function supportedFormat(roomId) {
  const match = /^battle-([a-z0-9]+)-[0-9]+(?:-[a-z0-9]+)?$/.exec(roomId);
  return match && singles.has(match[1]) ? match[1] : null;
}
