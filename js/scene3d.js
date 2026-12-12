// Real-time 3D layer (WebGL, three.js bundled in js/vendor/ because the CSP only allows scripts from this site).
//   1. HERO  : a hacker workstation. The centre monitor types and runs commands on its own, every key press lights
//              the matching key on a 3D keyboard, the side monitors show a radar and live traffic.
//   2. PAGES : a faint hexagonal data tunnel behind every page that rushes forward when you change page or scroll.
// No inline scripts or styles are used (CSP): all screens are <canvas> textures, all motion is requestAnimationFrame.
// If WebGL is unavailable this file does nothing and the flat 2D scene in script.js keeps working.
(function () {
  'use strict';
  var T = window.THREE;
  var PAL = (window.Theme && window.Theme.pal) || { a: '0,255,156', c: '0,229,255', ha: '#00ff9c', hc: '#00e5ff', hb: '#00ffd5' };
  if (!T || !T.WebGLRenderer) { return; }

  var root = document.documentElement;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var hoverCapable = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  var TAU = Math.PI * 2;

  function $(id) { return document.getElementById(id); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  var COL = { accent: 0x00ff9c, cyan: 0x00e5ff, amber: 0xffb000, danger: 0xff2e63, border: 0x0f3a28, panel: 0x041009 };
  var CSS = { bg: '#02100a', bar: '#061a11', txt: '#d1fae5', ok: '#00ff9c', info: '#00e5ff', warn: '#ffb000', err: '#ff2e63', dim: '#5fae8c' };
  var COL0 = {}, CSS0 = {}, appliers = [];
  Object.keys(COL).forEach(function (k) { COL0[k] = COL[k]; });
  Object.keys(CSS).forEach(function (k) { CSS0[k] = CSS[k]; });
  function refreshPalette() { // dynamic colours used while animating follow the active theme
    if (!window.Theme) { return; }
    Object.keys(COL0).forEach(function (k) { COL[k] = window.Theme.num(COL0[k]); });
    Object.keys(CSS0).forEach(function (k) { CSS[k] = window.Theme.hex(CSS0[k]); });
  }
  var MONO = '"JetBrains Mono","Cascadia Code","Fira Code",ui-monospace,"SF Mono",Menlo,Consolas,"Liberation Mono","Courier New",monospace';

  var glOK = null;
  function webglSupported() {
    if (glOK !== null) { return glOK; }
    try {
      var c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
      glOK = !!gl;
      if (gl) { var lose = gl.getExtension('WEBGL_lose_context'); if (lose) { lose.loseContext(); } }
    } catch (e) { glOK = false; }
    return glOK;
  }
  if (!webglSupported()) { return; } // the flat 2D scene in script.js keeps working

  // soft round sprite for point clouds (default points are hard squares)
  function dotTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  function makeRenderer(canvas, antialias) {
    try {
      var r = new T.WebGLRenderer({ canvas: canvas, alpha: true, antialias: antialias });
      r.setClearColor(0x000000, 0);
      return r;
    } catch (e) { return null; }
  }

  // requestAnimationFrame loop that never runs twice and stops by itself when canRun() is false
  function makeLoop(draw, canRun) {
    var running = false, last = 0;
    function tick(now) {
      if (!canRun()) { running = false; return; }
      if (window.__pzPause) { requestAnimationFrame(tick); return; }   // the puzzle transition has the GPU for a moment (js/puzzle.js)
      var dt = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
      last = now;
      draw(dt, now / 1000);
      requestAnimationFrame(tick);
    }
    return { start: function () { if (!running) { running = true; last = 0; requestAnimationFrame(tick); } } };
  }

  var ptr = { x: 0, y: 0 };
  void('pointermove', function (e) {
    ptr.x = (e.clientX / window.innerWidth) * 2 - 1;
    ptr.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  var bootReady = reduceMotion;
  document.addEventListener('bootdone', function () { bootReady = true; });

  function readJSON(id, attr) {
    var el = $(id);
    if (!el) { return null; }
    try { return JSON.parse(el.getAttribute(attr) || ''); } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ portfolio data (same public content the terminal uses)
  var shell = readJSON('shell-win', 'data-shell') || {};
  var guide = readJSON('guide', 'data-guide') || {};
  var rawEngs = (guide.docs && guide.docs.engagements) || (shell.report && shell.report.engagements) || [];
  var engs = rawEngs.map(function (e) {
    return {
      id: String(e.id || ''), name: String(e.name || ''), target: String(e.target || ''), result: String(e.result || ''),
      rooted: !!e.rooted,
      steps: (e.steps || []).map(function (s) { return Array.isArray(s) ? String(s[0]) : String(s && s.title || ''); }).filter(Boolean),
      findings: (e.findings || []).map(function (f) {
        return { id: String(f.id || ''), title: String(f.title || ''), sev: String(f.sev || f.severity || '').toLowerCase() };
      })
    };
  });
  function findEng(re) {
    for (var i = 0; i < engs.length; i++) { if (re.test(engs[i].id + ' ' + engs[i].name)) { return engs[i]; } }
    return null;
  }
  var sevCount = { critical: 0, high: 0, medium: 0, low: 0 };
  engs.forEach(function (e) { e.findings.forEach(function (f) { if (sevCount.hasOwnProperty(f.sev)) { sevCount[f.sev]++; } }); });

  // =====================================================================================================================
  // 1. HERO WORKSTATION
  // =====================================================================================================================
  (function hero() {
    var canvas = $('scene-gl');
    var wrap = canvas && canvas.parentNode;
    if (!canvas || !wrap) { return; }
    var renderer = makeRenderer(canvas, true);
    if (!renderer) { return; }
    renderer.setPixelRatio(1);
    root.classList.add('gl3d'); // hides the flat 2D fallback scene

    var maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
    var scene = new T.Scene();
    scene.fog = new T.Fog(0x020806, 16, 40);
    appliers.push(function () { window.Theme.retint(scene); });
    var cam = new T.PerspectiveCamera(34, 1.25, 0.1, 120);

    // ---------------------------------------------------------------- canvas textures (the monitor screens)
    function makeScreen(w, h) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = T.LinearFilter;
      tex.magFilter = T.LinearFilter;
      tex.anisotropy = maxAniso;
      return { c: c, ctx: c.getContext('2d'), tex: tex, w: w, h: h };
    }
    function makeCrt(w, h) { // scan lines + vignette, drawn over every screen
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,.16)';
      for (var y = 0; y < h; y += 3) { x.fillRect(0, y, w, 1); }
      var g = x.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      return c;
    }

    var term = makeScreen(840, 525), radar = makeScreen(512, 320), traffic = makeScreen(512, 320);
    var crtBig = makeCrt(840, 525), crtSmall = makeCrt(512, 320);

    // ---------------------------------------------------------------- keyboard (needs to exist before the terminal types)
    var keys = (function () {
      var g = new T.Group();
      var base = new T.BoxGeometry(5.3, 0.1, 2.35);
      g.add(new T.Mesh(base, new T.MeshBasicMaterial({ color: COL.panel })));
      g.add(new T.LineSegments(new T.EdgesGeometry(base), new T.LineBasicMaterial({ color: COL.accent, transparent: true, opacity: 0.45 })));
      var layout = [], rows = [14, 14, 13, 12], r, i, n;
      for (r = 0; r < rows.length; r++) {
        n = rows[r];
        for (i = 0; i < n; i++) { layout.push({ x: (i - (n - 1) / 2) * 0.355 + r * 0.17 - 0.2, z: -0.7 + r * 0.37, sx: 1 }); }
      }
      layout.push({ x: 0, z: 0.84, sx: 7 }); // space bar
      var N = layout.length;
      var mesh = new T.InstancedMesh(new T.BoxGeometry(0.3, 0.09, 0.3), new T.MeshBasicMaterial({ color: 0xffffff }), N);
      var cDark = new T.Color(0x0a3322), cHot = new T.Color(COL.accent), tmpC = new T.Color(), dummy = new T.Object3D();
      var heat = new Float32Array(N);
      function place(idx) {
        var L = layout[idx];
        dummy.position.set(L.x, 0.1 + 0.045 - heat[idx] * 0.035, L.z);
        dummy.scale.set(L.sx, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        tmpC.lerpColors(cDark, cHot, heat[idx]);
        mesh.setColorAt(idx, tmpC);
      }
      for (i = 0; i < N; i++) { place(i); }
      g.add(mesh);
      var enterIdx = 14 + 14 + 13 - 1, spaceIdx = N - 1;
      return {
        group: g, activity: 0,
        press: function (ch) {
          var idx = ch === 'enter' ? enterIdx : (ch === ' ' ? spaceIdx : ((ch.charCodeAt(0) * 7 + 3) % (N - 1)));
          heat[idx] = 1;
          this.activity = Math.min(1, this.activity + 0.35);
        },
        update: function (dt) {
          var any = false, f = Math.exp(-dt * 7);
          for (var k = 0; k < N; k++) {
            if (heat[k] > 0.004) { heat[k] *= f; place(k); any = true; } else if (heat[k] !== 0) { heat[k] = 0; place(k); any = true; }
          }
          if (any) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
          this.activity = Math.max(0, this.activity - dt * 1.4);
        }
      };
    })();

    // ---------------------------------------------------------------- terminal: types commands and runs them by itself
    var Term = (function () {
      var ctx = term.ctx, W = term.w, H = term.h;
      var FONT = '600 22px ' + MONO, LH = 29, TITLE = 36, PADX = 20, PADT = 12;
      ctx.font = FONT;
      var cw = ctx.measureText('MMMMMMMMMM').width / 10 || 13.2;
      var cols = Math.floor((W - PADX * 2) / cw);
      var rows = Math.floor((H - TITLE - PADT - 12) / LH);
      var handle = shell.handle || 'user';

      function fit(s) { s = String(s); return s.length > cols ? s.slice(0, cols - 1) + '\u2026' : s; }

      // ---- the commands that get run (all simulated: the site never sends a packet)
      var scenes = [];
      var mr = findEng(/mr\.? ?robot/i), kx = findEng(/kioptrix/i);
      var mrT = (mr && mr.target) || '10.0.2.4', kxT = (kx && kx.target) || '10.0.2.5';
      scenes.push({ cmd: 'whoami', out: [[shell.name || handle, 'ok'], [shell.tagline || '', 'txt'], [shell.location ? '@ ' + shell.location : '', 'dim']] });
      if (mr) {
        scenes.push({ cmd: 'nmap -sV -T4 ' + mrT, out: [
          ['Starting Nmap (lab network, authorized)', 'dim'], ['Nmap scan report for ' + mrT, 'txt'], ['PORT     STATE   SERVICE', 'info'],
          ['22/tcp   closed  ssh', 'dim'], ['80/tcp   open    http    Apache', 'ok'], ['443/tcp  open    https   Apache', 'ok'],
          ['1 host up: web-only attack surface', 'warn']] });
        scenes.push({ cmd: 'gobuster dir -u http://' + mrT + ' -w common.txt', out: [
          ['/robots.txt       (Status: 200)', 'ok'], ['/wp-login.php     (Status: 200)', 'ok'], ['/wp-admin         (Status: 301)', 'info'],
          { prog: 'dir scan', ms: 1100, c: 'info' }, ['robots.txt leaks key 1 + a wordlist', 'warn']] });
      }
      scenes.push({ cmd: 'hydra --demo', out: [
        ['[SIMULATION] fictional host lab.local', 'warn'], ['Hydra (demo) starting ...', 'ok'], ['[DATA] auditing ssh://lab.local:22/', 'info'],
        { prog: 'attempts', ms: 1500, c: 'dim' }, { t: '[22][ssh] login: student  password: Summer2024!', c: 'ok', fx: 'unlock' },
        ['1 valid password found', 'ok'], ['[defence] rate-limit logins, require MFA', 'info']] });
      if (mr && mr.steps.length) {
        var n = Math.min(mr.steps.length, 8), out = [];
        for (var i = 0; i < n; i++) { out.push(['[' + pad2(i + 1) + '/' + pad2(n) + '] ' + mr.steps[i] + ' .. done', 'ok', 170]); }
        out.push(['RESULT: ' + mr.result, 'warn']);
        scenes.push({ cmd: './attack-path --lab ' + mrT, out: out });
      }
      if (kx) {
        scenes.push({ cmd: 'nmap -sV -T4 ' + kxT, out: [
          ['Nmap scan report for ' + kxT, 'txt'], ['PORT     STATE SERVICE', 'info'], ['22/tcp   open  ssh     OpenSSH 2.9p2', 'ok'],
          ['80/tcp   open  http    Apache 1.3.20', 'ok'], ['443/tcp  open  https   mod_ssl 2.8.4', 'ok'], ['139/tcp  open  smb     Samba', 'ok'],
          ['legacy stack: patch or retire it', 'warn']] });
      }
      var all = [], order = { critical: 0, high: 1, medium: 2, low: 3 }, tag = { critical: 'CRIT', high: 'HIGH', medium: 'MED ', low: 'LOW ' };
      var sevCls = { critical: 'err', high: 'warn', medium: 'info', low: 'ok' };
      engs.forEach(function (e) { e.findings.forEach(function (f) { if (order.hasOwnProperty(f.sev)) { all.push(f); } }); });
      all.sort(function (a, b) { return order[a.sev] - order[b.sev]; });
      if (all.length) {
        var ro = [[all.length + ' findings across ' + engs.length + ' lab machines', 'info']];
        all.slice(0, 5).forEach(function (f) { ro.push([fit('[' + tag[f.sev] + '] ' + f.id + ' ' + f.title), sevCls[f.sev], 130]); });
        scenes.push({ cmd: './report --top-findings', out: ro });
      }
      var cats = Object.keys(shell.skills || {});
      if (cats.length) {
        scenes.push({ cmd: 'ls ./skills', out: cats.slice(0, 8).map(function (c) {
          return [fit('drwxr-xr-x  ' + c + '  (' + (shell.skills[c] || []).length + ')'), 'info', 90];
        }) });
      }
      if ((shell.projects || []).length) {
        scenes.push({ cmd: 'ls ./projects', out: shell.projects.slice(0, 7).map(function (p) { return [fit('drwxr-xr-x  ' + p.title), 'ok', 90]; }) });
      }
      if ((shell.certs || []).length) {
        scenes.push({ cmd: 'cat certs.txt', out: shell.certs.slice(0, 6).map(function (c) { return [fit('[VERIFIED] ' + c), 'ok', 110]; }) });
      }
      scenes.push({ cmd: 'sudo hack', out: [
        ['[*] Spawning reverse shell ........... done', 'ok', 380], ['[*] Bypassing firewall ............... done', 'ok', 380],
        ['[*] Cracking mainframe (just kidding)', 'warn', 520], { t: '[+] ACCESS GRANTED', c: 'ok', fx: 'hack' }], hold: 2200 });

      // ---- state machine (advanced by dt, so it pauses with the animation and never piles up timers)
      var lines = [], sceneIdx = -1, cur = null, phase = 'wait', timer = 700, typed = '', cmdPos = 0, outPos = 0;
      var prog = null, blink = 0, dirty = true, hooks = { key: function () {}, fx: function () {} };

      function pushLine(text, cls, extra) {
        text = String(text);
        if (text === '') { return null; }
        var last = null;
        while (text.length > cols) { last = { t: text.slice(0, cols), c: cls }; lines.push(last); text = text.slice(cols); }
        last = { t: text, c: cls };
        if (extra) { for (var k in extra) { if (extra.hasOwnProperty(k)) { last[k] = extra[k]; } } }
        lines.push(last);
        if (lines.length > 120) { lines.splice(0, lines.length - 120); }
        return last;
      }
      function charDelay(ch) {
        var d = rand(42, 92);
        if (ch === ' ') { d *= 0.8; }
        if (Math.random() < 0.06) { d += rand(110, 260); }
        return d;
      }
      function nextScene() {
        sceneIdx = (sceneIdx + 1) % scenes.length;
        cur = scenes[sceneIdx];
        typed = ''; cmdPos = 0; outPos = 0;
        phase = 'typing';
        timer = rand(300, 520);
      }
      function advance() {
        if (phase === 'wait') { nextScene(); return; }
        if (phase === 'typing') {
          if (cmdPos < cur.cmd.length) {
            var ch = cur.cmd.charAt(cmdPos++);
            typed += ch; hooks.key(ch); timer = charDelay(ch);
          } else { phase = 'enter'; timer = 240; }
          return;
        }
        if (phase === 'enter') {
          pushLine(typed, 'txt', { p: true });
          typed = ''; hooks.key('enter');
          phase = 'out'; timer = 300;
          return;
        }
        if (phase === 'out') {
          if (outPos >= cur.out.length) { phase = 'wait'; timer = (cur.hold || 1500) + rand(0, 700); return; }
          var it = cur.out[outPos++], text, cls, delay;
          if (it.prog) {
            var barLine = pushLine(it.prog, it.c || 'info', { bar: true });
            if (barLine) { prog = { line: barLine, label: it.prog, t: 0, ms: it.ms }; phase = 'prog'; }
            return;
          }
          if (Array.isArray(it)) { text = it[0]; cls = it[1]; delay = it[2]; } else { text = it.t; cls = it.c; delay = it.d; }
          pushLine(fit(text), cls);
          if (it.fx) { hooks.fx(it.fx); }
          timer = delay || rand(70, 150);
          return;
        }
      }
      function update(dt) {
        var ms = dt * 1000, half = Math.floor(blink / 500);
        blink = (blink + ms) % 1000;
        if (Math.floor(blink / 500) !== half) { dirty = true; } // cursor blink
        if (phase === 'prog') {
          prog.t += ms;
          var p = clamp(prog.t / prog.ms, 0, 1), w = Math.max(6, cols - prog.label.length - 10), f = Math.round(p * w);
          prog.line.t = prog.label + ' [' + new Array(f + 1).join('#') + new Array(w - f + 1).join('.') + '] ' + pad2(Math.round(p * 100)) + '%';
          if (p >= 1) { phase = 'out'; timer = 160; }
          dirty = true;
          return;
        }
        timer -= ms;
        var guard = 0;
        while (timer <= 0 && guard++ < 40 && phase !== 'prog') { advance(); dirty = true; }
      }
      function skip() { // click: finish the running command instantly and move on
        if (phase === 'prog') { prog.t = prog.ms; }
        var guard = 0;
        while (phase !== 'wait' && guard++ < 400) {
          if (phase === 'prog') { prog.t = prog.ms; update(1); } else { timer = 0; advance(); }
        }
        timer = 120; dirty = true;
      }
      function promptPrefix(x, y) {
        var parts = [[handle, CSS.ok], [':~', CSS.info], ['$ ', CSS.txt]];
        for (var i = 0; i < parts.length; i++) {
          ctx.fillStyle = parts[i][1]; ctx.fillText(parts[i][0], x, y); x += parts[i][0].length * cw;
        }
        return x;
      }
      function draw() {
        ctx.fillStyle = CSS.bg; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = CSS.bar; ctx.fillRect(0, 0, W, TITLE);
        var dots = ['#ff5f56', '#ffbd2e', '#27c93f'];
        for (var d = 0; d < 3; d++) { ctx.fillStyle = dots[d]; ctx.beginPath(); ctx.arc(22 + d * 20, TITLE / 2, 6, 0, TAU); ctx.fill(); }
        ctx.font = '500 15px ' + MONO;
        ctx.fillStyle = CSS.dim; ctx.textBaseline = 'middle';
        ctx.fillText(handle + '@portfolio: ~  [ simulation \u00b7 lab only ]', 90, TITLE / 2 + 1);
        ctx.textBaseline = 'alphabetic';
        ctx.font = FONT;
        var showPrompt = phase === 'typing' || phase === 'wait' || phase === 'enter';
        var vis = lines.slice(Math.max(0, lines.length - (rows - (showPrompt ? 1 : 0))));
        var y = TITLE + PADT + LH * 0.78, i, ln, x;
        for (i = 0; i < vis.length; i++) {
          ln = vis[i];
          if (ln.p) { x = promptPrefix(PADX, y); ctx.fillStyle = CSS.txt; ctx.fillText(ln.t, x, y); }
          else { ctx.fillStyle = CSS[ln.c] || CSS.txt; ctx.fillText(ln.t, PADX, y); }
          y += LH;
        }
        if (showPrompt) {
          x = promptPrefix(PADX, y);
          ctx.fillStyle = CSS.txt; ctx.fillText(typed, x, y);
          if (blink < 520 || phase === 'typing') {
            ctx.fillStyle = CSS.ok; ctx.fillRect(x + typed.length * cw + 2, y - 20, cw * 0.62, 24);
          }
        }
        ctx.drawImage(crtBig, 0, 0);
        term.tex.needsUpdate = true;
        dirty = false;
      }
      function fastForward(sceneCount) { // static screenshot for people who prefer reduced motion
        var guard = 0;
        for (var s = 0; s < sceneCount; s++) {
          nextScene(); guard = 0;
          while (phase !== 'wait' && guard++ < 500) {
            if (phase === 'prog') { prog.t = prog.ms; update(1); } else { timer = 0; advance(); }
          }
        }
        phase = 'wait'; timer = 1e9; draw();
      }
      return { update: update, draw: draw, skip: skip, fastForward: fastForward, hooks: hooks, isDirty: function () { return dirty; } };
    })();
    Term.hooks.key = function (ch) { keys.press(ch); };

    // ---------------------------------------------------------------- left screen: network radar with the lab hosts
    var blips = [];
    (function () {
      var hosts = engs.length ? engs : [{ name: 'lab-vm', target: '10.0.2.4', rooted: true }];
      hosts.slice(0, 4).forEach(function (e, i) {
        var tg = e.target || ('10.0.2.' + (4 + i));
        blips.push({ a: 0.7 + i * 1.55, r: 0.42 + (i % 2) * 0.25, size: 5.5, host: true, hit: -9, label: '.' + tg.split('.').pop() + ' ' + (e.name || '').split(':')[0].toLowerCase().slice(0, 10) });
      });
      for (var k = 0; k < 7; k++) { blips.push({ a: rand(0, TAU), r: rand(0.25, 0.92), size: 3, host: false, hit: -9, label: '' }); }
    })();
    var radarHosts = engs.slice(0, 4);
    function drawRadar(t) {
      var ctx = radar.ctx, w = radar.w, h = radar.h;
      ctx.fillStyle = CSS.bg; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = CSS.bar; ctx.fillRect(0, 0, w, 28);
      ctx.font = '600 13px ' + MONO; ctx.textBaseline = 'middle';
      ctx.fillStyle = CSS.info; ctx.fillText('NET MAP // 10.0.2.0/24', 12, 15);
      ctx.fillStyle = CSS.dim; ctx.textAlign = 'right'; ctx.fillText('SIM', w - 12, 15); ctx.textAlign = 'left';
      var cx = 148, cy = 176, R = 124, i;
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(' + PAL.a + ',.28)';
      for (i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(cx, cy, R * i / 3, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
      var a = (t * 1.5) % TAU;
      for (i = 0; i < 30; i++) {
        ctx.fillStyle = 'rgba(' + PAL.a + ',' + (0.22 * (1 - i / 30)).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a - (i + 1) * 0.045, a - i * 0.045); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(' + PAL.a + ',.9)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
      ctx.font = '600 11px ' + MONO;
      blips.forEach(function (b) {
        if ((((a - b.a) % TAU) + TAU) % TAU < 0.16) { b.hit = t; }
        var k = Math.max(0, 1 - (t - b.hit) / 2.8);
        if (k <= 0) { return; }
        var bx = cx + Math.cos(b.a) * b.r * R, by = cy + Math.sin(b.a) * b.r * R;
        ctx.fillStyle = b.host ? 'rgba(255,176,0,' + k.toFixed(2) + ')' : 'rgba(' + PAL.c + ',' + (k * 0.8).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(bx, by, b.size * (1 + (1 - k) * 0.8), 0, TAU); ctx.fill();
        if (b.label) { ctx.fillStyle = 'rgba(255,176,0,' + k.toFixed(2) + ')'; ctx.fillText(b.label, bx + 9, by + 1); }
      });
      // host list
      var x = 300, y = 56;
      ctx.font = '600 12px ' + MONO; ctx.fillStyle = CSS.dim; ctx.fillText('HOSTS', x, y); y += 24;
      ctx.font = '600 14px ' + MONO;
      radarHosts.forEach(function (e) {
        ctx.fillStyle = CSS.warn; ctx.fillText(e.target || '10.0.2.x', x, y);
        ctx.font = '500 12px ' + MONO; ctx.fillStyle = CSS.dim; ctx.fillText((e.name || '').slice(0, 20), x, y + 16);
        if (e.rooted) { ctx.fillStyle = CSS.ok; ctx.fillText('ROOTED', x + 118, y); }
        ctx.font = '600 14px ' + MONO; y += 44;
      });
      ctx.fillStyle = CSS.info; ctx.fillText('10.0.2.15', x, y); ctx.font = '500 12px ' + MONO; ctx.fillStyle = CSS.dim; ctx.fillText('kali (attacker)', x, y + 16);
      ctx.drawImage(crtSmall, 0, 0);
      radar.tex.needsUpdate = true;
    }

    // ---------------------------------------------------------------- right screen: traffic, hex stream, findings by severity
    var spark = [], hexRows = [], hexAddr = 0x1a40, hexAcc = 0, sparkAcc = 0, v = 0.4, i0;
    for (i0 = 0; i0 < 64; i0++) { v = clamp(v + rand(-0.09, 0.09), 0.08, 0.95); spark.push(v); }
    function hexRow() {
      var b = '', s = '', j, n;
      for (j = 0; j < 8; j++) { n = (Math.random() * 256) | 0; b += (n < 16 ? '0' : '') + n.toString(16) + ' '; s += (n > 32 && n < 127) ? String.fromCharCode(n) : '.'; }
      hexAddr += 8;
      return '0x' + ('0000' + (hexAddr & 0xffff).toString(16)).slice(-4) + '  ' + b + ' ' + s;
    }
    for (i0 = 0; i0 < 6; i0++) { hexRows.push(hexRow()); }
    var sevRows = [['CRIT', 'critical', CSS.err], ['HIGH', 'high', CSS.warn], ['MED', 'medium', CSS.info], ['LOW', 'low', CSS.ok]];
    var sevMax = Math.max(1, sevCount.critical, sevCount.high, sevCount.medium, sevCount.low);
    var sevTotal = sevCount.critical + sevCount.high + sevCount.medium + sevCount.low;
    function drawTraffic(t, dt) {
      var ctx = traffic.ctx, w = traffic.w, h = traffic.h, i;
      sparkAcc += dt; hexAcc += dt;
      while (sparkAcc > 0.09) { sparkAcc -= 0.09; v = clamp(v + rand(-0.11, 0.11) + (Math.random() < 0.05 ? 0.35 : 0), 0.08, 0.95); spark.push(v); spark.shift(); }
      while (hexAcc > 0.16) { hexAcc -= 0.16; hexRows.push(hexRow()); hexRows.shift(); }
      ctx.fillStyle = CSS.bg; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = CSS.bar; ctx.fillRect(0, 0, w, 28);
      ctx.font = '600 13px ' + MONO; ctx.textBaseline = 'middle';
      ctx.fillStyle = CSS.info; ctx.fillText('TRAFFIC // eth0', 12, 15);
      ctx.fillStyle = CSS.dim; ctx.textAlign = 'right'; ctx.fillText(((spark[spark.length - 1] * 940) | 0) + ' pkt/s', w - 12, 15); ctx.textAlign = 'left';
      // sparkline
      var sx = 12, sy = 40, sw = w - 24, sh = 70;
      var gr = ctx.createLinearGradient(0, sy, 0, sy + sh);
      gr.addColorStop(0, 'rgba(' + PAL.c + ',.38)'); gr.addColorStop(1, 'rgba(' + PAL.c + ',0)');
      ctx.beginPath(); ctx.moveTo(sx, sy + sh);
      for (i = 0; i < spark.length; i++) { ctx.lineTo(sx + sw * i / (spark.length - 1), sy + sh - spark[i] * sh); }
      ctx.lineTo(sx + sw, sy + sh); ctx.closePath(); ctx.fillStyle = gr; ctx.fill();
      ctx.beginPath();
      for (i = 0; i < spark.length; i++) { var px = sx + sw * i / (spark.length - 1), py = sy + sh - spark[i] * sh; if (i) { ctx.lineTo(px, py); } else { ctx.moveTo(px, py); } }
      ctx.strokeStyle = CSS.info; ctx.lineWidth = 1.6; ctx.stroke();
      // hex stream
      ctx.font = '500 12px ' + MONO; ctx.textBaseline = 'alphabetic';
      for (i = 0; i < hexRows.length; i++) { ctx.fillStyle = i === hexRows.length - 1 ? CSS.ok : 'rgba(' + PAL.a + ',' + (0.25 + i * 0.1).toFixed(2) + ')'; ctx.fillText(hexRows[i], 12, 138 + i * 15); }
      // findings by severity (real counts from includes/report.json)
      if (sevTotal) {
        ctx.font = '600 11px ' + MONO; ctx.fillStyle = CSS.dim; ctx.fillText('FINDINGS BY SEVERITY', 12, 244);
        for (i = 0; i < 4; i++) {
          var row = sevRows[i], cnt = sevCount[row[1]], by = 252 + i * 15;
          ctx.fillStyle = CSS.dim; ctx.font = '600 11px ' + MONO; ctx.fillText(row[0], 12, by + 10);
          ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(54, by + 2, 380, 9);
          ctx.fillStyle = row[2]; ctx.fillRect(54, by + 2, 380 * (cnt / sevMax) * (0.94 + 0.06 * Math.sin(t * 2 + i)), 9);
          ctx.fillStyle = CSS.txt; ctx.fillText(String(cnt), 446, by + 10);
        }
      }
      ctx.drawImage(crtSmall, 0, 0);
      traffic.tex.needsUpdate = true;
    }

    // ---------------------------------------------------------------- 3D objects
    function glowTexture() {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    }
    var glowTex = glowTexture();
    function glowPlane(w, d, x, z, color) {
      var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: glowTex, color: color, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z);
      return m;
    }
    function lineMat(color, op) { return new T.LineBasicMaterial({ color: color, transparent: true, opacity: op }); }

    // desk: a floating slab with glowing edges
    var deskGeo = new T.BoxGeometry(11.6, 0.22, 5.4);
    var desk = new T.Group();
    desk.add(new T.Mesh(deskGeo, new T.MeshBasicMaterial({ color: 0x03100a })));
    desk.add(new T.LineSegments(new T.EdgesGeometry(deskGeo), lineMat(COL.accent, 0.55)));
    desk.position.set(0, -0.11, 0.7);
    scene.add(desk);

    // floor grid that slides towards the camera
    var grid = new T.GridHelper(70, 70, COL.accent, COL.border);
    grid.material.transparent = true; grid.material.opacity = 0.4;
    grid.position.y = -1.15;
    scene.add(grid);

    var glowC = glowPlane(7, 4.2, 0, 0.6, COL.accent), glowK = glowPlane(6.2, 3.2, 0, 2.1, COL.accent);
    scene.add(glowC); scene.add(glowK);

    function monitor(w, h, scr, x, z, rotY, standH) {
      var g = new T.Group();
      var bez = new T.BoxGeometry(w + 0.28, h + 0.28, 0.16);
      g.add(new T.Mesh(bez, new T.MeshBasicMaterial({ color: COL.panel })));
      g.add(new T.LineSegments(new T.EdgesGeometry(bez), lineMat(COL.accent, 0.5)));
      var mat = new T.MeshBasicMaterial({ map: scr.tex, toneMapped: false, fog: false });
      var screen = new T.Mesh(new T.PlaneGeometry(w, h), mat);
      screen.position.z = 0.085;
      g.add(screen);
      var y = 0.08 + standH + h / 2 + 0.14;
      g.position.set(x, y, z); g.rotation.y = rotY;
      scene.add(g);
      var neck = new T.Mesh(new T.BoxGeometry(0.3, standH + 0.1, 0.14), new T.MeshBasicMaterial({ color: COL.panel }));
      neck.position.set(x, (standH + 0.1) / 2 + 0.04, z - 0.14); scene.add(neck);
      var foot = new T.Mesh(new T.BoxGeometry(1.5, 0.06, 0.9), new T.MeshBasicMaterial({ color: COL.panel }));
      foot.position.set(x, 0.03, z - 0.1); foot.rotation.y = rotY; scene.add(foot);
      var fe = new T.LineSegments(new T.EdgesGeometry(foot.geometry), lineMat(COL.accent, 0.4));
      fe.position.copy(foot.position); fe.rotation.y = rotY; scene.add(fe);
      return { group: g, screen: screen, mat: mat };
    }
    var mC = monitor(4.6, 2.875, term, 0, -0.5, 0, 0.7);
    var mL = monitor(2.8, 1.75, radar, -3.6, 0.35, 0.5, 0.55);
    var mR = monitor(2.8, 1.75, traffic, 3.6, 0.35, -0.5, 0.55);

    keys.group.position.set(0, 0.05, 2.35);
    scene.add(keys.group);

    // ---------------------------------------------------------------- desk objects (properly lit): padlock, coffee mug, USB stick
    scene.add(new T.HemisphereLight(0x3ddc97, 0x020806, 0.95));
    var sunA = new T.DirectionalLight(COL.cyan, 1.8); sunA.position.set(4, 7, 7); scene.add(sunA);
    var sunB = new T.DirectionalLight(COL.accent, 1.0); sunB.position.set(-5, 3, -3); scene.add(sunB);
    function stdMat(color, metal, rough) { return new T.MeshStandardMaterial({ color: color, metalness: metal, roughness: rough }); }

    // padlock: the LED is red and the shackle closed until the terminal cracks something, then it pops open
    var lock = (function () {
      var g = new T.Group(); g.position.set(-4.35, 0.42, 2.4); g.rotation.y = 0.55;
      var bodyGeo = new T.BoxGeometry(0.95, 0.78, 0.46);
      g.add(new T.Mesh(bodyGeo, stdMat(0x1f7a54, 0.8, 0.3)));
      g.add(new T.LineSegments(new T.EdgesGeometry(bodyGeo), lineMat(COL.accent, 0.7)));
      var dark = new T.MeshBasicMaterial({ color: 0x010503 });
      var hole = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.02, 16), dark); hole.rotation.x = Math.PI / 2; hole.position.set(0, 0.06, 0.235); g.add(hole);
      var slot = new T.Mesh(new T.BoxGeometry(0.05, 0.18, 0.02), dark); slot.position.set(0, -0.06, 0.235); g.add(slot);
      var led = new T.Mesh(new T.SphereGeometry(0.05, 10, 8), new T.MeshBasicMaterial({ color: COL.danger })); led.position.set(0.3, 0.25, 0.235); g.add(led);
      var sh = new T.Group(); sh.position.set(-0.28, 0.39, 0); g.add(sh);   // pivots around the left leg
      var steel = stdMat(0xc3cfcb, 0.95, 0.22);
      var arcM = new T.Mesh(new T.TorusGeometry(0.28, 0.07, 10, 28, Math.PI), steel); arcM.position.x = 0.28;
      var legL = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.34, 10), steel); legL.position.y = -0.17;
      var legR = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.34, 10), steel); legR.position.set(0.56, -0.17, 0);
      sh.add(arcM); sh.add(legL); sh.add(legR);
      scene.add(g);
      return { group: g, sh: sh, led: led, open: 0, timer: 0 };
    })();

    // coffee mug with steam
    var mug = (function () {
      var g = new T.Group(); g.position.set(4.35, 0.3, 2.3);
      g.add(new T.Mesh(new T.CylinderGeometry(0.34, 0.3, 0.6, 28), stdMat(0x10302a, 0.4, 0.45)));
      var band = new T.Mesh(new T.TorusGeometry(0.322, 0.012, 6, 36), new T.MeshBasicMaterial({ color: COL.accent })); band.rotation.x = Math.PI / 2; band.position.y = 0.08; g.add(band);
      var coffee = new T.Mesh(new T.CircleGeometry(0.31, 24), new T.MeshBasicMaterial({ color: 0x2b1608 })); coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.29; g.add(coffee);
      var handle = new T.Mesh(new T.TorusGeometry(0.17, 0.045, 8, 18, Math.PI), stdMat(0x10302a, 0.4, 0.45)); handle.rotation.z = -Math.PI / 2; handle.position.x = 0.36; g.add(handle);
      var steam = [];
      for (var i = 0; i < 12; i++) {
        var sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: 0xcfffe9, transparent: true, depthWrite: false, opacity: 0 }));
        g.add(sp); steam.push({ s: sp, age: i / 12, ph: Math.random() * 6 });
      }
      scene.add(g);
      return { group: g, steam: steam };
    })();

    // USB stick with a blinking LED
    var usb = (function () {
      var g = new T.Group(); g.position.set(-3.3, 0.09, 3.05); g.rotation.y = 0.4;
      g.add(new T.Mesh(new T.BoxGeometry(0.7, 0.16, 0.26), stdMat(0xb07a00, 0.7, 0.35)));
      var plug = new T.Mesh(new T.BoxGeometry(0.3, 0.07, 0.2), stdMat(0xc3cfcb, 0.95, 0.22)); plug.position.x = 0.48; g.add(plug);
      var led = new T.Mesh(new T.SphereGeometry(0.035, 8, 8), new T.MeshBasicMaterial({ color: COL.amber })); led.position.set(-0.2, 0.09, 0); g.add(led);
      scene.add(g);
      return { group: g, led: led };
    })();

    // floating 3D "tech chips": thick plates labelled with the tools from your toolkit section
    var chipNames = [];
    Array.prototype.forEach.call(document.querySelectorAll('.tool-tile .tool-info h4'), function (h) {
      var n = (h.textContent || '').trim();
      if (n && chipNames.indexOf(n) < 0) { chipNames.push(n); }
    });
    ['Burp Suite', 'Nmap', 'Kali Linux', 'Metasploit', 'Wireshark', 'Hydra', 'PHP', 'MySQL'].forEach(function (n) { if (chipNames.length < 8 && chipNames.indexOf(n) < 0) { chipNames.push(n); } });
    var CHIP_SPOTS = [[-5.0, 5.2, -2.4], [5.0, 5.5, -2.4], [-6.0, 3.0, -3.6], [6.1, 3.4, -3.6], [-3.5, 6.9, -4.6], [3.6, 7.0, -4.6], [-6.4, 0.9, -1.8], [6.5, 1.1, -1.8]];
    var chips = [];
    chipNames.slice(0, CHIP_SPOTS.length).forEach(function (name, i) {
      var cv = document.createElement('canvas'); cv.width = 320; cv.height = 100;
      var cx = cv.getContext('2d'), tex = new T.CanvasTexture(cv);
      tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.anisotropy = maxAniso;
      function draw() {
        cx.clearRect(0, 0, 320, 100);
        cx.beginPath();
        if (cx.roundRect) { cx.roundRect(6, 6, 308, 88, 24); } else { cx.rect(6, 6, 308, 88); }
        cx.globalAlpha = 0.94; cx.fillStyle = CSS.bg; cx.fill(); cx.globalAlpha = 1;
        cx.lineWidth = 4; cx.strokeStyle = CSS.ok; cx.stroke();
        cx.fillStyle = CSS.ok; cx.beginPath(); cx.arc(42, 50, 8, 0, TAU); cx.fill();
        cx.font = '700 34px ' + MONO; cx.textBaseline = 'middle'; cx.textAlign = 'left';
        cx.fillStyle = CSS.txt; cx.fillText(name.length > 13 ? name.slice(0, 12) + '\u2026' : name, 66, 52);
        tex.needsUpdate = true;
      }
      draw();
      var g = new T.Group();
      var back = new T.Mesh(new T.PlaneGeometry(1.74, 0.56), new T.MeshBasicMaterial({ color: COL.border, fog: false }));
      back.position.z = -0.07;
      var mid = new T.Mesh(new T.PlaneGeometry(1.7, 0.54), new T.MeshBasicMaterial({ color: COL.panel, fog: false }));
      mid.position.z = -0.035;
      var face = new T.Mesh(new T.PlaneGeometry(1.7, 0.54), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false }));
      g.add(back); g.add(mid); g.add(face);
      var sp = CHIP_SPOTS[i];
      g.position.set(sp[0], sp[1], sp[2]);
      scene.add(g);
      chips.push({ g: g, bx: sp[0], by: sp[1], ph: i * 1.7, draw: draw, tex: tex });
    });
    appliers.push(function () { chips.forEach(function (c) { c.draw(); }); });

    // hologram: counter-rotating wireframe icosahedra, a data ring and orbiting packets
    var holo = new T.Group();
    var holoOuter = new T.Mesh(new T.IcosahedronGeometry(0.95, 1), new T.MeshBasicMaterial({ color: COL.accent, wireframe: true, transparent: true, opacity: 0.55 }));
    var holoInner = new T.Mesh(new T.IcosahedronGeometry(0.48, 0), new T.MeshBasicMaterial({ color: COL.cyan, wireframe: true, transparent: true, opacity: 0.85 }));
    var holoRing = new T.Mesh(new T.TorusGeometry(1.5, 0.012, 6, 96), new T.MeshBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.7 }));
    holoRing.rotation.x = Math.PI / 2.4;
    var packets = [];
    for (var pi = 0; pi < 4; pi++) {
      var pk = new T.Mesh(new T.SphereGeometry(0.07, 8, 8), new T.MeshBasicMaterial({ color: pi % 2 ? COL.amber : COL.accent }));
      packets.push({ m: pk, a: pi * TAU / 4, s: rand(0.7, 1.3) }); holoRing.add(pk);
    }
    holo.add(holoOuter); holo.add(holoInner); holo.add(holoRing);
    holo.position.set(0, 5.55, -1);
    scene.add(holo);

    // drifting wireframe shapes in the background
    var shapes = [], shapeGeos = [new T.OctahedronGeometry(0.5), new T.TetrahedronGeometry(0.6), new T.BoxGeometry(0.7, 0.7, 0.7), new T.IcosahedronGeometry(0.5, 0), new T.DodecahedronGeometry(0.5)];
    var shapeMats = [lineMat(COL.accent, 0.3), lineMat(COL.cyan, 0.3), lineMat(COL.amber, 0.26)];
    for (var si = 0; si < 7; si++) {
      var sm = new T.LineSegments(new T.EdgesGeometry(shapeGeos[si % shapeGeos.length]), shapeMats[si % 3]);
      var side = si % 2 ? 1 : -1;
      sm.position.set(side * rand(6.2, 9.5), rand(1.2, 6.5), rand(-14, -8));
      sm.scale.setScalar(rand(0.6, 1.0));
      shapes.push({ m: sm, rx: rand(-0.6, 0.6), ry: rand(-0.6, 0.6), y0: sm.position.y, ph: rand(0, TAU) });
      scene.add(sm);
    }

    // rising data motes
    var MOTES = 220, mPos = new Float32Array(MOTES * 3), mSpd = new Float32Array(MOTES);
    for (var mi = 0; mi < MOTES; mi++) { mPos[mi * 3] = rand(-8, 8); mPos[mi * 3 + 1] = rand(-1, 8); mPos[mi * 3 + 2] = rand(-6, 5); mSpd[mi] = rand(0.15, 0.55); }
    var moteGeo = new T.BufferGeometry();
    moteGeo.setAttribute('position', new T.BufferAttribute(mPos, 3));
    var motes = new T.Points(moteGeo, new T.PointsMaterial({ map: dotTexture(), color: COL.accent, size: 0.1, sizeAttenuation: true, transparent: true, opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending }));
    scene.add(motes);

    // ---------------------------------------------------------------- state, camera, loop
    var focus = 0, focusTarget = 0, glitch = 0, boost = 0, introT0 = null, introT = reduceMotion ? 99 : 0;
    var sx = 0, sy = 0, termAcc = 0, sideAcc = 0, visible = true, sized = false, lost = false;
    var lookAt = new T.Vector3(), tmpV = new T.Vector3();

    Term.hooks.fx = function (name) {
      if (name === 'hack') { glitch = 1; boost = 1; lock.timer = 4.2; }
      if (name === 'unlock') { lock.timer = 3; }
    };

    function powerOn(m, p) {
      if (p <= 0) { m.screen.visible = false; return; }
      m.screen.visible = true;
      var x, y;
      if (p < 0.35) { x = ease(p / 0.35); y = 0.012; } else { x = 1; y = 0.012 + 0.988 * easeOut((p - 0.35) / 0.65); }
      m.screen.scale.set(x, y, 1);
      m.mat.color.setScalar(p < 0.85 ? 0.55 + Math.random() * 0.45 : 1);
    }

    function updateCamera(t, dt) {
      sx = damp(sx, ptr.x, 3, dt); sy = damp(sy, ptr.y, 3, dt);
      focus = damp(focus, focusTarget, 3.6, dt);
      var f = ease(focus);
      var ix = Math.sin(t * 0.17) * 1.2 + sx * 1.7, iy = 3.55 - sy * 0.55 + Math.sin(t * 0.23) * 0.12, iz = 16.4;
      var fx = sx * 0.55, fy = 2.75 - sy * 0.2, fz = 8.1;
      var px = ix + (fx - ix) * f, py = iy + (fy - iy) * f, pz = iz + (fz - iz) * f;
      var ly = 2.9 + (2.35 - 2.9) * f, lz = -0.4 * f;
      var k = 1 - easeOut(introT / 3.4); // intro: fly in from far away
      px += k * -7; py += k * 4.5; pz += k * 16;
      if (glitch > 0.01) { px += (Math.random() - 0.5) * 0.25 * glitch; py += (Math.random() - 0.5) * 0.2 * glitch; }
      cam.position.set(px, py, pz);
      lookAt.set(sx * -0.3 * (1 - f), ly, lz);
      cam.lookAt(lookAt);
    }

    function frame(dt, t) {
      if (bootReady && introT0 === null) { introT0 = t; }
      introT = reduceMotion ? 99 : (introT0 === null ? 0 : t - introT0);
      glitch = damp(glitch, 0, 2.4, dt); boost = damp(boost, 0, 0.9, dt);

      var live = introT > 0.8;
      if (live) { Term.update(dt); }
      keys.update(dt);

      termAcc += dt; sideAcc += dt;
      if ((Term.isDirty() && termAcc > 1 / 30) || termAcc > 0.5) { Term.draw(); termAcc = 0; }
      if (sideAcc > 1 / 20) { drawRadar(t); drawTraffic(t, sideAcc); sideAcc = 0; }

      powerOn(mC, (introT - 0.9) / 1.0); powerOn(mL, (introT - 1.45) / 1.0); powerOn(mR, (introT - 2.0) / 1.0);
      if (glitch > 0.02) {
        mC.screen.position.x = (Math.random() - 0.5) * 0.12 * glitch; mL.screen.position.x = (Math.random() - 0.5) * 0.1 * glitch; mR.screen.position.x = (Math.random() - 0.5) * 0.1 * glitch;
        mC.mat.color.setScalar(0.6 + Math.random() * 0.6);
      } else { mC.screen.position.x = 0; mL.screen.position.x = 0; mR.screen.position.x = 0; }

      var pulse = 0.34 + keys.activity * 0.3 + glitch * 0.3;
      glowC.material.opacity = pulse; glowK.material.opacity = 0.18 + keys.activity * 0.45;

      holoOuter.rotation.y += dt * 0.5; holoOuter.rotation.x += dt * 0.18;
      holoInner.rotation.y -= dt * 0.9; holoInner.rotation.z += dt * 0.4;
      holoRing.rotation.z += dt * (0.35 + boost * 3);
      holo.position.y = 5.55 + Math.sin(t * 0.9) * 0.16;
      holo.scale.setScalar(1 + glitch * 0.25);
      packets.forEach(function (p) { p.a += dt * p.s * (1 + boost * 4); p.m.position.set(Math.cos(p.a) * 1.5, Math.sin(p.a) * 1.5, 0); });

      shapes.forEach(function (s) { s.m.rotation.x += dt * s.rx; s.m.rotation.y += dt * s.ry; s.m.position.y = s.y0 + Math.sin(t * 0.6 + s.ph) * 0.3; });

      var up = 1 + boost * 5;
      for (var i = 0; i < MOTES; i++) {
        mPos[i * 3 + 1] += mSpd[i] * dt * up;
        if (mPos[i * 3 + 1] > 8) { mPos[i * 3 + 1] = -1; mPos[i * 3] = rand(-8, 8); mPos[i * 3 + 2] = rand(-6, 5); }
      }
      moteGeo.attributes.position.needsUpdate = true;
      grid.position.z = (t * (0.7 + boost * 4)) % 1;

      // desk objects pop in after the monitors, then idle
      var pop = ease((introT - 2.0) / 0.8);
      lock.group.scale.setScalar(Math.max(0.001, pop)); mug.group.scale.setScalar(Math.max(0.001, pop)); usb.group.scale.setScalar(Math.max(0.001, pop));
      lock.timer = Math.max(0, lock.timer - dt);
      var wantOpen = lock.timer > 0 ? 1 : 0;
      lock.open = damp(lock.open, wantOpen, 5, dt);
      lock.sh.position.y = 0.39 + lock.open * 0.2;
      lock.sh.rotation.y = lock.open * 2.3;
      lock.led.material.color.setHex(wantOpen ? COL.accent : COL.danger);
      lock.led.scale.setScalar(wantOpen ? 1.2 : 0.85 + 0.25 * Math.sin(t * 4));
      mug.steam.forEach(function (p) {
        p.age = (p.age + dt / 2.4) % 1;
        p.s.position.set(Math.sin(p.age * 7 + p.ph) * 0.12 * p.age, 0.34 + p.age * 1.3, Math.cos(p.age * 5 + p.ph) * 0.06 * p.age);
        p.s.scale.setScalar(0.18 + p.age * 0.55);
        p.s.material.opacity = Math.sin(p.age * Math.PI) * 0.3;
      });
      usb.led.material.color.setHex(Math.sin(t * 6) > 0.2 ? COL.amber : 0x4a3300);
      chips.forEach(function (c, i) {
        var show = ease((introT - 2.4 - i * 0.12) / 0.6);
        c.g.scale.setScalar(Math.max(0.001, show));
        c.g.position.set(c.bx + Math.sin(t * 0.4 + c.ph) * 0.12, c.by + Math.sin(t * 0.7 + c.ph) * 0.18, c.g.position.z);
        c.g.rotation.set(Math.sin(t * 0.5 + c.ph) * 0.06, (c.bx < 0 ? 0.38 : -0.38) + Math.sin(t * 0.45 + c.ph) * 0.14, Math.sin(t * 0.6 + c.ph) * 0.04);
      });

      updateCamera(t, dt);
      renderer.render(scene, cam);
    }

    function canRun() { return sized && visible && !document.hidden && !reduceMotion && !lost; }
    var loop = makeLoop(frame, canRun);

    function renderStatic() { // reduced motion: draw one finished frame, no animation
      powerOn(mC, 1); powerOn(mL, 1); powerOn(mR, 1);
      Term.fastForward(4);
      drawRadar(2); drawTraffic(2, 0);
      updateCamera(2, 0.016);
      renderer.render(scene, cam);
    }

    function measure() {
      var r = wrap.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) { sized = false; return; }
      sized = true;
      renderer.setSize(Math.round(r.width), Math.round(r.height), false);
      cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
      if (reduceMotion) { renderStatic(); } else { loop.start(); }
    }
    if ('ResizeObserver' in window) { new ResizeObserver(measure).observe(wrap); }
    else { window.addEventListener('resize', measure); document.addEventListener('viewchange', function () { setTimeout(measure, 30); }); }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { loop.start(); } }).observe(wrap);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { loop.start(); } });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; root.classList.remove('gl3d'); });
    canvas.addEventListener('webglcontextrestored', function () { lost = false; root.classList.add('gl3d'); loop.start(); });

    // pointer: hover = zoom into the screen so the commands are readable, click = run the next command
    var hint = $('hud-hint');
    if (hint) { hint.textContent = hoverCapable ? 'hover: zoom  //  click: next command' : 'tap: zoom the screen'; }
    wrap.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !reduceMotion) { focusTarget = 1; } });
    wrap.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { focusTarget = 0; } });
    wrap.addEventListener('pointerdown', function (e) {
      if (reduceMotion) { return; }
      if (e.pointerType === 'mouse') { Term.skip(); glitch = 0.7; boost = Math.max(boost, 0.5); }
      else { focusTarget = focusTarget ? 0 : 1; }
    });
    measure();
  })();

  // =====================================================================================================================
  // 2. PAGE BACKGROUND: hexagonal data tunnel
  // =====================================================================================================================
  (function tunnel() {
    var canvas = $('bg3d');
    if (!canvas) { return; }
    var small = window.innerWidth < 700;
    var renderer = makeRenderer(canvas, false);
    if (!renderer) { return; }
    renderer.setPixelRatio(1);

    var scene = new T.Scene();
    scene.fog = new T.Fog(0x020806, 8, 64);
    appliers.push(function () { window.Theme.retint(scene); });
    var cam = new T.PerspectiveCamera(62, 1.7, 0.1, 100);
    var world = new T.Group();
    scene.add(world);

    var R = 6.4, SIDES = 6, GAP = 3.2, RINGS = 22, LEN2 = 64, i, j;
    var pts = [];
    for (i = 0; i < SIDES; i++) { pts.push(new T.Vector3(Math.cos(i / SIDES * TAU) * R, Math.sin(i / SIDES * TAU) * R, 0)); }
    var ringGeo = new T.BufferGeometry().setFromPoints(pts);
    var ringMat = new T.LineBasicMaterial({ color: COL.accent, transparent: true, opacity: 0.25 });
    var tunnelG = new T.Group();
    for (i = 0; i < RINGS; i++) { var ring = new T.LineLoop(ringGeo, ringMat); ring.position.z = -i * GAP; tunnelG.add(ring); }
    var rail = [];
    for (i = 0; i < SIDES; i++) { rail.push(pts[i].x, pts[i].y, 0, pts[i].x, pts[i].y, -RINGS * GAP); }
    var railGeo = new T.BufferGeometry();
    railGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(rail), 3));
    tunnelG.add(new T.LineSegments(railGeo, new T.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.2 })));
    world.add(tunnelG);

    var geos = [new T.OctahedronGeometry(0.7), new T.TetrahedronGeometry(0.8), new T.BoxGeometry(0.9, 0.9, 0.9), new T.IcosahedronGeometry(0.7, 0), new T.DodecahedronGeometry(0.7)];
    var mats = [new T.LineBasicMaterial({ color: COL.accent, transparent: true, opacity: 0.32 }), new T.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.3 }), new T.LineBasicMaterial({ color: COL.amber, transparent: true, opacity: 0.26 })];
    var shapes = [], SH = small ? 8 : 16;
    for (i = 0; i < SH; i++) {
      var m = new T.LineSegments(new T.EdgesGeometry(geos[i % geos.length]), mats[i % 3]);
      var ang = rand(0, TAU), rad = rand(2.6, R - 1);
      m.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, 0);
      m.scale.setScalar(rand(0.8, 1.8));
      shapes.push({ m: m, z0: (i / SH) * LEN2 + rand(0, 2), rx: rand(-0.5, 0.5), ry: rand(-0.5, 0.5) });
      world.add(m);
    }
    var PK = small ? 24 : 56, pPos = new Float32Array(PK * 3), pData = [];
    for (i = 0; i < PK; i++) { var cr = i % SIDES; pData.push({ x: pts[cr].x * rand(0.97, 1), y: pts[cr].y * rand(0.97, 1), z0: rand(0, LEN2) }); }
    var pGeo = new T.BufferGeometry();
    pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
    world.add(new T.Points(pGeo, new T.PointsMaterial({ map: dotTexture(), color: COL.accent, size: 0.34, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false, blending: T.AdditiveBlending })));

    function wrapZ(z0, dist) { return -((((z0 - dist) % LEN2) + LEN2) % LEN2); }

    var dist = 0, warp = 0, scrollV = 0, lastY = window.pageYOffset || 0, sx = 0, sy = 0, acc = 0, visible = true, sized = true, lost = false, fov = 62, roll = 0;

    function frame(dt, t) {
      acc += dt;
      if (acc < 1 / 40) { return; }
      dt = acc; acc = 0;
      warp = damp(warp, 0, 2.1, dt);
      scrollV = damp(scrollV, 0, 3, dt);
      var speed = 1.7 + warp * 36 + Math.min(scrollV, 12);
      dist += speed * dt;
      tunnelG.position.z = dist % GAP;
      shapes.forEach(function (s) { s.m.position.z = wrapZ(s.z0, dist); s.m.rotation.x += dt * s.rx; s.m.rotation.y += dt * s.ry; });
      for (var k = 0; k < PK; k++) { pPos[k * 3] = pData[k].x; pPos[k * 3 + 1] = pData[k].y; pPos[k * 3 + 2] = wrapZ(pData[k].z0, dist * 3.2); }
      pGeo.attributes.position.needsUpdate = true;
      sx = damp(sx, ptr.x, 2.2, dt); sy = damp(sy, ptr.y, 2.2, dt);
      roll += dt * 0.035;
      world.rotation.z = roll + (window.pageYOffset || 0) * 0.00035;
      cam.rotation.y = -sx * 0.1; cam.rotation.x = -sy * 0.06;
      var nf = 62 + warp * 16;
      if (Math.abs(nf - fov) > 0.05) { fov = nf; cam.fov = fov; cam.updateProjectionMatrix(); }
      renderer.render(scene, cam);
    }

    function canRun() { return sized && visible && !document.hidden && !reduceMotion && !lost; }
    var loop = makeLoop(frame, canRun);

    function measure() {
      var w = window.innerWidth, h = window.innerHeight;
      if (w < 10 || h < 10) { sized = false; return; }
      sized = true;
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      if (reduceMotion) { dist = 6; frame(0.05, 0); frame(0.05, 0); } else { loop.start(); }
    }
    window.addEventListener('resize', function () { clearTimeout(measure.t); measure.t = setTimeout(measure, 150); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { loop.start(); } });
    document.addEventListener('viewchange', function () { if (!reduceMotion) { warp = 1; loop.start(); } }); // page change = hyperspace jump
    window.addEventListener('scroll', function () {
      var y = window.pageYOffset || 0;
      scrollV += Math.abs(y - lastY) * 0.03; lastY = y;
      if (!reduceMotion) { loop.start(); }
    }, { passive: true });
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', function () { lost = false; loop.start(); });
    root.classList.add('bg3d-on');
    measure();
  })();

  // theme: re-tint both scenes when the palette changes (and once now if a saved theme is active)
  function applyTheme() { refreshPalette(); appliers.forEach(function (f) { f(); }); }
  document.addEventListener('themechange', applyTheme);
  if (window.Theme && window.Theme.index) { applyTheme(); }
})();
