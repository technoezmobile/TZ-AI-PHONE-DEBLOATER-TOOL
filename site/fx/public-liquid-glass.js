import {
  LG_BOX,
  LG_FRAG,
  LG_LOOKS,
  LG_OUTRO,
  LG_TEX,
  LG_VERT,
  TZRB_GLASS_MARK_SVG,
  lgClamp01,
  lgEndOf,
  lgFrameAt,
  lgLoadLogo,
} from './public-liquid-glass-shader.js';

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function observeCanvasResize(target, canvas, gl, maxDpr = 2) {
  let rafId = 0;
  const applyResize = () => {
    rafId = 0;
    const rect = target.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const nextW = Math.max(1, Math.round(rect.width * dpr));
    const nextH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
      gl.viewport(0, 0, nextW, nextH);
    }
  };
  applyResize();
  if (typeof ResizeObserver !== 'function') return null;
  const ro = new ResizeObserver(() => {
    if (!rafId) rafId = window.requestAnimationFrame(applyResize);
  });
  ro.observe(target);
  return ro;
}

export function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export function createLiquidGlassRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
  if (!gl) return null;
  const program = createProgram(gl, LG_VERT, LG_FRAG);
  if (!program) return null;
  gl.useProgram(program);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const info = gl.getActiveUniform(program, i);
    if (info) U[info.name] = gl.getUniformLocation(program, info.name);
  }

  const sdfTex = gl.createTexture();
  const colTex = gl.createTexture();
  if (U.uSdf) gl.uniform1i(U.uSdf, 0);
  if (U.uCol) gl.uniform1i(U.uCol, 1);
  let hasLogo = false;

  const setTexParams = (minFilter) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  function setLogo(logoData) {
    if (gl.isContextLost()) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sdfTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, LG_TEX, LG_TEX, 0, gl.RED, gl.FLOAT, logoData.sdf);
    setTexParams(gl.LINEAR);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, colTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, logoData.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    setTexParams(gl.LINEAR_MIPMAP_LINEAR);
    hasLogo = gl.getError() === gl.NO_ERROR;
  }

  function render(fr, w, h, tilePx) {
    if (!hasLogo || gl.isContextLost()) return;
    gl.viewport(0, 0, w, h);
    if (U.uCenter) gl.uniform2f(U.uCenter, w / 2, h / 2);
    if (U.uTile) gl.uniform1f(U.uTile, tilePx);
    if (U.uTexSize) gl.uniform1f(U.uTexSize, LG_TEX);
    if (U.uBoxFrac) gl.uniform1f(U.uBoxFrac, LG_BOX);
    for (const k in fr) {
      if (typeof fr[k] === 'number' && U[k]) gl.uniform1f(U[k], fr[k]);
    }
    if (U.uBg) gl.uniform3fv(U.uBg, fr.uBg);
    if (U.uPlateCol) gl.uniform3fv(U.uPlateCol, fr.uPlateCol);
    if (U.uLogoCol) gl.uniform3fv(U.uLogoCol, fr.uLogoCol);
    if (U.uLogoOff) gl.uniform2fv(U.uLogoOff, fr.uLogoOff);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function dispose() {
    try {
      gl.deleteTexture(sdfTex);
      gl.deleteTexture(colTex);
      gl.deleteBuffer(vbo);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore teardown errors
    }
  }

  return { setLogo, render, dispose };
}

/**
 * Shared Liquid Glass engine controller for both the /about studio stage
 * and the homepage first-visit intro loading overlay.
 */
export function mountLiquidGlassEngine(container, existingCanvas, opts = {}) {
  const settings = {
    ...(LG_LOOKS[opts.look === 'dark' ? 'dark' : 'light']),
    ...(opts.settings || {}),
  };
  const speed = typeof opts.speed === 'number' && opts.speed > 0 ? opts.speed : 1;
  const loop = Boolean(opts.loop);
  const alwaysVisible = Boolean(opts.alwaysVisible);
  const settleHoldMs = typeof opts.settleHoldMs === 'number' ? opts.settleHoldMs : 180;
  const canvas = existingCanvas || document.createElement('canvas');

  let renderer = null;
  try {
    renderer = createLiquidGlassRenderer(canvas);
  } catch {
    renderer = null;
  }
  if (!renderer) {
    opts.onFailure?.('no-webgl');
    return null;
  }

  const reduceMotion = prefersReducedMotion();
  let logo = null;
  let time = reduceMotion ? 1.4 : 0;
  let playing = !reduceMotion;
  let pauseLeft = 0;
  let outro = 0;
  let dirty = true;
  let visible = alwaysVisible;
  let lost = false;
  let disposed = false;
  let raf = 0;
  let roRaf = 0;
  let settleTimer = 0;
  let completeNotified = false;
  let firstFrameDrawn = false;
  let last = performance.now();

  function tick(now) {
    raf = 0;
    if (disposed || lost) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const end = lgEndOf(settings);

    if (playing && logo) {
      if (pauseLeft > 0) {
        pauseLeft -= dt;
        const was = outro;
        outro = lgClamp01(1 - pauseLeft / LG_OUTRO);
        if (pauseLeft <= 0) {
          pauseLeft = 0;
          outro = 0;
          time = 0;
        }
        if (outro !== was || time === 0) dirty = true;
      } else {
        time += dt * speed;
        if (time >= end) {
          time = end;
          if (loop) {
            pauseLeft = Math.max(0.05, settings.hold) + LG_OUTRO;
          } else {
            playing = false;
            if (!completeNotified) {
              completeNotified = true;
              opts.onSettled?.();
              if (opts.onComplete) {
                settleTimer = window.setTimeout(() => {
                  settleTimer = 0;
                  if (!disposed) opts.onComplete();
                }, settleHoldMs);
              }
            }
          }
        }
        dirty = true;
      }
    }

    if (dirty && logo && renderer && !lost) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cw = canvas.clientWidth || container.clientWidth || window.innerWidth;
      const ch = canvas.clientHeight || container.clientHeight || window.innerHeight;
      const w = Math.max(1, Math.round(cw * dpr));
      const h = Math.max(1, Math.round(ch * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const tile = Math.min(settings.tileSize, Math.min(cw, ch) / 1.75);
      renderer.render(lgFrameAt(Math.min(time, end), settings, outro), w, h, tile * dpr);
      dirty = false;
      if (!firstFrameDrawn) {
        firstFrameDrawn = true;
        opts.onFirstFrame?.();
      }
    }

    if (visible && playing && logo && !lost && !disposed) {
      raf = window.requestAnimationFrame(tick);
    }
  }

  function kick() {
    if (disposed || raf || !visible || lost) return;
    last = performance.now();
    raf = window.requestAnimationFrame(tick);
  }

  const io = !alwaysVisible && typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(([entry]) => {
        visible = Boolean(entry?.isIntersecting);
        if (visible) kick();
        else if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      })
    : null;
  io?.observe(container);

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
        if (disposed) return;
        if (!roRaf) {
          roRaf = window.requestAnimationFrame(() => {
            roRaf = 0;
            dirty = true;
            kick();
          });
        }
      })
    : null;
  ro?.observe(container);

  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    opts.onFailure?.('context-lost');
  };
  const onRestored = () => {
    lost = false;
    try {
      renderer = createLiquidGlassRenderer(canvas);
      if (renderer && logo) renderer.setLogo(logo);
    } catch {
      opts.onFailure?.('context-restore-failed');
      return;
    }
    dirty = true;
    kick();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  lgLoadLogo(opts.logo || TZRB_GLASS_MARK_SVG).then(
    (data) => {
      if (disposed || !renderer) return;
      logo = data;
      renderer.setLogo(data);
      if (!reduceMotion) {
        time = 0;
        playing = true;
        pauseLeft = 0;
        outro = 0;
        completeNotified = false;
      }
      dirty = true;
      kick();
    },
    () => {
      if (!disposed) opts.onFailure?.('logo-error');
    },
  );

  return {
    replay() {
      if (disposed) return;
      if (settleTimer) {
        window.clearTimeout(settleTimer);
        settleTimer = 0;
      }
      time = 0;
      playing = true;
      pauseLeft = 0;
      outro = 0;
      completeNotified = false;
      dirty = true;
      if (logo) kick();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      if (roRaf) window.cancelAnimationFrame(roRaf);
      if (settleTimer) window.clearTimeout(settleTimer);
      io?.disconnect();
      ro?.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
      renderer = null;
      if (opts.removeCanvasOnDispose) canvas.remove();
    },
  };
}

export function initLiquidGlassReveals() {
  document.querySelectorAll('[data-liquid-glass-stage]').forEach((stage) => {
    const canvas = stage.querySelector('[data-lg-canvas]');
    if (!canvas) return;
    if (prefersReducedMotion()) {
      stage.dataset.lgFallback = 'reduced-motion';
      return;
    }

    const engine = mountLiquidGlassEngine(stage, canvas, {
      logo: TZRB_GLASS_MARK_SVG,
      look: 'light',
      loop: false,
      settings: {
        background: '#e9e9eb',
        logoColor: '#0e1428',
        logoScale: 0.62,
        finalScale: 0.82,
        startZoom: 2.3,
      },
      onSettled() {
        stage.dataset.lgState = 'settled';
      },
      onFailure(reason) {
        stage.dataset.lgFallback = reason || 'shader-error';
      },
    });
    if (!engine) return;

    const triggerReplay = () => {
      stage.dataset.lgState = 'replaying';
      engine.replay();
    };
    stage.addEventListener('click', triggerReplay);
    stage.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerReplay();
      }
    });
  });
}

export function initHomepageIntroOverlay() {
  const overlay = document.getElementById('pub-intro-overlay');
  if (!overlay) return;

  const root = document.documentElement;
  const emitIntroCleared = () => {
    try {
      window.dispatchEvent(new CustomEvent('tzrb:pub-intro-cleared'));
    } catch {}
  };
  const dismiss = typeof window.__tzrbIntroDismiss === 'function'
    ? window.__tzrbIntroDismiss
    : (reason, onUnmounted) => {
        if (root.dataset.pubIntro === 'pending') {
          root.dataset.pubIntro = 'fading';
          overlay.setAttribute('aria-hidden', 'true');
          emitIntroCleared();
          window.setTimeout(() => {
            try { onUnmounted?.(); } catch {}
            delete root.dataset.pubIntro;
            overlay.remove();
          }, reason === 'immediate' ? 0 : 440);
        } else {
          try { onUnmounted?.(); } catch {}
          delete root.dataset.pubIntro;
          overlay.remove();
          emitIntroCleared();
        }
      };

  // Already skipped / reload / Back navigation: ensure overlay stays unmounted
  if (root.dataset.pubIntro !== 'pending' || prefersReducedMotion()) {
    delete root.dataset.pubIntro;
    overlay.remove();
    emitIntroCleared();
    return;
  }

  const canvas = overlay.querySelector('[data-intro-canvas]');
  if (!canvas) {
    dismiss('immediate');
    return;
  }

  window.__tzrbIntroStarted = true;
  const resolvedTheme = root.dataset.theme === 'light' ? 'light' : 'dark';
  const preventWheelScroll = (e) => {
    if (root.dataset.pubIntro === 'pending') e.preventDefault();
  };
  overlay.addEventListener('wheel', preventWheelScroll, { passive: false });

  let engine = null;
  let cleanedUp = false;
  const cleanupAndDismiss = (reason) => {
    if (cleanedUp) return;
    cleanedUp = true;
    overlay.removeEventListener('wheel', preventWheelScroll);
    const releaseEngine = () => {
      engine?.dispose();
      engine = null;
    };
    dismiss(reason, releaseEngine);
  };
  window.__tzrbIntroFinish = cleanupAndDismiss;

  const settings = resolvedTheme === 'light'
    ? {
        tileSize: 272,
        logoScale: 0.62,
        finalScale: 0.82,
        startZoom: 2.3,
        background: '#f3f1ff',
        logoColor: '#121536',
      }
    : {
        tileSize: 272,
        logoScale: 0.64,
        finalScale: 0.84,
        startZoom: 2.2,
        dispersion: 1.35,
        colorBleed: 0.75,
        tilt: 0.25,
        background: '#080c24',
        plateColor: '#121842',
        logoColor: '#f5f3ff',
      };

  engine = mountLiquidGlassEngine(overlay, canvas, {
    logo: TZRB_GLASS_MARK_SVG,
    look: resolvedTheme,
    loop: false,
    alwaysVisible: true,
    settleHoldMs: 180,
    removeCanvasOnDispose: true,
    settings,
    onFirstFrame() {
      overlay.dataset.introReady = 'true';
    },
    onComplete() {
      cleanupAndDismiss('complete');
    },
    onFailure() {
      cleanupAndDismiss('fallback');
    },
  });

  if (!engine) {
    cleanupAndDismiss('no-webgl');
  }
}
