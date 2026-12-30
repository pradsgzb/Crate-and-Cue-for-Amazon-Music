/* Provider registry. Adapters expose normalized records and provider-specific actions. */
(() => {
  'use strict';
  if (globalThis.CueProviders) return;
  const adapters = new Map();
  const required = ['supports', 'snapshot', 'route', 'scope', 'isPlaylist'];
  globalThis.CueProviders = Object.freeze({
    register(adapter) {
      if (!adapter.id || !adapter.name || required.some(k => typeof adapter[k] !== 'function')) throw new TypeError('Invalid provider adapter');
      if (adapters.has(adapter.id)) return;
      adapters.set(adapter.id, Object.freeze(adapter));
    },
    get(host = location.hostname) { return [...adapters.values()].find(a => a.supports(host)) || null; },
    list() { return [...adapters.keys()]; }
  });
})();
