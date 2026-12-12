// Byte3D: the guide "Byte", modelled and lit in real 3D (three.js, bundled in js/vendor/).
// He sits beside an open laptop and really types on it: two-bone arms (shoulder, elbow, hand) reach the keys, the
// fingers tap one after another and light up the keys they hit. When he talks he turns toward you, then goes back to typing.
// js/guide.js passes in: talking() (bool), talkLevel() (0..1, follows the actual voice) and mood() (calm|wry|tense|low|curious).
// If WebGL is missing, attach() returns null and guide.js keeps drawing the flat 2D Byte.
(function () {
  'use strict';
  var T = window.THREE;
  if (!T || !T.WebGLRenderer) { return; }

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var GREEN = 0x00ff9c, CYAN = 0x00e5ff, TAU = Math.PI * 2;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  function P(c) { return window.Theme ? window.Theme.hex(c) : c; }

  function glowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function glyphTexture(ch) {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d');
    x.font = '700 46px ui-monospace, Menlo, Consolas, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    var gc = P('#00ff9c');
    x.shadowColor = gc; x.shadowBlur = 0; x.fillStyle = gc; x.fillText(ch, 32, 34);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function codeTexture() { // what is on his screen
    var c = document.createElement('canvas'); c.width = 256; c.height = 148;
    var ctx = c.getContext('2d');
    function draw() {
      ctx.fillStyle = P('#02100a'); ctx.fillRect(0, 0, 256, 148);
      ctx.fillStyle = P('#061a11'); ctx.fillRect(0, 0, 256, 14);
      var lines = [[0, 60], [12, 120], [12, 90], [24, 140], [24, 70], [12, 100], [0, 50], [12, 130], [24, 80], [24, 110], [12, 60]], i;
      for (i = 0; i < lines.length; i++) {
        ctx.fillStyle = i % 4 === 0 ? P('#00e5ff') : (i % 3 === 0 ? '#ffb000' : P('#00ff9c'));
        ctx.globalAlpha = 0.85; ctx.fillRect(14 + lines[i][0], 24 + i * 11, lines[i][1], 5); ctx.globalAlpha = 1;
      }
    }
    draw();
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    t.userData.redraw = function () { draw(); t.needsUpdate = true; };
    return t;
  }

  function attach(canvas, opts) {
    opts = opts || {};
    var talking = opts.talking || function () { return false; };
    var talkLevel = opts.talkLevel || function () { return talking() ? 0.8 : 0; };
    var getMood = opts.mood || function () { return 'calm'; };
    try { // quiet WebGL check, so devices without WebGL do not get a console error
      var probe = document.createElement('canvas'), pgl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!pgl) { return null; }
      var lose = pgl.getExtension('WEBGL_lose_context'); if (lose) { lose.loseContext(); }
    } catch (e0) { return null; }
    var renderer;
    try { renderer = new T.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true }); } catch (e) { return null; }
    renderer.setClearColor(0x000000, 0);

    var scene = new T.Scene();
    var cam = new T.PerspectiveCamera(28, 150 / 169, 0.1, 60);
    cam.position.set(0, 1.15, 11.6);
    cam.lookAt(0, -0.2, 0);

    // ---------------------------------------------------------------- lights: cool rim, green back rim, and the laptop screen lighting his face
    scene.add(new T.HemisphereLight(0x3ddc97, 0x020806, 0.8));
    var rim = new T.DirectionalLight(CYAN, 2.2); rim.position.set(3.5, 3, 2.5); scene.add(rim);
    var rim2 = new T.DirectionalLight(GREEN, 1.5); rim2.position.set(-3.5, 2.5, -2.5); scene.add(rim2);
    var screenLight = new T.PointLight(CYAN, 1.6, 9); scene.add(screenLight);

    var hoodMat = new T.MeshStandardMaterial({ color: 0x1a4d37, roughness: 0.62, metalness: 0.12, side: T.DoubleSide });
    var darkMat = new T.MeshStandardMaterial({ color: 0x07140d, roughness: 0.4, metalness: 0.6 });
    var gloveMat = new T.MeshStandardMaterial({ color: 0x143f2d, roughness: 0.55, metalness: 0.1 });
    var glow = glowTexture();

    // ================================================================ BYTE (rig)
    var BASE = new T.Vector3(-0.95, 0, 0.0);
    var rig = new T.Group(); rig.position.copy(BASE); scene.add(rig);

    var head = new T.Group(); head.position.set(0, 0.8, 0); rig.add(head);
    var shell = new T.Mesh(new T.SphereGeometry(1.06, 48, 32, Math.PI / 2 + 0.9, Math.PI * 2 - 1.8), hoodMat);
    shell.scale.set(1, 1.18, 1.05); head.add(shell);
    var brow = new T.Mesh(new T.SphereGeometry(1.07, 48, 16, 0, TAU, 0, 0.78), hoodMat);
    brow.scale.copy(shell.scale); head.add(brow);
    var voidMesh = new T.Mesh(new T.SphereGeometry(0.95, 32, 24), new T.MeshBasicMaterial({ color: 0x010503 }));
    voidMesh.scale.set(1, 1.16, 1.02); head.add(voidMesh);
    var peak = new T.Mesh(new T.ConeGeometry(0.62, 1.15, 28), hoodMat);
    peak.position.set(0, 1.18, -0.5); peak.rotation.x = -0.75; head.add(peak);
    (function () { // glowing trim that outlines the face opening, so it reads as a hood
      var R = 1.085, pts = [], a0 = Math.PI / 2 + 0.9, a1 = Math.PI / 2 - 0.9, i, n = 18;
      function pt(phi, th) { return new T.Vector3(-R * Math.cos(phi) * Math.sin(th), R * Math.cos(th) * 1.18, R * Math.sin(phi) * Math.sin(th) * 1.05); }
      for (i = 0; i <= n; i++) { pts.push(pt(a0, 2.55 - (2.55 - 0.78) * i / n)); }
      for (i = 1; i <= n; i++) { pts.push(pt(a0 + (a1 - a0) * i / n, 0.78)); }
      for (i = 1; i <= n; i++) { pts.push(pt(a1, 0.78 + (2.55 - 0.78) * i / n)); }
      head.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 90, 0.022, 6, false), new T.MeshBasicMaterial({ color: GREEN })));
    })();

    var visor = new T.Mesh(new T.CylinderGeometry(0.93, 0.93, 0.3, 40, 1, true, -0.8, 1.6),
      new T.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.14, side: T.DoubleSide, depthWrite: false }));
    visor.position.y = 0.12; head.add(visor);
    function arc(radius, y, a0, a1, color, opacity) {
      var pts = [], n = 28, i;
      for (i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; pts.push(new T.Vector3(Math.sin(a) * radius, y, Math.cos(a) * radius)); }
      return new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: color, transparent: true, opacity: opacity }));
    }
    head.add(arc(0.935, 0.27, -0.8, 0.8, CYAN, 0.85)); head.add(arc(0.935, -0.03, -0.8, 0.8, CYAN, 0.6));

    var eyeGeo = new T.CapsuleGeometry(0.075, 0.26, 4, 10); eyeGeo.rotateZ(Math.PI / 2);
    var eyeMat = new T.MeshBasicMaterial({ color: GREEN });
    var eyes = [];
    [-1, 1].forEach(function (side) {
      var g = new T.Group(), a = side * 0.33;
      var e = new T.Mesh(eyeGeo, eyeMat);
      var eh = new T.Sprite(new T.SpriteMaterial({ map: glow, color: GREEN, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      eh.scale.set(0.85, 0.65, 1); eh.position.z = 0.03;
      g.add(e); g.add(eh);
      g.position.set(Math.sin(a) * 0.9, 0.12, Math.cos(a) * 0.9); g.rotation.y = a;
      head.add(g); eyes.push({ g: g, bx: g.position.x, by: g.position.y, sy: 1 });
    });
    var bars = [], barMat = new T.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.5 });
    for (var bi = 0; bi < 7; bi++) {
      var bx = (bi - 3) * 0.115, by = -0.4;
      var bar = new T.Mesh(new T.BoxGeometry(0.065, 1, 0.03), barMat);
      bar.position.set(bx, by, Math.sqrt(Math.max(0.1, 0.93 * 0.93 - bx * bx - by * by)) + 0.005);
      bar.rotation.y = Math.asin(bx / 0.93) * 0.9;
      head.add(bar); bars.push(bar);
    }

    var body = new T.Group(); rig.add(body);
    var dome = new T.Mesh(new T.SphereGeometry(1.45, 40, 20, 0, TAU, 0, Math.PI / 2), hoodMat);
    dome.scale.set(1.0, 0.8, 0.74); dome.position.y = -1.45; body.add(dome);
    var torso = new T.Mesh(new T.CylinderGeometry(1.5, 1.62, 0.9, 32, 1, true), hoodMat);
    torso.scale.set(0.9, 1, 0.74); torso.position.y = -1.9; body.add(torso);
    var collar = new T.Mesh(new T.TorusGeometry(0.92, 0.19, 14, 40), hoodMat);
    collar.rotation.x = Math.PI / 2; collar.position.y = -0.46; collar.scale.set(1, 1, 0.92); body.add(collar);
    var stringMat = new T.MeshStandardMaterial({ color: 0x1f9a66, roughness: 0.5 });
    [-1, 1].forEach(function (s) {
      var st = new T.Mesh(new T.CapsuleGeometry(0.025, 0.45, 3, 6), stringMat); st.position.set(s * 0.2, -0.95, 0.9); body.add(st);
      var tip = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), new T.MeshBasicMaterial({ color: GREEN })); tip.position.set(s * 0.2, -1.2, 0.9); body.add(tip);
    });

    // data halo behind him + drifting code glyphs
    var halo = new T.Group(); halo.position.set(0, 0.8, -1.0); rig.add(halo);
    halo.add(new T.Mesh(new T.TorusGeometry(1.65, 0.012, 8, 90), new T.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.5 })));
    var cubes = [];
    for (var ci = 0; ci < 3; ci++) {
      var cube = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(0.2, 0.2, 0.2)), new T.LineBasicMaterial({ color: ci % 2 ? 0xffb000 : CYAN }));
      halo.add(cube); cubes.push({ m: cube, a: ci * TAU / 3, s: rand(0.5, 0.9) });
    }
    var glyphs = '01{}<>/;$#%&=+', motes = [];
    for (var gi = 0; gi < 9; gi++) {
      var sp = new T.Sprite(new T.SpriteMaterial({ map: glyphTexture(glyphs.charAt(gi % glyphs.length)), transparent: true, depthWrite: false }));
      sp.scale.setScalar(0.34);
      sp.position.set(rand(-2.4, 2.4), rand(-2.2, 2.4), rand(-1.4, 0.4));
      scene.add(sp); motes.push({ s: sp, v: rand(0.12, 0.34), ch: glyphs.charAt(gi % glyphs.length) });
    }

    // a round platform to sit on
    var plat = new T.Mesh(new T.CylinderGeometry(2.9, 2.9, 0.05, 56), new T.MeshBasicMaterial({ color: 0x03100a, transparent: true, opacity: 0.85 }));
    plat.position.set(0, -2.32, 0.3); scene.add(plat);
    var platRing = new T.Mesh(new T.TorusGeometry(2.9, 0.014, 6, 80), new T.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.55 }));
    platRing.rotation.x = Math.PI / 2; platRing.position.copy(plat.position); scene.add(platRing);

    // ================================================================ LAPTOP (open, keyboard side toward Byte)
    var lap = new T.Group(); lap.position.set(0.75, -1.8, 1.35); lap.scale.setScalar(1.12); scene.add(lap);
    lap.rotation.y = Math.atan2(BASE.x - lap.position.x, BASE.z - lap.position.z) + 0.62; // keyboard side toward Byte, turned a little toward us so the keys and hands are visible
    var DECK_W = 1.9, DECK_D = 1.3, DECK_H = 0.07;
    var deckGeo = new T.BoxGeometry(DECK_W, DECK_H, DECK_D);
    var deck = new T.Mesh(deckGeo, darkMat); deck.position.z = DECK_D / 2; lap.add(deck);
    var deckEdge = new T.LineSegments(new T.EdgesGeometry(deckGeo), new T.LineBasicMaterial({ color: GREEN, transparent: true, opacity: 0.6 }));
    deckEdge.position.copy(deck.position); lap.add(deckEdge);
    var pad = new T.Mesh(new T.PlaneGeometry(0.62, 0.3), new T.MeshBasicMaterial({ color: 0x0b2a1d }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(0, DECK_H / 2 + 0.002, DECK_D - 0.2); lap.add(pad);

    // the keys: they light up where his fingertips land
    var COLS = 11, ROWS = 4, keyLayout = [], rr, cc;
    for (rr = 0; rr < ROWS; rr++) { for (cc = 0; cc < COLS; cc++) { keyLayout.push({ x: (cc - (COLS - 1) / 2) * 0.16, z: 0.2 + rr * 0.19, sx: 1 }); } }
    keyLayout.push({ x: 0, z: 0.2 + ROWS * 0.19, sx: 5.5 });
    var NK = keyLayout.length;
    var keys = new T.InstancedMesh(new T.BoxGeometry(0.125, 0.035, 0.125), new T.MeshBasicMaterial({ color: 0xffffff }), NK);
    var cDark = new T.Color(0x0a3322), cHot = new T.Color(GREEN), tmpC = new T.Color(), dummy = new T.Object3D(), heat = new Float32Array(NK);
    function placeKey(i) {
      var L = keyLayout[i];
      dummy.position.set(L.x, DECK_H / 2 + 0.018 - heat[i] * 0.014, L.z); dummy.scale.set(L.sx, 1, 1); dummy.updateMatrix();
      keys.setMatrixAt(i, dummy.matrix); tmpC.lerpColors(cDark, cHot, heat[i]); keys.setColorAt(i, tmpC);
    }
    for (var ki = 0; ki < NK; ki++) { placeKey(ki); }
    lap.add(keys);

    var lid = new T.Group(); lid.position.set(0, DECK_H / 2, 0); lid.rotation.x = -0.3; lap.add(lid);   // leans back, away from Byte
    var LID_H = 1.18, lidGeo = new T.BoxGeometry(DECK_W, LID_H, 0.06);
    var lidMesh = new T.Mesh(lidGeo, darkMat); lidMesh.position.y = LID_H / 2; lid.add(lidMesh);
    var lidEdge = new T.LineSegments(new T.EdgesGeometry(lidGeo), new T.LineBasicMaterial({ color: GREEN, transparent: true, opacity: 0.6 }));
    lidEdge.position.copy(lidMesh.position); lid.add(lidEdge);
    var codeTex = codeTexture();
    var screenMesh = new T.Mesh(new T.PlaneGeometry(DECK_W - 0.16, LID_H - 0.16), new T.MeshBasicMaterial({ map: codeTex, toneMapped: false }));
    screenMesh.position.set(0, LID_H / 2, 0.034); lid.add(screenMesh);       // faces Byte
    var logoMat = new T.MeshBasicMaterial({ color: GREEN });
    var logo = new T.Group(); logo.position.set(0, LID_H / 2, -0.036); logo.rotation.y = Math.PI; lid.add(logo);   // faces us
    logo.add(new T.Mesh(new T.TorusGeometry(0.26, 0.028, 10, 40), logoMat));
    logo.add(new T.Mesh(new T.BoxGeometry(0.5, 0.028, 0.02), logoMat)); logo.add(new T.Mesh(new T.BoxGeometry(0.028, 0.5, 0.02), logoMat));

    // ================================================================ ARMS + HANDS (two-bone IK to the keys)
    var L1 = 1.05, L2 = 1.05;
    var sleeveGeo = new T.CylinderGeometry(0.13, 0.115, 1, 14), foreGeo = new T.CylinderGeometry(0.11, 0.085, 1, 14), jointGeo = new T.SphereGeometry(0.125, 14, 10);
    var fingerGeo = new T.CapsuleGeometry(0.04, 0.14, 3, 6);
    var arms = [];
    [0, 1].forEach(function (h) {
      var side = h === 0 ? 1 : -1;                                         // h 0 = his left (rig +x), h 1 = his right
      var up = new T.Mesh(sleeveGeo, hoodMat), fore = new T.Mesh(foreGeo, hoodMat), elbow = new T.Mesh(jointGeo, hoodMat);
      var hand = new T.Group();
      var palm = new T.Mesh(new T.BoxGeometry(0.3, 0.075, 0.2), gloveMat); palm.position.z = 0.02; hand.add(palm);
      var fingers = [];
      for (var f = 0; f < 4; f++) {
        var pivot = new T.Group(); pivot.position.set(-0.115 + f * 0.077, 0, 0.12);
        var fg = new T.Mesh(fingerGeo, gloveMat); fg.rotation.x = Math.PI / 2; fg.position.z = 0.09; pivot.add(fg);
        var tip = new T.Mesh(new T.SphereGeometry(0.04, 8, 6), new T.MeshBasicMaterial({ color: GREEN })); tip.position.z = 0.2; pivot.add(tip);
        hand.add(pivot); fingers.push({ pivot: pivot, tip: tip, prev: 0 });
      }
      scene.add(up); scene.add(fore); scene.add(elbow); scene.add(hand);
      arms.push({ h: h, side: side, up: up, fore: fore, elbow: elbow, hand: hand, fingers: fingers, drift: rand(0, 6) });
    });
    var vS = new T.Vector3(), vH = new T.Vector3(), vE = new T.Vector3(), vD = new T.Vector3(), vPole = new T.Vector3(), vTmp = new T.Vector3(), Yaxis = new T.Vector3(0, 1, 0);
    function placeLimb(mesh, a, b) { vTmp.subVectors(b, a); var len = vTmp.length(); mesh.position.copy(a).addScaledVector(vTmp, 0.5); mesh.scale.set(1, len, 1); mesh.quaternion.setFromUnitVectors(Yaxis, vTmp.normalize()); }
    function solveElbow(S, H, pole, out) {                                 // classic two-bone IK
      vD.subVectors(H, S); var d = clamp(vD.length(), 0.2, L1 + L2 - 0.02); vD.normalize();
      var a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      vTmp.copy(pole).addScaledVector(vD, -pole.dot(vD)).normalize();      // pole component perpendicular to the arm
      out.copy(S).addScaledVector(vD, a).addScaledVector(vTmp, hgt);
    }

    // ================================================================ state, loop
    var ptr = { x: 0, y: 0, has: false }, yaw = 0, headYaw = 0, headPitch = 0.16, roll = 0, talkAmt = 0, face = 0, level = 0, poke = 1;
    var blinkAt = 1.5, blinkUntil = 0, typePhase = 0, typeRate = 1, typeGlow = 0, lastW = 0, lastH = 0, lost = false, running = false, last = 0;
    var BASE_YAW = Math.atan2(lap.position.x - BASE.x, lap.position.z - BASE.z);
    yaw = BASE_YAW;
    void('pointermove', function (e) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.has = true; }, { passive: true });
    canvas.addEventListener('pointerdown', function () { poke = 0; });

    function ensureSize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) { return false; }
      if (w !== lastW || h !== lastH) {
        lastW = w; lastH = h;
        renderer.setPixelRatio(1); renderer.setSize(w, h, false);
        cam.aspect = w / h; cam.updateProjectionMatrix();
      }
      return true;
    }

    var MOOD_FX = { // how each mood shows on his face and in his hands
      calm:    { type: 1.0,  eyeL: 1.0,  eyeR: 1.0,  eyeY: 0,     pitch: 0.16, roll: 0,     halo: 0.25 },
      wry:     { type: 1.1,  eyeL: 0.55, eyeR: 1.0,  eyeY: 0,     pitch: 0.12, roll: 0.09,  halo: 0.3 },
      tense:   { type: 1.55, eyeL: 0.7,  eyeR: 0.7,  eyeY: 0,     pitch: 0.2,  roll: 0,     halo: 0.7 },
      low:     { type: 0.55, eyeL: 0.8,  eyeR: 0.8,  eyeY: -0.04, pitch: 0.3,  roll: 0.04,  halo: 0.12 },
      curious: { type: 0.9,  eyeL: 1.12, eyeR: 1.12, eyeY: 0.02,  pitch: 0.1,  roll: -0.09, halo: 0.3 },
      happy:   { type: 1.2,  eyeL: 0.85, eyeR: 0.85, eyeY: 0.02,  pitch: 0.1,  roll: 0.06,  halo: 0.4 },   // smiling eyes
      excited: { type: 1.4,  eyeL: 1.2,  eyeR: 1.2,  eyeY: 0.03,  pitch: 0.08, roll: -0.05, halo: 0.55 }   // wide, bright
    };

    function frame(dt, t) {
      var mood = MOOD_FX[getMood()] || MOOD_FX.calm;
      var talk = talking() ? 1 : 0;
      talkAmt = damp(talkAmt, talk, 7, dt);
      level = damp(level, talkLevel(), 22, dt);

      // does he turn to you? yes while talking, or when your pointer is near him; otherwise he keeps typing
      var rc = canvas.getBoundingClientRect(), near = 0, dx = 0, dy = 0;
      if (ptr.has) {
        var cx = rc.left + rc.width * 0.45, cy = rc.top + rc.height * 0.4;
        dx = clamp((ptr.x - cx) / 420, -1, 1); dy = clamp((ptr.y - cy) / 320, -1, 1);
        near = clamp(1 - Math.hypot(ptr.x - cx, ptr.y - cy) / 260, 0, 1);
      }
      face = damp(face, Math.max(talkAmt, near * 0.9), 4, dt);
      yaw = damp(yaw, lerp(BASE_YAW, 0.32, face), 5, dt);
      var worldHead = clamp(dx * 0.55, -0.6, 0.6), idleLocal = 0.06 + Math.sin(t * 0.5) * 0.04;
      headYaw = damp(headYaw, lerp(idleLocal, clamp(worldHead - yaw, -0.9, 0.9), face), 6, dt);
      headPitch = damp(headPitch, lerp(mood.pitch, dy * 0.2 + Math.sin(t * 9) * 0.03 * talkAmt, face), 6, dt);
      roll = damp(roll, mood.roll * (0.5 + face * 0.5), 4, dt);

      // poke: a little hop, then he settles
      var hop = 0, squash = 1, spin = 0;
      if (poke < 1) { poke += dt / 0.7; var pk = clamp(poke, 0, 1); hop = Math.sin(pk * Math.PI) * 0.3 * (1 - pk); squash = 1 + Math.sin(pk * Math.PI * 3) * 0.05 * (1 - pk); spin = Math.sin(pk * Math.PI * 2) * 0.25 * (1 - pk); }
      rig.position.set(BASE.x, hop + Math.sin(t * 0.7) * 0.03, BASE.z);
      rig.rotation.y = yaw;
      rig.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      head.rotation.set(headPitch + spin, headYaw, roll);
      body.scale.y = 1 + Math.sin(t * 1.7) * 0.012;

      // blinking + mood on the eyes
      if (t > blinkAt) { blinkUntil = t + 0.13; blinkAt = t + (getMood() === 'tense' ? 1.2 : 2.2) + Math.random() * 3; }
      var blink = t < blinkUntil ? 0.12 : 1;
      eyes.forEach(function (e, i) {
        e.sy = damp(e.sy, i === 0 ? mood.eyeL : mood.eyeR, 9, dt);
        e.g.scale.y = e.sy * blink;
        e.g.position.x = e.bx + dx * 0.05 * face; e.g.position.y = e.by + mood.eyeY - dy * 0.035 * face;
      });

      // mouth follows the actual voice: it moves in the words and rests in the pauses
      var bi2;
      for (bi2 = 0; bi2 < bars.length; bi2++) {
        var hgt = 0.05 + Math.abs(Math.sin(t * 17 + bi2 * 1.9)) * 0.32 * (0.55 + 0.45 * Math.sin(t * 4.3 + bi2));
        bars[bi2].scale.y = Math.max(0.04, hgt * level + 0.04 * (1 - level));
      }
      barMat.opacity = 0.45 + level * 0.5;

      // ---- typing: the fingers tap one after another; the hands drift across the keyboard
      typeRate = damp(typeRate, mood.type * (talkAmt > 0.4 ? 0.4 : 1), 3, dt);
      typePhase += dt * typeRate * 9.5;
      rig.updateMatrixWorld(true); lap.updateMatrixWorld(true);
      var hot = false;
      arms.forEach(function (a) {
        vS.set(a.side * 0.92, -0.74, 0.08); rig.localToWorld(vS);                       // shoulder, in the world
        var drift = Math.sin(t * 0.8 + a.drift) * 0.1 * (0.4 + typeRate * 0.6);
        vH.set(a.side === 1 ? -0.42 + drift : 0.42 + drift, DECK_H / 2 + 0.17, 0.62 + Math.sin(t * 0.6 + a.drift) * 0.07); lap.localToWorld(vH); // where this hand rests on the keys
        vPole.set(a.side * 1.0, -0.55, -0.6); vPole.transformDirection(rig.matrixWorld); // the elbow bends out to the side and down
        solveElbow(vS, vH, vPole, vE);
        placeLimb(a.up, vS, vE); placeLimb(a.fore, vE, vH); a.elbow.position.copy(vE);
        a.hand.position.copy(vH);                                                       // the hand points along the forearm, palm down
        vTmp.subVectors(vH, vE); vTmp.y = Math.min(vTmp.y, -0.05); a.hand.lookAt(vH.x + vTmp.x, vH.y + vTmp.y * 0.4, vH.z + vTmp.z);
        a.fingers.forEach(function (f, fi) {
          var ph = typePhase * (1 + 0.11 * fi) + a.h * 2.3 + fi * 1.45, s = Math.sin(ph);
          var tap = Math.pow(Math.max(0, s), 5);
          f.pivot.rotation.x = 0.1 + tap * 0.55;
          f.tip.scale.setScalar(1 + tap * 1.2);
          if (f.prev < 0.88 && s >= 0.88 && typeRate > 0.2) {                          // a key goes down: light one under this hand
            var col = Math.floor(rand(a.h === 0 ? 0 : 5, a.h === 0 ? 6 : 11)), row = Math.floor(rand(0, ROWS));
            heat[row * COLS + col] = 1; hot = true;
          }
          f.prev = s;
        });
      });
      if (hot) { typeGlow = Math.min(1, typeGlow + 0.45); }
      typeGlow = Math.max(0, typeGlow - dt * 2.2);
      var any = false, kf = Math.exp(-dt * 7), k;
      for (k = 0; k < NK; k++) { if (heat[k] > 0.004) { heat[k] *= kf; placeKey(k); any = true; } else if (heat[k] !== 0) { heat[k] = 0; placeKey(k); any = true; } }
      if (any) { keys.instanceMatrix.needsUpdate = true; keys.instanceColor.needsUpdate = true; }

      // the screen's light falls on his face and flickers with the typing
      vTmp.set(0, LID_H * 0.55, 0.6); lid.localToWorld(vTmp); screenLight.position.copy(vTmp);
      screenLight.intensity = 1.5 + typeGlow * 1.1 + level * 0.5 + Math.sin(t * 3) * 0.12;
      logoMat.color.setScalar(0.6 + 0.4 * Math.sin(t * 2.4)); logo.rotation.z = t * 0.4;

      halo.rotation.z += dt * (mood.halo + talkAmt * 0.6);
      cubes.forEach(function (cb) { cb.a += dt * cb.s; cb.m.position.set(Math.cos(cb.a) * 1.65, Math.sin(cb.a) * 1.65, 0); cb.m.rotation.x += dt; cb.m.rotation.y += dt * 1.3; });
      motes.forEach(function (m) {
        m.s.position.y += m.v * dt * (1 + talkAmt * 2);
        if (m.s.position.y > 2.5) { m.s.position.y = -2.3; m.s.position.x = rand(-2.4, 2.4); }
        m.s.material.opacity = clamp(1 - Math.abs(m.s.position.y) / 2.6, 0.08, 0.55);
      });
      platRing.material.opacity = 0.45 + typeGlow * 0.3;

      renderer.render(scene, cam);
    }

    function canRun() { return !document.hidden && !lost && !reduceMotion && canvas.clientWidth > 0; }
    function tick(now) {
      if (!canRun()) { running = false; return; }
      ensureSize();
      var dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
      last = now;
      frame(dt, now / 1000);
      requestAnimationFrame(tick);
    }
    function start() {
      if (reduceMotion) { if (ensureSize()) { frame(0.016, 2); } return; } // one still frame
      if (!running) { running = true; last = 0; requestAnimationFrame(tick); }
    }
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', function () { lost = false; start(); });

    // theme: re-tint the scene, the key colours, the screen and the glyph sprites
    function applyTheme() {
      if (!window.Theme) { return; }
      window.Theme.retint(scene);
      cHot.set(window.Theme.num(GREEN)); cDark.set(window.Theme.num(0x0a3322));
      for (var q = 0; q < NK; q++) { placeKey(q); }
      keys.instanceColor.needsUpdate = true;
      if (codeTex.userData.redraw) { codeTex.userData.redraw(); }
      motes.forEach(function (m) { if (m.s.material.map) { m.s.material.map.dispose(); } m.s.material.map = glyphTexture(m.ch); m.s.material.needsUpdate = true; });
      if (reduceMotion) { start(); }
    }
    document.addEventListener('themechange', applyTheme);
    if (window.Theme && window.Theme.index) { applyTheme(); }

    return { start: start };
  }

  window.Byte3D = { attach: attach };
})();
