  // Only these two, deliberately separate demo preferences can survive a reload.
  const languageKey = 'orbit.web.demo.language.v1';
  const themeKey = 'orbit.web.demo.appearance.v1';
  const choices = {
    blue: ['Синий', 'Blue'], iris: ['Ирис', 'Iris'],
    lagoon: ['Лагуна', 'Lagoon'], rose: ['Роза', 'Rose']
  };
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

  const $ = selector => document.querySelector(selector);
  const all = selector => document.querySelectorAll(selector);
  const svgNS = $('.symbols').namespaceURI;
  const root = document.documentElement;
  const { host, guests, devices } = fixture;
  const themes = Object.keys(choices).flatMap(name => ['light-' + name, 'dark-' + name]);
  const defaultMode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  let appearance = preference(themeKey, themes, defaultMode + '-blue');
  let language = preference(languageKey, ['ru', 'en'], 'ru');
  let page = 'overview', type = 'all', guest = null;
  let scope = host, hours = 1, index = 60;
  const points = 60;
  const tr = (ru, en) => language === 'ru' ? ru : en;
  const words = {
    synthetic: ['Вымышленные данные', 'Synthetic data'],
    overview: ['Обзор', 'Overview'],
    monitor: ['Мониторинг', 'Monitor'],
    drivers: ['Драйверы', 'Driver Center'],
    themes: ['Палитра', 'Themes'],
    storageBlocked: ['Браузер не сохранил выбор. Он действует до перезагрузки.', 'This browser could not save your choice. It lasts until reload.'],
    guests: ['Гости', 'Guests'],
    all: ['Все', 'All'],
    allStates: ['Все состояния', 'All states'],
    running: ['Работает', 'Running'],
    stopped: ['Выключена', 'Stopped'],
    name: ['Имя и ID', 'Name and ID'],
    state: ['Состояние', 'State'],
    memory: ['Память', 'Memory'],
    volume: ['Диск', 'Disk'],
    uptime: ['Время работы', 'Uptime'],
    empty: ['По этим условиям нет гостей.', 'No guests match these filters.'],
    clear: ['Сбросить фильтры', 'Clear filters'],
    sample: ['Время на графиках', 'Chart time'],
    stoppedNote: ['Гость выключен весь выбранный период.', 'This guest is stopped for the entire selected period.'],
    kernel: ['Версия ядра', 'Kernel release'],
    driverHint: ['Все сведения вымышлены. Если драйвер не указан, это ещё не означает, что он отсутствует.', 'All device data is synthetic. An unreported driver may still be present.'],
    pci: ['Устройства PCI', 'PCI devices'],
    allDevices: ['Все устройства', 'All devices'],
    known: ['Драйвер указан', 'Driver reported'],
    missing: ['Драйвер не указан', 'Driver unreported'],
    boundaries: ['Демо работает без подключения к серверу. Все данные вымышлены.', 'This demo uses synthetic data and runs without a server connection.'],
    openMonitor: ['Открыть мониторинг', 'Open monitor'],
    themeTitle: ['Палитра демо', 'Demo themes'],
    mode: ['Тема', 'Appearance'],
    light: ['Светлая', 'Light'],
    dark: ['Тёмная', 'Dark'],
    accent: ['Акцент', 'Accent'],
    themeHint: ['Палитра применяется только к демо в этом браузере.', 'Your choices apply only to this demo in this browser.'],
    cancel: ['Отмена', 'Cancel'],
    apply: ['Сохранить', 'Save']
  };
  const word = key => tr(...words[key]);
  const gib = () => tr('ГиБ', 'GiB');
  const metrics = {
    cpu:  {label: () => tr('Загрузка CPU', 'CPU usage'), unit: () => '%'},
    ram:  {label: () => word('memory'), unit: gib},
    disk: {label: () => tr('Дисковый ввод-вывод', 'Disk I/O'), unit: () => tr('МБ/с', 'MB/s')},
    net:  {label: () => tr('Сеть', 'Network'), unit: () => tr('Мбит/с', 'Mbit/s')}
  };

  function element(tag, classes, text) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function vector(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }
  function icon(name) {
    const mark = vector('svg', {'aria-hidden': 'true'});
    mark.append(vector('use', {href: '#i-' + name}));
    return mark;
  }
  function pressed(nodes, property, current) {
    for (const button of nodes) {
      button.setAttribute('aria-pressed', button.dataset[property] === current);
    }
  }
  function number(value) {
    return value.toLocaleString(language, {maximumFractionDigits: 1});
  }
  function duration(time) {
    if (!time) return '—';
    const days = Math.floor(time / 24);
    return days + tr(' д ', 'd ') + time % 24 + tr(' ч', 'h');
  }
  function state(item) {
    const on = item.uptimeHours > 0;
    return element('span', 'state ' + (on ? 'on' : 'off'),
      on ? word('running') : tr(item.type === 'LXC' ? 'Выключен' : 'Выключена', 'Stopped'));
  }
  function facts(pairs) {
    const list = element('dl');
    for (const [label, value] of pairs) {
      const detail = element('dd');
      detail.append(value);
      list.append(element('dt', '', label), detail);
    }
    return list;
  }
  function renderLanguage() {
    root.lang = language;
    for (const label of all('[data-word]')) label.textContent = word(label.dataset.word);
    for (const button of all('.dismiss')) button.setAttribute('aria-label', tr('Закрыть', 'Close'));
    for (const button of all('[data-hours]')) {
      button.textContent = button.dataset.hours + tr(' ч', ' h');
    }
    const names = {
      nav: tr('Разделы', 'Navigation'),
      '#theme': word('themes'),
      '#languages': tr('Язык', 'Language'),
      '#types': tr('Тип гостя', 'Guest type'),
      '#state': word('state'),
      '#query': tr('Поиск по имени или ID', 'Search by name or ID'),
      '#scope': tr('Узел или гость', 'Node or guest'),
      '#ranges': tr('Период', 'Time range'),
      '#driver-state': tr('Сведения о драйвере', 'Driver information')
    };
    for (const [selector, label] of Object.entries(names)) $(selector).setAttribute('aria-label', label);
    $('#theme').title = word('themes');
    $('#query').placeholder = names['#query'];
    $('#host b').textContent = host.name;
    $('#host').title = tr('Узел в сети', 'Node online');
    $('#capacity').textContent = host.cores + ' vCPU · ' + host.memoryGiB + ' ' + gib();
    $('#uptime').textContent = word('uptime') + ' ' + duration(host.uptimeHours);
    pressed(all('[data-lang]'), 'lang', language);
    renderPage();
  }
  function renderPage() {
    $('h1').textContent = page === 'drivers' ? tr('Центр драйверов', 'Driver Center') : word(page);
    document.title = $('h1').textContent + ' · Orbit 6.9.1 DEMO';
    for (const button of all('[data-page]')) {
      const current = page === button.dataset.page;
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      document.getElementById(button.dataset.page).hidden = !current;
    }
    if (page === 'overview') {
      $('#summary').replaceChildren(...Object.keys(metrics).map(name => chart(host, name, true)));
      renderGuests();
    }
    if (page === 'monitor') renderMonitor();
    if (page === 'drivers') renderDrivers();
  }
  function navigate(next) {
    page = next;
    renderPage();
    $('h1').focus({preventScroll: true});
    window.scrollTo(0, 0);
  }

  // The text filter stays in the input and never becomes markup or a saved setting.
  function meter(value, ratio, name, label) {
    const box = element('span', 'usage ' + name);
    const line = element('span', 'bar');
    const fill = element('span');
    fill.style.width = Math.min(100, 100 * ratio) + '%';
    line.append(fill);
    box.append(element('small', 'sr', label + ' '), value, line);
    return box;
  }
  function guestRow(item) {
    const row = element('button', 'guest columns');
    row.dataset.id = item.id;
    const info = element('span', 'guest-info');
    const glyph = element('span', 'glyph ' + item.type);
    glyph.append(icon(item.type));
    const title = element('span');
    title.append(element('b', '', item.name), element('small', '', item.type + ' · ' + item.id));
    info.append(glyph, title);
    const volume = element('span', 'volume', item.volumeGiB + ' ' + gib());
    const uptime = element('span', 'uptime', duration(item.uptimeHours));
    volume.prepend(element('small', 'sr', word('volume') + ' '));
    uptime.prepend(element('small', 'sr', word('uptime') + ' '));
    row.append(info, state(item),
      meter(number(item.cpu) + '%', item.cpu / 100, 'cpu', 'CPU'),
      meter(number(item.ram) + ' / ' + item.memoryGiB + ' ' + gib(), item.ram / item.memoryGiB, 'ram', 'RAM'),
      volume, uptime, icon('next'));
    row.addEventListener('click', () => openGuest(item));
    return row;
  }
  function renderGuests() {
    const query = $('#query').value.trim().toLowerCase();
    const status = $('#state').value;
    const matches = guests.filter(item =>
      (type === 'all' || item.type === type)
      && (status === 'all' || (item.uptimeHours > 0) === (status === 'on'))
      && (item.name.includes(query) || String(item.id).includes(query)));
    pressed(all('[data-type]'), 'type', type);
    $('#count').textContent = matches.length;
    $('#rows').replaceChildren(...matches.map(guestRow));
    $('.empty').hidden = !!matches.length;
  }
  function openGuest(item) {
    guest = item;
    $('#guest-name').textContent = item.name;
    $('#guest-facts').replaceChildren(facts([
      [tr('Тип и ID', 'Type and ID'), item.type + ' · ' + item.id],
      [tr('Узел', 'Node'), host.name],
      [word('state'), state(item)],
      [word('uptime'), duration(item.uptimeHours)],
      ['CPU', item.cores + ' vCPU · ' + number(item.cpu) + '%'],
      [word('memory'), number(item.ram) + ' / ' + item.memoryGiB + ' ' + gib()],
      [word('volume'), item.volumeGiB + ' ' + gib()],
      [metrics.net.label(), number(item.net) + ' ' + metrics.net.unit()]
    ]));
    $('#guest-card').showModal();
  }

  // Reproducible, in-memory curves. Samples for the same minute always agree
  // across zoom levels, and the last sample equals the overview fixture.
  function valueAt(item, key, ago) {
    const value = item[key];
    if (!ago || !value) return value;
    const phase = item.id + {cpu: 3, ram: 7, disk: 11, net: 19}[key];
    const wave = Math.sin(phase + ago / 3) * .28 + Math.cos(phase + ago / 7) * .36
      + Math.sin(phase + ago / 23) * .2 + Math.sin(phase * 9 + ago * 2) * .16;
    const pulse = Math.max(0, Math.sin(phase + ago / 4)) ** 9;
    const factor = key === 'ram' ? 1 + .13 * wave : 1 + .68 * wave + .35 * pulse;
    const ceiling = key === 'ram' ? item.memoryGiB : key === 'cpu' ? 100 : Infinity;
    return Math.min(ceiling, value * factor);
  }
  function timeAt(offset) {
    const minutes = (fixture.endMinuteUTC - offset + 1440) % 1440;
    const pad = n => String(n).padStart(2, '0');
    return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
  }
  function chart(item, key, compact) {
    const range = compact ? 1 : hours;
    const values = Array.from({length: points + 1}, (_, i) => valueAt(item, key, (points - i) * range));
    const metric = metrics[key];
    const box = element(compact ? 'button' : 'article', 'panel chart ' + key);
    const title = element(compact ? 'span' : 'h2', 'metric-label');
    title.append(icon(key), metric.label());
    const reading = element('span', 'reading');
    reading.append(element('b', '', number(item[key])), ' ' + metric.unit());
    box.append(title, reading);

    const graph = element('span', 'graph');
    const svg = vector('svg', {viewBox: '0 0 600 140', preserveAspectRatio: 'none', 'aria-hidden': 'true'});
    const gradientId = (compact ? 'mini-' : 'full-') + key;
    const gradient = vector('linearGradient', {id: gradientId, x2: 0, y2: 1});
    for (const [offset, opacity] of [[0, .28], [1, .02]]) {
      gradient.append(vector('stop', {offset, 'stop-color': 'currentColor', 'stop-opacity': opacity}));
    }
    const max = Math.max(...values);
    const min = compact ? Math.min(...values) * .87 : 0;
    const top = compact ? max * 1.08 : key === 'cpu' ? 100 : key === 'ram' ? item.memoryGiB : Math.max(1, Math.ceil(max * 1.08));
    const coordinates = values.map((value, i) => [i * 10, (138 - 136 * (value - min) / (top - min)).toFixed(2)]);
    const line = 'M' + coordinates.join(' L');
    svg.append(gradient, vector('path', {d: line + ' V140 H0 Z', fill: 'url(#' + gradientId + ')'}),
      vector('path', {d: line, 'vector-effect': 'non-scaling-stroke', class: 'curve'}));
    graph.append(svg);
    box.append(graph);

    if (compact) {
      box.title = tr('Открыть мониторинг узла', 'Open node monitor');
      box.append(icon('next'));
      box.addEventListener('click', () => {
        scope = host;
        hours = 1;
        index = points;
        navigate('monitor');
        $('#charts .' + key).scrollIntoView({block: 'nearest'});
      });
      return box;
    }

    const grid = element('span', 'grid-labels');
    grid.append(element('small', '', number(top)), element('small', '', number(top / 2)), element('small', '', '0'));
    const times = element('span', 'tick-labels');
    for (let i = 4; i >= 0; i--) times.append(element('small', '', timeAt(i * 15 * hours)));
    const marker = element('span', 'marker');
    const dot = element('span', 'position');
    graph.append(grid, marker, dot);
    box.append(times);
    function sampleAt(event) {
      const rect = graph.getBoundingClientRect();
      index = Math.max(0, Math.min(points, Math.round(points * (event.clientX - rect.left) / rect.width)));
      updateCursor();
    }
    graph.addEventListener('pointerdown', sampleAt);
    graph.addEventListener('pointermove', sampleAt);
    // Keep references only on the current plot. Redrawing a range replaces it.
    box.showSample = i => {
      reading.querySelector('b').textContent = number(values[i]);
      marker.style.left = dot.style.left = (i / points * 100) + '%';
      dot.style.top = (coordinates[i][1] / 140 * 100) + '%';
    };
    return box;
  }
  function updateCursor() {
    const ago = (points - index) * hours;
    const time = timeAt(ago) + ' UTC' + (ago > fixture.endMinuteUTC ? tr(' (вчера)', ' (previous day)') : '');
    $('#time').textContent = time;
    $('#cursor').value = index;
    $('#cursor').setAttribute('aria-valuetext', time);
    for (const plot of all('#charts .chart')) plot.showSample(index);
  }
  function renderMonitor() {
    const options = [host, ...guests].map(item => {
      const label = item === host ? tr('Узел', 'Node') : item.type + ' ' + item.id;
      return new Option(label + ' · ' + item.name, String(item.id));
    });
    $('#scope').replaceChildren(...options);
    $('#scope').value = scope.id;
    pressed(all('[data-hours]'), 'hours', String(hours));
    $('#stopped-note').hidden = scope.uptimeHours > 0;
    $('#charts').replaceChildren(...Object.keys(metrics).map(key => chart(scope, key, false)));
    updateCursor();
  }

  function renderDrivers() {
    const names = {
      ethernet: tr('Сетевой адаптер', 'Ethernet adapter'),
      nvme: tr('Контроллер NVMe', 'NVMe controller'),
      display: tr('Видеоадаптер', 'Display adapter'),
      bridge: tr('Мост PCI', 'PCI bridge')
    };
    const mode = $('#driver-state').value;
    const matches = devices.filter(device => mode === 'all' || !!device.driver === (mode === 'known'));
    const unknown = tr('Нет сведений', 'Not reported');
    $('#kernel').textContent = fixture.kernel;
    $('#pci-count').textContent = matches.length;
    $('#devices').replaceChildren(...matches.map(device => {
      const card = element('article', 'panel device');
      const heading = element('h3');
      heading.append(icon({ethernet: 'net', nvme: 'disk', display: 'VM', bridge: 'drivers'}[device.kind]), names[device.kind]);
      card.append(heading, facts([
        [tr('Драйвер узла', 'Host driver'), device.driver ?? unknown],
        ['PCI (BDF)', device.bdf],
        [tr('ID производителя и устройства', 'Vendor and device ID'), device.id],
        [tr('Группа IOMMU', 'IOMMU group'), device.group ?? unknown]
      ]));
      if (device.driver === 'vfio-pci') {
        card.append(element('p', 'hint', tr('Привязка к vfio-pci не доказывает, что устройство назначено ВМ.',
          'A vfio-pci binding does not prove assignment to a VM.')));
      }
      return card;
    }));
  }

  function preview(value) {
    const [mode, accent] = value.split('-');
    root.dataset.mode = mode;
    root.dataset.accent = accent;
    pressed(all('[data-mode-choice]'), 'modeChoice', mode);
    pressed(all('[data-color]'), 'color', accent);
  }
  function openPalette() {
    $('#accents').replaceChildren(...Object.entries(choices).map(([name, label]) => {
      const button = element('button');
      button.dataset.color = name;
      button.setAttribute('aria-label', tr(...label));
      button.title = tr(...label);
      button.append(icon('check'));
      button.addEventListener('click', () => preview(root.dataset.mode + '-' + name));
      return button;
    }));
    preview(appearance);
    $('#palette').showModal();
  }

  for (const button of all('[data-lang]')) button.addEventListener('click', () => {
    language = button.dataset.lang;
    persist(languageKey, language);
    renderLanguage();
  });
  for (const button of all('[data-page]')) button.addEventListener('click', () => navigate(button.dataset.page));
  for (const button of all('[data-type]')) button.addEventListener('click', () => {
    type = button.dataset.type;
    renderGuests();
  });
  for (const button of all('[data-hours]')) button.addEventListener('click', () => {
    hours = Number(button.dataset.hours);
    index = points;
    renderMonitor();
  });
  for (const button of all('[data-mode-choice]')) button.addEventListener('click', () => {
    preview(button.dataset.modeChoice + '-' + root.dataset.accent);
  });
  for (const button of all('.dismiss')) button.addEventListener('click', () => button.closest('dialog').close());
  $('#query').addEventListener('input', renderGuests);
  $('#state').addEventListener('change', renderGuests);
  $('#clear').addEventListener('click', () => {
    type = 'all';
    $('#state').value = 'all';
    $('#query').value = '';
    renderGuests();
    $('#query').focus();
  });
  $('#guest-monitor').addEventListener('click', () => {
    $('#guest-card').close();
    scope = guest;
    index = points;
    navigate('monitor');
  });
  $('#scope').addEventListener('change', event => {
    scope = guests.find(item => item.id === Number(event.target.value)) || host;
    renderMonitor();
  });
  $('#cursor').addEventListener('input', event => {
    index = event.target.valueAsNumber;
    updateCursor();
  });
  $('#driver-state').addEventListener('change', renderDrivers);
  $('#theme').addEventListener('click', openPalette);
  $('#cancel').addEventListener('click', () => $('#palette').close());
  $('#palette').addEventListener('close', () => preview(appearance));
  $('#apply').addEventListener('click', () => {
    appearance = root.dataset.mode + '-' + root.dataset.accent;
    persist(themeKey, appearance);
    $('#palette').close();
  });
  preview(appearance);
  renderLanguage();
