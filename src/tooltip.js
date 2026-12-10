import {supportedFormat} from './formats.js';

const triggerSelector = '.has-tooltip[data-tooltip]';
const roomSelector = '[id^="room-battle-"]';
const helpId = 'showdown-helper-description';
const titleId = 'showdown-helper-title';
const layoutProperties = ['--sdh-x', '--sdh-y', '--sdh-width', '--sdh-height'];

// Safari measures Showdown's absolutely positioned card from the visual
// viewport origin, even after a pinch or pan (WebKit bug 257375).
function fitTooltip(window, tip, trigger) {
  const viewport = window.visualViewport;
  const width = viewport?.width ?? window.innerWidth;
  const height = viewport?.height ?? window.innerHeight;
  if (!width || !height) return;
  const css = window.getComputedStyle(tip);
  const inset = edge => 4 + (parseFloat(css.getPropertyValue('--sdh-safe-' + edge)) || 0);
  const left = inset('left');
  const top = inset('top');
  const availableWidth = Math.max(1, width - inset('left') - inset('right'));
  const availableHeight = Math.max(1, height - inset('top') - inset('bottom'));
  const style = tip.style;
  style.setProperty('--sdh-width', availableWidth + 'px');
  style.setProperty('--sdh-height', availableHeight + 'px');
  style.removeProperty('--sdh-x');
  style.removeProperty('--sdh-y');
  const rect = tip.getBoundingClientRect();
  if (!rect.height) return;

  const anchor = (trigger.hasAttribute('data-ownheight') ? trigger : trigger.parentElement) || trigger;
  const bounds = anchor.getBoundingClientRect();
  const above = bounds.top - rect.height - 4;
  const below = bounds.bottom + 4;
  const maxY = top + availableHeight - rect.height;
  const preferred = above >= top ? above : below <= maxY ? below : rect.top;
  const y = Math.max(top, Math.min(preferred, maxY));
  const x = Math.max(left, Math.min(rect.left, left + availableWidth - rect.width));
  style.setProperty('--sdh-x', (x - rect.left) + 'px');
  style.setProperty('--sdh-y', (y - rect.top) + 'px');
}

// Keep the section, heading and reading position stable across new snapshots.
// Text updates do not announce a live region or take focus away from the user.
function setText(element, text) {
  if (element.textContent === text) return;
  if (element.firstChild) element.firstChild.data = text;
  else element.textContent = text;
}

function renderDetails(doc, details, preview) {
  const heading = details.querySelector('h3');
  setText(heading, preview.title);
  const rows = details.querySelector('dl');
  for (const [i, {label, value}] of preview.rows.entries()) {
    const term = rows.children[i * 2] || rows.appendChild(doc.createElement('dt'));
    const definition = rows.children[i * 2 + 1] || rows.appendChild(doc.createElement('dd'));
    setText(term, label);
    setText(definition, value);
  }
  while (rows.children.length > preview.rows.length * 2) rows.lastElementChild.remove();
  setText(details.querySelector('small'), preview.note || '');
}

function makeSection(doc, touch, trigger) {
  const section = doc.createElement('section');
  section.className = 'showdown-helper';
  const details = doc.createElement('div');
  details.id = helpId;
  const heading = doc.createElement('h3');
  heading.id = titleId;
  if (touch) heading.tabIndex = -1;
  details.append(heading, doc.createElement('dl'), doc.createElement('small'));
  section.append(details);
  if (touch) {
    const dismiss = doc.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'showdown-helper-dismiss';
    dismiss.textContent = 'Dismiss';
    dismiss.setAttribute('aria-label', 'Dismiss battle details');
    // The click bubbles to Showdown's own dismiss handler on #tooltipwrapper.
    // While the native lock still holds, restoring keyboard focus cannot open a
    // new tooltip. The button is outside the room and never activates a choice.
    dismiss.addEventListener('click', () => {
      if (trigger.isConnected) trigger.focus({preventScroll:true});
    });
    section.append(dismiss);
  }
  return section;
}

function describe(trigger, on) {
  const ids = new Set((trigger.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
  if (on) ids.add(helpId);
  else ids.delete(helpId);
  if (ids.size) trigger.setAttribute('aria-describedby', [...ids].join(' '));
  else trigger.removeAttribute('aria-describedby');
}

// Battlefield hitboxes and party icons are often plain divs/spans. Let
// keyboard users reach Showdown's own delegated focus handler on those targets.
function prepareTargets(node) {
  if (node.nodeType !== 1) return;
  const selector = '.has-tooltip:is(div,span):is([data-tooltip^="activepokemon|"],[data-tooltip^="pokemon|"]):not([tabindex])';
  const candidates = [...node.querySelectorAll(selector)];
  if (node.matches(selector)) candidates.push(node);
  for (const element of candidates) {
    const room = element.closest(roomSelector);
    // The client creates hitboxes for three active slots per side even in
    // singles. Empty slots and unidentified party icons are not focus targets.
    if (!room || !supportedFormat(room.id.slice(5)) ||
        !/^(activepokemon\|[01]\|0|pokemon\|[01]\|[0-5])$/.test(element.dataset.tooltip)) continue;
    element.tabIndex = 0;
    if (!element.hasAttribute('aria-label')) {
      element.setAttribute('aria-label', element.dataset.tooltip.startsWith('activepokemon|0') ?
        'Your active Pokémon' : element.dataset.tooltip.startsWith('activepokemon|1') ? 'Opposing active Pokémon' : 'Team Pokémon');
    }
  }
}

export function installTooltipUI(window, lookup, previewFor) {
  const doc = window.document;
  let trigger, owner, card, section, signature, timer, dialog, priorTouchCard;
  let watchedWrapper, watchedRoom, touchOrigin, touch = false, queued = false, stopped = false;
  const attributes = new window.MutationObserver(schedule);
  function watch(wrapper, room) {
    if (wrapper === watchedWrapper && room === watchedRoom) return;
    attributes.disconnect();
    watchedWrapper = wrapper;
    watchedRoom = room;
    if (wrapper) attributes.observe(wrapper, {attributes:true, attributeFilter:['class']});
    if (room) attributes.observe(room, {attributes:true, attributeFilter:['class', 'style', 'hidden', 'aria-hidden']});
  }
  function clearSection() {
    if (owner) describe(owner, false);
    section?.remove();
    if (card) {
      delete card.dataset.showdownHelper;
      for (const property of layoutProperties) card.style.removeProperty(property);
    }
    if (dialog) {
      // The locked, dismissible card is a nonmodal dialog. Restore the original
      // semantics before Showdown reuses its singleton wrapper for a hover.
      for (const [name, value] of dialog.original) {
        if (value === null) dialog.wrapper.removeAttribute(name);
        else dialog.wrapper.setAttribute(name, value);
      }
      dialog = null;
    }
    owner = card = section = signature = null;
    window.clearInterval(timer);
    timer = null;
  }
  function refresh() {
    if (stopped) return;
    const room = trigger?.closest(roomSelector);
    if (!room?.isConnected) {
      trigger = priorTouchCard = null;
      watch(null, null);
      clearSection();
      return;
    }
    const wrapper = doc.getElementById('tooltipwrapper');
    const tip = wrapper?.querySelector('.tooltip');
    const locked = wrapper?.classList.contains('tooltip-locked');
    const descriptor = trigger?.dataset.tooltip || '';
    const type = descriptor.split('|', 1)[0];
    watch(wrapper, room);
    if (doc.hidden || room.hidden || room.style.display === 'none' ||
        room.getAttribute('aria-hidden') === 'true' || room.matches('.small-layout.showing-chat') ||
        !supportedFormat(room.id.slice(5)) || !tip || (touch && (!locked || tip === priorTouchCard)) ||
        !['activepokemon','pokemon','switchpokemon','move'].includes(type) || !tip.classList.contains('tooltip-' + type)) {
      clearSection();
      return;
    }
    try {
      const snapshot = lookup(room.id.slice(5), descriptor);
      if (!snapshot) { clearSection(); return; }
      const key = JSON.stringify(snapshot);
      const same = card === tip && owner === trigger && section?.parentNode === card &&
        (card.dataset.showdownHelper === 'touch') === touch;
      if (same && signature === key) return;
      const preview = previewFor(snapshot);
      if (!preview) { clearSection(); return; }
      if (!same) {
        clearSection();
        card = tip;
        owner = trigger;
        section = makeSection(doc, touch, owner);
        card.dataset.showdownHelper = touch ? 'touch' : 'standard';
        if (touch) {
          card.prepend(section);
          dialog = {wrapper, original:['role', 'aria-labelledby'].map(name => [name, wrapper.getAttribute(name)])};
          wrapper.setAttribute('role', 'dialog');
          wrapper.setAttribute('aria-labelledby', titleId);
        } else {
          card.append(section);
        }
        describe(owner, true);
      }
      signature = key;
      const scrollTop = card.scrollTop;
      renderDetails(doc, section.firstElementChild, preview);
      fitTooltip(window, card, owner);
      card.scrollTop = scrollTop;
      // The shared wrapper is at the end of the page. Move reading focus to
      // its result when a touch lock first opens, before the player swipes on.
      if (touch && !same) section.querySelector('h3').focus({preventScroll:true});
      // Some new field/request values arrive without a DOM mutation. Poll
      // only while this eligible card is open and its document is visible.
      if (!timer) timer = window.setInterval(schedule, 250);
    } catch {
      clearSection();
    }
  }
  function schedule() {
    if (queued || stopped) return;
    queued = true;
    window.queueMicrotask(() => { queued = false; refresh(); });
  }
  function onInput(event) {
    // Safari may synthesize hover or focus during a touch. A real trackpad
    // pointer or keyboard navigation can take over on the very same iPad.
    touchOrigin = event.pointerType === 'touch' ? event.target.closest?.(triggerSelector) : null;
  }
  function onTrigger(event) {
    const next = event.target.closest?.(triggerSelector);
    const press = event.type === 'pointerdown' || event.type === 'touchstart';
    if (press) {
      touchOrigin = event.type === 'touchstart' || event.pointerType === 'touch' ? next : null;
    } else {
      if (doc.getElementById('tooltipwrapper')?.classList.contains('tooltip-locked')) return;
      // A tap can synthesize focus on its own button. Assistive navigation
      // can move focus elsewhere without first emitting a pointer or key.
      if (touchOrigin && (event.type !== 'focusin' || next === touchOrigin)) return;
      touchOrigin = null;
    }
    if (!next) return;
    trigger = next;
    touch = press && touchOrigin === next;
    // Touch pointerdown can arrive before Showdown handles touchstart. An old
    // lock still on screen at this instant belongs to the preceding contact.
    priorTouchCard = touch ? doc.querySelector('#tooltipwrapper.tooltip-locked .tooltip') : null;
    schedule(); // Showdown creates and owns the tooltip during native bubbling.
  }
  function endTouch(event) {
    if (!touch || event.target.closest?.(triggerSelector) !== trigger) return;
    if (event.type.endsWith('cancel') || !doc.getElementById('tooltipwrapper')?.classList.contains('tooltip-locked')) {
      trigger = null;
      schedule();
    }
  }
  function resize() {
    if (owner?.isConnected && card?.isConnected) fitTooltip(window, card, owner);
  }
  const observer = new window.MutationObserver(records => {
    if (touchOrigin && !touchOrigin.isConnected) touchOrigin = null;
    let changed = false;
    for (const record of records) {
      if (record.target.closest?.('.showdown-helper')) continue;
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && !node.matches('.showdown-helper')) prepareTargets(node);
      }
      if (trigger && [...record.addedNodes, ...record.removedNodes].some(node =>
        node.nodeType !== 1 || !node.matches('.showdown-helper'))) changed = true;
    }
    if (changed) schedule();
  });
  prepareTargets(doc.body);
  observer.observe(doc.body, {childList:true, subtree:true});
  // These observers never cancel, stop, synthesize or time a site gesture.
  const listeners = [
    [doc, 'pointerover', onInput], [doc, 'keydown', onInput],
    ...['mouseover','focusin','pointerdown','touchstart'].map(type => [doc, type, onTrigger]),
    ...['pointerup','pointercancel','touchend','touchcancel'].map(type => [doc, type, endTouch]),
    [doc, 'change', schedule], [doc, 'visibilitychange', schedule], [window, 'resize', resize],
  ];
  if (window.visualViewport) {
    listeners.push([window.visualViewport, 'resize', resize], [window.visualViewport, 'scroll', resize]);
  }
  for (const [target, type, handler] of listeners) target.addEventListener(type, handler, {capture:true, passive:true});
  return () => {
    stopped = true;
    observer.disconnect();
    attributes.disconnect();
    for (const [target, type, handler] of listeners) target.removeEventListener(type, handler, true);
    clearSection();
  };
}
