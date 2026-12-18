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
      .filter(([code, count]) => Array.isArray(positions[code]) && Number.isSafeInteger(count) && count > 0 && count <= total)
      .sort((a, b) => b[1] - a[1]);
    section.querySelector('#visitor-total').textContent = format.format(total);
    section.querySelector('#visitor-countries').textContent = format.format(regions.length);
    if (!regions.length) {
      pending.textContent = pending.dataset.empty;
      return;
    }

    const tip = world.querySelector('.visitor-tip');
    const dots = regions.map(([code, count], index) => {
      const [x, y] = positions[code];
      const name = names?.of(code) || code;
      const unit = count === 1 ? tip.dataset.one : tip.dataset.many;
      const details = `${format.format(count)} ${unit} \u00b7 ${share.format(count / total)}`;
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'visitor-dot';
      dot.tabIndex = index === 0 ? 0 : -1;
      dot.setAttribute('aria-label', `${name}, ${details}`);
      dot.style.left = x + '%';
      dot.style.top = y + '%';
      dot.style.setProperty('--diameter', (4 + 12 * Math.sqrt(count / regions[0][1])) + 'px');
      dot.addEventListener('focus', () => {
        if (dot.matches(':focus-visible')) show(dots[index]);
      });
      dot.addEventListener('blur', hide);
      world.append(dot);
      return { dot, x, y, name, details };
    });

    let active;
    function hide() {
      active?.dot.classList.remove('selected');
      active = null;
      tip.hidden = true;
    }

    function show(point) {
      if (point === active) return;
      hide();
      if (!point) return;
      active = point;
      point.dot.classList.add('selected');
      tip.querySelector('strong').textContent = point.name;
      tip.querySelector('small').textContent = point.details;
      tip.hidden = false;
      const width = tip.offsetWidth;
      const left = point.dot.offsetLeft - width / 2;
      tip.style.left = Math.max(0, Math.min(left, world.clientWidth - width)) + 'px';
      tip.style.top = point.y + '%';
      tip.classList.toggle('below', point.dot.offsetTop < tip.offsetHeight + 18);
    }

    // Choose by distance so overlapping hit areas don't obscure nearby countries.
    function pointAt(event) {
      const rect = world.getBoundingClientRect();
      let nearest = null;
      let distance = event.pointerType === 'touch' ? 20 : 12;
      for (const point of dots) {
        const dx = event.clientX - rect.left - rect.width * point.x / 100;
        const dy = event.clientY - rect.top - rect.height * point.y / 100;
        const d = Math.hypot(dx, dy);
        if (d < distance) {
          distance = d;
          nearest = point;
        }
      }
      show(nearest);
    }

    world.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch') pointAt(event);
    });
    world.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') hide();
    });
    // Touch browsers may snap a click to an overlapping button. Keep the precise tap position.
    let tap;
    world.addEventListener('pointerup', event => {
      tap = event.pointerType === 'touch' ? event : null;
    });
    world.addEventListener('click', event => {
      if (event.detail === 0) show(dots.find(point => point.dot === event.target));
      else pointAt(tap || event);
      tap = null;
    });
    world.addEventListener('keydown', event => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const index = dots.findIndex(point => point.dot === event.target);
      const next = dots[(index + step + dots.length) % dots.length];
      world.querySelector('[tabindex="0"]').tabIndex = -1;
      next.dot.tabIndex = 0;
      next.dot.focus({ preventScroll: true });
      show(next);
    });
    document.addEventListener('pointerdown', event => { if (!world.contains(event.target)) hide(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    window.addEventListener('resize', hide);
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
