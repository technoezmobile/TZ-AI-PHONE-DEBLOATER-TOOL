/**
 * TZ Automation Studio — Lightweight Scroll Effects & Keyboard Tab Navigation
 * Zero dependencies. Batched rAF reads -> writes. Compositor-only transform/opacity.
 *
 * Implements (from 20 Scroll Effects Pt. 2):
 *  - #6 Expanding Stage (#workspace-preview .tzc-stage)
 *  - #8 Timeline Fill (#workflow .tzc-wf-steps)
 *  - #10 Zigzag Slide-in (.tzs-zigzag-left / .tzs-zigzag-right)
 *  - #12 3D Tilt Flatten (#capabilities grid / bento)
 *  - #3 Scale-up Headline (#closing .tzc-title)
 *  - #13 Section Dots rail on homepage
 *  - #16 Sticky CTA bottom pill after scrolling past hero (hides over footer)
 * Plus roving arrow-key navigation for [role="tablist"] controls.
 */
(function () {
  'use strict';

  function isReducedMotion() {
    if (document.documentElement.getAttribute('data-reduce-motion') === 'true') {
      return true;
    }
    try {
      if (localStorage.getItem('tz_reduce_motion') === 'true') return true;
    } catch (_) {
      // ignore
    }
    return Boolean(
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function initMotionFlagSync() {
    try {
      if (localStorage.getItem('tz_reduce_motion') === 'true') {
        document.documentElement.setAttribute('data-reduce-motion', 'true');
      }
    } catch (_) {
      // ignore
    }
    window.addEventListener('storage', function (e) {
      if (e.key === 'tz_reduce_motion') {
        document.documentElement.setAttribute(
          'data-reduce-motion',
          e.newValue === 'true' ? 'true' : 'false'
        );
      }
    });
  }

  function initKeyboardTablists() {
    var tablists = document.querySelectorAll('[role="tablist"]');
    tablists.forEach(function (list) {
      list.addEventListener('keydown', function (e) {
        var key = e.key;
        if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') {
          return;
        }
        var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
        if (tabs.length === 0) return;
        var idx = tabs.indexOf(document.activeElement);
        if (idx === -1) return;
        e.preventDefault();
        var nextIdx = idx;
        if (key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (key === 'Home') nextIdx = 0;
        else if (key === 'End') nextIdx = tabs.length - 1;
        tabs[nextIdx].focus();
        tabs[nextIdx].click();
      });
    });
  }

  function initWorkflowTimelineFill() {
    var steps = document.querySelector('#workflow .tzc-wf-steps');
    if (!steps || steps.querySelector('.tzs-wf-progress-rail')) return;

    var rail = document.createElement('span');
    rail.className = 'tzs-wf-progress-rail';
    rail.setAttribute('aria-hidden', 'true');
    var fill = document.createElement('span');
    fill.className = 'tzs-wf-progress-fill';
    rail.appendChild(fill);
    steps.appendChild(rail);

    return steps;
  }

  function initZigzagReveals() {
    var nodes = document.querySelectorAll('.tzs-zigzag-left, .tzs-zigzag-right');
    if (!nodes.length) return;
    if (isReducedMotion() || typeof IntersectionObserver !== 'function') {
      nodes.forEach(function (n) { n.classList.add('is-inview'); });
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-inview');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.16, rootMargin: '0px 0px -40px 0px' }
    );
    nodes.forEach(function (n) { io.observe(n); });
  }

  function initSectionDots() {
    if (!document.body.classList.contains('tzs-home-body')) return;
    var defs = [
      { id: 'pub-tgh-hero', label: 'Intro' },
      { id: 'workspace-preview', label: 'Console preview' },
      { id: 'workflow', label: 'Workflow' },
      { id: 'capabilities', label: 'Capabilities' },
      { id: 'automation-hub', label: 'Automation hub' },
      { id: 'faq', label: 'FAQ' },
      { id: 'closing', label: 'Get started' },
    ];
    var targets = defs
      .map(function (d) { return { el: document.getElementById(d.id), label: d.label, id: d.id }; })
      .filter(function (d) { return Boolean(d.el); });
    if (targets.length < 3) return;

    var nav = document.createElement('nav');
    nav.className = 'tzs-section-dots';
    nav.setAttribute('aria-label', 'Page sections');

    var buttons = targets.map(function (t, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tzs-section-dot' + (i === 0 ? ' is-active' : '');
      btn.setAttribute('aria-label', 'Jump to ' + t.label);
      btn.innerHTML = '<span class="tzs-section-dot-label" aria-hidden="true">' + t.label + '</span>';
      btn.addEventListener('click', function () {
        t.el.scrollIntoView({
          behavior: isReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        });
      });
      nav.appendChild(btn);
      return btn;
    });

    document.body.appendChild(nav);

    if (typeof IntersectionObserver !== 'function') return;

    var setActive = function (activeIdx) {
      buttons.forEach(function (b, idx) {
        var active = idx === activeIdx;
        b.classList.toggle('is-active', active);
        if (active) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    };

    var sectionIo = new IntersectionObserver(
      function (entries) {
        var best = null;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          if (!best || entry.intersectionRatio > best.intersectionRatio) best = entry;
        });
        if (!best) return;
        var idx = targets.findIndex(function (t) { return t.el === best.target; });
        if (idx >= 0) setActive(idx);
      },
      { threshold: [0.25, 0.5, 0.75] }
    );
    targets.forEach(function (t) { sectionIo.observe(t.el); });

    return nav;
  }

  function initStickyCta() {
    if (!document.body.classList.contains('tzs-home-body')) return;
    var hero = document.getElementById('pub-tgh-hero');
    var footer = document.querySelector('footer.tzc-footer');
    if (!hero || !footer) return;

    var bar = document.createElement('div');
    bar.className = 'tzs-sticky-cta';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Quick launch');
    bar.innerHTML =
      '<span class="tzs-sticky-cta-text">Ready to clean Android safely?</span>' +
      '<a class="tzs-sticky-cta-btn" href="/download/">Download v1.1.0</a>';
    document.body.appendChild(bar);

    var pastHero = false;
    var atFooter = false;
    var update = function () {
      bar.classList.toggle('is-visible', pastHero && !atFooter);
    };

    if (typeof IntersectionObserver !== 'function') return bar;

    var heroIo = new IntersectionObserver(
      function (entries) {
        pastHero = !entries[0].isIntersecting && entries[0].boundingClientRect.bottom < 80;
        update();
      },
      { threshold: 0.05 }
    );
    heroIo.observe(hero);

    var footerIo = new IntersectionObserver(
      function (entries) {
        atFooter = entries[0].isIntersecting;
        update();
      },
      { threshold: 0.05 }
    );
    footerIo.observe(footer);

    return bar;
  }

  function initScrollLinkedTransforms(dotsNav, workflowSteps) {
    var stage = document.querySelector('#workspace-preview .tzc-stage');
    var capGrid = document.querySelector('#capabilities .tzc-cap-grid, #capabilities .tzc-bento, #capabilities > div:nth-child(2)');
    var closingTitle = document.querySelector('#closing .tzc-title');

    if (stage) stage.classList.add('tzs-scroll-expand');
    if (capGrid) capGrid.classList.add('tzs-scroll-tilt');
    if (closingTitle) closingTitle.classList.add('tzs-scroll-scale-headline');

    var ticking = false;

    function updateFrame() {
      ticking = false;
      var vh = window.innerHeight || 900;
      var sy = window.scrollY || 0;

      if (dotsNav) {
        dotsNav.classList.toggle('is-visible', sy > vh * 0.45);
      }

      if (isReducedMotion()) {
        if (stage) stage.style.setProperty('--tzs-expand', '1');
        if (capGrid) capGrid.style.setProperty('--tzs-tilt', '0deg');
        if (closingTitle) closingTitle.style.setProperty('--tzs-hscale', '1');
        if (workflowSteps) workflowSteps.style.setProperty('--tzs-wf-progress', '1');
        return;
      }

      // Batched layout reads first (zero reflow thrashing)
      var stageRect = stage ? stage.getBoundingClientRect() : null;
      var capRect = capGrid ? capGrid.getBoundingClientRect() : null;
      var closeRect = closingTitle ? closingTitle.getBoundingClientRect() : null;
      var wfRect = workflowSteps ? workflowSteps.getBoundingClientRect() : null;

      // Batched style writes second (compositor custom props only)
      if (stage && stageRect) {
        var sp = clamp((vh - stageRect.top) / (vh * 0.85), 0, 1);
        stage.style.setProperty('--tzs-expand', (0.94 + sp * 0.06).toFixed(4));
      }
      if (capGrid && capRect) {
        var cp = clamp((vh - capRect.top) / (vh * 0.72), 0, 1);
        capGrid.style.setProperty('--tzs-tilt', ((1 - cp) * 7.5).toFixed(2) + 'deg');
      }
      if (closingTitle && closeRect) {
        var hp = clamp((vh - closeRect.top) / (vh * 0.7), 0, 1);
        closingTitle.style.setProperty('--tzs-hscale', (0.93 + hp * 0.07).toFixed(4));
      }
      if (workflowSteps && wfRect) {
        var wp = clamp((vh * 0.72 - wfRect.top) / Math.max(1, wfRect.height * 0.9), 0.12, 1);
        workflowSteps.style.setProperty('--tzs-wf-progress', wp.toFixed(3));
      }
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateFrame);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateFrame();
  }

  function boot() {
    initMotionFlagSync();
    initKeyboardTablists();
    var wfSteps = initWorkflowTimelineFill();
    initZigzagReveals();
    var dotsNav = initSectionDots();
    initStickyCta();
    initScrollLinkedTransforms(dotsNav, wfSteps);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
