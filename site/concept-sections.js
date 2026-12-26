/* ==========================================================================
   TZ AUTOMATION STUDIO — FULL-PAGE MOTION SYSTEM & SCOPED INTERACTIONS
   - Progressive enhancement scroll reveals (IntersectionObserver)
   - Choreographed Hero entrance + pointer parallax + scroll-out depth
   - 3D perspective settle & directional tab transitions in Workspace Showcase
   - Gliding vertical rail indicator in Workflow
   - Velocity 3D tilt + pointer specular spotlight on Bento cards
   - Animated SVG bezier wires + WCAG 2.2.2 Pause/Play + cycle bar in Hub
   - Smooth magnetic pull on CTA buttons + live copy checkmark feedback
   - Tiered prefers-reduced-motion support with live change listener
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var finePointerMQ = window.matchMedia('(hover: hover) and (pointer: fine)');
  function isReduced() { return reduceMQ.matches; }
  function isFinePointer() { return finePointerMQ.matches; }

  /* Enable progressive-enhancement reveal styles only once JS runs */
  root.classList.add('tzc-motion-ready');

  /* 0. Live reduced-motion preference listener */
  var onReduceChangeCallbacks = [];
  function onReduceChange(cb) { onReduceChangeCallbacks.push(cb); }
  if (reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function (e) {
      onReduceChangeCallbacks.forEach(function (cb) { cb(e.matches); });
    });
  }

  /* 1. Sync dark/light screenshots & showcase theme chip when data-theme toggles */
  var stageThemeBadge = document.getElementById('tzcStageThemeBadge');
  var stageThemeBtn = document.getElementById('tzcStageThemeBtn');
  var chipSun = stageThemeBtn ? stageThemeBtn.querySelector('.tzc-chip-sun') : null;
  var chipMoon = stageThemeBtn ? stageThemeBtn.querySelector('.tzc-chip-moon') : null;
  var headerThemeBtn = document.getElementById('btn-pub-theme-toggle');

  function syncThemeScreenshots() {
    var mode = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    if (stageThemeBadge) stageThemeBadge.textContent = mode === 'light' ? 'Light' : 'Dark';
    if (chipSun && chipMoon) {
      if (mode === 'light') {
        chipSun.setAttribute('hidden', '');
        chipMoon.removeAttribute('hidden');
      } else {
        chipMoon.setAttribute('hidden', '');
        chipSun.removeAttribute('hidden');
      }
    }
    var imgMap = {
      devices: { dark: '/assets/debloater-dark-devices.webp', light: '/assets/debloater-light-devices.webp' },
      packages: { dark: '/assets/debloater-dark-packages.webp', light: '/assets/debloater-light-packages.webp' },
      plan: { dark: '/assets/debloater-dark-plan.webp', light: '/assets/debloater-dark-plan.webp' },
      settings: { dark: '/assets/debloater-dark-settings.webp', light: '/assets/debloater-dark-settings.webp' }
    };
    document.querySelectorAll('[data-tzc-img]').forEach(function (img) {
      var name = img.getAttribute('data-tzc-img');
      var entry = imgMap[name];
      if (!entry) return;
      var target = entry[mode] || entry.dark;
      if (img.getAttribute('src') !== target) {
        img.setAttribute('src', target);
      }
    });
  }

  /* Pulse ripple on main theme toggle button */
  if (headerThemeBtn) {
    headerThemeBtn.addEventListener('click', function () {
      if (isReduced()) return;
      headerThemeBtn.classList.remove('is-pulsing');
      void headerThemeBtn.offsetWidth;
      headerThemeBtn.classList.add('is-pulsing');
      setTimeout(function () { headerThemeBtn.classList.remove('is-pulsing'); }, 450);
    });
  }

  /* Interactive theme chip inside Showcase chrome mirrors main toggle */
  if (stageThemeBtn) {
    stageThemeBtn.addEventListener('click', function () {
      if (headerThemeBtn) {
        headerThemeBtn.click();
      } else {
        var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        root.setAttribute('data-theme', next);
        root.setAttribute('data-theme-mode', next);
      }
    });
  }

  syncThemeScreenshots();
  var themeObserver = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      if (mutations[i].attributeName === 'data-theme') {
        syncThemeScreenshots();
        break;
      }
    }
  });
  themeObserver.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  /* 2. Hero Entrance Trigger (fires immediately once .pub-intro-overlay clears) */
  var heroEl = document.getElementById('pub-tgh-hero');
  function triggerHeroReady() {
    if (!heroEl || heroEl.classList.contains('is-hero-ready')) return;
    requestAnimationFrame(function () {
      heroEl.classList.add('is-hero-ready');
      document.body.classList.add('is-dock-ready');
    });
  }

  var introOverlay = document.querySelector('.pub-intro-overlay');
  if (!introOverlay || isReduced()) {
    triggerHeroReady();
  } else {
    var introDone = false;
    var checkIntro = function () {
      if (introDone) return;
      var ov = document.querySelector('.pub-intro-overlay');
      if (!ov || getComputedStyle(ov).opacity === '0' || getComputedStyle(ov).display === 'none' || getComputedStyle(ov).visibility === 'hidden') {
        introDone = true;
        triggerHeroReady();
      }
    };
    var introPoll = setInterval(checkIntro, 120);
    setTimeout(function () {
      clearInterval(introPoll);
      introDone = true;
      triggerHeroReady();
    }, 3400);
    var ovObserver = new MutationObserver(function () {
      checkIntro();
      if (introDone) {
        clearInterval(introPoll);
        ovObserver.disconnect();
      }
    });
    ovObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  /* 3. Scroll-linked Motion (rAF-batched reads -> writes, 60fps compositor only) */
  var scrollBar = document.getElementById('tzcScrollProgress');
  var stageEl = document.querySelector('.tzc-stage');
  var heroStageType = document.querySelector('.tzc-hero-stage-type');
  var scrollTicking = false;

  function updateScrollMotion() {
    scrollTicking = false;
    var sy = window.scrollY || window.pageYOffset || 0;
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var progress = Math.max(0, Math.min(1, sy / maxScroll));

    /* All reads first */
    var vh = window.innerHeight || 900;
    var heroRect = heroEl ? heroEl.getBoundingClientRect() : null;
    var stageRect = stageEl ? stageEl.getBoundingClientRect() : null;

    /* All writes second */
    if (scrollBar) {
      scrollBar.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
    }

    if (isReduced()) {
      if (heroEl) {
        heroEl.style.setProperty('--hero-scroll-y', '0px');
        heroEl.style.setProperty('--hero-scroll-op', '1');
      }
      if (stageEl) {
        stageEl.style.setProperty('--stage-rx', '0deg');
        stageEl.style.setProperty('--stage-sc', '1');
      }
      return;
    }

    /* Gentle Hero scroll-out depth hand-off */
    if (heroEl && heroStageType && heroRect) {
      var hProg = Math.max(0, Math.min(1, sy / Math.max(1, heroRect.height * 0.88)));
      var hy = (hProg * 46).toFixed(1);
      var ho = Math.max(0.18, 1 - hProg * 0.82).toFixed(3);
      heroEl.style.setProperty('--hero-scroll-y', hy + 'px');
      heroEl.style.setProperty('--hero-scroll-op', ho);
    }

    /* Gentle 3D perspective settle on Showcase stage as it enters viewport center */
    if (stageEl && stageRect) {
      var enterFrac = Math.max(0, Math.min(1, (vh * 0.92 - stageRect.top) / (vh * 0.62)));
      var eased = 1 - Math.pow(1 - enterFrac, 3);
      var rx = ((1 - eased) * 5.2).toFixed(2);
      var sc = (0.968 + eased * 0.032).toFixed(4);
      stageEl.style.setProperty('--stage-rx', rx + 'deg');
      stageEl.style.setProperty('--stage-sc', sc);
    }
  }

  window.addEventListener('scroll', function () {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScrollMotion);
    }
  }, { passive: true });
  window.addEventListener('resize', function () {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScrollMotion);
    }
  }, { passive: true });
  updateScrollMotion();
  onReduceChange(updateScrollMotion);

  /* 4. IntersectionObserver Reveals (waits for WebGL intro overlay to finish so reveals play live!) */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('[data-tzc-reveal], [data-tzc-text], [data-tzc-item], .tzc-code-trace'));
  var revealsStarted = false;
  function startReveals() {
    if (revealsStarted) return;
    revealsStarted = true;
    if ('IntersectionObserver' in window && revealEls.length) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -4% 0px' });

      revealEls.forEach(function (el) { io.observe(el); });

      /* Safety fallback so above-the-fold items never stay hidden in short viewports */
      setTimeout(function () {
        revealEls.forEach(function (el) {
          var r = el.getBoundingClientRect();
          if (r.top < (window.innerHeight || 900) * 1.15) el.classList.add('is-revealed');
        });
      }, 450);
    } else {
      revealEls.forEach(function (el) { el.classList.add('is-revealed'); });
    }
  }

  if (!root.hasAttribute('data-pub-intro') || document.body.classList.contains('is-page-entered') || isReduced()) {
    startReveals();
  } else {
    var introStateObs = new MutationObserver(function () {
      var st = root.getAttribute('data-pub-intro');
      if (st === 'fading' || !st || document.body.classList.contains('is-page-entered')) {
        introStateObs.disconnect();
        setTimeout(startReveals, 80);
      }
    });
    introStateObs.observe(root, { attributes: true, attributeFilter: ['data-pub-intro'] });
    introStateObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setTimeout(function () {
      introStateObs.disconnect();
      startReveals();
    }, 3200);
  }

  /* 5. Hero Pointer-Reactive Parallax Depth (fine pointer desktop only) */
  if (heroEl && isFinePointer()) {
    var badges = Array.prototype.slice.call(heroEl.querySelectorAll('.tzc-float-sticker'));
    var badgeDepths = [18, -16, -13, 15];
    var stickers = Array.prototype.slice.call(heroEl.querySelectorAll('.tzc-sticker'));
    var stkDepths = [7, -8];

    heroEl.addEventListener('pointermove', function (e) {
      if (isReduced()) return;
      var rect = heroEl.getBoundingClientRect();
      var nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      var ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;

      badges.forEach(function (b, idx) {
        var d = badgeDepths[idx % badgeDepths.length];
        b.style.setProperty('--badge-tx', (nx * d).toFixed(1) + 'px');
        b.style.setProperty('--badge-ty', (ny * d * 0.72).toFixed(1) + 'px');
      });
      stickers.forEach(function (s, idx) {
        var d = stkDepths[idx % stkDepths.length];
        s.style.setProperty('--stk-tx', (nx * d).toFixed(1) + 'px');
        s.style.setProperty('--stk-ty', (ny * d * 0.65).toFixed(1) + 'px');
      });
    }, { passive: true });

    heroEl.addEventListener('pointerleave', function () {
      badges.forEach(function (b) {
        b.style.setProperty('--badge-tx', '0px');
        b.style.setProperty('--badge-ty', '0px');
      });
      stickers.forEach(function (s) {
        s.style.setProperty('--stk-tx', '0px');
        s.style.setProperty('--stk-ty', '0px');
      });
    });
  }

  /* 6. Bento Cards: Velocity 3D Tilt + Pointer Specular Spotlight */
  if (isFinePointer()) {
    document.querySelectorAll('[data-tzc-tilt]').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        if (isReduced()) return;
        var rect = card.getBoundingClientRect();
        var px = (e.clientX - rect.left) / Math.max(1, rect.width);
        var py = (e.clientY - rect.top) / Math.max(1, rect.height);
        var rx = ((0.5 - py) * 3.8).toFixed(2);
        var ry = ((px - 0.5) * 4.2).toFixed(2);

        card.style.setProperty('--tilt-rx', rx + 'deg');
        card.style.setProperty('--tilt-ry', ry + 'deg');
        card.style.setProperty('--spot-x', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--spot-y', (py * 100).toFixed(1) + '%');
        card.style.setProperty('--spot-op', '1');
      }, { passive: true });

      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--tilt-rx', '0deg');
        card.style.setProperty('--tilt-ry', '0deg');
        card.style.setProperty('--spot-op', '0');
      });
    });

    /* Subtle Magnetic Pull on Closing CTA buttons & Top-Right Sign in */
    document.querySelectorAll('[data-tzc-magnetic], #pub-nav-account-cta').forEach(function (btn) {
      btn.addEventListener('pointermove', function (e) {
        if (isReduced()) return;
        var rect = btn.getBoundingClientRect();
        var dx = (e.clientX - (rect.left + rect.width / 2)) * 0.14;
        var dy = (e.clientY - (rect.top + rect.height / 2)) * 0.18;
        dx = Math.max(-5, Math.min(5, dx));
        dy = Math.max(-4, Math.min(4, dy));
        btn.style.setProperty('--mag-x', dx.toFixed(1) + 'px');
        btn.style.setProperty('--mag-y', dy.toFixed(1) + 'px');
      }, { passive: true });

      btn.addEventListener('pointerleave', function () {
        btn.style.setProperty('--mag-x', '0px');
        btn.style.setProperty('--mag-y', '0px');
      });
    });
  }

  /* 7. Reusable gliding segmented control helper (60fps batched reads -> transform) */
  function initSegmented(containerId, glideId, onSelect) {
    var container = document.getElementById(containerId);
    var glide = document.getElementById(glideId);
    if (!container || !glide) return null;
    var tabs = Array.prototype.slice.call(container.querySelectorAll('.tzc-seg-tab'));

    function moveGlide(activeBtn) {
      if (!activeBtn) return;
      requestAnimationFrame(function () {
        var cRect = container.getBoundingClientRect();
        var bRect = activeBtn.getBoundingClientRect();
        var x = bRect.left - cRect.left + container.scrollLeft - 6;
        glide.style.width = bRect.width + 'px';
        glide.style.transform = 'translateX(' + Math.max(0, x) + 'px)';
      });
    }

    var current = container.querySelector('.tzc-seg-tab[aria-selected="true"]') || tabs[0];
    var currentIndex = tabs.indexOf(current);
    moveGlide(current);

    function activate(tab, notify) {
      var nextIdx = tabs.indexOf(tab);
      var dir = nextIdx >= currentIndex ? 1 : -1;
      tabs.forEach(function (t) { t.setAttribute('aria-selected', t === tab ? 'true' : 'false'); });
      current = tab;
      currentIndex = nextIdx;
      moveGlide(tab);
      if (notify && onSelect) onSelect(tab, dir);
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () { activate(tab, true); });
    });

    /* Arrow-key navigation inside tablists */
    container.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var delta = e.key === 'ArrowRight' ? 1 : -1;
      var target = tabs[(currentIndex + delta + tabs.length) % tabs.length];
      if (target) {
        activate(target, true);
        target.focus();
      }
    });

    window.addEventListener('resize', function () { moveGlide(current); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { moveGlide(current); });
    }

    return {
      tabs: tabs,
      selectByIndex: function (idx) {
        var tab = tabs[(idx + tabs.length) % tabs.length];
        if (tab) activate(tab, true);
      },
      refresh: function () { moveGlide(current); }
    };
  }

  /* 8. Showcase Stage — Directional Slide + Omnibox Route Flip & Shimmer Sweep */
  var stageRoute = document.getElementById('tzcStageRoute');
  var stageOmnibox = document.getElementById('tzcStageOmnibox');
  var stageShots = Array.prototype.slice.call(document.querySelectorAll('[data-tzc-shot]'));

  var heroSeg = initSegmented('tzcHeroTabs', 'tzcHeroGlide', function (tab, dir) {
    var key = tab.getAttribute('data-tzc-screen');
    stageShots.forEach(function (img) {
      var isTarget = img.getAttribute('data-tzc-shot') === key;
      var wasActive = img.classList.contains('is-active');
      img.classList.remove('is-enter-from-right', 'is-enter-from-left', 'is-exit-to-left', 'is-exit-to-right');

      if (isTarget && !wasActive) {
        if (!isReduced()) {
          img.classList.add(dir >= 0 ? 'is-enter-from-right' : 'is-enter-from-left');
          void img.offsetWidth;
        }
        img.classList.remove('is-enter-from-right', 'is-enter-from-left');
        img.classList.add('is-active');
      } else if (!isTarget && wasActive) {
        img.classList.remove('is-active');
        if (!isReduced()) {
          img.classList.add(dir >= 0 ? 'is-exit-to-left' : 'is-exit-to-right');
          setTimeout(function () {
            img.classList.remove('is-exit-to-left', 'is-exit-to-right');
          }, 240);
        }
      }
    });

    if (stageRoute && key) {
      stageRoute.classList.add('is-swapping');
      if (stageOmnibox && !isReduced()) {
        stageOmnibox.classList.remove('is-sweeping');
        void stageOmnibox.offsetWidth;
        stageOmnibox.classList.add('is-sweeping');
      }
      setTimeout(function () {
        stageRoute.textContent = key;
        stageRoute.classList.remove('is-swapping');
      }, 130);
    }
  });

  var stagePrev = document.getElementById('tzcStagePrev');
  var stageNext = document.getElementById('tzcStageNext');
  if (heroSeg && stagePrev && stageNext) {
    var getHeroIdx = function () {
      return heroSeg.tabs.findIndex(function (t) { return t.getAttribute('aria-selected') === 'true'; });
    };
    stagePrev.addEventListener('click', function () { heroSeg.selectByIndex(getHeroIdx() - 1); });
    stageNext.addEventListener('click', function () { heroSeg.selectByIndex(getHeroIdx() + 1); });
  }

  /* 9. Workflow 3-Step Switcher + Gliding Vertical Active Rail */
  var wfStepsWrap = document.getElementById('tzcWfSteps');
  var wfGlide = document.getElementById('tzcWfGlide');
  var wfSteps = Array.prototype.slice.call(document.querySelectorAll('.tzc-wf-step'));

  function moveWfGlide(activeBtn) {
    if (!wfStepsWrap || !wfGlide || !activeBtn) return;
    requestAnimationFrame(function () {
      var wRect = wfStepsWrap.getBoundingClientRect();
      var bRect = activeBtn.getBoundingClientRect();
      var y = bRect.top - wRect.top;
      wfGlide.style.height = Math.max(24, bRect.height) + 'px';
      wfGlide.style.transform = 'translateY(' + Math.max(0, y) + 'px)';
    });
  }

  var activeWf = wfSteps.find(function (b) { return b.getAttribute('aria-selected') === 'true'; }) || wfSteps[0];
  moveWfGlide(activeWf);
  wfSteps.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-tzc-wf');
      activeWf = btn;
      wfSteps.forEach(function (b) { b.setAttribute('aria-selected', b === btn ? 'true' : 'false'); });
      moveWfGlide(btn);
      document.querySelectorAll('[data-tzc-wf-panel]').forEach(function (img) {
        img.classList.toggle('is-active', img.getAttribute('data-tzc-wf-panel') === target);
      });
    });
  });
  window.addEventListener('resize', function () { moveWfGlide(activeWf); });
  window.addEventListener('load', function () { setTimeout(function () { moveWfGlide(activeWf); }, 100); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { moveWfGlide(activeWf); });
  }

  /* 10. Automation Hub — Curved SVG Wires + Glow Pulses + WCAG 2.2.2 Pause + Cycle Bar */
  var hubCanvas = document.getElementById('tzcHubCanvas');
  var hubSvg = document.getElementById('tzcHubSvg');
  var hubCenter = document.getElementById('tzcHubCenter');
  var hubTitle = document.getElementById('tzcHubTitle');
  var hubDesc = document.getElementById('tzcHubDesc');
  var hubRuleText = document.getElementById('tzcHubRuleText');
  var hubCycleBar = document.getElementById('tzcHubCycleBar');
  var hubPauseBtn = document.getElementById('tzcHubPauseBtn');
  var hubSwapEls = [hubTitle, hubDesc, hubRuleText].filter(Boolean);

  var rulesOrder = ['adb', 'cli', 'mcp', 'recovery'];
  var rules = {
    adb: {
      title: 'Inspect any Android device over USB or Wi-Fi ADB.',
      desc: 'Enumerate installed packages per user profile, verify active launcher & IME roles, and keep critical modem/telephony services locked before touching a single package.',
      pill: 'USB / Wi-Fi ADB → SafetyPolicy → Snapshot',
      left: 'usb',
      right: 'disable'
    },
    cli: {
      title: 'Automate headless audits with strict exit codes.',
      desc: 'Run tz-debloater from PowerShell, bash, SSH, or CI with JSON output, plan serial/user verification, and deterministic exit codes 0 through 5.',
      pill: 'tz-debloater CLI → Plan Guard → JSON',
      left: 'terminal',
      right: 'exit'
    },
    mcp: {
      title: 'Connect AI agents safely via stdio MCP.',
      desc: 'Expose 9 typed tools over JSON-RPC 2.0 with dry_run: true by default. Live mutations require both confirm: true and an exact device serial match.',
      pill: 'MCP Client → Dry-Run Gate → Typed Tool',
      left: 'agent',
      right: 'verified'
    },
    recovery: {
      title: 'Rollback every change from an atomic local journal.',
      desc: 'Every disable and user-scoped uninstall writes a pre-change snapshot to local JSON so one click or CLI command restores packages cleanly.',
      pill: 'Local Journal → Snapshot → Restore',
      left: 'journal',
      right: 'restored'
    }
  };

  var activeRule = 'adb';
  var hubUserPaused = false;
  var hubHoverPaused = false;
  var hubCycleTimer = null;
  var CYCLE_MS = 4600;

  function drawHubWires() {
    if (!hubCanvas || !hubSvg || !hubCenter) return;
    var cRect = hubCanvas.getBoundingClientRect();
    var midRect = hubCenter.getBoundingClientRect();
    if (cRect.width < 10 || window.innerWidth <= 980) {
      hubSvg.innerHTML = '';
      return;
    }

    hubSvg.setAttribute('viewBox', '0 0 ' + cRect.width + ' ' + cRect.height);
    var midLeftX = midRect.left - cRect.left;
    var midRightX = midRect.right - cRect.left;
    var midCenterY = midRect.top - cRect.top + midRect.height / 2;

    var ns = 'http://www.w3.org/2000/svg';
    hubSvg.innerHTML = '';

    var leftNodes = Array.prototype.slice.call(hubCanvas.querySelectorAll('.tzc-hub-col--left .tzc-hub-node'));
    var rightNodes = Array.prototype.slice.call(hubCanvas.querySelectorAll('.tzc-hub-col--right .tzc-hub-node'));

    function addWire(d, isActive, isOutbound) {
      var track = document.createElementNS(ns, 'path');
      track.setAttribute('d', d);
      track.setAttribute('class', 'tzc-ah-track' + (isActive ? ' is-active' : ''));
      hubSvg.appendChild(track);

      var pulse = document.createElementNS(ns, 'path');
      pulse.setAttribute('d', d);
      pulse.setAttribute('class', 'tzc-ah-pulse' + (isOutbound ? ' is-outbound' : '') + (isActive ? ' is-active' : ''));
      hubSvg.appendChild(pulse);
    }

    leftNodes.forEach(function (node, i) {
      var r = node.getBoundingClientRect();
      var x1 = r.right - cRect.left;
      var y1 = r.top - cRect.top + r.height / 2;
      var x2 = midLeftX;
      var y2 = midCenterY + (i - 1.5) * 26;
      var cx = x1 + (x2 - x1) * 0.52;
      var d = 'M ' + x1 + ' ' + y1 + ' C ' + cx + ' ' + y1 + ', ' + cx + ' ' + y2 + ', ' + x2 + ' ' + y2;
      addWire(d, node.getAttribute('data-tzc-node') === rules[activeRule].left, false);
    });

    rightNodes.forEach(function (node, i) {
      var r = node.getBoundingClientRect();
      var x1 = midRightX;
      var y1 = midCenterY + (i - 1.5) * 26;
      var x2 = r.left - cRect.left;
      var y2 = r.top - cRect.top + r.height / 2;
      var cx = x1 + (x2 - x1) * 0.48;
      var d = 'M ' + x1 + ' ' + y1 + ' C ' + cx + ' ' + y1 + ', ' + cx + ' ' + y2 + ', ' + x2 + ' ' + y2;
      addWire(d, node.getAttribute('data-tzc-node') === rules[activeRule].right, true);
    });
  }

  function restartHubCycle() {
    if (hubCycleTimer) { clearTimeout(hubCycleTimer); hubCycleTimer = null; }
    if (!hubCycleBar) return;
    hubCycleBar.classList.remove('is-running');
    if (hubUserPaused || hubHoverPaused || isReduced()) return;
    void hubCycleBar.offsetWidth;
    hubCycleBar.classList.add('is-running');
    hubCycleTimer = setTimeout(function () {
      if (hubUserPaused || hubHoverPaused || isReduced() || !hubSeg) return;
      var nextIdx = (rulesOrder.indexOf(activeRule) + 1) % rulesOrder.length;
      hubSeg.selectByIndex(nextIdx);
    }, CYCLE_MS);
  }

  function applyRule(ruleKey, animateText) {
    var r = rules[ruleKey];
    if (!r) return;
    activeRule = ruleKey;

    if (animateText && !isReduced()) {
      hubSwapEls.forEach(function (el) { el.classList.add('is-fading'); });
      setTimeout(function () {
        if (hubTitle) hubTitle.textContent = r.title;
        if (hubDesc) hubDesc.textContent = r.desc;
        if (hubRuleText) hubRuleText.textContent = r.pill;
        hubSwapEls.forEach(function (el) { el.classList.remove('is-fading'); });
        drawHubWires();
      }, 150);
    } else {
      if (hubTitle) hubTitle.textContent = r.title;
      if (hubDesc) hubDesc.textContent = r.desc;
      if (hubRuleText) hubRuleText.textContent = r.pill;
    }

    document.querySelectorAll('[data-tzc-node]').forEach(function (node) {
      var id = node.getAttribute('data-tzc-node');
      node.classList.toggle('is-active', id === r.left || id === r.right);
    });
    drawHubWires();
    restartHubCycle();
  }

  var hubSeg = initSegmented('tzcHubTabs', 'tzcHubGlide', function (tab) {
    applyRule(tab.getAttribute('data-tzc-rule'), true);
  });

  document.querySelectorAll('[data-tzc-node]').forEach(function (node) {
    node.addEventListener('click', function () {
      var nid = node.getAttribute('data-tzc-node');
      var idx = rulesOrder.findIndex(function (k) { return rules[k].left === nid || rules[k].right === nid; });
      if (idx >= 0 && hubSeg) hubSeg.selectByIndex(idx);
    });
  });

  if (hubPauseBtn) {
    var pauseIcon = hubPauseBtn.querySelector('.tzc-icon-pause');
    var playIcon = hubPauseBtn.querySelector('.tzc-icon-play');
    hubPauseBtn.addEventListener('click', function () {
      hubUserPaused = !hubUserPaused;
      hubPauseBtn.setAttribute('aria-pressed', hubUserPaused ? 'true' : 'false');
      hubPauseBtn.setAttribute('aria-label', hubUserPaused ? 'Resume auto-cycling automation rules' : 'Pause auto-cycling automation rules');
      hubPauseBtn.setAttribute('title', hubUserPaused ? 'Resume auto-cycle' : 'Pause auto-cycle');
      if (pauseIcon && playIcon) {
        if (hubUserPaused) {
          pauseIcon.setAttribute('hidden', '');
          playIcon.removeAttribute('hidden');
        } else {
          playIcon.setAttribute('hidden', '');
          pauseIcon.removeAttribute('hidden');
        }
      }
      restartHubCycle();
    });
  }

  var hubSection = document.getElementById('automation-hub');
  if (hubSection) {
    hubSection.addEventListener('mouseenter', function () { hubHoverPaused = true; restartHubCycle(); });
    hubSection.addEventListener('mouseleave', function () { hubHoverPaused = false; restartHubCycle(); });
    hubSection.addEventListener('focusin', function () { hubHoverPaused = true; restartHubCycle(); });
    hubSection.addEventListener('focusout', function () { hubHoverPaused = false; restartHubCycle(); });
  }
  onReduceChange(restartHubCycle);

  applyRule('adb', false);
  window.addEventListener('resize', drawHubWires);
  window.addEventListener('load', function () { setTimeout(drawHubWires, 120); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { setTimeout(drawHubWires, 80); });
  }

  /* 11. FAQ Accordion (grid 0fr -> 1fr + smooth text reveal + rotated icon) */
  var faqItems = Array.prototype.slice.call(document.querySelectorAll('.tzc-faq-item'));
  faqItems.forEach(function (item) {
    var trigger = item.querySelector('.tzc-faq-trigger');
    if (!trigger) return;
    trigger.addEventListener('click', function () {
      var willOpen = !item.classList.contains('is-open');
      faqItems.forEach(function (other) {
        other.classList.remove('is-open');
        var t = other.querySelector('.tzc-faq-trigger');
        if (t) t.setAttribute('aria-expanded', 'false');
      });
      if (willOpen) {
        item.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });

  /* 12. Webhook Copy Button with Checkmark Micro-Feedback */
  var copyBtn = document.getElementById('tzcCopyWebhookBtn');
  var copyLabel = document.getElementById('tzcCopyWebhookLabel');
  if (copyBtn && copyLabel) {
    var copyIconEl = copyBtn.querySelector('.tzc-copy-icon');
    var defaultIconSvg = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    var checkIconSvg = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>';
    var copyTimer = null;

    copyBtn.addEventListener('click', function () {
      var payload = 'tz-debloater plan --intent trackers --json > plan.json\ntz-debloater apply --plan plan.json -y\ntz-debloater restore --latest -y';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload).catch(function () {});
      }
      copyBtn.classList.add('is-copied');
      copyLabel.textContent = 'Copied';
      if (copyIconEl) copyIconEl.innerHTML = checkIconSvg;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        copyBtn.classList.remove('is-copied');
        copyLabel.textContent = 'Copy';
        if (copyIconEl) copyIconEl.innerHTML = defaultIconSvg;
      }, 1700);
    });
  }

  /* 13. Smooth Back-to-Top / Anchor Scrolling honoring prefers-reduced-motion */
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener('click', function (e) {
      var href = anchor.getAttribute('href');
      if (!href || href.length < 2) return;
      var target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: isReduced() ? 'auto' : 'smooth', block: 'start' });
    });
  });
})();


/* ==========================================================================
   14. KINETIC TYPOGRAPHY ENGINE (CHAR SPLIT · WORD SPLIT · LIVE TYPEWRITER)
   Screen-reader safe: parent aria-label + split fragments aria-hidden.
   ========================================================================== */
(function () {
  'use strict';

  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  function isReduced() { return reduceMQ.matches; }

  /* A. Per-character split for `TZ Automation` brand text (26ms stagger) */
  document.querySelectorAll('[data-tzc-chars]').forEach(function (el) {
    var raw = el.textContent || '';
    if (!raw || el.getAttribute('data-split-done')) return;
    el.setAttribute('data-split-done', '1');
    var frag = document.createDocumentFragment();
    var idx = 0;
    for (var i = 0; i < raw.length; i++) {
      var ch = raw[i];
      if (ch === ' ') {
        frag.appendChild(document.createTextNode('\u00A0'));
        continue;
      }
      var span = document.createElement('span');
      span.className = 'tzc-char';
      span.textContent = ch;
      span.style.setProperty('--chd', (60 + idx * 24) + 'ms');
      span.setAttribute('aria-hidden', 'true');
      frag.appendChild(span);
      idx++;
    }
    el.textContent = '';
    el.appendChild(frag);
  });

  /* B. Auto word-split for ALL section headings (`h2[data-tzc-text]`) preserving <em> italics */
  function splitHeadingWords(el) {
    if (el.getAttribute('data-split-done') || isReduced()) return;
    var fullText = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!fullText) return;
    el.setAttribute('aria-label', fullText);
    el.setAttribute('data-split-done', '1');

    var wordIndex = 0;
    function wrapTextNodes(node, isItalic) {
      var out = document.createDocumentFragment();
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var parts = child.nodeValue.split(/(\s+)/);
          parts.forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) {
              out.appendChild(document.createTextNode(' '));
            } else {
              var mask = document.createElement('span');
              mask.className = 'tzc-sw-mask';
              mask.setAttribute('aria-hidden', 'true');
              var inner = document.createElement(isItalic ? 'em' : 'span');
              inner.className = 'tzc-sw-in';
              inner.textContent = part;
              inner.style.setProperty('--swd', Math.min(wordIndex * 36, 480) + 'ms');
              mask.appendChild(inner);
              out.appendChild(mask);
              wordIndex++;
            }
          });
        } else if (child.nodeType === 1) {
          var italic = isItalic || child.tagName.toLowerCase() === 'em';
          out.appendChild(wrapTextNodes(child, italic));
        }
      });
      return out;
    }

    var built = wrapTextNodes(el, false);
    el.textContent = '';
    el.appendChild(built);
    el.classList.add('is-word-split');
  }

  document.querySelectorAll('h1[data-tzc-text], h2[data-tzc-text]').forEach(splitHeadingWords);

  /* C. Live Typewriter Engine on Hero line 2 (`every DM.` → `every Reel.` → `every reply.` → `every drop.`) */
  var typeEl = document.getElementById('tzcTypeTarget');
  var caretEl = document.querySelector('.tzc-type-caret');
  var phrases = ['every device.', 'every tracker.', 'every profile.', 'with rollback.'];
  var pIdx = 0;
  var cIdx = phrases[0].length;
  var deleting = false;
  var started = false;
  var typeTimer = null;

  function tickTypewriter() {
    if (!typeEl || isReduced()) {
      if (typeEl) typeEl.textContent = phrases[0];
      return;
    }
    var current = phrases[pIdx];
    if (!deleting) {
      cIdx++;
      typeEl.textContent = current.slice(0, cIdx);
      if (caretEl) caretEl.classList.add('is-typing');
      if (cIdx >= current.length) {
        if (caretEl) caretEl.classList.remove('is-typing');
        deleting = true;
        typeTimer = setTimeout(tickTypewriter, 2200);
        return;
      }
      typeTimer = setTimeout(tickTypewriter, 62 + Math.random() * 28);
    } else {
      cIdx--;
      typeEl.textContent = current.slice(0, cIdx);
      if (caretEl) caretEl.classList.add('is-typing');
      if (cIdx <= 0) {
        deleting = false;
        pIdx = (pIdx + 1) % phrases.length;
        if (caretEl) caretEl.classList.remove('is-typing');
        typeTimer = setTimeout(tickTypewriter, 260);
        return;
      }
      typeTimer = setTimeout(tickTypewriter, 36);
    }
  }

  function startTypewriterOnce() {
    if (started || !typeEl || isReduced()) return;
    started = true;
    /* Wait for Hero entrance to settle so typing feels deliberate */
    typeTimer = setTimeout(function () {
      deleting = true;
      tickTypewriter();
    }, 2400);
  }

  var hero = document.getElementById('pub-tgh-hero');
  if (hero && hero.classList.contains('is-hero-ready')) {
    startTypewriterOnce();
  } else if (hero) {
    var hObs = new MutationObserver(function () {
      if (hero.classList.contains('is-hero-ready')) {
        hObs.disconnect();
        startTypewriterOnce();
      }
    });
    hObs.observe(hero, { attributes: true, attributeFilter: ['class'] });
  }

  if (reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function (e) {
      if (e.matches) {
        if (typeTimer) clearTimeout(typeTimer);
        if (typeEl) typeEl.textContent = phrases[0];
      } else if (!started) {
        startTypewriterOnce();
      }
    });
  }
})();


/* ==========================================================================
   15. SUBPAGE MOBILE DRAWER & GENERIC COPY BUTTONS
   ========================================================================== */
(function () {
  'use strict';

  var mobBtn = document.getElementById('tzsMobMenuBtn');
  var mobDrawer = document.getElementById('tzsMobDrawer');
  if (mobBtn && mobDrawer) {
    mobBtn.addEventListener('click', function () {
      var isHidden = mobDrawer.hasAttribute('hidden');
      if (isHidden) {
        mobDrawer.removeAttribute('hidden');
        mobBtn.setAttribute('aria-expanded', 'true');
      } else {
        mobDrawer.setAttribute('hidden', '');
        mobBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !mobDrawer.hasAttribute('hidden')) {
        mobDrawer.setAttribute('hidden', '');
        mobBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  document.querySelectorAll('[data-tzs-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var txt = btn.getAttribute('data-tzs-copy') || '';
      var label = btn.querySelector('span');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(function () {});
      }
      btn.classList.add('is-copied');
      if (label) label.textContent = 'Copied';
      setTimeout(function () {
        btn.classList.remove('is-copied');
        if (label) label.textContent = 'Copy';
      }, 1600);
    });
  });

  /* Ensure subpage utility dock is immediately visible */
  if (document.body.classList.contains('tzs-sub-body')) {
    document.body.classList.add('is-dock-ready');
  }

  /* Download page OS platform filter tabs */
  document.querySelectorAll('[data-tzd-os-group]').forEach(function (group) {
    var btns = Array.prototype.slice.call(group.querySelectorAll('[data-os-tab]'));
    var grid = document.querySelector('[data-os-grid="' + group.getAttribute('data-tzd-os-group') + '"]');
    if (!grid) return;
    var cards = Array.prototype.slice.call(grid.querySelectorAll('[data-os]'));
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-os-tab') || 'all';
        btns.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        cards.forEach(function (card) {
          var os = card.getAttribute('data-os') || '';
          card.hidden = target !== 'all' && os !== target;
        });
      });
    });
  });
})();
