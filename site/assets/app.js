/* TZ AI DEBLOATER TOOL — Zero-Dependency Interactive & Motion Controller */
(function () {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Theme Persistence (Dark Graphite default + Porcelain Light)
  const STORAGE_KEY = 'tz_theme';
  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem(STORAGE_KEY, theme); } catch {}
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    });
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved);
    } else {
      applyTheme('dark');
    }
  } catch {
    applyTheme('dark');
  }

  document.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-theme-toggle]');
    if (!toggle) return;
    const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    if (!reducedMotion && document.startViewTransition) {
      document.startViewTransition(() => applyTheme(next));
    } else {
      applyTheme(next);
    }
  });

  // 2. Mobile Navigation Drawer
  const drawer = document.getElementById('mobile-drawer');
  function setDrawer(open) {
    if (!drawer) return;
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    document.body.style.overflow = open ? 'hidden' : '';
    const opener = document.querySelector('[data-menu-open]');
    if (opener) opener.setAttribute('aria-expanded', String(open));
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-menu-open]')) setDrawer(true);
    if (e.target.closest('[data-menu-close]') || e.target.closest('.mobile-drawer-links a')) setDrawer(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer?.classList.contains('is-open')) setDrawer(false);
  });

  // 3. One-Click Copy Buttons ([data-copy] or [data-copy-target])
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy], [data-copy-target]');
    if (!btn) return;
    let text = btn.getAttribute('data-copy');
    if (!text) {
      const targetId = btn.getAttribute('data-copy-target');
      const el = targetId ? document.getElementById(targetId) : null;
      text = el ? el.textContent.trim() : '';
    }
    if (!text) return;

    const orig = btn.innerHTML;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(ta);
    }

    btn.classList.add('is-copied');
    btn.textContent = 'Copied';
    btn.setAttribute('aria-live', 'polite');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove('is-copied');
      btn.innerHTML = orig;
    }, 1600);
  });

  // 4. Interactive Segmented Tabs (Hero Terminal / OS Download Filter)
  document.querySelectorAll('[data-tab-group]').forEach((group) => {
    const groupName = group.getAttribute('data-tab-group');
    const tabs = [...group.querySelectorAll('[data-tab]')];
    const panels = [...document.querySelectorAll(`[data-tab-panel-group="${groupName}"] [data-tab-panel]`)];
    const filterGrid = document.querySelector(`[data-filter-grid="${groupName}"]`);

    function activate(key) {
      tabs.forEach((t) => {
        const active = t.getAttribute('data-tab') === key;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      panels.forEach((p) => {
        p.classList.toggle('is-active', p.getAttribute('data-tab-panel') === key);
      });
      if (filterGrid) {
        filterGrid.querySelectorAll('[data-os]').forEach((card) => {
          const os = card.getAttribute('data-os');
          card.classList.toggle('is-hidden', key !== 'all' && os !== key);
        });
      }
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activate(tab.getAttribute('data-tab')));
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % tabs.length : (idx - 1 + tabs.length) % tabs.length;
        tabs[nextIdx].focus();
        activate(tabs[nextIdx].getAttribute('data-tab'));
      });
    });
  });

  // 5. Scroll Progress Hairline, Timeline Fill & Sticky CTA (rAF throttled)
  const hero = document.getElementById('hero-section');
  const footer = document.querySelector('.site-footer');
  const stickyCta = document.getElementById('sticky-cta');
  const timelines = [...document.querySelectorAll('.timeline-list')];
  let ticking = false;

  function updateScroll() {
    ticking = false;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const prog = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    root.style.setProperty('--scroll-prog', prog.toFixed(4));

    // Timeline fill progress
    const vh = window.innerHeight;
    timelines.forEach((tl) => {
      const rect = tl.getBoundingClientRect();
      const total = rect.height || 1;
      const done = Math.min(1, Math.max(0.08, (vh * 0.72 - rect.top) / total));
      tl.style.setProperty('--tl-progress', done.toFixed(3));
    });

    // Mid-page Sticky CTA (show after hero, hide near footer)
    if (stickyCta && hero && footer) {
      const pastHero = hero.getBoundingClientRect().bottom < 60;
      const beforeFooter = footer.getBoundingClientRect().top > vh - 40;
      stickyCta.classList.toggle('is-visible', pastHero && beforeFooter);
    }
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  updateScroll();

  // 6. IntersectionObserver Reveals & Section Dot Rail
  const revealEls = document.querySelectorAll('.reveal, .expand-stage');
  if (!reducedMotion && 'IntersectionObserver' in window) {
    const revIo = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-inview');
          revIo.unobserve(entry.target);
        }
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach((el) => revIo.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-inview'));
  }

  const dots = [...document.querySelectorAll('.section-dot')];
  if (dots.length && 'IntersectionObserver' in window) {
    dots.forEach((d) => {
      d.addEventListener('click', () => {
        const target = document.getElementById(d.getAttribute('data-target'));
        if (target) target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
      });
    });
    const dotIo = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          dots.forEach((d) => d.classList.toggle('is-active', d.getAttribute('data-target') === entry.target.id));
        }
      });
    }, { threshold: 0.35 });
    dots.forEach((d) => {
      const target = document.getElementById(d.getAttribute('data-target'));
      if (target) dotIo.observe(target);
    });
  }
})();
