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
  const progress = nav.querySelector('.reading-progress');
  const panel = document.getElementById('page-menu');
  const menu = document.querySelector('.menu-toggle');
  const preferences = document.querySelector('.preferences');
  const phone = window.matchMedia('(max-width: 639px)');
  const links = [...nav.querySelectorAll('a')];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  let current;

  const reflections = window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)');
  panel.addEventListener('pointermove', event => {
    if (!reflections.matches) return;
    const rect = panel.getBoundingClientRect();
    panel.style.setProperty('--light', `${event.clientX - rect.left}px ${event.clientY - rect.top}px`);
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

  function highlightSection() {
    const visibleTop = header.offsetHeight;
    const pin = Math.max(identity.getBoundingClientRect().bottom, contacts.getBoundingClientRect().bottom) <= visibleTop;
    const distance = Math.max(1, root.scrollHeight - window.innerHeight);
    const atEnd = window.scrollY >= distance - 2;
    let active = links[0];
    sections.forEach((section, i) => {
      if (atEnd || section.getBoundingClientRect().top <= visibleTop + 32) active = links[i];
    });
    header.classList.toggle('pinned', pin);
    if (progress && pin) progress.style.strokeDashoffset = atEnd ? 0 : 100 * (1 - window.scrollY / distance);
    // Reuse the same controls in the mobile menu when the contact links take their place.
    const inMenu = phone.matches && pin;
    if (inMenu !== panel.contains(preferences)) {
      if (inMenu) panel.append(preferences);
      else menu.before(preferences);
    }
    if (active === current) return;
    if (current) current.removeAttribute('aria-current');
    active.setAttribute('aria-current', 'location');
    nav.style.setProperty('--active', links.indexOf(active));
    current = active;
  }
  window.addEventListener('scroll', highlightSection, { passive: true });
  window.addEventListener('resize', highlightSection);
  // Layout changes and paper filters affect the remaining scroll distance.
  if ('ResizeObserver' in window) new ResizeObserver(highlightSection).observe(document.body);
  highlightSection();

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
