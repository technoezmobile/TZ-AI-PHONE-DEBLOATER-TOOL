/**
 * Shared proximity cursor-following border glow controller (TZReleaseBay)
 * Mirrors the GlowCard (@jahed/components) teal->indigo->violet + white rim highlight
 * using element-local coordinates so it remains accurate inside CSS-transformed containers
 * and paused/quiet under prefers-reduced-motion or coarse touch pointers.
 */

const activeLayers = new Set();
const layerEntries = new Map();
let globalBound = false;
let lastClientX = -9999;
let lastClientY = -9999;
let rafId = 0;

function isReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function canTrackPointer() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  if (isReducedMotion()) return false;
  return window.matchMedia('(hover: hover)').matches;
}

function clearAllActiveLayers() {
  for (const layer of activeLayers) {
    layer.style.setProperty('--gactive', '0');
  }
  activeLayers.clear();
}

function updateGlows() {
  rafId = 0;
  if (lastClientX < -4000 || !canTrackPointer()) {
    clearAllActiveLayers();
    return;
  }

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 900;

  for (const [el, meta] of layerEntries.entries()) {
    if (!el.isConnected || !meta.layer.isConnected) {
      activeLayers.delete(meta.layer);
      layerEntries.delete(el);
      continue;
    }

    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom < -meta.proximity || r.top > vh + meta.proximity || r.right < -meta.proximity || r.left > vw + meta.proximity) {
      if (activeLayers.has(meta.layer)) {
        meta.layer.style.setProperty('--gactive', '0');
        activeLayers.delete(meta.layer);
      }
      continue;
    }

    const dx = lastClientX < r.left ? r.left - lastClientX : lastClientX > r.right ? lastClientX - r.right : 0;
    const dy = lastClientY < r.top ? r.top - lastClientY : lastClientY > r.bottom ? lastClientY - r.bottom : 0;
    const dist = Math.hypot(dx, dy);

    if (dist <= meta.proximity) {
      const lx = lastClientX - r.left;
      const ly = lastClientY - r.top;
      const xp = Math.min(1, Math.max(0, lx / r.width));
      meta.layer.style.setProperty('--gx', `${lx.toFixed(1)}px`);
      meta.layer.style.setProperty('--gy', `${ly.toFixed(1)}px`);
      meta.layer.style.setProperty('--gxp', xp.toFixed(3));
      meta.layer.style.setProperty('--gactive', '1');
      activeLayers.add(meta.layer);
    } else if (activeLayers.has(meta.layer)) {
      meta.layer.style.setProperty('--gactive', '0');
      activeLayers.delete(meta.layer);
    }
  }
}

function scheduleUpdate() {
  if (!rafId) {
    rafId = window.requestAnimationFrame(updateGlows);
  }
}

function bindGlobalPointer() {
  if (globalBound || typeof document === 'undefined') return;
  globalBound = true;

  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      scheduleUpdate();
    },
    { passive: true },
  );

  document.addEventListener('pointerleave', () => {
    lastClientX = -9999;
    lastClientY = -9999;
    clearAllActiveLayers();
  });

  window.addEventListener('blur', () => {
    lastClientX = -9999;
    lastClientY = -9999;
    clearAllActiveLayers();
  });

  window.addEventListener('scroll', () => {
    if (lastClientX > -4000) scheduleUpdate();
  }, { passive: true });

  window.addEventListener('pagehide', () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    clearAllActiveLayers();
    layerEntries.clear();
  });
}

export function mountBorderGlows(root = document, { selector, proximity = 240 } = {}) {
  if (!selector || !root || typeof root.querySelectorAll !== 'function') return;
  bindGlobalPointer();

  root.querySelectorAll(selector).forEach((el) => {
    if (
      !el ||
      el.dataset.rbGlowMounted === '1' ||
      el.classList.contains('pub-jahed-card') ||
      el.classList.contains('ws-project-card-list') ||
      el.hasAttribute('data-glow') ||
      el.hasAttribute('data-no-proximity-glow')
    ) {
      return;
    }

    // Prune any nested redundant glow if exact same border wraps, e.g., skip empty placeholders
    const pos = window.getComputedStyle(el).position;
    if (pos === 'static') {
      el.style.position = 'relative';
    }

    const layer = document.createElement('span');
    layer.className = 'rb-border-glow-layer';
    layer.setAttribute('aria-hidden', 'true');
    el.appendChild(layer);

    el.dataset.rbGlow = '1';
    el.dataset.rbGlowMounted = '1';
    layerEntries.set(el, { layer, proximity });

    el.addEventListener('focusin', () => {
      if (isReducedMotion()) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      layer.style.setProperty('--gx', `${(r.width * 0.72).toFixed(1)}px`);
      layer.style.setProperty('--gy', '6px');
      layer.style.setProperty('--gxp', '0.72');
      layer.style.setProperty('--gactive', '0.85');
      activeLayers.add(layer);
    });
    el.addEventListener('focusout', (e) => {
      if (!el.contains(e.relatedTarget)) {
        layer.style.setProperty('--gactive', '0');
        activeLayers.delete(layer);
      }
    });
  });
}
