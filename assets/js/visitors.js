---
layout: null
---
(() => {
  const section = document.getElementById('visitors');
  const { counter, host, repo, since } = section.dataset;
  const world = section.querySelector('.visitor-world');
  const pending = section.querySelector('.visitor-pending');
  const provider = 'https://www.stats4u.net';
  const positions = {{ site.data.visitor_points | jsonify }};

  // One image request per page view. The provider deduplicates visitors by day.
  if (location.protocol === 'https:' && location.hostname === host &&
      navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl && !navigator.webdriver) {
    const pixel = new Image(1, 1);
    pixel.referrerPolicy = 'origin';
    pixel.src = `${provider}/c/${counter}-980.png`;
  }

  async function read(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('Statistics unavailable');
      const data = await response.json();
      if (String(data.counter) !== counter) throw new Error('Different counter');
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function statistics() {
    // The archive contains only country totals. It also covers dates no longer kept by Stats4U.
    const snapshot = await read(`https://raw.githubusercontent.com/${repo}/visitor-stats/visitors.json`)
      .catch(() => read(`https://cdn.jsdelivr.net/gh/${repo}@visitor-stats/visitors.json`))
      .catch(() => null);
    if (snapshot?.total > 0) return snapshot;
    try {
      // Before the first scheduled run, only use a report covering the entire counter lifetime.
      const data = await read(`${provider}/live/${counter}/stats.json?days=400`);
      if (data.from <= since && data.to >= since) {
        const countries = Object.fromEntries(data.countries.map(row => [row.country_code, row.hits]));
        return { total: data.totals.unique, countries };
      }
    } catch (_) { /* Keep an empty snapshot if the counter is blocked. */ }
    return snapshot;
  }

  function render({ total, countries }) {
    if (!Number.isSafeInteger(total) || total < 0 || !countries) throw new Error('Invalid statistics');
    const lang = document.documentElement.lang;
    const names = Intl.DisplayNames && new Intl.DisplayNames(lang, { type: 'region' });
    const format = new Intl.NumberFormat(lang);
    const share = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 });
    const regions = Object.entries(countries)
      .filter(([code, count]) => positions[code] && Number.isSafeInteger(count) && count > 0)
      .sort((a, b) => b[1] - a[1]);
    section.querySelector('#visitor-total').textContent = format.format(total);
    section.querySelector('#visitor-countries').textContent = format.format(regions.length);
    if (!regions.length) {
      pending.textContent = pending.dataset.empty;
      return;
    }

    const select = section.querySelector('select');
    const label = section.querySelector('label');
    const output = section.querySelector('output');
    const dots = new Map();
    function choose(code) {
      const count = countries[code];
      world.querySelector('.selected')?.classList.remove('selected');
      select.value = code;
      dots.get(code).classList.add('selected');
      label.querySelector('span').textContent = select.selectedOptions[0].text;
      const unit = count === 1 ? output.dataset.one : output.dataset.many;
      output.textContent = `${format.format(count)} ${unit} · ${share.format(count / total)}`;
    }

    for (const [code, count] of regions) {
      const [x, y] = positions[code];
      select.add(new Option(names?.of(code) || code, code));
      // The native picker also reaches overlapping dots without adding hundreds of tab stops.
      const dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.left = x + '%';
      dot.style.top = y + '%';
      dot.style.setProperty('--diameter', (4 + 12 * Math.sqrt(count / regions[0][1])) + 'px');
      dot.addEventListener('pointerenter', () => choose(code));
      dot.addEventListener('click', () => choose(code));
      dots.set(code, dot);
      world.append(dot);
    }
    select.addEventListener('change', () => choose(select.value));
    pending.hidden = true;
    label.hidden = false;
    choose(regions[0][0]);
  }

  section.hidden = false;
  const load = () => statistics().then(render).catch(() => { pending.textContent = pending.dataset.error; });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      load();
    }, { rootMargin: '700px' });
    observer.observe(section);
  } else load();
})();
