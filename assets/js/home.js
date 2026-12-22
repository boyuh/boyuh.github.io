(() => {
  const root = document.documentElement;
  const appearance = document.querySelector('.appearance');
  const language = document.querySelector('.language');
  const view = new URLSearchParams(location.search);

  // Keep papers and other external resources in their own tabs.
  for (const link of document.querySelectorAll('a[href^="http"]')) {
    link.target = '_blank';
    link.rel = 'noopener';
  }

  // Without an override the browser follows prefers-color-scheme, including live changes.
  function chooseAppearance(mode) {
    if (mode === 'system') delete root.dataset.appearance;
    else root.dataset.appearance = mode;
    for (const button of appearance.children) {
      button.setAttribute('aria-pressed', button.dataset.mode === mode);
    }
  }

  chooseAppearance(root.dataset.appearance || 'system');
  appearance.hidden = false;
  for (const button of appearance.children) {
    button.addEventListener('click', () => {
      const mode = button.dataset.mode;
      chooseAppearance(mode);
      try {
        if (mode === 'system') localStorage.removeItem('appearance');
        else localStorage.setItem('appearance', mode);
      } catch (_) { /* Private browsing can disable storage. */ }
    });
  }

  const nav = document.querySelector('#site-nav');
  const lens = nav.querySelector('.nav-lens');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const progress = nav.querySelector('.reading-progress');
  const panel = document.getElementById('page-menu');
  const menu = document.querySelector('.menu-toggle');
  const preferences = document.querySelector('.preferences');
  const phone = window.matchMedia('(max-width: 639px)');
  const links = [...nav.querySelectorAll('a')];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  let current;

  links.forEach((link, index) => {
    link.addEventListener('pointerenter', () => nav.style.setProperty('--hover', index));
  });

  const setMenu = open => {
    panel.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', open);
  };
  menu.hidden = false;
  menu.addEventListener('click', () => {
    const open = !panel.classList.contains('open');
    setMenu(open);
    if (open) {
      const active = current || links[0];
      panel.scrollTop = active.offsetTop - (panel.clientHeight - active.offsetHeight) / 2;
      active.focus({ preventScroll: true });
    }
  });
  document.addEventListener('click', event => {
    if (panel.classList.contains('open') && !menu.contains(event.target) &&
        (!panel.contains(event.target) || event.target.closest('a'))) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('open')) {
      setMenu(false);
      menu.focus();
    }
  });
  document.addEventListener('focusin', event => {
    if (panel.classList.contains('open') && !panel.contains(event.target) && !menu.contains(event.target)) setMenu(false);
  });

  const header = document.querySelector('.topbar');
  const profileBar = document.querySelector('.profile-bar');
  const identity = document.querySelector('.identity');
  const contacts = document.querySelector('.intro .contacts');
  profileBar.hidden = false;

  // Cache document coordinates. Only a layout change (including paper filtering)
  // needs to measure the sections again.
  let starts, pinAt, distance;
  function measureNavigation() {
    const offset = window.scrollY - header.offsetHeight;
    pinAt = Math.max(identity.getBoundingClientRect().bottom, contacts.getBoundingClientRect().bottom) + offset;
    distance = Math.max(1, root.scrollHeight - window.innerHeight);
    starts = sections.map(section => Math.min(section.getBoundingClientRect().top + offset, distance) - 32);
    queueNavigation();
  }

  let frame = 0, destination = null, idleTimer;
  function queueNavigation() {
    if (!frame) frame = requestAnimationFrame(updateNavigation);
  }
  function updateNavigation(now) {
    frame = 0;
    const y = window.scrollY;
    const pin = y >= pinAt;
    header.classList.toggle('pinned', pin);
    if (progress && pin) progress.style.strokeDashoffset = Math.max(0, 100 * (1 - y / distance)).toFixed(1);
    const inMenu = phone.matches && pin;
    if (inMenu !== panel.contains(preferences)) {
      if (inMenu) panel.append(preferences);
      else menu.before(preferences);
    }

    let index = destination;
    if (index === null) {
      index = starts.length - 1;
      while (index > 0 && y < starts[index]) index--;
    }
    if (links[index] === current) return;
    if (current) current.removeAttribute('aria-current');
    else position = index;
    current = links[index];
    current.setAttribute('aria-current', 'location');
    target = index;
    if (lastFrame === null) slideLens(now);
  }

  // A critically damped spring keeps its velocity when the target changes.
  // Position is in rows, time in seconds, independent of the display refresh rate.
  let target = 0, position = 0, velocity = 0, lastFrame = null;
  function slideLens(now) {
    const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    const rate = 28;
    const decay = Math.exp(-rate * dt);
    const change = (velocity + rate * (position - target)) * dt;
    position = target + (position - target + change) * decay;
    velocity = (velocity - rate * change) * decay;
    if (reduceMotion.matches || (Math.abs(position - target) < .001 && Math.abs(velocity) < .03)) {
      position = target;
      velocity = 0;
      lastFrame = null;
    } else {
      lastFrame = now;
      requestAnimationFrame(slideLens);
    }
    lens.style.transform = `translate3d(0,${position * 100}%,0)`;
    if (lens.hidden) lens.hidden = false;
  }

  // Keep native anchor scrolling and history. A jump highlights its destination
  // directly until scrolling settles or the reader takes over.
  function releaseDestination() {
    if (destination === null) return;
    clearTimeout(idleTimer);
    destination = null;
    queueNavigation();
  }
  function onScroll() {
    if (destination !== null) {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(releaseDestination, 140);
    }
    queueNavigation();
  }
  header.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    const index = links.findIndex(link => link.hash === anchor.hash);
    if (index < 0) return;
    destination = index;
    onScroll();
  });
  function interruptJump(event) {
    if (destination === null) return;
    if (event.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return;
    if (event.type === 'pointerdown' && event.target.closest('a[href^="#"]')) return;
    // Some browsers keep animating the old anchor even after a wheel event.
    window.scrollTo({ top: window.scrollY, behavior: 'instant' });
    releaseDestination();
  }
  for (const type of ['wheel', 'pointerdown', 'keydown']) {
    window.addEventListener(type, interruptJump, { passive: true });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', measureNavigation);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(measureNavigation);
    for (const element of [document.body, header, identity, contacts, ...sections]) observer.observe(element);
  }
  measureNavigation();

  const news = document.getElementById('news-list');
  function updateNewsEdges() {
    const remaining = news.scrollHeight - news.clientHeight - news.scrollTop;
    news.classList.toggle('more-above', news.scrollTop > 1);
    news.classList.toggle('more-below', remaining > 1);
  }
  function sizeNews() {
    // Use the next entry's position so wrapped lines count in both languages.
    const eighth = news.children[7];
    if (eighth) news.style.setProperty('--news-height', eighth.offsetTop + 'px');
    news.tabIndex = news.scrollHeight > news.clientHeight ? 0 : -1;
    updateNewsEdges();
  }
  news.addEventListener('scroll', updateNewsEdges, { passive: true });
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(sizeNews);
    observer.observe(news);
    for (const item of news.children) observer.observe(item);
  } else window.addEventListener('resize', sizeNews);
  sizeNews();

  const filters = document.querySelector('.filters');
  const papers = document.querySelectorAll('.paper');
  const emptyPapers = document.querySelector('.empty-papers');
  function filterPapers(button) {
    const filter = button.dataset.filter;
    for (const option of filters.children) {
      option.setAttribute('aria-pressed', option === button);
    }
    for (const paper of papers) {
      paper.hidden = filter !== 'all' && filter !== paper.dataset.kind;
    }
    const hasPapers = document.querySelector('.paper:not([hidden])');
    emptyPapers.hidden = Boolean(hasPapers);
    const label = button.textContent;
    emptyPapers.textContent = hasPapers ? '' : root.lang === 'zh-CN'
      ? `暂无${label}。` : `No ${label.toLowerCase()} listed yet.`;
    document.querySelector('.note').hidden = !document.querySelector('.paper:not([hidden]) .authors sup');
  }
  filters.hidden = false;
  for (const button of filters.children) {
    if (view.get('papers') === button.dataset.filter) filterPapers(button);
    button.addEventListener('click', () => filterPapers(button));
  }

  // Pass the current section and list choices to the other static page.
  language.addEventListener('click', () => {
    const target = new URL(language.href);
    target.hash = current === links[0] ? '' : current.hash;
    const visitors = document.getElementById('visitors');
    if (visitors && !visitors.hidden && visitors.getBoundingClientRect().bottom <= window.innerHeight + 1) {
      target.hash = 'visitors';
    }
    target.search = '';
    const filter = filters.querySelector('[aria-pressed="true"]').dataset.filter;
    if (filter !== 'all') target.searchParams.set('papers', filter);
    language.href = target.href;
  });

  const viewer = document.getElementById('figure-viewer');
  if (viewer.showModal) {
    const image = viewer.querySelector('img');
    for (const link of document.querySelectorAll('.figure')) {
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        image.src = link.href;
        image.alt = link.querySelector('img').alt;
        document.getElementById('figure-title').textContent = link.closest('article').querySelector('h3').textContent;
        viewer.showModal();
      });
    }
    viewer.addEventListener('click', event => {
      if (event.target === viewer) viewer.close();
    });
  }
})();
