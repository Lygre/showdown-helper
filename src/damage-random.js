// Original HP/Atk/Spe tuning from Pokémon Showdown's Gen 9 random-team generator,
// revision 7aa073fb2e466ad984fa24619312f87e42543a46, data/random-battles/gen9/teams.ts.
// random-sets.json contains unweighted, deduplicated set keys from pkmn/randbats
// 23e082a371f74a7331e6efac9d6a89cb63f59d1e, data/full/gen9randombattle.json.
// These observed sets constrain spreads only. They never reveal a private item or ability.
import {Generations, toID} from '@smogon/calc';
import catalog from './data/random-sets.json' with {type: 'json'};

const gen = Generations.get(9);
const noAttack = new Set(['bodypress', 'foulplay', 'counter', 'metalburst', 'comeuppance',
  'seismictoss', 'endeavor', 'superfang', 'ruination', 'finalgambit', 'bide']);
const crashMoves = new Set(['axekick', 'highjumpkick', 'jumpkick', 'supercellslam']);

function hpInvestment(species, level, moves, item, ability) {
  const rockChart = gen.types.get('rock').effectiveness;
  let weakness = Math.log2(species.types.reduce((value, type) => value * rockChart[type], 1));
  if (item === 'heavydutyboots' || ability === 'magicguard') weakness = 0;
  if (moves.some(move => crashMoves.has(move))) weakness = 2;
  for (let ev = 85; ev > 1; ev -= 4) {
    const hp = Math.floor((2 * species.baseStats.hp + 31 + Math.floor(ev / 4) + 100) * level / 100) + 10;
    if ((moves.includes('substitute') && item === 'sitrusberry') || species.id === 'minior') {
      if (hp % 4 === 0) return ev;
    } else if (moves.some(move => ['bellydrum', 'filletaway', 'shedtail'].includes(move)) &&
               (item === 'sitrusberry' || ability === 'gluttony')) {
      if (hp % 2 === 0) return ev;
    } else if (moves.includes('substitute') && moves.includes('endeavor')) {
      if (hp % 4 !== 0) return ev;
    } else {
      if (weakness <= 0 || ability === 'regenerator' || ['leftovers', 'lifeorb'].includes(item)) return ev;
      const evenlyDivides = hp % (4 / weakness) === 0;
      if (evenlyDivides === (item === 'sitrusberry')) return ev;
    }
  }
  return 1;
}

function usesAttack(move, species, ability, moves) {
  if (move === 'transform' || move === 'shellsidearm') return true;
  if (move === 'terablast' && (species.id === 'porygon2' || ability === 'contrary' ||
      ability === 'defiant' || moves.includes('shiftgear') || species.baseStats.atk > species.baseStats.spa)) return true;
  return gen.moves.get(move)?.category === 'Physical' && !noAttack.has(move);
}

export function randomSpreads(defender) {
  let species = gen.species.get(toID(defender.species));
  if (!species) return [];
  // Several battle-only formes are indexed in the catalog by their starting form.
  const maskForm = species.id.replace(/tera$/, '');
  const catalogID = catalog[maskForm] ? maskForm : toID(species.baseSpecies);
  const entries = catalog[catalogID] || [];
  species = gen.species.get(catalogID) || species;
  const revealedMoves = (defender.moves || []).map(toID);
  const spreads = new Map();
  for (const entry of entries) {
    const [item, ability, ...rest] = entry.split(',');
    const tera = rest.pop();
    // Current items/abilities can change through Trick, Skill Swap, or consumption.
    // Filter only when the bridge can identify the original value.
    if ((defender.originalItem && toID(defender.originalItem) !== item) ||
        (defender.originalAbility && toID(defender.originalAbility) !== ability) ||
        (defender.teraType && toID(defender.teraType) !== tera) ||
        !revealedMoves.every(move => rest.includes(move))) continue;
    const atk = rest.some(move => usesAttack(move, species, ability, rest)) ? 85 : 0;
    const spe = (rest.includes('trickroom') || rest.includes('gyroball')) ? 0 : 85;
    const hp = hpInvestment(species, defender.level, rest, item, ability);
    const key = [hp, atk, spe].join(',');
    if (!spreads.has(key)) spreads.set(key, {
      evs: {hp, atk, def: 85, spa: 85, spd: 85, spe}, ivs: {atk: atk ? 31 : 0, spe: spe ? 31 : 0},
    });
  }
  return [...spreads.values()];
}
