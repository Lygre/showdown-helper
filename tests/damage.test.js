import assert from 'node:assert/strict';
import test from 'node:test';
import {calculate, Field, Move, Pokemon} from '@smogon/calc';
import {damagePreview} from '../src/damage.js';
import {hitCounts, possibleHP, gen} from '../src/damage-model.js';
import {randomSpreads} from '../src/damage-random.js';

function battle(move = 'Ice Spinner', changes = {}) {
  return {kind: 'move', move,
    attacker: {species: 'Dragonite', name: 'Dragonite', level: 100, hp: 323, maxhp: 323, hpExact: true,
      stats: {atk: 403, def: 226, spa: 212, spd: 236, spe: 196}, ability: 'Multiscale', item: '', ...changes.attacker},
    defender: {species: 'Garchomp', name: 'Garchomp', level: 100, hp: 100, maxhp: 100, ...changes.defender},
    field: changes.field || {}, format: changes.format || 'gen9ou', pendingTera: changes.pendingTera,
    stellarFirstUse: changes.stellarFirstUse};
}

test('matches both advertised Ice Spinner ranges and preserves unusual raw Attack through calculator cloning', () => {
  assert.deepEqual(damagePreview(battle()).rows, [
    {label: 'Uninvested', value: '114.3–135.6%'}, {label: 'Physically defensive', value: '69.5–82.9%'},
  ]);
  const low = battle();
  low.attacker.stats.atk = 168;
  assert.notEqual(damagePreview(low).rows[0].value, '114.3–135.6%');
});

test('weather, screens, burns and revealed items match the official calculator with the same inputs', () => {
  const state = battle('Fire Punch', {attacker: {item: 'Life Orb', status: 'brn', boosts: {atk: 1}},
    defender: {item: 'Rocky Helmet'}, field: {weather: 'Sun', defenderSide: {isReflect: true}}});
  const expected = calculate(9, new Pokemon(9, 'Dragonite', {evs: {atk: 252}, nature: 'Adamant',
    boosts: {atk: 1}, status: 'brn', item: 'Life Orb'}), new Pokemon(9, 'Garchomp', {item: 'Rocky Helmet'}),
    new Move(9, 'Fire Punch'), new Field(state.field)).range();
  assert.equal(damagePreview(state).rows[0].value, expected.map(x => +(x / 357 * 100).toFixed(1)).join('–') + '%');
});

test('unknown abilities remain unknown through cloning, while revealed Levitate blocks Earthquake', () => {
  const hidden = battle('Earthquake', {defender: {species: 'Bronzong'}});
  assert.doesNotMatch(damagePreview(hidden).rows[0].value, /^0%/);
  hidden.defender.ability = 'Levitate';
  assert.equal(damagePreview(hidden).rows[0].value, '0% · Levitate');
  hidden.field.isGravity = true;
  assert.doesNotMatch(damagePreview(hidden).rows[0].value, /^0%/);
});

test('special attacks use special bulk, while Psyshock uses physical bulk', () => {
  assert.equal(damagePreview(battle('Psychic')).rows[1].label, 'Specially defensive');
  assert.equal(damagePreview(battle('Psyshock')).rows[1].label, 'Physically defensive');
  assert.equal(damagePreview(battle('Tera Blast', {pendingTera: 'Ice'})).rows[1].label, 'Physically defensive');
});

test('pending Tera type and committed defender Tera both affect a preview', () => {
  const preview = damagePreview(battle('Ice Spinner', {pendingTera: 'Ice'}));
  assert.notEqual(preview.rows[0].value, '114.3–135.6%');
  assert.match(preview.note, /Tera Ice/);
  assert.deepEqual(damagePreview(battle('Ice Spinner', {defender: {teraType: 'Steel'}})).rows.map(r => r.value),
    ['14.3–16.8%', '8.6–10.2%']);
});

test('Stellar handles unspent, spent and unknown histories', () => {
  const first = damagePreview(battle('Ice Spinner', {pendingTera: 'Stellar'}));
  const spent = damagePreview(battle('Ice Spinner', {attacker: {teraType: 'Stellar'}, stellarFirstUse: false}));
  const unsure = damagePreview(battle('Ice Spinner', {attacker: {teraType: 'Stellar'}}));
  assert.notEqual(first.rows[0].value, spent.rows[0].value);
  assert.match(unsure.note, /spent Stellar/);
  assert.equal(unsure.rows[0].value.split('–')[0], spent.rows[0].value.split('–')[0]);
  assert.equal(unsure.rows[0].value.split('–')[1], first.rows[0].value.split('–')[1]);
});

test('variable-hit envelopes honor Loaded Dice, Skill Link, and attacks with repeated accuracy checks', () => {
  const ordinary = damagePreview(battle('Icicle Spear'));
  const linked = damagePreview(battle('Icicle Spear', {attacker: {ability: 'Skill Link'}}));
  const dice = damagePreview(battle('Icicle Spear', {attacker: {item: 'Loaded Dice'}}));
  assert.match(ordinary.note, /2–5 hits/);
  assert.match(dice.note, /4–5 hits/);
  assert.match(linked.note, /5 hits/);
  assert.notEqual(ordinary.rows[0].value, linked.rows[0].value);
  assert.deepEqual(hitCounts(gen.moves.get('populationbomb'), {}), [1, 10]);
  assert.deepEqual(hitCounts(gen.moves.get('tripleaxel'), {item: 'Loaded Dice'}), [3]);
  assert.match(damagePreview(battle('Surging Strikes')).note, /forced critical hit/);
  assert.doesNotMatch(damagePreview(battle('Surging Strikes', {defender: {ability: 'Shell Armor'}})).note, /forced critical hit/);
});

test('fixed and reactive moves have distinct results, and status gets no section', () => {
  assert.match(damagePreview(battle('Seismic Toss')).note, /Fixed damage/);
  assert.equal(damagePreview(battle('Seismic Toss')).rows[0].value, '28%');
  assert.equal(damagePreview(battle('Seismic Toss', {defender: {teraType: 'Ghost'}})).rows[0].value, '0% · No damage');
  assert.deepEqual(damagePreview(battle('Counter')).rows, []);
  assert.match(damagePreview(battle('Counter')).note, /twice the physical/);
  assert.equal(damagePreview(battle('Swords Dance')), null);
});

test('rounded opposing HP includes only compatible integers, including the special 99% case', () => {
  assert.deepEqual(possibleHP({hp:99,maxhp:100}, 357), [350,356]);
  assert.deepEqual(possibleHP({hp:100,maxhp:100}, 357), [357]);
  const partial = damagePreview(battle('Super Fang', {defender: {hp: 50}}));
  assert.equal(partial.rows[0].value,'24.4–24.9%');
  assert.match(partial.note, /rounded HP/);
  assert.equal(damagePreview(battle('Ruination')).rows[0].value,'49.9%');
});

test('live entry boosts are used exactly once', () => {
  const download = battle('Flamethrower', {attacker: {ability: 'Download', boosts: {spa: 1}}});
  const alreadyBoosted = battle('Flamethrower', {attacker: {ability: '', boosts: {spa: 1}}});
  assert.deepEqual(damagePreview(download).rows, damagePreview(alreadyBoosted).rows);
});

test('Random Battle uses pinned set rules, displayed level, and omits incompatible reference builds', () => {
  const state = battle('Ice Spinner', {format:'gen9randombattle', defender:{species:'Abomasnow', level:84}});
  const spreads = randomSpreads(state.defender);
  assert.ok(spreads.length > 0);
  assert.ok(spreads.every(s => s.evs.hp === 77 && s.evs.def === 85));
  assert.equal(damagePreview(state).rows[0].label, 'Random Battle spread');
  assert.equal(damagePreview(state).rows.length, 1);
  state.defender.moves = ['Sketch'];
  assert.match(damagePreview(state).note, /No bundled Random Battle spread/);
});

test('missing or unrecognized subjects never fall back to default calculator stats', () => {
  assert.equal(damagePreview(battle('Dragon Claw', {attacker: {stats: {}}})), null);
  assert.equal(damagePreview(battle('invented move')), null);
  assert.equal(damagePreview(battle('Dragon Claw', {defender: {species: 'made up'}})), null);
});

test('Random Battle reveals narrow the observed spread envelope without inferring held item effects', () => {
  const state = battle('Ice Spinner', {format:'gen9randombattle', defender:{species:'Arboliva', level:82}});
  assert.match(damagePreview(state).note, /spread differences/);
  state.defender.originalItem = 'Leftovers';
  assert.doesNotMatch(damagePreview(state).note, /spread differences/);
  assert.match(damagePreview(state).note, /Unknown item/);
});

test('a known conditional critical stage, disguised state and copied stats use the live context', () => {
  const state = battle('Ice Spinner', {attacker:{item:'Scope Lens', volatiles:['focusenergy']}});
  assert.match(damagePreview(state).note, /forced critical/);
  state.attacker.statsUncertain = true;
  assert.match(damagePreview(state).note, /stats cannot be determined/);
  assert.match(damagePreview(battle('Ice Spinner', {defender:{species:'Mimikyu', ability:'Disguise'}})).note, /absorbs/);
});

test('known Ability Shield preserves ability immunities against Mold Breaker; ordinary type immunity also survives', () => {
  const state = battle('Earthquake', {attacker:{ability:'Mold Breaker'}, defender:{species:'Bronzong', ability:'Levitate'}});
  assert.doesNotMatch(damagePreview(state).rows[0].value, /^0%/);
  state.defender.item = 'Ability Shield';
  assert.match(damagePreview(state).rows[0].value, /^0% · Levitate/);
  state.defender = {...state.defender, species:'Corviknight', ability:'', item:''};
  assert.match(damagePreview(state).rows[0].value, /^0%/);
  const guarded = battle('Ice Spinner', {attacker:{ability:'Mold Breaker'},
    defender:{species:'Mimikyu', ability:'Disguise', item:'Ability Shield'}});
  assert.match(damagePreview(guarded).note, /Disguise absorbs/);
});

test('all three half-HP moves retain one damage at one HP and respect type immunities', () => {
  for (const move of ['Super Fang','Ruination',"Nature's Madness"]) {
    const state = battle(move, {defender:{hp:1,maxhp:357,hpExact:true}});
    assert.equal(damagePreview(state).rows[0].value, '0.3%',move);
  }
  assert.match(damagePreview(battle('Super Fang', {defender:{teraType:'Ghost'}})).rows[0].value, /^0%/);
});
