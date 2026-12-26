const THEME_STORAGE_KEY = 'tzrb.theme';
const VALID_MODES = ['dark', 'light', 'system'];

function normalizeThemeMode(raw) {
  return VALID_MODES.includes(raw) ? raw : 'dark';
}

function getSystemPreferredTheme() {
  if (typeof window.matchMedia !== 'function') return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function resolveEffectiveTheme(mode) {
  const m = normalizeThemeMode(mode);
  return m === 'system' ? getSystemPreferredTheme() : m;
}

export function getStoredThemeMode() {
  try {
    return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

function syncAnimatedThemeToggleButtons(resolved, triggerPulse = false, mode = getStoredThemeMode()) {
  const btns = document.querySelectorAll('[data-animated-theme-toggle]');
  const modeCap = mode.charAt(0).toUpperCase() + mode.slice(1);
  const nextLabel = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  for (const btn of btns) {
    btn.setAttribute('data-theme-resolved', resolved);
    btn.setAttribute('data-theme-mode', mode);
    if (btn.getAttribute('aria-controls') === 'dash-theme-panel') {
      btn.setAttribute('aria-label', `Theme preference: ${modeCap} (resolved ${resolved})`);
      btn.setAttribute('title', `Theme: ${modeCap}`);
    } else {
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('aria-pressed', resolved === 'light' ? 'true' : 'false');
    }
    if (triggerPulse) {
      btn.classList.remove('is-switching');
      void btn.offsetWidth;
      btn.classList.add('is-switching');
    }
  }
}

function syncThemeSwitcherDom(mode, resolved) {
  const container = document.getElementById('theme-switch');
  if (container) {
    container.dataset.resolvedTheme = resolved;
    const buttons = Array.from(container.querySelectorAll('[data-theme-option]'));
    for (const btn of buttons) {
      const opt = btn.getAttribute('data-theme-option');
      const selected = opt === mode;
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
      btn.classList.toggle('is-active', selected);
      if (opt === 'system') {
        btn.title = `Follow OS preference (currently ${resolved})`;
      }
    }
  }
  const menuPanel = document.getElementById('dash-theme-panel');
  if (menuPanel) {
    const checkSvg = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.2 6.5 11.5 12.8 4.8"/></svg>';
    for (const btn of menuPanel.querySelectorAll('[data-theme-menu-option]')) {
      const opt = btn.getAttribute('data-theme-menu-option');
      const selected = opt === mode;
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      btn.classList.toggle('is-active', selected);
      const chk = btn.querySelector('.theme-opt-check');
      if (chk) chk.innerHTML = selected ? checkSvg : '';
      const sysLbl = btn.querySelector('[data-theme-system-label]');
      if (sysLbl) sysLbl.textContent = `System (${resolved === 'light' ? 'Light' : 'Dark'})`;
    }
  }
  syncAnimatedThemeToggleButtons(resolved, false, mode);
  const triggerLabel = document.getElementById('account-trigger-label');
  if (triggerLabel && triggerLabel.dataset.signedIn !== 'true') {
    const cap = mode.charAt(0).toUpperCase() + mode.slice(1);
    triggerLabel.textContent = cap;
  }
}

function commitDomTheme(mode, resolved) {
  const root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  syncThemeSwitcherDom(mode, resolved);
  const triggerLabel = document.getElementById('account-trigger-label');
  if (triggerLabel && triggerLabel.dataset.signedIn !== 'true') {
    const cap = mode.charAt(0).toUpperCase() + mode.slice(1);
    triggerLabel.textContent = cap;
  }
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function applyThemeMode(nextMode, { persist = true, transitionOriginEl = null } = {}) {
  const mode = normalizeThemeMode(nextMode);
  const resolved = resolveEffectiveTheme(mode);
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage quota / restricted context errors cleanly
    }
  }

  const prevResolved = document.documentElement.dataset.theme || 'dark';
  const canAnimateVT =
    Boolean(transitionOriginEl) &&
    prevResolved !== resolved &&
    !prefersReducedMotion() &&
    typeof document.startViewTransition === 'function' &&
    typeof document.documentElement.animate === 'function';

  if (canAnimateVT) {
    const rect = transitionOriginEl.getBoundingClientRect();
    const cx = rect.width ? rect.left + rect.width / 2 : window.innerWidth - 40;
    const cy = rect.height ? rect.top + rect.height / 2 : 28;
    const maxDistance = Math.hypot(
      Math.max(cx, window.innerWidth - cx),
      Math.max(cy, window.innerHeight - cy),
    );
    try {
      const transition = document.startViewTransition(() => {
        commitDomTheme(mode, resolved);
      });
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`,
                `circle(${maxDistance.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`,
              ],
            },
            {
              duration: 700,
              easing: 'ease-in-out',
              pseudoElement: '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {});
      return { mode, resolved };
    } catch {
      // Fall through to synchronous update
    }
  }

  commitDomTheme(mode, resolved);
  return { mode, resolved };
}

export function initAnimatedThemeTogglers() {
  const resolvedNow = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  syncAnimatedThemeToggleButtons(resolvedNow(), false);

  const buttons = Array.from(document.querySelectorAll('[data-animated-theme-toggle]'));
  for (const btn of buttons) {
    if (btn.dataset.attBound === '1') continue;
    btn.dataset.attBound = '1';
    if (btn.getAttribute('aria-controls') === 'dash-theme-panel') {
      continue;
    }
    btn.addEventListener('click', () => {
      const next = resolvedNow() === 'dark' ? 'light' : 'dark';
      applyThemeMode(next, { persist: true, transitionOriginEl: btn });
      syncAnimatedThemeToggleButtons(next, true, next);
    });
  }

  const dashThemePanel = document.getElementById('dash-theme-panel');
  if (dashThemePanel && dashThemePanel.dataset.attMenuBound !== '1') {
    dashThemePanel.dataset.attMenuBound = '1';
    dashThemePanel.addEventListener('click', (e) => {
      const optBtn = e.target.closest?.('[data-theme-menu-option]');
      if (!optBtn) return;
      const nextMode = optBtn.getAttribute('data-theme-menu-option');
      const trigger = document.getElementById('btn-dash-theme-toggle');
      const res = applyThemeMode(nextMode, { persist: true, transitionOriginEl: trigger || optBtn });
      syncAnimatedThemeToggleButtons(res.resolved, true, res.mode);
      if (dashThemePanel._tzrbCloseTimer) {
        clearTimeout(dashThemePanel._tzrbCloseTimer);
        dashThemePanel._tzrbCloseTimer = 0;
      }
      dashThemePanel.classList.remove('is-closing');
      dashThemePanel.classList.add('hidden');
      trigger?.setAttribute('aria-expanded', 'false');
      trigger?.focus();
    });
  }

  if (typeof MutationObserver === 'function' && !document.documentElement.dataset.attObserved) {
    document.documentElement.dataset.attObserved = '1';
    const observer = new MutationObserver(() => {
      syncAnimatedThemeToggleButtons(resolvedNow(), false);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  }
}

export function initThemeSwitcher() {
  const initialMode = getStoredThemeMode();
  applyThemeMode(initialMode, { persist: false });
  initAnimatedThemeTogglers();

  const container = document.getElementById('theme-switch');
  if (container) {
    const buttons = Array.from(container.querySelectorAll('[data-theme-option]'));
    container.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-theme-option]');
      if (!btn) return;
      applyThemeMode(btn.getAttribute('data-theme-option'), {
        persist: true,
        transitionOriginEl: btn,
      });
    });

    container.addEventListener('keydown', (e) => {
      const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      const current = e.target.closest?.('[data-theme-option]');
      const idx = buttons.indexOf(current);
      if (idx === -1) return;
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (idx + 1) % buttons.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (idx - 1 + buttons.length) % buttons.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = buttons.length - 1;
      }
      const nextBtn = buttons[nextIdx];
      if (!nextBtn) return;
      applyThemeMode(nextBtn.getAttribute('data-theme-option'), {
        persist: true,
        transitionOriginEl: nextBtn,
      });
      nextBtn.focus();
    });
  }

  if (typeof window.matchMedia === 'function') {
    const mql = window.matchMedia('(prefers-color-scheme: light)');
    const onOsThemeChange = () => {
      if (getStoredThemeMode() === 'system') {
        applyThemeMode('system', { persist: false });
      }
    };
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onOsThemeChange);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(onOsThemeChange);
    }
  }
}
