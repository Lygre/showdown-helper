import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {installTooltipUI} from '../src/tooltip.js';

function setup(configureWindow = () => {}) {
  const dom = new JSDOM(`<div id="room-battle-gen9ou-1"><button class="has-tooltip" data-tooltip="move|Surf|0" aria-describedby="native">Surf</button><div class="has-tooltip" data-tooltip="activepokemon|1|0"></div></div>
    <div id="room-battle-gen9ou-2"><button class="has-tooltip" data-tooltip="move|Ice Beam|0">Ice Beam</button></div>
    <div id="tooltipwrapper" role="tooltip"><div class="tooltipinner"><div class="tooltip tooltip-move"><p>Native info</p></div></div></div>`, {pretendToBeVisual:true});
  const {window} = dom;
  configureWindow(window);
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
  const touch = (el, type) => el.dispatchEvent(new window.PointerEvent(type, {
    bubbles:true, cancelable:true, pointerId:1, isPrimary:true, pointerType:'touch',
  }));
  return {doc,window,buttons,wrapper,requests,state,stop:()=>{stop();window.close();},settle,hover,touch};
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

test('a touch previews only after Showdown locks and keeps the same native card while the estimate changes', async () => {
  const f = setup();
  try {
    const button = f.buttons[0];
    const tip = f.wrapper.querySelector('.tooltip');
    let choices = 0;
    button.addEventListener('click', () => { choices++; });
    button.addEventListener('touchend', () => {
      if (!f.wrapper.classList.contains('tooltip-locked')) button.click();
    });
    f.touch(button, 'pointerdown');
    // Browsers can focus the pressed button before the long press resolves.
    button.focus();
    await f.settle();
    assert.equal(tip.textContent, 'Native info');
    assert.equal(f.requests.length, 0, 'a short touch must not run a battle calculation');

    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    assert.match(tip.textContent, /^Damage to Garchomp.*45–52%.*Native info$/);
    assert.equal(tip.querySelectorAll('.showdown-helper').length, 1);
    assert.equal(button.getAttribute('aria-describedby'), 'native showdown-helper-description');
    assert.equal(f.wrapper.getAttribute('role'), 'dialog');
    const title = f.doc.getElementById(f.wrapper.getAttribute('aria-labelledby'));
    assert.equal(title?.textContent, 'Damage to Garchomp');
    assert.equal(f.doc.activeElement, title, 'a held card starts reading at the result');
    f.touch(button, 'pointerup');
    assert.equal(button.dispatchEvent(new f.window.TouchEvent('touchend', {bubbles:true, cancelable:true})), true);
    assert.equal(f.wrapper.classList.contains('tooltip-locked'), true);
    const dismiss = tip.querySelector('.showdown-helper-dismiss');
    dismiss.focus();
    tip.scrollTop = 61;
    f.state.value = '50–60%';
    button.dispatchEvent(new f.window.Event('change', {bubbles:true}));
    await f.settle();
    assert.match(tip.textContent, /^Damage to Garchomp.*50–60%.*Native info$/);
    assert.equal(f.wrapper.querySelector('.tooltip'), tip);
    assert.equal(tip.scrollTop, 61);
    assert.equal(f.doc.activeElement, dismiss, 'a refreshed result preserves the reading focus');
    assert.equal(choices, 0);

    f.wrapper.classList.remove('tooltip-locked');
    await f.settle();
    assert.equal(tip.textContent, 'Native info');
    assert.equal(button.getAttribute('aria-describedby'), 'native');
    assert.equal(f.wrapper.getAttribute('role'), 'tooltip');
    assert.equal(f.wrapper.hasAttribute('aria-labelledby'), false);
  } finally { f.stop(); }
});

for (const focusDismiss of [true, false]) {
  test(`activating Dismiss returns focus to the inspected control with DOM focus on ${focusDismiss ? 'Dismiss' : 'the body'}`, async () => {
    const f = setup();
    try {
      const button = f.buttons[0];
      let choices = 0;
      f.wrapper.setAttribute('aria-labelledby', 'native-title');
      button.addEventListener('click', () => { choices++; });
      f.wrapper.addEventListener('click', () => {
        // Showdown owns dismissal for clicks inside its native wrapper.
        f.wrapper.replaceChildren();
        f.wrapper.classList.remove('tooltip-locked');
      });
      f.touch(button, 'pointerdown');
      f.wrapper.classList.add('tooltip-locked');
      await f.settle();
      f.touch(button, 'pointerup');
      const dismiss = f.wrapper.querySelector('button');
      assert.ok(dismiss, 'the held details offer an accessible dismiss action');
      assert.match(dismiss.getAttribute('aria-label') ?? dismiss.textContent, /dismiss/i);
      if (focusDismiss) dismiss.focus();
      else {
        f.doc.activeElement.blur();
        assert.equal(f.doc.activeElement, f.doc.body);
      }
      dismiss.click();
      await f.settle();
      assert.equal(f.doc.activeElement, button);
      assert.equal(choices, 0);
      assert.equal(f.wrapper.childElementCount, 0);
      assert.equal(button.getAttribute('aria-describedby'), 'native');
      assert.equal(f.wrapper.getAttribute('role'), 'tooltip');
      assert.equal(f.wrapper.getAttribute('aria-labelledby'), 'native-title');
    } finally { f.stop(); }
  });
}

test('short taps and cancelled touches leave native move and switch selection in control', async () => {
  const f = setup();
  try {
    // The native client owns the touch-end click. Counting delegated clicks
    // also catches an extension that issues a second click or stops propagation.
    const choices = [];
    f.doc.addEventListener('touchend', event => {
      if (!event.defaultPrevented) event.target.click();
    });
    f.doc.addEventListener('click', event => { choices.push(event.target.dataset.tooltip); });
    const tip = f.wrapper.querySelector('.tooltip');
    const switchButton = f.buttons[1];
    switchButton.dataset.tooltip = 'switchpokemon|2';
    for (const button of f.buttons) {
      tip.className = 'tooltip tooltip-' + button.dataset.tooltip.split('|')[0];
      assert.equal(f.touch(button, 'pointerdown'), true);
      const sendTouch = type => button.dispatchEvent(new f.window.TouchEvent(type, {
        bubbles:true, cancelable:true,
      }));
      assert.equal(sendTouch('touchstart'), true);
      await f.settle();
      assert.equal(tip.textContent, 'Native info');
      assert.equal(f.touch(button, 'pointerup'), true);
      assert.equal(sendTouch('touchend'), true);
    }
    assert.deepEqual(choices, ['move|Surf|0', 'switchpokemon|2']);
    assert.equal(f.requests.length, 0);

    f.touch(switchButton, 'pointerdown');
    f.touch(switchButton, 'pointercancel');
    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    assert.equal(tip.textContent, 'Native info', 'a cancelled gesture cannot acquire a later lock');
    assert.equal(f.requests.length, 0);
  } finally { f.stop(); }
});

test('the same iPad can alternate between held touch, trackpad hover, and keyboard focus', async () => {
  const f = setup();
  try {
    const [first, second] = f.buttons;
    const tip = f.wrapper.querySelector('.tooltip');
    f.touch(first, 'pointerdown');
    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    f.touch(first, 'pointerup');
    f.hover(second);
    await f.settle();
    assert.match(tip.textContent, /^Damage to Garchomp.*Native info$/);
    assert.deepEqual(f.requests.at(-1), ['battle-gen9ou-1','move|Surf|0']);
    f.wrapper.classList.remove('tooltip-locked');
    await f.settle();
    second.dispatchEvent(new f.window.PointerEvent('pointerover', {bubbles:true, pointerType:'mouse'}));
    f.hover(second);
    await f.settle();
    assert.deepEqual(f.requests.at(-1), ['battle-gen9ou-2','move|Ice Beam|0']);
    assert.match(tip.textContent, /^Native info.*45–52%/);
    assert.equal(first.getAttribute('aria-describedby'), 'native');

    second.dispatchEvent(new f.window.KeyboardEvent('keydown', {bubbles:true, key:'Tab'}));
    first.focus();
    await f.settle();
    assert.match(tip.textContent, /^Native info.*45–52%/);
    assert.equal(second.hasAttribute('aria-describedby'), false);
  } finally { f.stop(); }
});

test('a short tap suppresses its compatibility focus while assistive focus can move independently', async () => {
  const f = setup();
  try {
    const [tapped, next] = f.buttons;
    f.touch(tapped, 'pointerdown');
    f.touch(tapped, 'pointerup');
    f.hover(tapped);
    tapped.focus();
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
    assert.equal(f.requests.length, 0);

    // Assistive navigation can move focus without a preceding key or pointer.
    next.focus();
    await f.settle();
    assert.deepEqual(f.requests.at(-1), ['battle-gen9ou-2','move|Ice Beam|0']);
    assert.match(f.wrapper.textContent, /^Native info.*45–52%/);
    assert.equal(tapped.getAttribute('aria-describedby'), 'native');
  } finally { f.stop(); }
});

test('a locked tooltip stays inside the visual viewport after Safari resizes or pans it', async () => {
  const f = setup(window => {
    // jsdom has no layout engine. Supply the viewport and card measurements
    // Safari exposes, then inspect the translation applied to the real card.
    window.visualViewport = Object.assign(new window.EventTarget(), {
      offsetLeft:40, offsetTop:120, width:320, height:400,
    });
  });
  try {
    const tip = f.wrapper.querySelector('.tooltip');
    const button = f.buttons[0];
    // Model resolved env(safe-area-inset-*) values around the device cutout.
    tip.style.setProperty('--sdh-safe-left', '9px');
    tip.style.setProperty('--sdh-safe-top', '12px');
    button.setAttribute('data-ownheight', '');
    const viewport = f.window.visualViewport;
    // Safari measures these absolute-positioned elements from the visible
    // origin. Under a pan the rectangle moves even when page layout is fixed.
    button.getBoundingClientRect = () => new f.window.DOMRect(
      35 - viewport.offsetLeft, 80 - viewport.offsetTop, 60, 30
    );
    tip.getBoundingClientRect = () => {
      const x = Number.parseFloat(tip.style.getPropertyValue('--sdh-x')) || 0;
      const y = Number.parseFloat(tip.style.getPropertyValue('--sdh-y')) || 0;
      return new f.window.DOMRect(x - viewport.offsetLeft, y - viewport.offsetTop, 250, 190);
    };
    function assertVisible() {
      const rect = tip.getBoundingClientRect();
      assert.ok(rect.left >= 9 + 4, 'left edge clears the safe area');
      assert.ok(rect.top >= 12 + 4, 'top edge clears the safe area');
      assert.ok(rect.right <= viewport.width - 4, 'right edge is visible');
      assert.ok(rect.bottom <= viewport.height - 4, 'bottom edge is visible');
    }
    f.touch(button, 'pointerdown');
    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    assertVisible();
    // The layout viewport has not changed. Only visualViewport fires an event.
    Object.assign(viewport, {offsetLeft:110, offsetTop:210, width:280, height:240});
    viewport.dispatchEvent(new f.window.Event('resize'));
    await new Promise(resolve => f.window.requestAnimationFrame(resolve));
    assertVisible();
    Object.assign(viewport, {offsetLeft:180, offsetTop:330});
    viewport.dispatchEvent(new f.window.Event('scroll'));
    await new Promise(resolve => f.window.requestAnimationFrame(resolve));
    assertVisible();
    assert.equal(f.wrapper.querySelectorAll('.showdown-helper').length, 1);
  } finally { f.stop(); }
});

test('hiding a locked battle tab stops lookups and clears its accessible description', async () => {
  const f = setup();
  try {
    const button = f.buttons[0];
    const timers = new Set();
    f.window.setInterval = callback => { timers.add(callback); return callback; };
    f.window.clearInterval = token => timers.delete(token);
    f.touch(button, 'pointerdown');
    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    assert.match(f.wrapper.textContent, /45–52%/);
    Object.defineProperties(f.doc, {hidden:{value:true}, visibilityState:{value:'hidden'}});
    f.doc.dispatchEvent(new f.window.Event('visibilitychange'));
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
    assert.equal(button.getAttribute('aria-describedby'), 'native');
    assert.equal(timers.size, 0);
    const lookups = f.requests.length;
    button.dispatchEvent(new f.window.Event('change', {bubbles:true}));
    await f.settle();
    assert.equal(f.requests.length, lookups);
  } finally { f.stop(); }
});

test('a locked preview follows the visibility and lifetime of its battle room', async () => {
  const f = setup();
  try {
    const button = f.buttons[0];
    const room = button.parentElement;
    f.touch(button, 'pointerdown');
    f.wrapper.classList.add('tooltip-locked');
    await f.settle();
    assert.match(f.wrapper.textContent, /45–52%/);
    // On a narrow screen Showdown can leave the battle mounted behind chat.
    room.classList.add('small-layout', 'showing-chat');
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
    assert.equal(button.getAttribute('aria-describedby'), 'native');
    room.classList.remove('showing-chat');
    await f.settle();
    assert.match(f.wrapper.textContent, /45–52%/);
    room.remove();
    await f.settle();
    assert.equal(f.wrapper.textContent, 'Native info');
    assert.equal(f.buttons[1].hasAttribute('aria-describedby'), false);
  } finally { f.stop(); }
});
