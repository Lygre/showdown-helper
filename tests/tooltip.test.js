import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {installTooltipUI} from '../src/tooltip.js';

function setup() {
  const dom = new JSDOM(`<div id="room-battle-gen9ou-1"><button class="has-tooltip" data-tooltip="move|Surf|0" aria-describedby="native">Surf</button><div class="has-tooltip" data-tooltip="activepokemon|1|0"></div></div>
    <div id="room-battle-gen9ou-2"><button class="has-tooltip" data-tooltip="move|Ice Beam|0">Ice Beam</button></div>
    <div id="tooltipwrapper" role="tooltip"><div class="tooltipinner"><div class="tooltip tooltip-move">Native info</div></div></div>`);
  const {window} = dom;
  const doc = window.document;
  const buttons = [...doc.querySelectorAll('button')];
  const wrapper = doc.querySelector('#tooltipwrapper');
  const requests = [];
  const state = {value:'45–52%', valid:true};
  const stop = installTooltipUI(window, (room, descriptor) => {
    requests.push([room,descriptor]);
    return state.valid ? {value:state.value} : null;
  }, data => ({title:'Damage to Garchomp', rows:[{label:'Uninvested',value:data.value}],note:'Test assumption.'}));
  const settle = async () => { await new Promise(resolve => setTimeout(resolve, 5)); };
  const hover = el => el.dispatchEvent(new window.MouseEvent('mouseover', {bubbles:true}));
  return {doc,window,buttons,wrapper,requests,state,stop:()=>{stop();window.close();},settle,hover};
}

test('native focus adds one accessible section, preserves existing text and never submits a move', async () => {
  const f = setup();
  try {
    let clicked = false;
    const button = f.buttons[0];
    button.addEventListener('click', () => {clicked = true;});
    button.focus();
    await f.settle();
    assert.equal(f.requests.at(-1)[0], 'battle-gen9ou-1');
    assert.match(f.wrapper.textContent, /^Native info.*45–52%/);
    assert.equal(f.wrapper.querySelectorAll('.showdown-helper').length, 1);
    assert.match(button.getAttribute('aria-describedby'), /native .*showdown-helper/);
    assert.equal(clicked, false);
    assert.equal(f.doc.querySelector('[data-tooltip^="activepokemon"]').tabIndex, 0);
    f.wrapper.replaceChildren();
    await f.settle();
    assert.equal(button.getAttribute('aria-describedby'), 'native');
  } finally { f.stop(); }
});

test('locked tooltips keep their owner and unlocked navigation follows the new room', async () => {
  const f = setup();
  try {
    f.hover(f.buttons[0]);
    await f.settle();
    f.wrapper.classList.add('tooltip-locked');
    f.hover(f.buttons[1]);
    await f.settle();
    assert.equal(f.requests.at(-1)[0], 'battle-gen9ou-1');
    f.wrapper.classList.remove('tooltip-locked');
    f.state.value = 'new roll';
    f.hover(f.buttons[1]);
    await f.settle();
    assert.deepEqual(f.requests.at(-1), ['battle-gen9ou-2','move|Ice Beam|0']);
    assert.match(f.wrapper.textContent, /new roll/);
    assert.equal(f.buttons[0].getAttribute('aria-describedby'), 'native');
    f.state.valid = false;
    f.buttons[1].dispatchEvent(new f.window.Event('change', {bubbles:true}));
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
  } finally { f.stop(); }
});

test('keyboard navigation skips empty singles slots, ambiguous icons, and other formats', async () => {
  const f = setup();
  try {
    const box = f.doc.createElement('div');
    box.innerHTML = `<div id="room-battle-gen9ou-42">
      <div class="has-tooltip" data-tooltip="activepokemon|0|0"></div>
      <div class="has-tooltip" data-tooltip="activepokemon|0|1"></div>
      <span class="has-tooltip" data-tooltip="pokemon|0|null"></span>
      <span class="has-tooltip" data-tooltip="pokemon|1|3|illusion"></span>
      <span class="has-tooltip" data-tooltip="pokemon|1|2"></span></div>
      <div id="room-battle-gen9doublesou-43"><div class="has-tooltip" data-tooltip="activepokemon|0|0"></div></div>`;
    f.doc.body.append(box);
    await f.settle();
    assert.deepEqual([...box.querySelectorAll('[tabindex]')].map(el => el.dataset.tooltip), ['activepokemon|0|0','pokemon|1|2']);
  } finally { f.stop(); }
});

test('an open tooltip refreshes in place on a battle-state change and clears on disconnect', async () => {
  const f = setup();
  try {
    // The server can update its in-memory request without replacing a button.
    // Drive one interval tick explicitly to keep the regression deterministic.
    let tick;
    f.window.setInterval = callback => { tick = callback; return 42; };
    f.hover(f.buttons[0]);
    await f.settle();
    f.state.value = 'changed after Tera';
    tick();
    await f.settle();
    assert.match(f.wrapper.textContent, /changed after Tera/);
    assert.equal(f.wrapper.querySelectorAll('.showdown-helper').length, 1);
    f.state.valid = false;
    tick();
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
    assert.equal(f.buttons[0].getAttribute('aria-describedby'), 'native');
  } finally { f.stop(); }
});
