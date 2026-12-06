import assert from 'node:assert/strict';
import test from 'node:test';
import {installBridge, snapshotFor} from '../src/bridge.js';
import {stellarFirstUse} from '../src/bridge-stellar.js';

// Shapes follow the classic client's parsed request, Side and Pokemon objects.
function fixture(player = 0) {
  const names = {
    garchomp: ['Garchomp', ['Dragon', 'Ground']], dragonite: ['Dragonite', ['Dragon', 'Flying']],
    bronzong: ['Bronzong', ['Steel', 'Psychic']], zoroark: ['Zoroark', ['Dark']],
  };
  const id = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  function lookup(table, key) {
    return {name: table[id(key)] || '', exists: !!table[id(key)]};
  }
  const dex = {
    species: {get(key) { const data = names[id(key)]; return {name: data?.[0], types: data?.[1], exists: !!data}; }},
    moves: {get(key) { return lookup({icespinner: 'Ice Spinner', roost: 'Roost', earthquake: 'Earthquake'}, key); }},
    items: {get(key) { return lookup({heavydutyboots: 'Heavy-Duty Boots', airballoon: 'Air Balloon', abilityshield: 'Ability Shield'}, key); }},
    abilities: {get(key) { return lookup({multiscale: 'Multiscale', levitate: 'Levitate', neutralizinggas: 'Neutralizing Gas', klutz: 'Klutz'}, key); }},
  };
  const sides = [0, 1].map(n => ({n, sideid: 'p' + (n + 1), pokemon: [], active: [], sideConditions: {}, faintCounter: 0}));
  const mine = sides[player], foe = sides[1 - player];
  const own = {ident: mine.sideid + ': Kite', name: 'Kite', speciesForme: 'Dragonite', details: 'Dragonite, M',
    hp: 310, maxhp: 323, gender: 'M', level: 100, active: true, stats: {atk: 403, def: 226, spa: 212, spd: 236, spe: 259},
    moves: ['icespinner', 'roost'], item: 'heavydutyboots', ability: 'multiscale', baseAbility: 'multiscale', teraType: 'Normal'};
  function publicPokemon(side, speciesForme, name) {
    return {side, speciesForme, name, ident: side.sideid + ': ' + name, details: speciesForme,
      hp: 100, maxhp: 100, level: 100, boosts: {}, volatiles: {}, moveTrack: [], ability: '', item: '',
      getSpeciesForme(server) {return this.volatiles.formechange?.[1] || server?.speciesForme || this.speciesForme;},
      getTypeList(server, preTera) {
        return this.terastallized && !preTera && this.terastallized !== 'Stellar' ? [this.terastallized] :
          this.volatiles.typechange?.[1].split('/') || dex.species.get(this.getSpeciesForme(server)).types;
      },
      effectiveAbility(server) {return this.volatiles.gastroacid ? '' : (server?.ability || this.ability);},
      isGrounded(server) {return !this.getTypeList(server).includes('Flying') && this.ability !== 'Levitate';},
    };
  }
  mine.active = [publicPokemon(mine, 'Dragonite', 'Kite')];
  mine.active[0].details = own.details;
  mine.pokemon = [...mine.active];
  foe.active = [publicPokemon(foe, 'Garchomp', 'Garchomp')];
  foe.pokemon = [...foe.active];
  const battle = {id: 'battle-gen9ou-123', gen: 9, gameType: 'singles', tier: '[Gen 9] OU', format: {id: 'gen9ou'},
    nearSide: mine, mySide: mine, farSide: foe, sides, viewpointSwitched: !!player, myPokemon: [own], dex,
    atQueueEnd: true, pseudoWeather: [], weather: '', turn: 7};
  const room = {id: battle.id, side: mine.sideid, battle,
    request: {requestType: 'move', side: {id: mine.sideid, pokemon: battle.myPokemon},
      active: [{canTerastallize: 'Normal', moves: [{id: 'icespinner', move: 'Ice Spinner'}, {id: 'roost', move: 'Roost'}]}]},
    el: {querySelector: () => ({checked: false})}};
  return {room, own, mine, foe, battle, publicPokemon};
}

test('player two move uses exact request stats, public opposing facts and correct screen sides', () => {
  const {room, own, mine, foe, battle} = fixture(1);
  mine.active[0].boosts.atk = 2;
  foe.active[0].item = '(exists)';
  foe.active[0].hp = 72;
  foe.sideConditions.reflect = ['Reflect', 1, 5, 3];
  mine.sideConditions.tailwind = ['Tailwind', 1, 4, 2];
  battle.weather = 'raindance';
  battle.pseudoWeather = [['Electric Terrain', 2, 3]];
  const result = snapshotFor(room, 'move|Ice Spinner|0');
  assert.equal(result.move, 'Ice Spinner');
  assert.deepEqual(result.attacker.stats, own.stats);
  assert.equal(result.attacker.hp, 310);
  assert.equal(result.attacker.ability, 'Multiscale');
  assert.equal(result.attacker.boosts.atk, 2);
  assert.equal(result.attacker.item, 'Heavy-Duty Boots');
  assert.equal(result.defender.item, '');
  assert.equal(result.defender.ability, '');
  assert.equal(result.defender.hpExact, false);
  assert.equal(result.defender.hp, 72);
  assert.equal(result.field.weather, 'Rain');
  assert.equal(result.field.terrain, 'Electric');
  assert.equal(result.field.defenderSide.isReflect, true);
  assert.equal(result.field.attackerSide.isTailwind, true);
  assert.equal(result.pendingTera, null);
  room.el.querySelector = () => ({checked: true});
  assert.equal(snapshotFor(room, 'move|Ice Spinner|0').pendingTera, 'Normal');
  assert.equal(snapshotFor(room, 'activepokemon|0|0').pokemon.teraType, '');
});

test('active hitboxes are viewpoint-relative, team icons use the absolute side', () => {
  const {room, foe} = fixture(1);
  assert.equal(snapshotFor(room, 'activepokemon|1|0').pokemon.species, 'Garchomp');
  assert.equal(snapshotFor(room, 'pokemon|0|0').pokemon.species, 'Garchomp');
  assert.equal(snapshotFor(room, 'pokemon|1|0').pokemon.stats.atk, 403);
  foe.active[0].terastallized = 'Steel';
  assert.deepEqual(snapshotFor(room, 'pokemon|0|0').pokemon.types, ['Steel']);
  assert.deepEqual(snapshotFor(room, 'pokemon|0|0').pokemon.baseTypes, ['Dragon', 'Ground']);
  foe.active[0].speciesForme = 'Zoroark';
  foe.active[0].terastallized = '';
  assert.deepEqual(snapshotFor(room, 'activepokemon|1|0').pokemon.types, ['Dark']);
});

test('bench mapping uses identity rather than party order and excludes temporary effects', () => {
  const {room, own, mine, battle, publicPokemon} = fixture();
  const bench = {...own, active: false, name: 'Bell', ident: 'p1: Bell', details: 'Bronzong', speciesForme: 'Bronzong',
    ability: 'levitate', item: '', terastallized: 'Dark'};
  const publicBench = publicPokemon(mine, 'Bronzong', 'Bell');
  publicBench.volatiles.typechange = ['typechange', 'Fire'];
  mine.pokemon.unshift(publicBench);
  battle.myPokemon.push(bench);
  assert.deepEqual(snapshotFor(room, 'switchpokemon|1').pokemon.types, ['Dark']);
  const icon = snapshotFor(room, 'pokemon|0|0').pokemon;
  assert.equal(icon.ability, 'Levitate');
  assert.equal(icon.active, false);
  assert.deepEqual(icon.volatiles, []);
});

test('unknown targets, ambiguous team icons and unsupported contexts produce no snapshot', () => {
  const {room, foe, battle} = fixture();
  assert.equal(snapshotFor(room, 'move|Earthquake|0'), null);
  assert.equal(snapshotFor(room, 'pokemon|1|0|illusion'), null);
  assert.equal(snapshotFor(room, 'switchpokemon|-1'), null);
  assert.equal(snapshotFor(room, 'activepokemon|1|1'), null);
  assert.equal(snapshotFor(room, 'field'), null);
  foe.pokemon.push({...foe.active[0], ident:'', speciesForme:'Ogerpon-*'});
  assert.equal(snapshotFor(room, 'pokemon|1|1'), null);
  for (const changes of [{hardcoreMode:true}, {gameType:'doubles'}, {gen:8}, {isReplay:true}, {ended:true}]) {
    assert.equal(snapshotFor({...room,battle:{...battle,...changes}}, 'activepokemon|0|0'), null);
  }
  assert.equal(snapshotFor({...room,id:'battle-gen9championsou-123'},'activepokemon|0|0'),null);
  assert.equal(snapshotFor({...room,side:''}, 'move|Ice Spinner|0'),null);
  assert.equal(snapshotFor({...room,battle:{...battle,atQueueEnd:false}},'move|Ice Spinner|0'),null);
});

test('synchronous JSON bridge returns a room-local snapshot, with no actions on the room', () => {
  const {room} = fixture();
  const surface = new EventTarget();
  let response;
  surface.addEventListener('showdown-helper:response', event => {response = JSON.parse(event.detail);});
  installBridge(surface, () => ({[room.id]:room}));
  const request = roomId => surface.dispatchEvent(new CustomEvent('showdown-helper:request',
    {detail: JSON.stringify({id:43, roomId, descriptor:'activepokemon|1|0'})}));
  request(room.id);
  assert.equal(response.id,43);
  assert.equal(response.snapshot.pokemon.species,'Garchomp');
  request('battle-gen9ou-99');
  assert.deepEqual(response,{id:43,snapshot:null});
});

test('the globally locked tooltip must agree with both the descriptor and source room', () => {
  const {room} = fixture();
  class Tooltips { static parentElem = null; }
  room.tooltips = new Tooltips();
  const surface = new EventTarget();
  let result;
  installBridge(surface, () => ({[room.id]:room}));
  surface.addEventListener('showdown-helper:response', e => {result = JSON.parse(e.detail).snapshot;});
  const request = () => surface.dispatchEvent(new CustomEvent('showdown-helper:request', {detail:
    JSON.stringify({id: 1, roomId: room.id, descriptor:'activepokemon|1|0'})}));
  request();
  assert.equal(result, null);
  Tooltips.parentElem = {dataset:{tooltip:'activepokemon|1|0'},closest:()=>({id:'room-battle-gen9ou-456'})};
  request();
  assert.equal(result, null);
  Tooltips.parentElem.closest = () => room.el;
  request();
  assert.equal(result.pokemon.species, 'Garchomp');
  Tooltips.parentElem.dataset.tooltip = 'activepokemon|0|0';
  request();
  assert.equal(result, null);
});

test('Stellar marks spent types from confirmed hits and preserves uncertainty for misses and ability changes', () => {
  const {battle} = fixture();
  const moves = {'Ice Spinner':['icespinner','Ice',80], Earthquake:['earthquake','Ground',100]};
  battle.dex.moves.get = (name) => {
    const [id,type,basePower] = moves[name];
    return {id,type,basePower,exists:true,name,category:'Physical'};
  };
  const attacker = {species:'Dragonite',ability:'Multiscale',teraType:'Stellar'};
  const used = (move, steps, pending) => {
    battle.stepQueue = steps; battle.currentStep = steps.length;
    return stellarFirstUse(battle,attacker,move,pending);
  };
  const tera = '|-terastallize|p1a: Kite|Stellar', ice = '|move|p1a: Kite|Ice Spinner|p2a: Garchomp';
  const hit = '|-damage|p2a: Garchomp|40/100';
  assert.equal(used('Ice Spinner', [], 'Stellar'), true);
  assert.equal(used('Ice Spinner', []), undefined);
  assert.equal(used('Ice Spinner', [tera]), true);
  assert.equal(used('Ice Spinner', [tera, ice, hit]), false);
  assert.equal(used('Earthquake', [tera, ice, hit]), true);
  assert.equal(used('Ice Spinner', [tera, ice, '|-miss|p1a: Kite|p2a: Garchomp']), undefined);
  assert.equal(used('Ice Spinner', [tera, ice, hit, '|-ability|p1a: Kite|Normalize']), undefined);
  assert.equal(used('Ice Spinner', [tera,'|switch|p1a: Other|Dragonite, M|323/323',ice,hit]), true);
});

test('original set evidence and split-stat uncertainty reflect only the processed battle history', () => {
  const {room, battle, foe} = fixture();
  foe.active[0].item = 'Air Balloon';
  battle.stepQueue = ['|start','|-activate|p1a: Kite|move: Guard Split|[of] p2a: Garchomp',
    '|-item|p2a: Garchomp|Air Balloon|[from] move: Trick','|switch|p2a: New|Garchomp|100/100'];
  battle.currentStep = 1;
  const read = () => snapshotFor(room,'move|Ice Spinner|0');
  assert.equal(read().defender.originalItem, 'Air Balloon');
  assert.equal(read().attacker.originalAbility, 'Multiscale');
  assert.equal(read().attacker.statsUncertain, false);
  battle.currentStep = 3;
  assert.equal(read().defender.originalItem, undefined);
  assert.deepEqual(read().defender.alteredStats, ['def','spd']);
  battle.currentStep = 4;
  assert.equal(read().defender.statsUncertain, false);
  assert.equal(read().attacker.statsUncertain, true);
  battle.currentStep = 1;
  assert.equal(read().attacker.statsUncertain, false);
});

test('confirmed Ability Shield and Gas survive Neutralizing Gas while Magic Room and Gastro Acid disable protection', () => {
  const {room, battle, own, mine, foe} = fixture();
  own.item = 'abilityshield';
  own.ability = 'levitate';
  battle.ngasActive = () => true;
  foe.active[0].ability = 'Neutralizing Gas';
  // Reproduce the deployed client's blanket Gas suppression.
  mine.active[0].effectiveAbility = foe.active[0].effectiveAbility = () => '';
  mine.active[0].isGrounded = () => true;
  const read = () => snapshotFor(room, 'move|Ice Spinner|0');
  assert.equal(read().attacker.ability, 'Levitate');
  assert.equal(read().attacker.grounded, false);
  assert.equal(read().defender.ability, 'Neutralizing Gas');
  mine.active[0].volatiles.gastroacid = ['gastroacid'];
  assert.equal(read().attacker.ability, '');
  delete mine.active[0].volatiles.gastroacid;
  own.ability = 'klutz';
  assert.equal(read().attacker.item, 'Ability Shield');
  battle.pseudoWeather = [['Magic Room', 0, 0]];
  assert.equal(read().attacker.ability, '');
  assert.equal(read().attacker.item, '');
});

test('damage snapshots retain the native move critical-hit stage', () => {
  const {room, battle} = fixture();
  battle.dex.moves.get = name => ({name, exists:true, critRatio:2});
  assert.equal(snapshotFor(room, 'move|Ice Spinner|0').moveCritRatio, 2);
});
