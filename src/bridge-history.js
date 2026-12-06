// The client keeps split-stat results and original item identity out of its
// Pokemon objects. These few public protocol facts tell us when an otherwise
// valid-number estimate or original-set assumption would be misleading.
const cached = new WeakMap();
const changedStats = {
  'Guard Split': ['def', 'spd'], 'Power Split': ['atk', 'spa'], 'Speed Swap': ['spe'],
};
const itemExchange = /\[from\] (?:move: |ability: )?(?:Trick|Switcheroo|Pickup|Recycle|Harvest|Magician|Pickpocket|Thief|Covet|Bestow|Symbiosis)(?:\||$)/;

export function historyFacts(battle) {
  const queue = battle.stepQueue;
  if (!Array.isArray(queue)) return null;
  const end = Math.min(queue.length, battle.currentStep);
  let facts = cached.get(battle);
  if (!facts || facts.queue !== queue || facts.position > end) {
    facts = {queue, position:0, started:false, itemsExchanged:false, stats:{p1:new Set(), p2:new Set()}};
    cached.set(battle, facts);
  }
  for (; facts.position < end; facts.position++) {
    const line = queue[facts.position];
    if (line === '|start') facts.started = true;
    if ((line.startsWith('|-item|') && itemExchange.test(line)) ||
        (line.startsWith('|-activate|') && line.includes('|ability: Symbiosis|'))) facts.itemsExchanged = true;
    const entry = /^\|(?:switch|drag)\|(p[12])a:/.exec(line);
    if (entry) facts.stats[entry[1]].clear();
    const split = /^\|-activate\|p[12]a:[^|]*\|(?:move: )?(Guard Split|Power Split|Speed Swap)(?:\||$)/.exec(line);
    // All three moves affect both active slots in singles.
    if (split) {
      for (const stat of changedStats[split[1]]) {
        facts.stats.p1.add(stat);
        facts.stats.p2.add(stat);
      }
    }
  }
  return facts;
}
