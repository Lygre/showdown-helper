import {calculate, Field, Move, toID} from '@smogon/calc';
import {combatant, gen, hasEffect, hitCounts, possibleHP, validCombatant} from './damage-model.js';
import {randomSpreads} from './damage-random.js';

const specialCases = {
  counter: 'Returns twice the physical damage received this turn.',
  mirrorcoat: 'Returns twice the special damage received this turn.',
  metalburst: 'Returns 1.5× the damage received before this move.',
  comeuppance: 'Returns 1.5× the damage received before this move.',
  bide: 'Returns twice the damage stored over two turns.',
  beatup: 'Each eligible party member contributes a hit based on its base Attack.',
  spitup: 'Power depends on the number of Stockpiles stored.',
  present: 'Can heal the defender or attack with one of three base powers.',
  magnitude: 'Base power depends on the magnitude rolled.',
  psywave: 'Random fixed damage depends on the user’s level.',
  furycutter: 'Power depends on consecutive successful uses.',
  rollout: 'Power depends on consecutive hits and Defense Curl.',
  iceball: 'Power depends on consecutive hits and Defense Curl.',
};
const ohko = new Set(['guillotine', 'fissure', 'sheercold', 'horndrill']);
const fractionMoves = new Set(['superfang', 'ruination', 'naturesmadness']);
const fixed = new Set(['seismictoss', 'nightshade', 'sonicboom', 'dragonrage', 'finalgambit']);
const statModifiers = ['transform', 'powersplit', 'guardsplit', 'powershift'];
const groundingEffects = ['smackdown', 'ingrain', 'magnetrise', 'telekinesis'];

function unavailable(snapshot, move) {
  const {attacker, defender} = snapshot;
  if (specialCases[move.id]) return specialCases[move.id];
  if (ohko.has(move.id)) return 'Knocks out the defender on a successful hit. Level, type, and ability can prevent it.';
  if (attacker.statsUncertain || defender.statsUncertain ||
      statModifiers.some(effect => hasEffect(attacker, effect) || hasEffect(defender, effect)))
    return 'The current copied or shared stats cannot be determined from the battle view.';
  if ([attacker, defender].some(p => (p.baseTypes || p.types)?.length > 2))
    return 'This calculation does not support the additional defensive type currently in play.';
  if ([attacker, defender].some(p => groundingEffects.some(effect => hasEffect(p, effect))))
    return 'A temporary grounding effect changes this matchup beyond the calculator’s available inputs.';
  if (snapshot.pendingTera && attacker.species.startsWith('Terapagos'))
    return 'Terastallizing changes Terapagos’s form and stats. The range will update after the transformation.';
  if (move.id === 'ragefist' && !Number.isInteger(attacker.timesAttacked))
    return 'Power increases each time the user is hit. The hit count is unavailable.';
  if (move.id === 'poltergeist' && !defender.item && defender.hasItem !== false && defender.hasItem !== true && !defender.itemKnown)
    return 'Only hits if the defender is holding an item. Its item has not been revealed.';
  if (hasEffect(defender, 'substitute') && !move.flags.sound && attacker.ability !== 'Infiltrator')
    return 'The defender has a Substitute. Its remaining HP determines how much of this attack reaches the defender.';
  if ((defender.ability === 'Disguise' && !defender.species.includes('Busted')) ||
      (defender.ability === 'Ice Face' && !defender.species.includes('Noice') && move.category === 'Physical')) {
    const bypasses = ['Mold Breaker', 'Teravolt', 'Turboblaze'].includes(attacker.ability) ||
      ['sunsteelstrike', 'moongeistbeam', 'photongeyser'].includes(move.id);
    if (!bypasses || defender.item === 'Ability Shield')
      return defender.ability + ' absorbs the first applicable hit while this form is intact.';
  }
  if ([['attacker', attacker], ['defender', defender]].some(([who, p]) =>
      p.ability === 'Wind Rider' && snapshot.field?.[who + 'Side']?.isTailwind))
    return 'Wind Rider’s Tailwind boost is already applied. A reliable range is unavailable.';
}

function moveOptions(move, snapshot, hits, stellar) {
  const attacker = snapshot.attacker;
  let criticalStage = snapshot.moveCritRatio || 1;
  if (hasEffect(attacker, 'focusenergy')) criticalStage += 2;
  if (attacker.ability === 'Super Luck') criticalStage++;
  if (attacker.item === 'Scope Lens' || attacker.item === 'Razor Claw') criticalStage++;
  const options = {ability: attacker.ability, item: attacker.item, hits, isStellarFirstUse: stellar,
    isCrit: criticalStage >= 4 || hasEffect(attacker, 'laserfocus')};
  if (fractionMoves.has(move.id) || move.id === 'endeavor') {
    // A positive-power probe checks this move's actual type/flags without the
    // calculator's built-in half-HP rounding (which yields zero against 1 HP).
    options.overrides = {basePower: 1, name: 'Fixed damage check'};
  }
  if (move.id === 'lastrespects') options.overrides = {basePower: 50 * (1 + Math.min(100, attacker.alliesFainted || 0))};
  if (move.id === 'ragefist') options.overrides = {basePower: 50 * (1 + Math.min(6, attacker.timesAttacked))};
  return options;
}

function oneRoll(snapshot, move, attacker, defender, hits, stellar, hp) {
  defender.originalCurHP = hp;
  const input = new Move(gen, move.name, moveOptions(move, snapshot, hits, stellar));
  const field = new Field(snapshot.field);
  // Hazards matter on switch-in. Current active HP already includes their damage.
  field.defenderSide.isSR = false;
  field.defenderSide.spikes = 0;
  const result = calculate(gen, attacker, defender, input, field);
  let [lo, hi] = result.range();
  // Use the engine's actual immunity and protection checks, then apply the
  // live-HP damage formula for moves it models only as zero-base-power attacks.
  if (hi && fractionMoves.has(move.id)) lo = hi = Math.max(1, Math.floor(hp / 2));
  if (hi && move.id === 'endeavor') lo = hi = Math.max(0, hp - attacker.curHP());
  return {lo, hi, crit: !!result.rawDesc.isCritical, category: result.move.category,
    block: result.rawDesc.defenderAbility || result.rawDesc.defenderItem || result.rawDesc.terrain};
}

function percent(value) {
  return Number(value.toFixed(1)).toString();
}

function formatRange(low, high, cause) {
  if (high === 0) return cause ? '0% · ' + cause : '0% · No damage';
  const lo = percent(low), hi = percent(high);
  return lo === hi ? hi + '%' : lo + '–' + hi + '%';
}

function profileRange(snapshot, move, attacker, spread, hits, stellarUses) {
  const target = combatant(snapshot.defender, spread);
  // Frisk/Poltergeist may establish that an item exists without naming it.
  // This matters to Poltergeist even when no item-specific effect is modeled.
  if (!target.item && snapshot.defender.hasItem === true && move.id === 'poltergeist') target.item = '(unidentified item)';
  const hpValues = possibleHP(snapshot.defender, target.maxHP());
  if (!hpValues.length) return null;
  let low = Infinity, high = -Infinity, variesWithHP = false, critical = false, block, category;
  for (const hitCount of hits) for (const stellar of stellarUses) {
    let first;
    for (const hp of hpValues) {
      const roll = oneRoll(snapshot, move, attacker, target, hitCount, stellar, hp);
      if (first && (first.lo !== roll.lo || first.hi !== roll.hi)) variesWithHP = true;
      first = roll;
      low = Math.min(low, roll.lo * 100 / target.maxHP());
      high = Math.max(high, roll.hi * 100 / target.maxHP());
      critical ||= roll.crit;
      category = roll.category;
      block = roll.block;
    }
  }
  return {low, high, variesWithHP, critical, block, category};
}

export function damagePreview(snapshot) {
  if (snapshot?.kind !== 'move') return null;
  const move = gen.moves.get(toID(snapshot.move));
  if (!move || move.category === 'Status' || !validCombatant(snapshot.attacker, true) ||
      !validCombatant(snapshot.defender, false)) return null;
  const {defender, pendingTera} = snapshot;
  const title = 'Damage to ' + (defender.name || defender.species);
  const explanation = unavailable(snapshot, move);
  if (explanation) return {title, rows: [], note: explanation};
  const attacker = combatant(snapshot.attacker, {}, pendingTera);
  const hits = hitCounts(move, snapshot.attacker, snapshot.defender);
  let stellarUses = [false];
  if (attacker.teraType === 'Stellar') stellarUses = pendingTera ? [true] :
    (typeof snapshot.stellarFirstUse === 'boolean' ? [snapshot.stellarFirstUse] : [false, true]);
  const evaluate = spread => profileRange(snapshot, move, attacker, spread, hits, stellarUses);
  const rows = [], results = [], notes = [];
  if (snapshot.format?.includes('randombattle')) {
    for (const spread of randomSpreads(defender)) {
      const result = evaluate(spread);
      if (result) results.push(result);
    }
    if (!results.length) return {title, rows, note: 'No bundled Random Battle spread fits the revealed information.'};
    const low = Math.min(...results.map(r => r.low)), high = Math.max(...results.map(r => r.high));
    rows.push({label: 'Random Battle spread', value: formatRange(low, high, results[0].block)});
    notes.push(results.some(r => r.low !== low || r.high !== high) ?
      'Includes spread differences across observed reference sets.' : 'Based on observed Random Battle sets.');
  } else {
    const baseline = evaluate({});
    // A displayed percentage can be impossible for a particular modeled max HP.
    const category = baseline?.category || move.category;
    let stat = move.overrideDefensiveStat || (category === 'Physical' ? 'def' : 'spd');
    if (snapshot.field?.isWonderRoom) stat = stat === 'def' ? 'spd' : 'def';
    const bulky = evaluate({evs: {hp: 252, [stat]: 252}, nature: stat === 'def' ? 'Bold' : 'Calm'});
    for (const [label, result] of [['Uninvested', baseline], [stat === 'def' ? 'Physically defensive' : 'Specially defensive', bulky]]) {
      if (result) results.push(result);
      rows.push({label, value: result ? formatRange(result.low, result.high, result.block) : 'Incompatible with shown HP'});
    }
  }
  if (move.id === 'shellsidearm') notes.push('Attack category is resolved separately for each build.');
  if (pendingTera) notes.push('Preview with Tera ' + pendingTera + '.');
  if (stellarUses.length === 2) notes.push('Includes both unused and spent Stellar boosts.');
  if (fixed.has(move.id) || fractionMoves.has(move.id) || move.id === 'endeavor') {
    notes.push('Fixed damage as a percentage of maximum HP.');
  } else {
    notes.push(results.some(r => r.critical) ? 'Percent of maximum HP on a forced critical hit.' :
      'Percent of maximum HP on a noncritical hit.');
  }
  if (defender.hp === defender.maxhp && (defender.item === 'Focus Sash' || defender.ability === 'Sturdy'))
    notes.push((defender.item === 'Focus Sash' ? 'Focus Sash' : 'Sturdy') + ' can prevent a single hit from knocking it out at full HP.');
  if (hits.at(-1) > 1) notes.push('Total for ' + hits.join('–') + ' hits.');
  if (results.some(r => r.variesWithHP)) notes.push('Includes possible current HP behind the rounded HP bar.');
  const unknown = [];
  if (!defender.itemKnown && !defender.item) unknown.push('item');
  if (!defender.abilityKnown && !defender.ability) unknown.push('ability');
  if (unknown.length) notes.push('Unknown ' + unknown.join(' and ') + ' effects excluded.');
  if (['suckerpunch', 'thunderclap'].includes(move.id)) notes.push('Requires the target to be preparing an attack.');
  if (['firstimpression', 'fakeout'].includes(move.id)) notes.push('Requires the user’s first turn after switching in.');
  if (move.id === 'upperhand') notes.push('Requires the target to be preparing a qualifying priority attack.');
  if (move.id === 'futuresight' || move.id === 'doomdesire') notes.push('Assumes this matchup still applies when the attack lands.');
  return {title, rows, note: notes.join(' ')};
}
