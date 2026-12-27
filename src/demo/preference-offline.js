  function preference(key, allowed, fallback) {
    try {
      const value = localStorage.getItem(key);
      if (allowed.includes(value)) return value;
    } catch {}
    return fallback;
  }
  function persist(key, value) {
    try {
      localStorage.setItem(key, value);
      if (localStorage.getItem(key) === value) return;
    } catch {}
    $('#storage-note').hidden = false;
  }
