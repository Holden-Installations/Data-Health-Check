/* Data Health Check — dhc-bridge.js
 * window.B: the backend functions the screen calls. Loaded after every backend file.
 */
'use strict';

window.B = {
  init, route,
  onProgress: fn => listeners.push(fn),
  openItem: (boardId, itemId) => { if (monday && !demo) monday.execute('openItemCard', { itemId: Number(itemId) }); else window.open(`https://${(demoSnap && demoSnap.account.slug) || 'app'}.monday.com/boards/${boardId}/pulses/${itemId}`, '_blank'); },
  openLink: url => { if (monday && !demo) monday.execute('openLinkInTab', { url }); },
  onRbacProgress: fn => rbacListeners.push(fn),
  boot: () => boot.map(b => ({ ...b })),
  isDemo: () => demo
};
