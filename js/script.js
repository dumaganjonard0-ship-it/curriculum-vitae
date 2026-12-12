// Public site behaviour. No inline scripts or inline styles are used anywhere (strict Content-Security-Policy),
// so every effect is drawn on <canvas> or driven through the CSSOM (element.style), both of which are allowed.
(function () {
  'use strict';
  var PAL = (window.Theme && window.Theme.pal) || { a: '0,255,156', c: '0,229,255', ha: '#00ff9c', hc: '#00e5ff', hb: '#00ffd5' }; // live colour palette (js/theme.js)

  var root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var finePointer = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  var matrixBoost = 1; // raised temporarily by the "sudo hack" command

  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function rand(a, b) { return a + Math.random() * (b - a); }

  // A requestAnimationFrame loop that can never run twice at once. canRun() decides when it must stop.
  function makeLoop(draw, canRun, keep) {
    var running = false;
    function tick(t) {
      if (!canRun()) { running = false; return; }
      if (window.__pzPause && !keep) { requestAnimationFrame(tick); return; } // the puzzle transition has the GPU for a moment (js/puzzle.js)
      draw(t);
      requestAnimationFrame(tick);
    }
    return { start: function () { if (!running) { running = true; requestAnimationFrame(tick); } } };
  }

  // Things that should wait until the boot screen has finished
  var bootDone = false, bootQueue = [];
  function afterBoot(fn) { if (bootDone) { fn(); } else { bootQueue.push(fn); } }
  function bootFinished() {
    if (bootDone) { return; }
    bootDone = true;
    document.dispatchEvent(new CustomEvent('bootdone')); // js/scene3d.js starts its power-on intro now
    bootQueue.splice(0).forEach(function (f) { f(); });
  }

  // ------------------------------------------------------------ basics
  document.querySelectorAll('img[data-hide-on-error]').forEach(function (img) {
    var hide = function () {
      img.classList.add('is-hidden');
      if (img.parentNode && img.parentNode.classList.contains('hero-pic-wrap')) { img.parentNode.classList.add('is-hidden'); }
    };
    img.addEventListener('error', hide);
    if (img.complete && img.naturalWidth === 0) { hide(); }
  });

  var toggle = $('nav-check');
  if (toggle) {
    document.querySelectorAll('.nav-links a').forEach(function (link) {
      link.addEventListener('click', function () { toggle.checked = false; });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toggle.checked) { toggle.checked = false; toggle.focus(); }
    });
  }

  // ------------------------------------------------------------ lightbox (certificates + screenshots)
  (function lightbox() {
    var box = $('lightbox');
    if (!box) { return; }
    var boxImg = $('lightbox-img'), boxCap = $('lightbox-caption'), boxClose = $('lightbox-close');
    var lastTrigger = null;
    function openBox(link) {
      lastTrigger = link;
      var title = link.getAttribute('data-title') || '';
      boxImg.src = link.getAttribute('href');
      boxImg.alt = title;
      boxCap.textContent = title;
      box.hidden = false;
      document.body.classList.add('no-scroll');
      boxClose.focus();
    }
    function closeBox() {
      box.hidden = true;
      boxImg.removeAttribute('src');
      document.body.classList.remove('no-scroll');
      if (lastTrigger) { lastTrigger.focus(); }
    }
    document.querySelectorAll('a.cert-link, a.shot-link').forEach(function (link) {
      link.addEventListener('click', function (e) { e.preventDefault(); openBox(link); });
    });
    boxClose.addEventListener('click', closeBox);
    box.addEventListener('click', function (e) { if (e.target === box) { closeBox(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) { closeBox(); } });
  })();

  // ------------------------------------------------------------ boot sequence (once per browser session)
  (function boot() {
    var el = $('boot'), log = $('boot-log'), bar = $('boot-bar');
    var seen = false;
    try { seen = sessionStorage.getItem('booted') === '1'; } catch (e) { /* storage blocked: show it */ }
    if (!el || !log || seen || reduceMotion) { bootFinished(); return; }

    var lines = [
      '[  OK  ] Initializing secure kernel modules...',
      '[  OK  ] Mounting encrypted volume /dev/sda1',
      '[  OK  ] Starting firewall ............. ACTIVE',
      '[  OK  ] Loading intrusion detection ... ACTIVE',
      '[ WARN ] 3 port scans blocked from unknown hosts',
      '[  OK  ] Establishing TLS 1.3 handshake',
      '[  OK  ] Rendering portfolio interface',
      '',
      'ACCESS GRANTED. Welcome.'
    ];
    var i = 0, done = false, timer = null;
    el.hidden = false;
    el.setAttribute('aria-hidden', 'false');

    function setBar(p) {
      if (!bar) { return; }
      var n = Math.round(p * 28);
      bar.textContent = '[' + new Array(n + 1).join('#') + new Array(28 - n + 1).join('.') + '] ' + Math.round(p * 100) + '%';
    }
    function finish() {
      if (done) { return; }
      done = true;
      clearTimeout(timer);
      setBar(1);
      try { sessionStorage.setItem('booted', '1'); } catch (e) { /* ignore */ }
      el.classList.add('is-done');
      bootFinished();
      setTimeout(function () { el.hidden = true; el.setAttribute('aria-hidden', 'true'); }, 700);
      document.removeEventListener('keydown', finish);
      el.removeEventListener('click', finish);
    }
    function step() {
      if (done) { return; }
      if (i >= lines.length) { setBar(1); timer = setTimeout(finish, 500); return; }
      log.textContent += lines[i] + '\n';
      i++;
      setBar(i / lines.length);
      timer = setTimeout(step, 140 + Math.random() * 140);
    }
    document.addEventListener('keydown', finish);
    el.addEventListener('click', finish);
    setBar(0);
    step();
  })();

  // ------------------------------------------------------------ matrix rain (per-column speed, bright heads, fading trails)
  (function matrixRain() {
    var c = $('matrix');
    if (!c || !c.getContext) { return; }
    var ctx = c.getContext('2d');
    var glyphs = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>/{}[]$#%&*+=';
    var size = 16, cols = 0, drops = [], speeds = [], w = 0, h = 0, last = 0;

    function glyph() { return glyphs.charAt((Math.random() * glyphs.length) | 0); }
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / size);
      drops = []; speeds = [];
      for (var i = 0; i < cols; i++) { drops.push(rand(-40, 0)); speeds.push(rand(0.45, 1.5)); }
      ctx.fillStyle = '#020806';
      ctx.fillRect(0, 0, w, h);
    }
    resize();
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 150); });

    function draw(t) {
      if (t - last < (matrixBoost > 1 ? 30 : 50)) { return; }
      last = t;
      ctx.fillStyle = 'rgba(2, 8, 6, ' + (matrixBoost > 1 ? 0.07 : 0.11) + ')';
      ctx.fillRect(0, 0, w, h);
      ctx.font = size + 'px monospace';
      for (var i = 0; i < cols; i++) {
        var y = Math.floor(drops[i]) * size, x = i * size;
        if (y > -size) {
          ctx.fillStyle = matrixBoost > 1 ? PAL.hb : PAL.ha;
          ctx.fillText(glyph(), x, y - size);       // trail cell just above the head
          ctx.fillStyle = '#e6fff4';
          ctx.fillText(glyph(), x, y);              // bright head
        }
        if (y > h && Math.random() > (matrixBoost > 1 ? 0.93 : 0.975)) { drops[i] = rand(-20, 0); speeds[i] = rand(0.45, 1.5); }
        drops[i] += speeds[i] * matrixBoost;
      }
    }
    if (reduceMotion) {
      ctx.font = size + 'px monospace';
      for (var i = 0; i < cols; i++) {
        for (var j = 0; j < 8; j++) {
          ctx.fillStyle = 'rgba(' + PAL.a + ',' + (Math.random() * 0.6) + ')';
          ctx.fillText(glyph(), i * size, Math.random() * h);
        }
      }
      return;
    }
    var L = makeLoop(draw, function () { return !document.hidden; });
    document.addEventListener('visibilitychange', function () { L.start(); });
    L.start();
  })();

  // ------------------------------------------------------------ cursor sparks (mouse only)
  (function sparks() {
    var c = $('fx');
    if (!c || !c.getContext || !finePointer || reduceMotion) { return; }
    var ctx = c.getContext('2d');
    var parts = [], w = 0, h = 0;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    var L = makeLoop(function () {
      ctx.clearRect(0, 0, w, h);
      parts = parts.filter(function (p) { return p.life > 0; });
      ctx.globalCompositeOperation = 'lighter';
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.vx *= 0.985; p.life -= p.decay;
        ctx.fillStyle = 'rgba(' + p.rgb + ',' + Math.max(p.life, 0).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * Math.max(p.life, 0.2), 0, 6.283); ctx.fill();
      });
      ctx.globalCompositeOperation = 'source-over';
    }, function () { return parts.length > 0; }, true);

    function spawn(x, y, n, speed) {
      for (var i = 0; i < n && parts.length < 220; i++) {
        var a = Math.random() * 6.283, s = rand(0.2, speed);
        parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.3, life: 1, decay: rand(0.016, 0.034), r: rand(1, 2.4),
          rgb: Math.random() > 0.7 ? PAL.c : PAL.a });
      }
      L.start();
    }
    var lastMove = 0;
    void('pointermove', function (e) {
      var now = performance.now();
      if (now - lastMove < 28) { return; }
      lastMove = now;
      spawn(e.clientX, e.clientY, 2, 1.1);
    });
    window.addEventListener('pointerdown', function (e) { spawn(e.clientX, e.clientY, 22, 3.2); });
  })();

  // ------------------------------------------------------------ hero 3D scene (hand-written shaded wireframe engine)
  (function scene3d() {
    var c = $('scene3d');
    if (!c || !c.getContext) { return; }
    var ctx = c.getContext('2d');
    var W = 0, H = 0, visible = true;

    // Icosahedron
    var t = (1 + Math.sqrt(5)) / 2;
    var ico = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
      [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ].map(function (v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
    var edges = [], edgeSet = {}, faces = [];
    var a, b, k;
    for (a = 0; a < ico.length; a++) {
      for (b = a + 1; b < ico.length; b++) {
        if (Math.hypot(ico[a][0] - ico[b][0], ico[a][1] - ico[b][1], ico[a][2] - ico[b][2]) < 1.12) { edges.push([a, b]); edgeSet[a + '-' + b] = true; }
      }
    }
    for (a = 0; a < ico.length; a++) {
      for (b = a + 1; b < ico.length; b++) {
        for (k = b + 1; k < ico.length; k++) {
          if (edgeSet[a + '-' + b] && edgeSet[b + '-' + k] && edgeSet[a + '-' + k]) { faces.push([a, b, k]); }
        }
      }
    }
    // Inner cube
    var cube = [], cubeEdges = [], x, y, z, i, j;
    for (x = -1; x <= 1; x += 2) { for (y = -1; y <= 1; y += 2) { for (z = -1; z <= 1; z += 2) { cube.push([x * 0.42, y * 0.42, z * 0.42]); } } }
    for (i = 0; i < cube.length; i++) {
      for (j = i + 1; j < cube.length; j++) {
        if (Math.abs(Math.hypot(cube[i][0] - cube[j][0], cube[i][1] - cube[j][1], cube[i][2] - cube[j][2]) - 0.84) < 0.01) { cubeEdges.push([i, j]); }
      }
    }
    // Data ring, particles, travelling packets
    var ring = [], parts = [], packets = [];
    for (k = 0; k < 56; k++) { var ang = (k / 56) * Math.PI * 2; ring.push([Math.cos(ang) * 1.55, 0, Math.sin(ang) * 1.55]); }
    for (k = 0; k < 80; k++) {
      var u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), r = 1.7 + Math.random() * 0.9;
      parts.push([r * Math.sin(v) * Math.cos(u), r * Math.sin(v) * Math.sin(u), r * Math.cos(v)]);
    }
    for (k = 0; k < 9; k++) { packets.push({ e: (Math.random() * edges.length) | 0, t: Math.random(), s: rand(0.008, 0.02) }); }

    var base = 0, yaw = 0, pitch = 0.3, spin = 1, mx = 0, my = 0, clock = 0;

    function measure() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var r = c.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) { return false; } // hidden (another page is showing)
      W = r.width; H = r.height;
      c.width = W * dpr; c.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }
    function rot(v, ry, rx, rz) {
      var px = v[0], py = v[1], pz = v[2], cs, sn, tmp;
      cs = Math.cos(ry); sn = Math.sin(ry); tmp = px * cs + pz * sn; pz = -px * sn + pz * cs; px = tmp;
      cs = Math.cos(rx); sn = Math.sin(rx); tmp = py * cs - pz * sn; pz = py * sn + pz * cs; py = tmp;
      if (rz) { cs = Math.cos(rz); sn = Math.sin(rz); tmp = px * cs - py * sn; py = px * sn + py * cs; px = tmp; }
      return [px, py, pz];
    }
    function proj(v, scale) {
      var f = 3.2 / (3.2 - v[2]);
      return [W / 2 + v[0] * scale * f, H / 2 + v[1] * scale * f, f, v[2]];
    }

    function draw() {
      if (W < 10) { return; }
      clock += 0.012;
      base += 0.0096 * spin;
      spin += (1 - spin) * 0.02;
      yaw += ((base + mx * 1.1) - yaw) * 0.08;
      pitch += ((0.3 + my * 0.6) - pitch) * 0.06;
      var scale = Math.min(W, H) * 0.3;
      ctx.clearRect(0, 0, W, H);

      // soft pulsing core glow
      var g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, scale * 1.35);
      g.addColorStop(0, 'rgba(' + PAL.a + ',' + (0.11 + 0.05 * Math.sin(clock * 2)) + ')');
      g.addColorStop(1, 'rgba(' + PAL.a + ',0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // rotate + project the icosahedron once per frame
      var rv = ico.map(function (p) { return rot(p, yaw, pitch, 0); });
      var P = rv.map(function (p) { return proj(p, scale); });

      // shaded faces, far to near
      var fd = faces.map(function (f) {
        var A = rv[f[0]], B = rv[f[1]], C = rv[f[2]];
        var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        var len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
        var cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3, cz = (A[2] + B[2] + C[2]) / 3;
        if (nx * cx + ny * cy + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        return { f: f, z: cz, light: Math.max(0, nx * -0.4 + ny * -0.5 + nz * 0.77), front: nz > 0 };
      });
      fd.sort(function (p, q) { return p.z - q.z; });
      fd.forEach(function (o) {
        ctx.fillStyle = o.front ? 'rgba(' + PAL.a + ',' + (0.04 + 0.26 * o.light).toFixed(3) + ')' : 'rgba(0,140,100,0.045)';
        ctx.beginPath();
        ctx.moveTo(P[o.f[0]][0], P[o.f[0]][1]); ctx.lineTo(P[o.f[1]][0], P[o.f[1]][1]); ctx.lineTo(P[o.f[2]][0], P[o.f[2]][1]);
        ctx.closePath(); ctx.fill();
      });

      // inner cube spinning the other way
      ctx.lineWidth = 1;
      var cr = cube.map(function (p) { return proj(rot(p, -yaw * 1.6, -pitch + clock, clock), scale); });
      cubeEdges.forEach(function (e) {
        ctx.strokeStyle = 'rgba(' + PAL.c + ',' + (0.45 + (cr[e[0]][3] + cr[e[1]][3]) * 0.15) + ')';
        ctx.beginPath(); ctx.moveTo(cr[e[0]][0], cr[e[0]][1]); ctx.lineTo(cr[e[1]][0], cr[e[1]][1]); ctx.stroke();
      });

      // wireframe edges
      ctx.lineWidth = 1.2;
      edges.forEach(function (e) {
        var depth = (P[e[0]][3] + P[e[1]][3]) / 2;
        ctx.strokeStyle = 'rgba(' + PAL.a + ',' + (0.35 + (depth + 1) * 0.3) + ')';
        ctx.beginPath(); ctx.moveTo(P[e[0]][0], P[e[0]][1]); ctx.lineTo(P[e[1]][0], P[e[1]][1]); ctx.stroke();
      });

      // glowing vertices
      ctx.shadowColor = PAL.ha; ctx.shadowBlur = 0; ctx.fillStyle = '#d1fae5';
      P.forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 2.2 * p[2], 0, 6.283); ctx.fill(); });
      ctx.shadowBlur = 0;

      // data packets racing along the edges
      packets.forEach(function (pk) {
        pk.t += pk.s;
        if (pk.t > 1) { pk.t = 0; pk.e = (Math.random() * edges.length) | 0; pk.s = rand(0.008, 0.02); }
        var e = edges[pk.e], A = P[e[0]], B = P[e[1]];
        var hx = A[0] + (B[0] - A[0]) * pk.t, hy = A[1] + (B[1] - A[1]) * pk.t;
        var t2 = Math.max(0, pk.t - 0.14), tx = A[0] + (B[0] - A[0]) * t2, ty = A[1] + (B[1] - A[1]) * t2;
        ctx.strokeStyle = 'rgba(255,176,0,0.75)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = '#ffd36b'; ctx.shadowColor = '#ffb000'; ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.arc(hx, hy, 2.6, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
      });

      // tilted data ring
      ring.forEach(function (p, idx) {
        var Q = proj(rot(p, yaw * 0.5 + clock * 1.2, 1.1 + Math.sin(clock) * 0.1, 0.3), scale);
        var on = (idx + ((clock * 14) | 0)) % 14 === 0;
        ctx.fillStyle = on ? '#ffb000' : 'rgba(' + PAL.a + ',' + Math.max(0.1, 0.3 + (Q[3] + 1.6) * 0.2) + ')';
        ctx.beginPath(); ctx.arc(Q[0], Q[1], (on ? 3.2 : 1.6) * Q[2], 0, 6.283); ctx.fill();
      });

      // drifting particles
      parts.forEach(function (p) {
        var Q = proj(rot(p, yaw * 0.3 - clock * 0.4, pitch * 0.5, 0), scale);
        ctx.fillStyle = 'rgba(' + PAL.c + ',' + Math.max(0.08, 0.15 + Q[3] * 0.18) + ')';
        ctx.fillRect(Q[0], Q[1], 1.6, 1.6);
      });

      // sweeping scan line
      var sy = H / 2 + Math.sin(clock * 1.3) * scale * 1.05;
      var sg = ctx.createLinearGradient(W * 0.1, 0, W * 0.9, 0);
      sg.addColorStop(0, 'rgba(' + PAL.c + ',0)'); sg.addColorStop(0.5, 'rgba(' + PAL.c + ',0.55)'); sg.addColorStop(1, 'rgba(' + PAL.c + ',0)');
      ctx.strokeStyle = sg; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(W * 0.1, sy); ctx.lineTo(W * 0.9, sy); ctx.stroke();
    }

    var L = makeLoop(draw, function () { return visible && !document.hidden && !reduceMotion && !root.classList.contains('gl3d'); });
    function refresh() { if (root.classList.contains('gl3d')) { return; } if (measure()) { if (reduceMotion) { draw(); } else { L.start(); } } }

    void('pointermove', function (e) {
      mx = (e.clientX / window.innerWidth) * 2 - 1;
      my = (e.clientY / window.innerHeight) * 2 - 1;
      var co = $('hud-coords');
      if (co) { co.textContent = 'X:' + mx.toFixed(2) + ' Y:' + my.toFixed(2); }
    });
    var wrap = c.parentNode;
    if (wrap) { wrap.addEventListener('pointerdown', function () { spin = 6; }); } // click to spin it up
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(refresh, 120); });
    document.addEventListener('viewchange', function () { setTimeout(refresh, 30); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { L.start(); } });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { refresh(); } }).observe(c);
    }
    refresh();
  })();

  // ------------------------------------------------------------ HUD: clock, uptime, fake live log
  (function hud() {
    var clockEl = $('hud-clock'), up = $('uptime'), logEl = $('hud-log');
    var start = Date.now();
    function tick() {
      var d = new Date();
      if (clockEl) { clockEl.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
      if (up) { var s = ((Date.now() - start) / 1000) | 0; up.textContent = 'uptime ' + pad((s / 60) | 0) + ':' + pad(s % 60); }
    }
    tick();
    setInterval(tick, 1000);

    if (!logEl) { return; }
    var lines = [];
    function ip() { return '203.0.113.' + (((Math.random() * 250) | 0) + 1); }
    var tpl = [
      function () { return 'ssh brute-force blocked  ' + ip(); },
      function () { return 'port scan dropped        ' + ip(); },
      function () { return 'TLS handshake ok         :443'; },
      function () { return 'IDS signature updated    #' + ((Math.random() * 9000 + 1000) | 0); },
      function () { return 'sqli attempt sanitized   ' + ip(); },
      function () { return 'integrity check passed   OK'; }
    ];
    function add() {
      var d = new Date();
      lines.push('[' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '] ' + tpl[(Math.random() * tpl.length) | 0]());
      if (lines.length > 5) { lines.shift(); }
      logEl.textContent = lines.join('\n');
    }
    for (var n = 0; n < 4; n++) { add(); }
    if (!reduceMotion) { setInterval(function () { if (!document.hidden) { add(); } }, 1400); }
  })();

  // ------------------------------------------------------------ text effects: decrypt + human-like typing + count-up
  function scramble(el, text, dur) {
    if (reduceMotion || !text) { el.textContent = text; return; }
    var chars = '!<>-_\\/[]{}=+*^?#0123456789';
    var token = {}; el._sc = token;
    var t0 = performance.now();
    (function frame(now) {
      if (el._sc !== token) { return; }
      var p = Math.min(1, (now - t0) / dur), reveal = Math.floor(p * text.length), s = '';
      for (var i = 0; i < text.length; i++) {
        s += (i < reveal || text.charAt(i) === ' ') ? text.charAt(i) : chars.charAt((Math.random() * chars.length) | 0);
      }
      el.textContent = p < 1 ? s : text;
      if (p < 1) { requestAnimationFrame(frame); }
    })(t0);
  }
  function scrambleIn(scope) {
    scope.querySelectorAll('.h-text, [data-scramble]').forEach(function (el) {
      var text = el.getAttribute('data-final') || el.textContent;
      el.setAttribute('data-final', text);
      if (el.parentNode && el.parentNode.tagName === 'H2') { el.parentNode.setAttribute('aria-label', text); }
      scramble(el, text, 650);
    });
  }

  (function typing() {
    // types each role of the tagline ("A | B | C"), holds it, deletes it, then moves on to the next one
    var el = $('tagline');
    if (!el) { return; }
    var text = el.getAttribute('data-text') || el.textContent;
    if (reduceMotion || !text) { return; }
    var roles = text.split('|').map(function (r) { return r.trim(); }).filter(Boolean);
    if (!roles.length) { return; }
    el.setAttribute('aria-label', text); // screen readers get the full tagline, not the half-typed word
    el.textContent = '';
    var node = document.createTextNode('');
    el.appendChild(node);
    el.classList.add('is-typing');
    var ri = 0, i = 0, deleting = false;
    function tick() {
      var role = roles[ri], delay;
      if (!deleting) {
        i++; node.nodeValue = role.slice(0, i);
        delay = 55 + Math.random() * 70;
        if (i >= role.length) {
          if (roles.length === 1) { return; }   // a single role: type it once and stop
          deleting = true; delay = 1900;        // hold the finished role
        }
      } else {
        i--; node.nodeValue = role.slice(0, i);
        delay = 26;
        if (i <= 0) { deleting = false; ri = (ri + 1) % roles.length; delay = 380; }
      }
      setTimeout(tick, delay);
    }
    afterBoot(function () { setTimeout(tick, 500); });
  })();

  function countUp() {
    document.querySelectorAll('[data-count]').forEach(function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10) || 0;
      if (reduceMotion || !target) { el.textContent = target; return; }
      var t0 = performance.now();
      (function f(now) {
        var p = Math.min(1, (now - t0) / 1200), e = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * e);
        if (p < 1) { requestAnimationFrame(f); }
      })(t0);
    });
  }
  document.addEventListener('viewchange', function (e) { if (e.detail === 'home') { afterBoot(countUp); } });

  // ------------------------------------------------------------ 3D tilt with inertia + pointer glare (mouse only)
  (function tilt() {
    if (!finePointer || reduceMotion) { return; }
    var items = [], more = false;
    var L = makeLoop(function () {
      var active = false;
      items.forEach(function (s) {
        s.cx += (s.tx - s.cx) * 0.12; s.cy += (s.ty - s.cy) * 0.12; s.cz += (s.tz - s.cz) * 0.12;
        var moving = Math.abs(s.tx - s.cx) > 0.01 || Math.abs(s.ty - s.cy) > 0.01 || Math.abs(s.tz - s.cz) > 0.05;
        if (moving) {
          active = true; s.settled = false;
          s.el.style.transform = 'rotateY(' + s.cx.toFixed(2) + 'deg) rotateX(' + (-s.cy).toFixed(2) + 'deg) translateZ(' + s.cz.toFixed(1) + 'px)';
        } else if (!s.settled) {
          s.settled = true; s.cx = s.tx; s.cy = s.ty; s.cz = s.tz;
          s.el.style.transform = (s.tx || s.ty || s.tz) ? 'rotateY(' + s.tx.toFixed(2) + 'deg) rotateX(' + (-s.ty).toFixed(2) + 'deg) translateZ(' + s.tz + 'px)' : '';
        }
      });
      more = active;
    }, function () { return more; });

    function register(el, max, lift, glare) {
      var s = { el: el, tx: 0, ty: 0, tz: 0, cx: 0, cy: 0, cz: 0, settled: true };
      items.push(s);
      var g = null;
      if (glare) {
        g = document.createElement('div');
        g.className = 'glare';
        g.setAttribute('aria-hidden', 'true');
        el.appendChild(g);
      }
      void('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        s.tx = (px - 0.5) * max; s.ty = (py - 0.5) * max; s.tz = lift;
        if (glare) { el.style.setProperty('--mx', (px * 100).toFixed(1) + '%'); el.style.setProperty('--my', (py * 100).toFixed(1) + '%'); el.classList.add('is-hot'); }
        more = true; L.start();
      });
      el.addEventListener('pointerleave', function () {
        s.tx = 0; s.ty = 0; s.tz = 0;
        el.classList.remove('is-hot');
        more = true; L.start();
      });
    }
    document.querySelectorAll('[data-tilt]').forEach(function (el) { register(el, 14, 8, true); });
    var heroTerm = $('hero-term');
    if (heroTerm) { register(heroTerm, 6, 0, false); }

    // magnetic call-to-action buttons
    document.querySelectorAll('.cta').forEach(function (b) {
      void('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * 0.2).toFixed(1) + 'px,' + ((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + 'px)';
      });
      b.addEventListener('pointerleave', function () { b.style.transform = ''; });
    });
  })();

  // ------------------------------------------------------------ scroll progress (+ reveal fallback when views are not used)
  (function scrollFx() {
    var items = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window && !reduceMotion) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
      }, { threshold: 0.08 });
      items.forEach(function (el) { io.observe(el); });
    } else {
      items.forEach(function (el) { el.classList.add('is-in'); });
    }
    var bar = $('scroll-progress'), ticking = false;
    function update() {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) { bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(window.scrollY / max, 1) : 0) + ')'; }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  })();

  // ------------------------------------------------------------ interactive shell
  (function shell() {
    var section = $('shell'), win = $('shell-win'), body = $('shell-body'), input = $('shell-input');
    if (!section || !win || !body || !input) { return; }
    var data;
    try { data = JSON.parse(win.getAttribute('data-shell') || '{}'); } catch (e) { return; }
    section.hidden = false; // the terminal only exists when JavaScript works

    var inputLine = input.parentNode;
    var history = [], hIndex = 0, queue = [], pumping = false, sudoBusy = false;
    var names = ['help', 'whoami', 'about', 'skills', 'projects', 'methodology', 'certs', 'report', 'contact', 'social', 'ls', 'cat',
      'open', 'neofetch', 'hydra', 'date', 'pwd', 'echo', 'history', 'clear', 'sudo', 'exit'];
    var files = ['about.txt', 'skills.txt', 'projects.txt', 'methodology.txt', 'report.txt', 'contact.txt'];
    var sections = ['about', 'skills', 'projects', 'methodology', 'certificates', 'docs', 'contact'];

    // Output is queued and printed line by line, like a real terminal streaming text
    function print(text, cls) {
      var pre = document.createElement('pre');
      pre.className = 'shell-out' + (cls ? ' ' + cls : '');
      pre.textContent = text;
      body.insertBefore(pre, inputLine);
      body.scrollTop = body.scrollHeight;
    }
    function pump() {
      if (pumping) { return; }
      pumping = true;
      (function next() {
        var it = queue.shift();
        if (!it) { pumping = false; return; }
        print(it[0], it[1]);
        setTimeout(next, reduceMotion ? 0 : 24);
      })();
    }
    function out(text, cls) { queue.push([text, cls]); pump(); }
    function lines(arr, cls) { arr.forEach(function (l) { out(l, cls); }); }
    function echoCmd(cmd) { out(data.handle + '@portfolio:~$ ' + cmd, 'dim'); }
    function busy() { return pumping || sudoBusy; }

    var cmds = {
      help: function () {
        lines(['Available commands:',
          '  whoami        who am I',
          '  about         read my bio',
          '  skills        list my skill set',
          '  projects      list my projects',
          '  methodology   how I work',
          '  certs         my certificates',
          '  report        pentest report summary',
          '  contact       how to reach me',
          '  social        profile links',
          '  neofetch      system info',
          '  hydra --demo  simulated Hydra login-audit demo',
          '  cat <file>    ' + files.join(', '),
          '  open <page>   jump to a page (' + sections.join(', ') + ')',
          '  date, pwd, history, clear, exit',
          '  sudo hack     ...you know you want to'], 'info');
      },
      whoami: function () { lines([data.name, data.tagline, data.location ? 'Location: ' + data.location : ''].filter(Boolean), 'ok'); },
      about: function () { out(data.about || 'No bio yet.'); },
      skills: function () {
        var cats = Object.keys(data.skills || {});
        if (!cats.length) { out('No skills listed yet.', 'warn'); return; }
        cats.forEach(function (cat) { out('[' + cat + ']\n  ' + (data.skills[cat] || []).join(', '), 'info'); });
      },
      projects: function () {
        if (!data.projects || !data.projects.length) { out('No projects yet.', 'warn'); return; }
        data.projects.forEach(function (p, i) {
          var l = ['#' + (i + 1) + ' ' + p.title];
          if (p.desc) { l.push('   ' + p.desc.split('\n')[0]); }
          if (p.url) { l.push('   demo: ' + p.url); }
          if (p.repo) { l.push('   repo: ' + p.repo); }
          out(l.join('\n'));
        });
      },
      methodology: function () {
        if (!data.method || !data.method.length) { out('Nothing here yet.', 'warn'); return; }
        data.method.forEach(function (m) { out('[' + m.n + '] ' + m.title + ' - ' + m.desc); });
      },
      certs: function () {
        if (!data.certs || !data.certs.length) { out('No certificates uploaded yet.', 'warn'); return; }
        data.certs.forEach(function (c) { out('[VERIFIED] ' + c, 'ok'); });
      },
      report: function () {
        var r = data.report;
        if (!r || !r.engagements || !r.engagements.length) { out('No report published yet.', 'warn'); return; }
        out(r.title + (r.pages ? ' (' + r.pages + ' pages)' : ''), 'ok');
        r.engagements.forEach(function (eng) {
          var l = [eng.name + ' - ' + eng.result];
          (eng.findings || []).forEach(function (f) { l.push('  [' + String(f.sev).toUpperCase() + '] ' + f.id + ' ' + f.title); });
          out(l.join('\n'), 'info');
        });
        out("Type 'open docs' to read it" + (r.pdf ? ' and download the PDF.' : '.'), 'dim');
      },
      contact: function () {
        var l = [];
        if (data.email) { l.push('email: ' + data.email); }
        l.push('Or use the contact form on the contact page.');
        lines(l, 'info');
      },
      social: function () {
        if (!data.social || !data.social.length) { out('No links yet.', 'warn'); return; }
        data.social.forEach(function (s) { out(s.label + ': ' + s.url); });
      },
      ls: function () { out(files.join('   '), 'info'); },
      cat: function (args) {
        var f = (args[0] || '').replace(/^\.\//, '');
        if (!f) { out('usage: cat <file>', 'warn'); return; }
        var map = { 'about.txt': 'about', 'skills.txt': 'skills', 'projects.txt': 'projects', 'methodology.txt': 'methodology', 'report.txt': 'report', 'contact.txt': 'contact' };
        if (map[f]) { cmds[map[f]]([]); } else { out('cat: ' + f + ': No such file or directory', 'err'); }
      },
      open: function (args) {
        var s = (args[0] || '').replace(/^#/, '').toLowerCase();
        if (s === 'certs') { s = 'certificates'; }
        if (s === 'home') { out('Opening home...', 'ok'); location.hash = 'top'; return; }
        if (sections.indexOf(s) === -1 || !$(s)) { out('usage: open <home|' + sections.join('|') + '>', 'warn'); return; }
        out('Opening ' + s + '...', 'ok');
        setTimeout(function () { location.hash = s; }, reduceMotion ? 0 : 350);
      },
      neofetch: function () {
        lines(['  ___________    ' + data.handle + '@portfolio',
          ' /  _______  \\   ------------------',
          '|  |  >_   |  |  OS: PortfolioOS 1.0 (static HTML/CSS/JS)',
          '|  |_______|  |  Shell: bash 5.2 (simulated)',
          ' \\___________/   Theme: hacker-green',
          '      /_\\        Skills: ' + Object.keys(data.skills || {}).length + ' categories',
          '                 Projects: ' + (data.projects || []).length,
          '                 Certs: ' + (data.certs || []).length], 'ok');
      },
      hydra: function (args) {
        if (args.indexOf('--demo') === -1) {
          lines(['Hydra - parallel login auditing tool (portfolio simulation)',
            'usage: hydra --demo', '',
            'This terminal only SIMULATES Hydra against a fictional lab host.',
            'No network traffic is ever sent. Use the real tool only on systems',
            'you own or have written permission to test.'], 'info');
          return;
        }
        sudoBusy = true;
        var tries = ['123456', 'password', 'qwerty', 'letmein', 'welcome1', 'admin123', 'dragon', 'Summer2024!'];
        var seq = [
          ['[SIMULATION] fictional lab host "lab.local" - no packets are sent', 'warn'],
          ['Hydra (demo) starting ...', 'ok'],
          ['[DATA] max 4 tasks, 8 login tries (l:1/p:8)', 'info'],
          ['[DATA] auditing ssh://lab.local:22/', 'info']
        ];
        tries.forEach(function (p, i) { seq.push(['[ATTEMPT] login "student" - pass "' + p + '" - ' + (i + 1) + ' of ' + tries.length, 'dim']); });
        seq.push(['[22][ssh] host: lab.local   login: student   password: Summer2024!', 'ok']);
        seq.push(['1 of 1 target completed, 1 valid password found', 'ok']);
        seq.push(['[defence] rate-limit logins, require MFA, and block weak passwords.', 'info']);
        var i = 0;
        (function next() {
          if (i < seq.length) { out(seq[i][0], seq[i][1]); i++; setTimeout(next, reduceMotion ? 0 : 230); }
          else { sudoBusy = false; }
        })();
      },
      date: function () { out(new Date().toString()); },
      pwd: function () { out('/home/' + data.handle + '/portfolio'); },
      echo: function (args) { out(args.join(' ')); },
      history: function () { out(history.map(function (h, i) { return ' ' + (i + 1) + '  ' + h; }).join('\n') || '(empty)', 'dim'); },
      clear: function () {
        queue.length = 0;
        Array.prototype.slice.call(body.querySelectorAll('.shell-out')).forEach(function (n) { n.parentNode.removeChild(n); });
      },
      exit: function () { out('There is no escape. Try "help".', 'warn'); },
      sudo: function (args) {
        if ((args[0] || '') !== 'hack') { out('sudo: ' + (args[0] || '') + ': command not found. Did you mean "sudo hack"?', 'warn'); return; }
        sudoBusy = true;
        var seq = [['[*] Spawning reverse shell ........... done', 'ok'], ['[*] Bypassing firewall ............... done', 'ok'],
          ['[*] Cracking mainframe (just kidding)', 'warn'], ['[+] ACCESS GRANTED. Matrix mode enabled for 8 seconds.', 'ok']];
        var i = 0;
        matrixBoost = 2;
        (function next() {
          if (i < seq.length) { out(seq[i][0], seq[i][1]); i++; setTimeout(next, reduceMotion ? 0 : 450); }
          else { sudoBusy = false; setTimeout(function () { matrixBoost = 1; }, 8000); }
        })();
      }
    };

    function run(raw) {
      var line = raw.trim();
      echoCmd(raw);
      if (!line) { return; }
      history.push(line);
      hIndex = history.length;
      var parts = line.split(/\s+/), name = parts.shift().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(cmds, name)) { cmds[name](parts); }
      else { out(name + ': command not found. Type "help".', 'err'); }
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        if (busy()) { return; }
        var v = input.value; input.value = ''; run(v);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (hIndex > 0) { hIndex--; input.value = history[hIndex]; }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (hIndex < history.length - 1) { hIndex++; input.value = history[hIndex]; } else { hIndex = history.length; input.value = ''; }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        var v2 = input.value.toLowerCase();
        if (!v2 || v2.indexOf(' ') > -1) { return; }
        var m = names.filter(function (n) { return n.indexOf(v2) === 0; });
        if (m.length === 1) { input.value = m[0] + ' '; }
      } else if (e.key === 'l' && e.ctrlKey) {
        e.preventDefault(); cmds.clear();
      }
    });
    body.addEventListener('click', function () { input.focus(); });
    document.querySelectorAll('.shell-hint button').forEach(function (b) {
      b.addEventListener('click', function () { if (!busy()) { run(b.getAttribute('data-cmd')); } });
    });
    document.querySelectorAll('[data-shell-run]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = b.getAttribute('data-shell-run');
        location.hash = 'shell';
        setTimeout(function () { if (!busy()) { run(c); } }, reduceMotion ? 50 : 900);
      });
    });
    out('Welcome to ' + data.name + "'s terminal. Type 'help' to see commands.", 'ok');
  })();

  // ------------------------------------------------------------ pages: one section at a time (kept last so every listener above exists)
  (function views() {
    var els = Array.prototype.slice.call(document.querySelectorAll('[data-view]'));
    if (!els.length) { return; }
    root.classList.add('tabs');

    // stagger indexes used by the CSS entrance animations
    document.querySelectorAll('.skills-grid, .project-grid, .methodology-grid, .cert-showcase, .toolkit-grid').forEach(function (grid) {
      Array.prototype.forEach.call(grid.children, function (child, i) {
        child.style.setProperty('--i', i);
        child.querySelectorAll('li').forEach(function (li, j) { li.style.setProperty('--j', j); });
      });
    });

    var exists = {};
    els.forEach(function (e) { exists[e.getAttribute('data-view')] = true; });
    var links = Array.prototype.slice.call(document.querySelectorAll('.nav-links > a')); // page links only (the Resume / Hire Me keycaps are not pages)
    links.forEach(function (a) { if (!exists[a.getAttribute('href').slice(1)]) { a.classList.add('is-hidden'); } });
    var wipe = $('wipe'), current = null;

    function runWipe() {
      if (!wipe || reduceMotion) { return; }
      wipe.classList.remove('run');
      void wipe.offsetWidth;
      wipe.classList.add('run');
    }
    function show(name, animate) {
      if (!exists[name]) { name = 'home'; }
      if (name === current) { return; }
      current = name;
      els.forEach(function (e) {
        var on = e.getAttribute('data-view') === name;
        e.classList.toggle('is-active', on);
        if (on) {
          e.querySelectorAll('.reveal').forEach(function (r) { r.classList.add('is-in'); });
          afterBoot(function () { scrambleIn(e); });
        }
      });
      links.forEach(function (a) { a.classList.toggle('is-active', a.getAttribute('href').slice(1) === name); });
      window.scrollTo(0, 0);
      if (animate) { runWipe(); }
      document.dispatchEvent(new CustomEvent('viewchange', { detail: name }));
    }
    function fromHash(animate) {
      var h = '';
      try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { h = ''; }
      show(h === 'top' ? 'home' : h, animate);
    }
    window.addEventListener('hashchange', function () { fromHash(true); });
    fromHash(false);
  })();
})();
