import {Generations} from '@smogon/calc';

const typeDex = Generations.get(9).types;
const attackTypes = [...typeDex].filter(type => !['???', 'Stellar'].includes(type.name));
const abilityImmunities = {
  'Water Absorb': 'Water', 'Dry Skin': 'Water', 'Storm Drain': 'Water',
  'Volt Absorb': 'Electric', 'Lightning Rod': 'Electric', 'Motor Drive': 'Electric',
  'Flash Fire': 'Fire', 'Well-Baked Body': 'Fire', 'Earth Eater': 'Ground', 'Sap Sipper': 'Grass',
};
const modifiers = {
  'Thick Fat': {Fire: 0.5, Ice: 0.5}, Heatproof: {Fire: 0.5},
  'Water Bubble': {Fire: 0.5}, 'Purifying Salt': {Ghost: 0.5},
  'Dry Skin': {Fire: 1.25}, Fluffy: {Fire: 2},
};
const fractions = new Map([[0.125,'⅛'], [0.25,'¼'], [0.5,'½'], [0.75,'¾']]);

/** A generic incoming attack. Move-specific exceptions (Freeze-Dry, Thousand
 * Arrows, Mold Breaker, etc.) belong to the move calculator, not this chart. */
function matchup(attack, pokemon, field) {
  const {ability, item, types, active} = pokemon;
  const volatiles = active ? pokemon.volatiles || [] : [];
  const gravity = active && field.isGravity;
  const forcedDown = gravity || volatiles.includes('smackdown') || volatiles.includes('ingrain');
  const grounded = forcedDown || item === 'Iron Ball';
  let multiplier = 1;
  let cause = '';
  for (const type of new Set(types)) {
    let factor = attack.effectiveness[type];
    if (attack.name === 'Ground' && type === 'Flying' && (grounded || pokemon.grounded === true)) factor = 1;
    if (factor === 0 && item === 'Ring Target') factor = 1;
    if (active && field.weather === 'Strong Winds' && type === 'Flying' && factor === 2) factor = 1;
    multiplier *= factor;
  }
  // Iron Ball's own effectiveness callback neutralizes *both* defensive
  // types of a Flying holder. Gravity, Ingrain and Smack Down bypass it.
  if (!forcedDown && item === 'Iron Ball' && types.includes('Flying') && attack.name === 'Ground') {
    multiplier = 1;
    cause = item;
  }
  if (multiplier === 0) return {multiplier, cause};
  if (attack.name === 'Ground' && !grounded) {
    const airborne = ability === 'Levitate' ? ability : item === 'Air Balloon' ? item :
      volatiles.includes('magnetrise') ? 'Magnet Rise' : volatiles.includes('telekinesis') ? 'Telekinesis' : '';
    if (airborne) return {multiplier:0, cause:airborne};
  }
  if (abilityImmunities[ability] === attack.name || (ability === 'Wonder Guard' && multiplier <= 1)) {
    return {multiplier:0, cause:ability};
  }
  let modifier = modifiers[ability]?.[attack.name];
  if (multiplier > 1 && ['Filter','Solid Rock','Prism Armor'].includes(ability)) modifier = 0.75;
  if (modifier) {
    multiplier *= modifier;
    cause = ability;
  }
  if (volatiles.includes('tarshot') && attack.name === 'Fire') {
    multiplier *= 2;
    cause = [cause, 'Tar Shot'].filter(Boolean).join(', ');
  }
  return {multiplier, cause};
}

export function defensivePreview({pokemon, field = {}}) {
  if (!pokemon?.types?.length || pokemon.types.some(type => !typeDex.get(String(type).toLowerCase()))) return null;
  const groups = new Map();
  const notes = ['Other standard types deal 1×.'];
  for (const attack of attackTypes) {
    const {multiplier, cause} = matchup(attack, pokemon, field);
    if (multiplier === 1 && !cause) continue;
    if (!groups.has(multiplier)) groups.set(multiplier, []);
    groups.get(multiplier).push(cause ? `${attack.name} (${cause})` : attack.name);
  }
  if (pokemon.teraType) notes.push('Incoming Stellar attacks deal 2×.');
  // Conditional reductions depend on the hit itself. Baking these into every
  // type would mislabel attacks bypassing abilities, contact, or full-HP guards.
  if (['Multiscale','Shadow Shield','Tera Shell'].includes(pokemon.ability)) {
    notes.push(`${pokemon.ability} can reduce damage at full HP.`);
  }
  if (pokemon.ability === 'Fluffy') notes.push('Fluffy also halves contact damage.');
  const rows = [...groups].sort(([a], [b]) => b - a).map(([value, names]) => {
    const group = value > 1 ? 'Weak' : value === 1 ? 'Neutral' : value ? 'Resists' : 'Immune';
    return {label:`${group} · ${fractions.get(value) ?? value}×`, value:names.sort().join(', ')};
  });
  return {title:'Defensive matchups', rows, note:notes.join(' ')};
}
