// Showdown publishes the Tera event and move results, but never the internal
// set of spent Stellar boosts. Return a boolean only when the observed events
// settle this attack's type. An undefined result asks the engine for both rolls.
const VARIABLE_TYPE = new Set([
  'aurawheel', 'hiddenpower', 'ivycudgel', 'judgment', 'multiattack', 'ragingbull',
  'revelationdance', 'technoblast', 'terablast', 'terastarstorm', 'terrainpulse', 'weatherball',
]);

function stableAttackType(move, ability) {
  if (!move?.exists || move.category === 'Status') return null;
  if (move.id === 'terablast' || move.id === 'terastarstorm') return 'Stellar';
  // Sound, Normal-type and dynamically typed moves can change type depending
  // on the user's ability, held item, terrain, or forme at the time of the hit.
  if (VARIABLE_TYPE.has(move.id) || move.type === 'Normal' || move.flags?.sound || ability === 'Normalize') return null;
  return move.type;
}

export function stellarFirstUse(battle, attacker, selectedMove, pendingTera) {
  if (pendingTera === 'Stellar' || attacker.species === 'Terapagos-Stellar') return true;
  if (attacker.teraType !== 'Stellar' || !Array.isArray(battle.stepQueue)) return undefined;
  const side = battle.mySide.sideid + 'a: ';
  const foe = battle.farSide.sideid + 'a: ';
  const type = stableAttackType(battle.dex.moves.get(selectedMove), attacker.ability);
  let observedTera = false;
  let active = false;
  let possibleUse = false;
  let confirmedUse = false;
  let candidate = null;
  const steps = battle.stepQueue;
  for (let i = 0; i < Math.min(steps.length, battle.currentStep); i++) {
    const line = steps[i];
    // Skip room chat and other unrelated records before reading event fields.
    if (!line.startsWith('|-') && !/^\|(move|switch|drag|replace|turn|cant|faint)\|/.test(line)) continue;
    const [, event, who = '', value = ''] = line.split('|');
    if (event === '-terastallize' && who.startsWith(side) && value === 'Stellar') {
      observedTera = true;
      active = true;
      continue;
    }
    if (!observedTera) continue;
    // These effects can temporarily change a move's type without announcing
    // which type the move actually had. Widen the estimate conservatively.
    if (event === '-ability' || event === '-endability' ||
        /\|(Electrify|Ion Deluge|Gastro Acid|Neutralizing Gas)(\||$)/.test(line)) return undefined;
    if (['switch', 'drag', 'replace'].includes(event) && who.startsWith(side)) {
      active = /(?:^|, )tera:Stellar(?:,|$)/.test(value);
    }
    if (['move', 'cant', 'turn', 'switch', 'drag', 'faint', 'replace'].includes(event)) candidate = null;
    if (event === 'move' && active && who.startsWith(side)) {
      const move = battle.dex.moves.get(value);
      if (move.category === 'Status') continue;
      const usedType = stableAttackType(move, attacker.ability);
      if (usedType && type && usedType !== type) continue;
      // An attempted move may have missed, hit a Substitute, or failed. Never
      // convert a mere move announcement into a confirmed spent boost.
      possibleUse = true;
      candidate = {canConfirm: !!type && usedType === type && move.basePower > 0};
    } else if (candidate?.canConfirm && event === '-damage' && who.startsWith(foe) && !line.includes('|[from]')) {
      confirmedUse = true;
    }
  }
  if (confirmedUse) return false;
  if (observedTera && !possibleUse) return true;
  return undefined;
}
