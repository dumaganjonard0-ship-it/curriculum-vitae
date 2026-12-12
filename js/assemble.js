// Scramble-and-reassemble page transition.
// Every block of the page you open (cards, headings, text panels, terminal windows ...) is a puzzle piece:
//   1. it starts in ANOTHER piece's slot, tilted in 3D and pushed back in depth, with its title scrambled,
//   2. flies home along an arc (lifts toward the viewer, settles, overshoots a little),
//   3. snaps in with a brief outline flash.
// Pieces below the fold assemble when you scroll to them. Only transforms/opacity are animated (no layout shift),
// and pieces are not clickable while they are in the air. The Web Animations API drives it, so it can be cancelled
// cleanly if you switch page half-way. Skipped entirely for "reduce motion".
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduce || !Element.prototype.animate) { return; }
  var root = document.documentElement;
  root.classList.add('assemble-on'); // CSS then switches off the old per-card entrance animations

  var SEL = [
    '[data-slab]', '.section h2', '.section .prose', '.contact-form', '.contact-info', '.social-link',
    '.win.shell', '.doc-stat', '.doc-file', '.tool-group', '.eng-head', '.finding', '.phase-row',
    '.hero-term', '.hero-3d'
  ].join(',');
  var GLYPHS = '!<>-_\\/[]{}=+*^?#01';

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function tf(dx, dy, dz, rx, ry, rz, sc) {
    return 'perspective(1400px) translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + dz.toFixed(1) + 'px) rotateX(' + rx.toFixed(1) + 'deg) rotateY(' + ry.toFixed(1) + 'deg) rotateZ(' + rz.toFixed(1) + 'deg) scale(' + sc.toFixed(3) + ')';
  }

  var running = [], scrambles = [], io = null, token = 0;

  // ---------------------------------------------------------------- collecting the pieces
  function collect() {
    var all = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-view].is-active'), function (v) {
      Array.prototype.forEach.call(v.querySelectorAll(SEL), function (el) { all.push(el); });
    });
    return all.filter(function (el) { // outermost only, and only what is actually on screen
      var p = el.parentElement;
      while (p && p !== document.body) { if (all.indexOf(p) > -1) { return false; } p = p.parentElement; }
      return el.getClientRects().length > 0;
    });
  }

  // ---------------------------------------------------------------- text scramble (titles resolve left to right)
  function headingOf(el) {
    var h = el.matches('h2,h3,h4') ? el : el.querySelector('h3, h4, .step-num, .f-title');
    if (!h || h.children.length) { return null; }
    var t = h.textContent;
    return t && t.length > 2 && t.length < 70 ? h : null;
  }
  function scrambleText(node, delay, dur) {
    var final = node.textContent, start = 0, job = { node: node, final: final, dead: false };
    function garble(reveal) {
      var out = '', i;
      for (i = 0; i < final.length; i++) { var ch = final.charAt(i); out += (i < reveal || ch === ' ') ? ch : GLYPHS.charAt((Math.random() * GLYPHS.length) | 0); }
      return out;
    }
    node.textContent = garble(0);
    scrambles.push(job);
    function frame(now) {
      if (job.dead) { return; }
      if (!start) { start = now + delay; }
      if (now < start) { if (((now / 60) | 0) % 2) { node.textContent = garble(0); } requestAnimationFrame(frame); return; }
      var p = clamp((now - start) / dur, 0, 1);
      node.textContent = p >= 1 ? final : garble(Math.floor(final.length * p));
      if (p < 1) { requestAnimationFrame(frame); }
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- one piece flies home
  function snapFlash(el) {
    var a = (window.Theme && window.Theme.pal.a) || '0,255,156';
    try {
      el.animate([
        { outline: '2px solid rgba(' + a + ',.85)', outlineOffset: '-2px' },
        { outline: '2px solid rgba(' + a + ',0)', outlineOffset: '12px' }
      ], { duration: 650, easing: 'ease-out' });
    } catch (e) { /* ignore */ }
  }
  function fly(el, from, delay, dur, mine) {
    var kf = [
      { offset: 0,    opacity: 0, transform: tf(from.dx, from.dy, from.dz, from.rx, from.ry, from.rz, from.sc), easing: 'cubic-bezier(.22,.8,.3,1)' },
      { offset: 0.34, opacity: 1, transform: tf(from.dx * 0.55, from.dy * 0.55, from.dz * 0.2 + 40, from.rx * 0.5, from.ry * 0.5, from.rz * 0.5, 0.95), easing: 'cubic-bezier(.3,.7,.35,1)' },
      { offset: 0.62, opacity: 1, transform: tf(from.dx * 0.1, from.dy * 0.1, 80, from.rx * 0.1, from.ry * 0.1, from.rz * 0.1, 1.045), easing: 'cubic-bezier(.3,.6,.4,1)' },
      { offset: 0.82, opacity: 1, transform: tf(0, 0, 16, -from.rx * 0.025, -from.ry * 0.025, 0, 1.012), easing: 'ease-in-out' }
    ];                                                       // the final frame is implicit: the element's own resting transform
    var anim = el.animate(kf, { duration: dur, delay: delay, fill: 'backwards' });
    running.push(anim);
    anim.finished.then(function () { if (mine === token) { snapFlash(el); } }, function () { /* cancelled */ });
    return anim;
  }

  function cancelAll() {
    token++;
    running.forEach(function (a) { try { a.cancel(); } catch (e) { /* ignore */ } });
    running = [];
    scrambles.forEach(function (j) { j.dead = true; j.node.textContent = j.final; });
    scrambles = [];
    if (io) { io.disconnect(); io = null; }
    Array.prototype.forEach.call(document.querySelectorAll('.asm-hold'), function (el) { el.classList.remove('asm-hold'); });
    root.classList.remove('assembling');
  }

  // ---------------------------------------------------------------- the whole page
  function run() {
    if (window.PuzzleNav && window.PuzzleNav.active()) { return; } // a click on a link: js/puzzle.js does the transition
    cancelAll();
    var mine = token;
    var pieces = collect();
    if (!pieces.length) { return; }
    var vw = window.innerWidth, vh = window.innerHeight, small = vw < 700;
    var infos = pieces.map(function (el) {
      var r = el.getBoundingClientRect();
      return { el: el, cx: r.left + r.width / 2, cy: r.top + r.height / 2, top: r.top, left: r.left, on: r.bottom > 30 && r.top < vh * 1.02 };
    });
    infos.sort(function (a, b) { return (a.top - b.top) || (a.left - b.left); });
    var vis = infos.filter(function (i) { return i.on; }), late = infos.filter(function (i) { return !i.on; });
    var n = vis.length;

    // every visible piece starts in another piece's slot (a derangement: nobody starts at home)
    var slot = shuffle(vis.map(function (_, k) { return k; }));
    for (var k = 0; k < n && n > 1; k++) { if (slot[k] === k) { var o = (k + 1) % n; var t = slot[k]; slot[k] = slot[o]; slot[o] = t; } }

    var maxDx = vw * (small ? 0.3 : 0.5), maxDy = vh * (small ? 0.3 : 0.45), rot = small ? 28 : 46;
    var last = 0;
    vis.forEach(function (info, idx) {
      var s = vis[slot[idx]];
      var from = {
        dx: clamp(s.cx - info.cx, -maxDx, maxDx) + rand(-24, 24),
        dy: clamp(s.cy - info.cy, -maxDy, maxDy) + rand(-24, 24) + (n === 1 ? 160 : 0),
        dz: -rand(180, 420), rx: rand(-rot, rot), ry: rand(-rot, rot), rz: rand(-20, 20), sc: rand(0.58, 0.86)
      };
      var dur = (small ? 820 : 1000) + rand(0, 240), delay = Math.min(idx * 26 + rand(0, 240), 620);
      fly(info.el, from, delay, dur, mine);
      var h = headingOf(info.el);
      if (h) { scrambleText(h, delay, dur * 0.75); }
      last = Math.max(last, delay + dur);
    });

    root.classList.add('assembling');
    setTimeout(function () { if (mine === token) { root.classList.remove('assembling'); } }, Math.min(last + 60, 2400)); // never block clicks for long

    // pieces below the fold: hidden until you scroll to them, then they assemble too (a gentler version)
    if (late.length && 'IntersectionObserver' in window) {
      late.forEach(function (i) { i.el.classList.add('asm-hold'); });
      var batch = 0;
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) { return; }
          var el = en.target;
          io.unobserve(el);
          el.classList.remove('asm-hold');
          var from = { dx: rand(-110, 110), dy: rand(120, 190), dz: -rand(160, 300), rx: rand(-36, -10), ry: rand(-26, 26), rz: rand(-9, 9), sc: rand(0.78, 0.9) };
          var d = (batch++ % 4) * 70;
          fly(el, from, d, 900, mine);
          var h = headingOf(el);
          if (h) { scrambleText(h, d, 650); }
        });
      }, { rootMargin: '0px' }); // exactly when a piece enters the screen (a margin could leave pieces at the very end of a short page hidden)
      late.forEach(function (i) { io.observe(i.el); });
    }
  }

  // ---------------------------------------------------------------- when to run: after the boot screen, and on every page change
  var waiting = false;
  function schedule() {
    var boot = document.getElementById('boot');
    if (boot && !boot.hidden) {
      if (!waiting) { waiting = true; document.addEventListener('bootdone', function () { waiting = false; setTimeout(run, 140); }, { once: true }); }
      return;
    }
    setTimeout(run, 70);
  }
  document.addEventListener('viewchange', schedule);
  schedule(); // the first page
})();
