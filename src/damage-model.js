import {Generations, Pokemon, toID} from '@smogon/calc';

export const gen = Generations.get(9);
const statNames = ['atk', 'def', 'spa', 'spd', 'spe'];
export const hasEffect = (pokemon, effect) => pokemon.volatiles?.includes(effect) ?? false;

// calculate() clones both combatants. Its stock clone rebuilds stats from EVs
// and guesses the first species ability; both operations lose live information.
class LivePokemon extends Pokemon {
  clone() {
    const clone = super.clone();
    Object.setPrototypeOf(clone, LivePokemon.prototype);
    clone.rawStats = {...this.rawStats};
    clone.stats = {...this.stats};
    clone.originalCurHP = this.originalCurHP;
    clone.ability = this.ability;
    clone.types = [...this.types];
    return clone;
  }
}

export function validCombatant(state, own) {
  return state && gen.species.get(toID(state.species)) && Number.isInteger(state.level) &&
    state.level > 0 && state.level <= 100 && state.hp > 0 && state.maxhp >= state.hp &&
    (!own || (state.hpExact && statNames.every(stat => state.stats?.[stat] > 0)));
}

export function combatant(state, spread = {}, pendingTera) {
  const boosts = {...state.boosts};
  let ability = state.ability || '';
  // Entry boosts are already in the client's stages. Download and Embody Aspect
  // have no ongoing damage effect. Other entry abilities default to abilityOn=false.
  if (ability === 'Download' || ability.startsWith('Embody Aspect')) ability = '';
  if (pendingTera && state.species.startsWith('Ogerpon')) {
    const stat = {Grass: 'spe', Fire: 'atk', Rock: 'def', Water: 'spd'}[pendingTera];
    if (stat) boosts[stat] = Math.min(6, (boosts[stat] || 0) + 1);
    ability = '';
  }
  // Once Libero/Protean changed type, it cannot grant STAB for another type
  // before the next switch. getTypeList already contains the acquired type.
  if (['Protean', 'Libero'].includes(ability) && hasEffect(state, 'typechange')) ability = '';
  const pokemon = new LivePokemon(gen, gen.species.get(toID(state.species)).name, {
    ...spread, boosts, level: state.level, ability, item: state.item || '', status: state.status,
    gender: state.gender, teraType: pendingTera || state.teraType || undefined,
    boostedStat: state.boostedStat, alliesFainted: Math.min(5, state.alliesFainted || 0),
    abilityOn: (ability === 'Flash Fire' && hasEffect(state, 'flashfire')) ||
      (ability === 'Slow Start' && hasEffect(state, 'slowstart')) ||
      (ability === 'Unburden' && hasEffect(state, 'unburden')),
  });
  pokemon.ability = ability;
  pokemon.types = [...(state.baseTypes?.length ? state.baseTypes : state.types || pokemon.types)];
  if (state.hpExact) {
    pokemon.rawStats.hp = state.maxhp;
    pokemon.originalCurHP = state.hp;
  }
  if (state.stats) for (const stat of statNames) {
    if (state.stats[stat] > 0) pokemon.rawStats[stat] = state.stats[stat];
  }
  pokemon.stats = {...pokemon.rawStats};
  return pokemon;
}

/** PS displays ceil(hp/max * 100), assigning 99 to a slightly damaged full bar. */
export function possibleHP(state, max) {
  if (state.hpExact) return [state.hp];
  if (state.maxhp !== 100) return [];
  if (state.hp === 100) return [max];
  const low = Math.floor((state.hp - 1) * max / 100) + 1;
  const high = state.hp === 99 ? max - 1 : Math.floor(state.hp * max / 100);
  if (low > high) return [];
  return low === high ? [low] : [low, high];
}

export function hitCounts(move, attacker, defender = {}) {
  if (!move.multihit) return [1];
  const high = Array.isArray(move.multihit) ? move.multihit[1] : move.multihit;
  if (attacker.ability === 'Skill Link') return [high];
  if (move.multiaccuracy && (attacker.ability === 'No Guard' || defender.ability === 'No Guard') &&
      attacker.item !== 'Loaded Dice') return [high];
  let low = Array.isArray(move.multihit) ? move.multihit[0] : (move.multiaccuracy ? 1 : high);
  if (attacker.item === 'Loaded Dice') low = Math.min(high, Math.max(4, low));
  return low === high ? [high] : [low, high];
}
