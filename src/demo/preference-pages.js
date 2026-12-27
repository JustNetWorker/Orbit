  // Only accept the two documented fragments; never copy URL text into the DOM.
  function preference(key, allowed, fallback) {
    if (key === languageKey) return location.hash === '#ru' ? 'ru' : 'en';
    return fallback;
  }
  // The shared UI holds the selected language and theme in memory.
  function persist() {}
