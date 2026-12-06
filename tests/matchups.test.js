import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defensivePreview} from '../src/matchups.js';

const chart = (types, extra = {}, field = {}) => defensivePreview({
  pokemon: {types, active: true, volatiles: [], ...extra}, field,
});
function row(result, label) {
  return result.rows.find(entry => entry.label === label)?.value;
}

test('Garchomp has the four groups in the accepted sprite design', () => {
  const result = chart(['Dragon', 'Ground']);
  assert.deepEqual(result.rows.map(({label}) => label), ['Weak · 4×','Weak · 2×','Resists · ½×','Immune · 0×']);
  assert.equal(row(result, 'Weak · 4×'), 'Ice');
  assert.match(row(result, 'Weak · 2×'), /Dragon/);
  assert.match(row(result, 'Immune · 0×'), /^Electric$/);
  assert.match(result.note, /1×/);
});

test('only confirmed Levitate removes Ground; Gravity restores the underlying matchup', () => {
  assert.match(row(chart(['Electric']), 'Weak · 2×'), /Ground/);
  assert.match(row(chart(['Electric'], {ability:'Levitate'}), 'Immune · 0×'), /Ground.*Levitate/);
  assert.match(row(chart(['Electric'], {ability:'Levitate'}, {isGravity:true}), 'Weak · 2×'), /Ground/);
  assert.match(row(chart(['Flying','Steel'], {grounded:true}), 'Weak · 2×'), /Ground/);
});

test('Stellar keeps its defensive types and every revealed Tera is vulnerable to Stellar', () => {
  const result = chart(['Bug','Steel'], {teraType:'Stellar'});
  assert.equal(row(result, 'Weak · 4×'), 'Fire');
  assert.match(row(result, 'Resists · ¼×'), /Grass/);
  assert.match(result.note, /Stellar.*2×/);
  assert.match(chart(['Steel'], {teraType:'Steel'}).note, /Stellar.*2×/);
});

test('persistent bench typing ignores temporary battlefield effects', () => {
  assert.match(row(chart(['Flying'], {active:false}, {isGravity:true}), 'Immune · 0×'), /Ground/);
  assert.match(row(chart(['Water'], {active:false, ability:'Water Absorb'}), 'Immune · 0×'), /Water.*Water Absorb/);
  assert.equal(chart(['MissingType']), null);
});

test('Iron Ball makes Ground neutral against a Flying dual type until Gravity takes precedence', () => {
  const holder = {item:'Iron Ball', grounded:true};
  assert.match(row(chart(['Steel','Flying'], holder), 'Neutral · 1×'), /Ground \(Iron Ball\)/);
  assert.match(row(chart(['Steel','Flying'], holder, {isGravity:true}), 'Weak · 2×'), /Ground/);
});
