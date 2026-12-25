/* Orbit language is independent of the Proxmox locale and of node preferences. */
;((global) => {
  'use strict';
  const KEY = 'orbit.web.public.language.v1';

  function create(browser) {
    // Default to the existing Russian UI. Storage is untrusted and may be denied.
    let current = 'ru';
    try {
      if (browser.localStorage.getItem(KEY) === 'en') current = 'en';
    } catch {}
    return Object.freeze({
      get value() { return current; },
      tr(ru, en) { return current === 'en' ? en : ru; },
      toggle() {
        current = current === 'ru' ? 'en' : 'ru';
        try {
          browser.localStorage.setItem(KEY, current);
          return browser.localStorage.getItem(KEY) === current;
        } catch { return false; }
      }
    });
  }

  const api = Object.freeze({KEY, create});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.defineProperty(global, 'OrbitLocale', {value: api});
})(globalThis);
