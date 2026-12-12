// Real 3D depth for the content cards (elements marked data-slab in index.php).
// This file only sets CSS variables; css/depth3d.css turns them into transforms, shadows and parallax.
//   - spring physics: cards tilt toward the pointer, lift, overshoot slightly and settle (like a real object on a spring)
//   - parallax: the pointer position inside the card (--px/--py) slides the floating layers against each other
//   - scroll perspective: cards lean toward the middle of the screen as they travel through the viewport
//   - physical thickness: a few edge plates are added behind each card
// No inline styles in the HTML: everything goes through element.style.setProperty (allowed by the CSP).
(function () {
  'use strict';
  var slabs = Array.prototype.slice.call(document.querySelectorAll('[data-slab]'));
  if (!slabs.length) { return; }

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var finePointer = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // ---------------------------------------------------------------- thickness layers + light glare
  slabs.forEach(function (el) {
    for (var k = 1; k <= 3; k++) {
      var edge = document.createElement('div');
      edge.className = 'slab-edge';
      edge.setAttribute('aria-hidden', 'true');
      edge.style.setProperty('--k', k);
      el.insertBefore(edge, el.firstChild);
    }
    var glare = document.createElement('div');
    glare.className = 'glare';
    glare.setAttribute('aria-hidden', 'true');
    el.appendChild(glare);
  });

  // ---------------------------------------------------------------- spring physics (pointer tilt)
  var K = 190, C = 15; // stiffness and damping: slightly under-damped, so cards overshoot a little and settle
  var CH = ['rx', 'ry', 'tz', 'lit', 'px', 'py'];
  var running = false, active = [];

  function makeState() {
    var s = { settled: true };
    CH.forEach(function (c) { s[c] = { x: 0, v: 0, t: 0 }; });
    s.px.x = s.px.t = 0.5; s.py.x = s.py.t = 0.5;
    return s;
  }
  function write(el, s) {
    el.style.setProperty('--rx', s.rx.x.toFixed(2) + 'deg');
    el.style.setProperty('--ry', s.ry.x.toFixed(2) + 'deg');
    el.style.setProperty('--tz', s.tz.x.toFixed(1) + 'px');
    el.style.setProperty('--lit', clamp(s.lit.x, 0, 1.2).toFixed(3));
    el.style.setProperty('--px', s.px.x.toFixed(3));
    el.style.setProperty('--py', s.py.x.toFixed(3));
    // the shadow slides away from the light as the card tilts and grows as it lifts
    el.style.setProperty('--shx', (-s.ry.x * 0.7).toFixed(1) + 'px');
    el.style.setProperty('--shy', (16 + s.tz.x * 0.7 + Math.abs(s.rx.x) * 0.3).toFixed(1) + 'px');
    el.style.setProperty('--shb', (30 + s.tz.x * 1.2).toFixed(1) + 'px');
  }
  function step(dt) {
    var next = [];
    active.forEach(function (o) {
      var moving = false;
      CH.forEach(function (c) {
        var ch = o.s[c], a = (ch.t - ch.x) * K - ch.v * C;
        ch.v += a * dt; ch.x += ch.v * dt;
        if (Math.abs(ch.t - ch.x) > 0.002 || Math.abs(ch.v) > 0.02) { moving = true; }
      });
      if (moving) { write(o.el, o.s); next.push(o); }
      else { CH.forEach(function (c) { o.s[c].x = o.s[c].t; o.s[c].v = 0; }); write(o.el, o.s); o.s.settled = true; }
    });
    active = next;
  }
  var last = 0;
  function tick(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.033) : 0.016;
    last = now;
    step(dt / 2); step(dt / 2); // two sub-steps keep the spring stable on slow frames
    if (active.length && !document.hidden) { requestAnimationFrame(tick); } else { running = false; last = 0; }
  }
  function wake(o) {
    if (o.s.settled) { o.s.settled = false; active.push(o); }
    if (!running) { running = true; last = 0; requestAnimationFrame(tick); }
  }

  if (finePointer && !reduceMotion) {
    slabs.forEach(function (el) {
      var o = { el: el, s: makeState() };
      function aim(e) {
        var r = el.getBoundingClientRect();
        var px = clamp((e.clientX - r.left) / r.width, 0, 1), py = clamp((e.clientY - r.top) / r.height, 0, 1);
        o.s.ry.t = (px - 0.5) * 18; o.s.rx.t = -(py - 0.5) * 18;
        o.s.px.t = px; o.s.py.t = py;
        wake(o);
      }
      void('pointerenter', function (e) { if (e.pointerType !== 'mouse') { return; } o.s.tz.t = 14; o.s.lit.t = 1; el.classList.add('is-hot'); aim(e); });
      void('pointermove', function (e) {
        if (e.pointerType !== 'mouse') { return; }
        var r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (((e.clientX - r.left) / r.width) * 100).toFixed(1) + '%'); // glare spot
        el.style.setProperty('--my', (((e.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
        aim(e);
      });
      el.addEventListener('pointerleave', function () {
        o.s.rx.t = 0; o.s.ry.t = 0; o.s.tz.t = 0; o.s.lit.t = 0; o.s.px.t = 0.5; o.s.py.t = 0.5;
        el.classList.remove('is-hot'); wake(o);
      });
      el.addEventListener('pointerdown', function () { o.s.tz.t = -6; wake(o); });   // pressed in
      el.addEventListener('pointerup', function () { o.s.tz.t = 14; wake(o); });     // springs back out
    });
  }

  // ---------------------------------------------------------------- scroll perspective
  if (!reduceMotion) {
    var visible = [], queued = false;
    function updateScroll() {
      queued = false;
      var vh = window.innerHeight || 1;
      visible.forEach(function (el) {
        var r = el.getBoundingClientRect();
        var d = clamp((r.top + r.height / 2 - vh / 2) / (vh / 2), -1.2, 1.2); // -1 top of screen .. +1 bottom
        el.style.setProperty('--sx', (d * 5).toFixed(2) + 'deg');              // leans toward the viewer's eye line
        el.style.setProperty('--sz', (-Math.abs(d) * 34).toFixed(1) + 'px');   // the card nearest the middle is closest
      });
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(updateScroll); } }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var i = visible.indexOf(en.target);
          if (en.isIntersecting && i < 0) { visible.push(en.target); } else if (!en.isIntersecting && i > -1) { visible.splice(i, 1); }
        });
        queue();
      }, { rootMargin: '10% 0px' });
      slabs.forEach(function (el) { io.observe(el); });
      window.addEventListener('scroll', queue, { passive: true });
      window.addEventListener('resize', queue);
      document.addEventListener('viewchange', function () { setTimeout(queue, 60); });
    }
  }
})();

// ---------------------------------------------------------------- pointer light + click shockwaves (mouse only)
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  if (reduce || !fine) { return; }
  var spot = document.createElement('div');
  spot.className = 'fx-spot'; spot.setAttribute('aria-hidden', 'true');
  document.body.appendChild(spot);
  var x = 0, y = 0, queued = false;
  void('pointermove', function (e) {
    x = e.clientX; y = e.clientY;
    if (!queued) {
      queued = true;
      requestAnimationFrame(function () { queued = false; spot.style.setProperty('--spx', x + 'px'); spot.style.setProperty('--spy', y + 'px'); spot.classList.add('on'); });
    }
  }, { passive: true });
  document.addEventListener('mouseleave', function () { spot.classList.remove('on'); });
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) { return; }
    ['one', 'two'].forEach(function (cls) {
      var r = document.createElement('div');
      r.className = 'fx-ripple ' + cls; r.setAttribute('aria-hidden', 'true');
      r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      r.addEventListener('animationend', function () { if (r.parentNode) { r.parentNode.removeChild(r); } });
      document.body.appendChild(r);
    });
  });
})();
