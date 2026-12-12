// Section emblems: one small WebGL canvas that follows you from page to page and shows a lit 3D object that
// matches the page (gears for skills, a DNA helix for methodology, a medal for certificates ...).
// three.js is bundled in js/vendor/. If WebGL is missing this file does nothing.
(function () {
  'use strict';
  var T = window.THREE;
  if (!T || !T.WebGLRenderer) { return; }
  try {
    var probe = document.createElement('canvas'), gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) { return; }
    var lose = gl.getExtension('WEBGL_lose_context'); if (lose) { lose.loseContext(); }
  } catch (e) { return; }

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var TAU = Math.PI * 2, GREEN = 0x00ff9c, CYAN = 0x00e5ff, AMBER = 0xffb000;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  function easeOutBack(t) { t = clamp(t, 0, 1); var c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

  var canvas = document.createElement('canvas');
  canvas.className = 'emblem'; canvas.setAttribute('aria-hidden', 'true');
  var renderer;
  try { renderer = new T.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true }); } catch (e) { return; }
  renderer.setClearColor(0x000000, 0);

  var scene = new T.Scene();
  var cam = new T.PerspectiveCamera(30, 1, 0.1, 40);
  cam.position.set(0, 0.1, 6.4); cam.lookAt(0, 0, 0);
  scene.add(new T.HemisphereLight(0x3ddc97, 0x020806, 1.3));
  var rim = new T.DirectionalLight(CYAN, 3.0); rim.position.set(3, 3, 3); scene.add(rim);
  var rim2 = new T.DirectionalLight(GREEN, 1.4); rim2.position.set(-3, 2, -2); scene.add(rim2);
  var key = new T.PointLight(GREEN, 1.0, 12); key.position.set(0, -1, 3); scene.add(key);

  function metal(color, m, r) { return new T.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.22, metalness: m === undefined ? 0.75 : m, roughness: r === undefined ? 0.32 : r }); }
  function glow(color) { return new T.MeshBasicMaterial({ color: color }); }
  function edges(geo, color, op, angle) { return new T.LineSegments(new T.EdgesGeometry(geo, angle || 25), new T.LineBasicMaterial({ color: color, transparent: true, opacity: op === undefined ? 0.55 : op })); }
  var Y = new T.Vector3(0, 1, 0), tmp = new T.Vector3();
  function between(mesh, a, b) { // stretch a unit-height cylinder from a to b
    tmp.subVectors(b, a); var len = tmp.length();
    mesh.position.copy(a).addScaledVector(tmp, 0.5); mesh.scale.set(1, len, 1); mesh.quaternion.setFromUnitVectors(Y, tmp.normalize());
  }
  function P(c) { return window.Theme ? window.Theme.hex(c) : c; } // original colour -> active theme
  var baked = [];
  function canvasTexture(w, h, draw) { // baked textures remember how to redraw themselves when the theme changes
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var ctx = c.getContext('2d'); draw(ctx, w, h);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    baked.push(function () { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); t.needsUpdate = true; });
    return t;
  }

  // ------------------------------------------------------------------ the objects: each returns { group, update(t, dt) }
  function gearGeo(teeth, ro, ri, hole, depth) {
    var s = new T.Shape(), n = teeth * 4, pat = [ri, ro, ro, ri], i;
    for (i = 0; i < n; i++) {
      var a = i / n * TAU, r = pat[i % 4], x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) { s.moveTo(x, y); } else { s.lineTo(x, y); }
    }
    s.closePath();
    var h = new T.Path(); h.absarc(0, 0, hole, 0, TAU, true); s.holes.push(h);
    var g = new T.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 24 });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  function buildGears() {
    var g = new T.Group(), m = metal(0x1f7a54, 0.8, 0.28);
    var bigGeo = gearGeo(12, 0.86, 0.7, 0.22, 0.3), smallGeo = gearGeo(8, 0.56, 0.44, 0.14, 0.3);
    var big = new T.Mesh(bigGeo, m), small = new T.Mesh(smallGeo, m);
    big.add(edges(bigGeo, GREEN, 0.7)); small.add(edges(smallGeo, CYAN, 0.7));
    big.position.set(-0.6, 0.3, 0); small.position.set(0.54, -0.26, 0);
    g.add(big); g.add(small);
    return { group: g, update: function (t) { big.rotation.z = t * 0.6; small.rotation.z = -t * 0.9 + 0.2; g.rotation.x = -0.35; g.rotation.y = Math.sin(t * 0.5) * 0.5; } };
  }
  function buildHelix() {
    var g = new T.Group(), N = 26, rungs = [], i;
    var sphereGeo = new T.SphereGeometry(0.095, 14, 10);
    var mA = new T.MeshStandardMaterial({ color: 0x0b6b45, emissive: GREEN, emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.4 });
    var mB = new T.MeshStandardMaterial({ color: 0x0b5a6b, emissive: CYAN, emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.4 });
    var rungGeo = new T.CylinderGeometry(0.022, 0.022, 1, 6), rungMat = new T.MeshBasicMaterial({ color: 0x9be8c8, transparent: true, opacity: 0.6 });
    for (i = 0; i < N; i++) {
      var t = i / (N - 1), y = -1.25 + t * 2.5, a = t * Math.PI * 3.3;
      var p1 = new T.Vector3(Math.cos(a) * 0.52, y, Math.sin(a) * 0.52), p2 = new T.Vector3(Math.cos(a + Math.PI) * 0.52, y, Math.sin(a + Math.PI) * 0.52);
      var s1 = new T.Mesh(sphereGeo, mA), s2 = new T.Mesh(sphereGeo, mB);
      s1.position.copy(p1); s2.position.copy(p2); g.add(s1); g.add(s2);
      if (i % 2 === 0) { var r = new T.Mesh(rungGeo, rungMat); between(r, p1, p2); g.add(r); rungs.push(r); }
    }
    return { group: g, update: function (t) { g.rotation.y = t * 0.8; g.rotation.z = 0.25; } };
  }
  function buildCube() {
    var g = new T.Group(), cubes = [], geo = new T.BoxGeometry(0.4, 0.4, 0.4), x, y, z;
    for (x = -1; x <= 1; x++) { for (y = -1; y <= 1; y++) { for (z = -1; z <= 1; z++) {
      var hue = (x + y + z + 3) / 6;
      var m = new T.MeshStandardMaterial({ color: 0x0c3b2b, emissive: new T.Color(GREEN).lerp(new T.Color(CYAN), hue), emissiveIntensity: 0.28, metalness: 0.6, roughness: 0.35 });
      var c = new T.Mesh(geo, m); c.position.set(x * 0.52, y * 0.52, z * 0.52); c.add(edges(geo, GREEN, 0.7));
      g.add(c); cubes.push({ m: c, k: x + y + z });
    } } }
    return { group: g, update: function (t) {
      g.rotation.x = t * 0.4; g.rotation.y = t * 0.6;
      cubes.forEach(function (c) { var s = 0.86 + 0.18 * Math.sin(t * 2.2 + c.k * 0.9); c.m.scale.setScalar(s); });
    } };
  }
  function starShape(R, r) {
    var s = new T.Shape(), i;
    for (i = 0; i < 10; i++) { var a = Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r : R; if (i) { s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } else { s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); } }
    s.closePath(); return s;
  }
  function buildMedal() {
    var g = new T.Group(), gold = metal(0xe0a800, 0.9, 0.28);
    var hexGeo = new T.CylinderGeometry(0.8, 0.8, 0.16, 6); hexGeo.rotateX(Math.PI / 2);
    var hex = new T.Mesh(hexGeo, gold); hex.add(edges(hexGeo, 0xfff0b0, 0.4)); g.add(hex);
    var discGeo = new T.CylinderGeometry(0.6, 0.6, 0.2, 48); discGeo.rotateX(Math.PI / 2);
    g.add(new T.Mesh(discGeo, metal(0x0a2a1d, 0.5, 0.4)));
    var starGeo = new T.ExtrudeGeometry(starShape(0.44, 0.19), { depth: 0.07, bevelEnabled: false });
    var star = new T.Mesh(starGeo, glow(GREEN)); star.position.z = 0.1; g.add(star);
    var ring = new T.Mesh(new T.TorusGeometry(0.66, 0.025, 8, 60), glow(GREEN)); ring.position.z = 0.1; g.add(ring);
    [-1, 1].forEach(function (s) {
      var rb = new T.Mesh(new T.BoxGeometry(0.28, 0.95, 0.04), metal(s < 0 ? 0x0b8a55 : 0x0b7e8a, 0.3, 0.5));
      rb.position.set(s * 0.24, 1.0, -0.06); rb.rotation.z = -s * 0.28; g.add(rb);
    });
    g.position.y = -0.2;
    return { group: g, update: function (t) { g.rotation.y = Math.sin(t * 0.9) * 0.7; g.rotation.x = Math.sin(t * 0.6) * 0.12; star.rotation.z = t * 0.5; } };
  }
  function buildShield() {
    var g = new T.Group(), s = new T.Shape();
    s.moveTo(0, 1.15); s.lineTo(0.9, 0.85); s.lineTo(0.9, 0.1); s.bezierCurveTo(0.9, -0.55, 0.4, -0.95, 0, -1.2);
    s.bezierCurveTo(-0.4, -0.95, -0.9, -0.55, -0.9, 0.1); s.lineTo(-0.9, 0.85); s.closePath();
    var geo = new T.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 20 });
    geo.translate(0, 0, -0.09);
    var body = new T.Mesh(geo, metal(0x1c6e4c, 0.85, 0.26)); body.add(edges(geo, GREEN, 0.6)); g.add(body);
    var a = new T.Mesh(new T.BoxGeometry(0.1, 0.42, 0.06), glow(GREEN)), b = new T.Mesh(new T.BoxGeometry(0.1, 0.78, 0.06), glow(GREEN));
    a.position.set(-0.26, -0.05, 0.2); a.rotation.z = 0.78; b.position.set(0.18, 0.12, 0.2); b.rotation.z = -0.78;
    g.add(a); g.add(b);
    return { group: g, update: function (t) { g.rotation.y = Math.sin(t * 0.8) * 0.65; g.rotation.x = Math.sin(t * 0.5) * 0.1; } };
  }
  function buildDocs() {
    var g = new T.Group(), pageGeo = new T.BoxGeometry(0.95, 1.25, 0.04), i;
    for (i = 2; i >= 0; i--) {
      var p = new T.Mesh(pageGeo, metal(0x0c2a1f, 0.4, 0.5)); p.add(edges(pageGeo, GREEN, 0.7));
      p.position.set(i * 0.1, -i * 0.07, -i * 0.1); p.rotation.z = i * 0.07; g.add(p);
      if (i === 0) { for (var l = 0; l < 6; l++) { var w = l === 0 ? 0.5 : 0.62 - (l % 3) * 0.1; var ln = new T.Mesh(new T.BoxGeometry(w, 0.05, 0.02), glow(l === 0 ? CYAN : GREEN)); ln.position.set(-0.3 + w / 2 + 0.02, 0.42 - l * 0.17, 0.04); p.add(ln); } }
    }
    var lens = new T.Mesh(new T.TorusGeometry(0.28, 0.05, 10, 36), metal(0xb8c4c0, 0.9, 0.25)); lens.position.set(0.5, -0.5, 0.2); g.add(lens);
    var handle = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.4, 8), metal(0xb8c4c0, 0.9, 0.25)); handle.position.set(0.74, -0.74, 0.2); handle.rotation.z = Math.PI / 4; g.add(handle);
    return { group: g, update: function (t) { g.rotation.y = Math.sin(t * 0.7) * 0.6; g.rotation.x = -0.15 + Math.sin(t * 0.5) * 0.08; lens.position.x = 0.5 + Math.sin(t * 1.3) * 0.08; handle.position.x = 0.74 + Math.sin(t * 1.3) * 0.08; } };
  }
  function buildTerm() {
    var g = new T.Group(), bodyGeo = new T.BoxGeometry(1.7, 1.15, 0.14);
    g.add(new T.Mesh(bodyGeo, metal(0x0a1f16, 0.6, 0.35))); g.add(edges(bodyGeo, GREEN, 0.6));
    var tex = canvasTexture(256, 176, function (x, w, h) {
      x.fillStyle = P('#02100a'); x.fillRect(0, 0, w, h); x.fillStyle = P('#061a11'); x.fillRect(0, 0, w, 20);
      ['#ff5f56', '#ffbd2e', '#27c93f'].forEach(function (c, i) { x.fillStyle = c; x.beginPath(); x.arc(12 + i * 14, 10, 4, 0, TAU); x.fill(); });
      x.font = '700 22px ui-monospace, Menlo, Consolas, monospace'; x.fillStyle = P('#00ff9c'); x.fillText('$ sudo hack', 14, 62);
      x.fillStyle = P('#00e5ff'); x.fillText('> access granted', 14, 94); x.fillStyle = P('#5fae8c'); x.fillText('$ _', 14, 126);
    });
    var scr = new T.Mesh(new T.PlaneGeometry(1.55, 1.0), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.z = 0.075; g.add(scr);
    return { group: g, update: function (t) { g.rotation.y = Math.sin(t * 0.8) * 0.6; g.rotation.x = Math.sin(t * 0.55) * 0.12; } };
  }
  function buildMail() {
    var g = new T.Group(), bodyGeo = new T.BoxGeometry(1.5, 1.0, 0.14);
    var body = new T.Mesh(bodyGeo, metal(0x14543b, 0.6, 0.4)); body.add(edges(bodyGeo, GREEN, 0.6)); g.add(body);
    var letter = new T.Mesh(new T.BoxGeometry(1.25, 0.8, 0.02), new T.MeshBasicMaterial({ color: 0xcdeedd })); letter.position.set(0, 0.05, 0.05); g.add(letter);
    var fs = new T.Shape(); fs.moveTo(-0.75, 0); fs.lineTo(0, -0.62); fs.lineTo(0.75, 0); fs.closePath();
    var flapGeo = new T.ExtrudeGeometry(fs, { depth: 0.04, bevelEnabled: false });
    var hinge = new T.Group(); hinge.position.set(0, 0.5, 0.08); g.add(hinge);
    var flap = new T.Mesh(flapGeo, metal(0x1c6e4c, 0.6, 0.4)); flap.add(edges(flapGeo, GREEN, 0.7)); hinge.add(flap);
    var at = new T.Sprite(new T.SpriteMaterial({ map: canvasTexture(64, 64, function (x) { x.font = '700 46px ui-monospace, Menlo, Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = P('#00ff9c'); x.shadowBlur = 0; x.fillStyle = P('#00ff9c'); x.fillText('@', 32, 34); }), transparent: true, depthWrite: false }));
    at.scale.setScalar(0.5); at.position.set(0, 0.9, 0.3); g.add(at);
    return { group: g, update: function (t) {
      var open = (1 - Math.cos(t * 1.1)) / 2;
      hinge.rotation.x = -open * 2.5; letter.position.y = 0.05 + open * 0.35; at.position.y = 0.95 + open * 0.15 + Math.sin(t * 2) * 0.04;
      g.rotation.y = Math.sin(t * 0.7) * 0.6; g.rotation.x = -0.3;
    } };
  }

  var BUILD = { about: buildShield, skills: buildGears, projects: buildCube, methodology: buildHelix, certificates: buildMedal, docs: buildDocs, shell: buildTerm, contact: buildMail };
  var made = {}, current = null, currentKey = '';

  // ------------------------------------------------------------------ placement, animation, loop
  var enterT = 1, hover = 0, hoverTarget = 0, spin = 0, spinV = 0, ptr = { x: 0, y: 0 }, last = 0, running = false, visible = true, lastW = 0;
  void('pointermove', function (e) { ptr.x = e.clientX / window.innerWidth * 2 - 1; ptr.y = e.clientY / window.innerHeight * 2 - 1; }, { passive: true });
  canvas.addEventListener('pointerenter', function () { hoverTarget = 1; });
  canvas.addEventListener('pointerleave', function () { hoverTarget = 0; });
  canvas.addEventListener('pointerdown', function () { spinV = 14; }); // click = spin it hard

  function activeView() { var a = document.querySelector('[data-view].is-active'); return a ? a.getAttribute('data-view') : 'home'; }
  function place() {
    var view = activeView(), build = BUILD[view];
    var host = build ? document.querySelector('[data-view="' + view + '"] .section') : null;
    if (!host) { if (canvas.parentNode) { canvas.parentNode.removeChild(canvas); } currentKey = ''; return; }
    if (canvas.parentNode !== host) { host.appendChild(canvas); }
    if (view === currentKey) { return; }
    if (current) { scene.remove(current.group); }
    if (!made[view]) { made[view] = build(); }
    current = made[view]; currentKey = view; scene.add(current.group);
    if (window.Theme && window.Theme.index) { window.Theme.retint(scene); }
    enterT = reduceMotion ? 1 : 0; spin = 0; spinV = 0;
    lastW = 0; start();
  }

  function ensureSize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) { return false; }
    if (w !== lastW) { lastW = w; renderer.setPixelRatio(1); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    return true;
  }
  function frame(dt, t) {
    if (!current) { return; }
    enterT = Math.min(1, enterT + dt / 1.0);
    hover = damp(hover, hoverTarget, 6, dt);
    spinV = damp(spinV, 0, 2.2, dt); spin += spinV * dt;
    current.update(t, dt);
    var g = current.group, e = easeOutBack(enterT);
    var s = Math.max(0.001, e) * (1 + hover * 0.1);
    g.scale.setScalar(s);
    g.rotation.y += (1 - clamp(enterT, 0, 1)) * (1 - clamp(enterT, 0, 1)) * 6 + spin + ptr.x * 0.25;   // spins in on arrival, then leans toward the pointer
    g.rotation.x += ptr.y * 0.15;
    g.position.y = (g.userData.by === undefined ? (g.userData.by = g.position.y) : g.userData.by) + Math.sin(t * 1.2) * 0.05;
    key.intensity = 1 + hover * 0.8;
    renderer.render(scene, cam);
  }
  function canRun() { return visible && !document.hidden && canvas.parentNode && canvas.clientWidth > 0 && !reduceMotion; }
  function tick(now) {
    if (!canRun()) { running = false; return; }
    if (window.__pzPause) { requestAnimationFrame(tick); return; }   // the puzzle transition has the GPU for a moment (js/puzzle.js)
    ensureSize();
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016; last = now;
    frame(dt, now / 1000);
    requestAnimationFrame(tick);
  }
  function start() {
    if (reduceMotion) { if (ensureSize()) { frame(0.016, 1.5); } return; }
    if (!running) { running = true; last = 0; requestAnimationFrame(tick); }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { start(); } }).observe(canvas);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { start(); } });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); running = false; });
  canvas.addEventListener('webglcontextrestored', function () { start(); });
  document.addEventListener('themechange', function () {
    if (!window.Theme) { return; }
    window.Theme.retint(scene); baked.forEach(function (f) { f(); }); lastW = lastW; if (reduceMotion) { start(); }
  });
  document.addEventListener('viewchange', function () { setTimeout(place, 20); });
  setTimeout(place, 60);
})();
