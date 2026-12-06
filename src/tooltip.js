import {supportedFormat} from './formats.js';

const triggerSelector = '.has-tooltip[data-tooltip]';
const roomSelector = '[id^="room-battle-"]';
const helpId = 'showdown-helper-description';

// Showdown places its single shared wrapper at the bottom-left of the popup,
// before we append any rows. Translate the inner card only, leaving the site's
// inline coordinates intact for the next native tooltip.
function fitTooltip(window, tip, trigger) {
  const style = tip.style;
  style.removeProperty('--sdh-x');
  style.removeProperty('--sdh-y');
  const rect = tip.getBoundingClientRect();
  if (!rect.height) return;
  const anchor = (trigger.hasAttribute('data-ownheight') ? trigger : trigger.parentElement) || trigger;
  const bounds = anchor.getBoundingClientRect();
  const margin = 4;
  const above = bounds.top - rect.height - margin;
  const below = bounds.bottom + margin;
  const maxY = window.innerHeight - rect.height - margin;
  const preferred = above >= margin ? above : below <= maxY ? below : rect.top;
  const y = Math.max(margin, Math.min(preferred, maxY));
  const x = Math.max(margin, Math.min(rect.left, window.innerWidth - rect.width - margin));
  style.setProperty('--sdh-x', (x - rect.left) + 'px');
  style.setProperty('--sdh-y', (y - rect.top) + 'px');
}

function makeSection(doc, preview) {
  const section = doc.createElement('section');
  section.className = 'showdown-helper';
  section.id = helpId;
  const heading = doc.createElement('strong');
  heading.textContent = preview.title;
  section.append(heading);
  const rows = doc.createElement('dl');
  for (const {label, value} of preview.rows) {
    const term = doc.createElement('dt');
    const description = doc.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    rows.append(term, description);
  }
  section.append(rows);
  if (preview.note) {
    const note = doc.createElement('small');
    note.textContent = preview.note;
    section.append(note);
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
  let trigger, owner, card, addition, signature, timer, queued = false, stopped = false;

  function clearSection() {
    if (owner) describe(owner, false);
    addition?.remove();
    if (card) {
      delete card.dataset.showdownHelper;
      card.style.removeProperty('--sdh-x');
      card.style.removeProperty('--sdh-y');
    }
    owner = card = addition = signature = null;
  }
  function stopPolling() {
    window.clearInterval(timer);
    timer = null;
  }
  function refresh() {
    if (stopped) return;
    const room = trigger?.closest(roomSelector);
    const tip = doc.querySelector('#tooltipwrapper .tooltip');
    const descriptor = trigger?.dataset.tooltip || '';
    const type = descriptor.split('|', 1)[0];
    if (!room?.isConnected || !supportedFormat(room.id.slice(5)) || room.hidden || room.style.display === 'none' || !tip ||
        !['activepokemon','pokemon','switchpokemon','move'].includes(type) || !tip.classList.contains('tooltip-' + type)) {
      clearSection();
      stopPolling();
      return;
    }
    // Weather, turn, and server request updates can mutate JS objects in place.
    // Poll only while a relevant native popup exists. Hash the snapshot before
    // running the calculator so an idle open tooltip has negligible work.
    if (!timer) timer = window.setInterval(schedule, 250);
    try {
      const snapshot = lookup(room.id.slice(5), descriptor);
      if (!snapshot) { clearSection(); return; }
      const key = JSON.stringify(snapshot);
      if (card === tip && owner === trigger && signature === key && addition?.isConnected) return;
      const preview = previewFor(snapshot);
      clearSection();
      if (!preview) return;
      card = tip;
      owner = trigger;
      signature = key;
      addition = makeSection(doc, preview);
      card.dataset.showdownHelper = '';
      card.append(addition);
      describe(owner, true);
      fitTooltip(window, card, owner);
    } catch {
      // Unknown upstream shapes must leave the underlying battle usable.
      clearSection();
    }
  }
  function schedule() {
    if (queued || stopped) return;
    queued = true;
    window.queueMicrotask(() => { queued = false; refresh(); });
  }
  function onTrigger(event) {
    // A held/locked native tooltip still belongs to the original trigger even
    // as the mouse crosses other moves. A new press can start another tooltip.
    if (event.type !== 'pointerdown' && doc.querySelector('#tooltipwrapper.tooltip-locked')) return;
    const next = event.target.closest?.(triggerSelector);
    if (!next) return;
    trigger = next;
    schedule(); // let native bubbling finish before reading the resulting popup
  }
  function resize() {
    if (owner?.isConnected && card?.isConnected) fitTooltip(window, card, owner);
  }
  const observer = new window.MutationObserver(records => {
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
  const events = ['mouseover','focusin','pointerdown'];
  for (const event of events) doc.addEventListener(event, onTrigger, true);
  doc.addEventListener('change', schedule, true);
  window.addEventListener('resize', resize);
  return () => {
    stopped = true;
    stopPolling();
    observer.disconnect();
    for (const event of events) doc.removeEventListener(event, onTrigger, true);
    doc.removeEventListener('change', schedule, true);
    window.removeEventListener('resize', resize);
    clearSection();
  };
}
