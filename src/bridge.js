import {stellarFirstUse} from './bridge-stellar.js';
import {historyFacts} from './bridge-history.js';
import {supportedFormat} from './formats.js';

// The only script running in Showdown's JS world. Read the same room, side and
// slot as the native tooltip and return plain data. Never subscribe to Battle:
// its single subscription belongs to the client's battle controls.
const STATS = ['atk', 'def', 'spa', 'spd', 'spe'];
const WEATHER = {
  raindance: 'Rain', sunnyday: 'Sun', sandstorm: 'Sand', snowscape: 'Snow', snow: 'Snow',
  hail: 'Hail', desolateland: 'Harsh Sunshine', primordialsea: 'Heavy Rain', deltastream: 'Strong Winds',
};
const TERRAINS = {electricterrain:'Electric', grassyterrain:'Grassy', mistyterrain:'Misty', psychicterrain:'Psychic'};
// These items retain their effects on a Klutz holder in SV. The client Dex
// omits the simulator's ignoreKlutz flag from its Item representation.
const KLUTZ_EXEMPT = new Set(['Ability Shield', 'Macho Brace', 'Power Anklet', 'Power Band',
  'Power Belt', 'Power Bracer', 'Power Lens', 'Power Weight']);

function id(value) {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
}

function dexName(table, key) {
  if (typeof key !== 'string' || !key || key.startsWith('(')) return '';
  const data = table.get(key);
  return data?.exists ? data.name : '';
}

function playerFormat(room) {
  const battle = room?.battle;
  const format = supportedFormat(room?.id);
  if (!format || !battle || battle.gen !== 9 || battle.gameType !== 'singles' ||
      battle.isReplay || battle.ended || battle.hardcoreMode || room.expired || room.battleEnded ||
      !room.side || room.side !== room.request?.side?.id || room.side !== battle.mySide?.sideid) return null;
  // Custom challenges can share the base room-ID prefix. The client retains
  // the full tier string for custom formats; refuse a mismatch.
  if (id(battle.tier) !== format || (battle.format?.id && battle.format.id !== format)) return null;
  return format;
}

function numericStats(raw, keys) {
  const values = {};
  for (const key of keys) if (Number.isFinite(raw?.[key])) values[key] = raw[key];
  return values;
}

function matchRoster(live, roster) {
  if (!live || !roster) return undefined;
  if (live.ident) {
    const matches = roster.filter(p => p.ident === live.ident);
    return matches.find(p => p.details === live.details) || (matches.length === 1 ? matches[0] : undefined);
  }
  // Before first entry, public team preview slots have no identity and their
  // order need not match the private party. Match only an unambiguous species.
  const matches = roster.filter(p => p.speciesForme === live.speciesForme);
  return matches.length === 1 ? matches[0] : undefined;
}

function sideState(side) {
  const conditions = side.sideConditions || {};
  const mon = side.active?.[0];
  const effects = mon?.volatiles || {};
  return {
    isReflect: !!conditions.reflect, isLightScreen: !!conditions.lightscreen,
    isTailwind: !!conditions.tailwind, isAuroraVeil: !!conditions.auroraveil,
    isSR: !!conditions.stealthrock, spikes: conditions.spikes?.[1] || 0,
    isPowerTrick: !!effects.powertrick, isForesight: !!effects.foresight,
    isSeeded: !!effects.leechseed, isSaltCured: !!effects.saltcure,
    isCharge: !!(effects.charge || mon?.turnstatuses?.charge),
    isFireBoost: !!effects.flashfire, isHelpingHand: !!mon?.turnstatuses?.helpinghand,
  };
}

function battleField(battle) {
  const effects = (battle.pseudoWeather || []).map(entry => id(entry[0]));
  return {
    gameType: 'Singles', weather: WEATHER[id(battle.weather)],
    terrain: TERRAINS[effects.find(effect => Object.hasOwn(TERRAINS, effect))],
    isMagicRoom: effects.includes('magicroom'), isWonderRoom: effects.includes('wonderroom'),
    isGravity: effects.includes('gravity'),
    attackerSide: sideState(battle.nearSide), defenderSide: sideState(battle.farSide),
  };
}

function pokemonData(battle, side, live, server, field) {
  if (!live && !server) return null;
  const active = !!live && side.active.includes(live);
  const current = server || live;
  const name = active ? live.getSpeciesForme(server) : current.speciesForme;
  if (!name || name.includes('*')) return null;
  const species = battle.dex.species.get(name);
  if (!species?.exists) return null;
  const teraType = active ? (live.terastallized || '') : (current.terastallized || '');
  const baseTypes = active ? live.getTypeList(server, true) : species.types;
  const types = active ? live.getTypeList(server) : (teraType && teraType !== 'Stellar' ? [teraType] : baseTypes);
  if (!baseTypes?.length || !types?.length) return null;
  const volatiles = active ? [
    ...Object.keys(live.volatiles), ...Object.keys(live.turnstatuses || {}), ...Object.keys(live.movestatuses || {}),
  ] : [];
  const rawAbility = server?.ability || live?.ability || current.baseAbility;
  const heldItem = dexName(battle.dex.items, current.item);
  const itemDisabled = active && (field.isMagicRoom || volatiles.includes('embargo'));
  let ability = dexName(battle.dex.abilities, active ? live.effectiveAbility(server) : rawAbility);
  // The classic client's effectiveAbility also suppresses Gas itself and
  // Shield-protected abilities. Both survive Gas in the simulator.
  if (active && !ability && rawAbility && !live.fainted && !volatiles.includes('gastroacid') &&
      battle.ngasActive?.()) {
    const raw = battle.dex.abilities.get(rawAbility);
    if (raw?.exists && !(volatiles.includes('transform') && raw.flags?.notransform) &&
        (raw.name === 'Neutralizing Gas' || (heldItem === 'Ability Shield' && !itemDisabled))) {
      ability = raw.name;
    }
  }
  const itemSuppressed = itemDisabled || (ability === 'Klutz' && !KLUTZ_EXEMPT.has(heldItem));
  const item = itemSuppressed ? '' : heldItem;
  let grounded = active ? live.isGrounded(server) : undefined;
  if (active && ability === 'Levitate' && item === 'Ability Shield' && !field.isGravity &&
      !volatiles.includes('ingrain') && !volatiles.includes('smackdown')) grounded = false;
  const publicMoves = (live?.moveTrack || []).map(([move]) => move.replace(/^\*/, ''));
  const moves = (server?.moves || publicMoves).map(move => dexName(battle.dex.moves, move)).filter(Boolean);
  const paradox = volatiles.find(effect => /^(quarkdrive|protosynthesis)(atk|def|spa|spd|spe)$/.test(effect));
  const history = historyFacts(battle);
  const alteredStats = active ? [...(history?.stats[side.sideid] || [])] : [];
  const itemKnown = !!server || !!heldItem || !!live?.prevItem;
  const originalItem = history?.started && !history.itemsExchanged ?
    (heldItem || dexName(battle.dex.items, live?.prevItem)) : undefined;
  const originalAbility = !species.battleOnly && !volatiles.includes('transform') ?
    dexName(battle.dex.abilities, current.baseAbility) : undefined;
  return {
    species: species.name, name: battle.ignoreNicks || (battle.ignoreOpponent && side !== battle.mySide) ?
      species.name : (current.name || species.name),
    level: current.level, types: [...new Set(types)], baseTypes: [...new Set(baseTypes)], teraType,
    active, ability, item, heldItem, lastItem: dexName(battle.dex.items, live?.prevItem), originalItem, originalAbility,
    moves, gender: current.gender || 'N', status: current.status || '',
    hp: current.hp, maxhp: current.maxhp, hpExact: !!server || !!battle.reportExactHP,
    stats: server ? numericStats(server.stats, STATS) : undefined,
    boosts: active ? numericStats(live.boosts, [...STATS, 'accuracy', 'evasion']) : {},
    volatiles, grounded,
    itemKnown, hasItem: current.item === '(exists)' ? true : (itemKnown ? !!heldItem : null),
    abilityKnown: !!server || !!rawAbility || volatiles.includes('gastroacid'),
    statsUncertain: !!alteredStats.length || volatiles.includes('transform'), alteredStats,
    alliesFainted: side.faintCounter || 0, timesAttacked: live?.timesAttacked,
    lastMove: live?.lastMove || '', boostedStat: paradox?.slice(-3),
  };
}

function pokemonTarget(battle, descriptor, field) {
  const roster = battle.myPokemon;
  let match = /^activepokemon\|([01])\|0$/.exec(descriptor);
  if (match) {
    // Active hitboxes use screen position; party icons below use server side.
    const side = Number(match[1]) === 0 ? battle.nearSide : battle.farSide;
    const live = side.active[0];
    if (!live) return null;
    // An own active Illusion can display a teammate's nickname and forme.
    // The site's active tooltip pairs it with that slot in the private request.
    const server = side === battle.mySide && battle.atQueueEnd && roster?.[0]?.active ?
      roster[0] : (side === battle.mySide ? matchRoster(live, roster) : undefined);
    return pokemonData(battle, side, live, server, field);
  }
  match = /^pokemon\|([01])\|([0-5])$/.exec(descriptor);
  if (match) {
    const side = battle.sides[Number(match[1])];
    const live = side.pokemon[Number(match[2])];
    if (!live) return null;
    const server = side === battle.mySide ? matchRoster(live, roster) : undefined;
    return pokemonData(battle, side, live, server, field);
  }
  match = /^switchpokemon\|([0-5])$/.exec(descriptor);
  if (!match) return null;
  const server = roster?.[Number(match[1])];
  if (!server) return null;
  const live = battle.mySide.pokemon.find(p => p.ident === server.ident && p.details === server.details);
  return pokemonData(battle, battle.mySide, live, server, field);
}

/** Resolve one native data-tooltip descriptor against the corresponding live room. */
export function snapshotFor(room, descriptor) {
  const format = playerFormat(room);
  if (!format || typeof descriptor !== 'string' || descriptor.length > 120) return null;
  const battle = room.battle;
  const field = battleField(battle);
  if (!descriptor.startsWith('move|')) {
    const pokemon = pokemonTarget(battle, descriptor, field);
    return pokemon ? {kind: 'pokemon', format, pokemon, field} : null;
  }
  const moveMatch = /^move\|([^|]+)\|0$/.exec(descriptor);
  const active = room.request.active?.[0];
  if (!moveMatch || !battle.atQueueEnd || room.request.requestType !== 'move' || room.choice?.waiting ||
      !active?.moves?.some(move => id(move.move) === id(moveMatch[1]))) return null;
  const own = battle.myPokemon?.[0], live = battle.nearSide.active[0], target = battle.farSide.active[0];
  if (!own?.active || !own.stats || !live || live.fainted || !target || target.fainted) return null;
  const moveData = battle.dex.moves.get(moveMatch[1]);
  const move = moveData?.exists ? moveData.name : '';
  const attacker = pokemonData(battle, battle.nearSide, live, own, field);
  const defender = pokemonData(battle, battle.farSide, target, undefined, field);
  if (!move || !attacker || !defender) return null;
  const checkbox = room.el?.querySelector('input[name="terastallize"]');
  const pendingTera = checkbox?.checked && typeof active.canTerastallize === 'string' ? active.canTerastallize : null;
  return {kind: 'move', format, move, moveCritRatio: moveData.critRatio ?? 1, attacker, defender, field, pendingTera,
    stellarFirstUse: stellarFirstUse(battle, attacker, move, pendingTera)};
}

function ownsTooltip(room, descriptor) {
  const tooltips = room?.tooltips || room?.battle?.scene?.tooltips;
  if (!tooltips || !('parentElem' in tooltips.constructor)) return true;
  // The classic client shares this singleton across rooms. A locked tooltip
  // may continue to belong to the old trigger while the pointer moves to a new
  // one. Require agreement with the client even for identical move buttons.
  const origin = tooltips.constructor.parentElem;
  return origin?.dataset.tooltip === descriptor && origin.closest('[id^="room-battle-"]') === room.el;
}

// Safari's isolated script exchanges JSON strings only. Nothing in the request
// names a property to reflect or a method to invoke on the site's application.
export function installBridge(surface, getRooms) {
  surface.addEventListener('showdown-helper:request', event => {
    let request, snapshot = null;
    try {
      if (typeof event.detail !== 'string' || event.detail.length > 1024) return;
      request = JSON.parse(event.detail);
      if (!request || !['number', 'string'].includes(typeof request.id) ||
          typeof request.roomId !== 'string' || !supportedFormat(request.roomId)) return;
      const rooms = getRooms();
      if (rooms && Object.hasOwn(rooms, request.roomId)) {
        const room = rooms[request.roomId];
        if (ownsTooltip(room, request.descriptor)) snapshot = snapshotFor(room, request.descriptor);
      }
    } catch {
      // An upstream capability can disappear between hover and response.
      if (request?.id === undefined) return;
    }
    surface.dispatchEvent(new CustomEvent('showdown-helper:response', {
      detail: JSON.stringify({id: request.id, snapshot}),
    }));
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  installBridge(document, () => {
    const app = window.app;
    return app?.socket && app.socket.readyState !== 1 ? null : app?.rooms;
  });
}
