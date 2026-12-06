import {damagePreview} from './damage.js';
import {defensivePreview} from './matchups.js';
import {installTooltipUI} from './tooltip.js';

let requestNumber = 0;
function readSnapshot(roomId, descriptor) {
  const id = ++requestNumber;
  let snapshot = null;
  function receive(event) {
    if (typeof event.detail !== 'string') return;
    const reply = JSON.parse(event.detail);
    if (reply.id === id) snapshot = reply.snapshot;
  }
  // Safari isolates the extension's JS globals. A synchronous exchange of plain
  // JSON also prevents late answers from one hover appearing on the next one.
  document.addEventListener('showdown-helper:response', receive);
  try {
    document.dispatchEvent(new CustomEvent('showdown-helper:request', {
      detail: JSON.stringify({id, roomId, descriptor}),
    }));
  } finally {
    document.removeEventListener('showdown-helper:response', receive);
  }
  return snapshot;
}

installTooltipUI(window, readSnapshot, snapshot => {
  if (snapshot.kind === 'move') return damagePreview(snapshot);
  if (snapshot.kind === 'pokemon') return defensivePreview(snapshot);
  return null;
});
