// Jigsaw page transition: only for pages the VISITOR opens by clicking a link (Byte's tour keeps the old effect).
//
// Every content block on screen (skill cards, project cards, text panels, headings, forms) is cut into a grid of
// SMALL jigsaw pieces (neighbours share the same knob, so they interlock like a real puzzle). On a click the pieces
// pop loose, scramble in every direction and fall away in 3D; the new page's pieces then fly in from the scramble
// and snap into place one by one, and the puzzle seams fade into the real page.
// Each piece is a clipped copy of its own block only (not the whole page), so building them is quick.
// Sounds are synthesised with the Web Audio API (cardboard rustle, taps and scrapes), no audio files.
// Skipped for "reduce motion" and when the browser cannot clip with path().
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var canClip = !!(window.CSS && CSS.supports && CSS.supports('clip-path', 'path("M0 0L1 1Z")'));
  if (reduce || !canClip || !Element.prototype.animate || !window.Promise) { return; }

  var root = document.documentElement;
  var busy = false, claimed = false, queued = null, volScale = 1, pendingView = null;
  window.PuzzleNav = { active: function () { return claimed; } }; // js/assemble.js stays quiet while this is true

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function tf(dx, dy, dz, rx, ry, rz, sc) {
    return 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,' + dz.toFixed(1) + 'px) rotateX(' + rx.toFixed(1) +
      'deg) rotateY(' + ry.toFixed(1) + 'deg) rotateZ(' + rz.toFixed(1) + 'deg) scale(' + sc.toFixed(3) + ')';
  }

  // =============================================================== sound (Web Audio, synthesised)
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null, bus = null, noise = null, curDst = null;
  function audioInit() {
    if (!AC) { return; }
    try {
      if (!ctx) {
        ctx = new AC();
        var comp = ctx.createDynamicsCompressor();       // many pieces at once must not clip
        comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.12;
        bus = ctx.createGain(); bus.gain.value = 0.85;
        bus.connect(comp); comp.connect(ctx.destination);
        var rl = Math.floor(ctx.sampleRate * 0.38), ib = ctx.createBuffer(2, rl, ctx.sampleRate), ch, i;   // a small room, so it does not sound dry
        for (ch = 0; ch < 2; ch++) { var id = ib.getChannelData(ch); for (i = 0; i < rl; i++) { id[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rl, 3.2); } }
        var conv = ctx.createConvolver(), wet = ctx.createGain();
        conv.buffer = ib; wet.gain.value = 0.2; bus.connect(conv); conv.connect(wet); wet.connect(comp);
        var len = Math.floor(ctx.sampleRate * 1.5), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0), last = 0;
        for (i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.35 * w) / 1.35; d[i] = (w * 0.55 + last * 2.2) * 0.8; } // a little warmer than white noise (paper / card)
        noise = buf;
      }
      if (ctx.state === 'suspended') { ctx.resume(); }
    } catch (e) { ctx = null; }
  }
  function dst(pan) {                                  // each piece sounds where it is on the screen (left / right)
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = clamp(pan || 0, -0.8, 0.8); p.connect(bus); return p; }
    return bus;
  }
  // a burst of filtered noise: type/frequency (optionally sweeping to f2), attack and decay in seconds
  function hit(t, type, f1, f2, q, attack, decay, gain) {
    var src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f1, t);
    if (f2) { flt.frequency.exponentialRampToValueAtTime(f2, t + attack + decay); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(flt); flt.connect(g); g.connect(curDst || bus);
    src.start(t, Math.random() * 1.0, attack + decay + 0.05);
  }
  function tone(t, f1, f2, dur, gain) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(curDst || bus); o.start(t); o.stop(t + dur + 0.02);
  }
  // a piece pressed into its slot: the tabs slip in (tiny tick), card taps on card, a soft thud on the table
  function sndSnap(after, pan) {
    if (!ctx) { return; }
    curDst = dst(pan);
    var t = ctx.currentTime + Math.max(0.012, after), p = rand(0.88, 1.16), g = rand(0.7, 1) * volScale;
    hit(t - 0.01, 'highpass', 4200, 0, 0.7, 0.001, 0.01, 0.14 * g);
    hit(t, 'bandpass', 2300 * p, 1300 * p, 1.2, 0.001, 0.045, 0.5 * g);
    hit(t, 'lowpass', 950 * p, 380 * p, 0.7, 0.002, 0.11, 0.55 * g);
    tone(t, 175 * p, 72 * p, 0.085, 0.42 * g);
    tone(t + 0.004, 520 * p, 260 * p, 0.03, 0.07 * g);
    hit(t + 0.012, 'bandpass', 1700 * p, 900 * p, 0.9, 0.004, 0.05, 0.12 * g);
  }
  // a piece coming off the board: a short scrape of cardboard, a light "tk" as the tabs let go, a breath of air
  function sndLift(after, pan) {
    if (!ctx) { return; }
    curDst = dst(pan);
    var t = ctx.currentTime + Math.max(0.01, after), p = rand(0.85, 1.2), g = rand(0.7, 1) * volScale;
    hit(t, 'bandpass', 800 * p, 2400 * p, 0.8, 0.03, 0.15, 0.3 * g);
    hit(t, 'bandpass', 3200 * p, 2100 * p, 2.2, 0.001, 0.02, 0.22 * g);
    tone(t, 320 * p, 150 * p, 0.06, 0.09 * g);
    hit(t + 0.05, 'highpass', 2500, 0, 0.6, 0.04, 0.12, 0.06 * g);
  }
  // the box being shaken: a quick run of cardboard rustles when the page breaks apart
  function sndShuffle(after) {
    if (!ctx) { return; }
    for (var k = 0; k < 7; k++) {
      curDst = dst(rand(-0.6, 0.6));
      var t = ctx.currentTime + Math.max(0.005, after) + k * 0.045 + rand(0, 0.02);
      hit(t, 'bandpass', rand(900, 1800), rand(1800, 3000), 0.8, 0.02, 0.08, 0.1);
    }
  }
  // the completed puzzle settling on the table
  function sndDone(after) {
    if (!ctx) { return; }
    curDst = dst(0);
    var t = ctx.currentTime + Math.max(0, after);
    hit(t, 'lowpass', 700, 300, 0.7, 0.004, 0.2, 0.3);
    tone(t, 120, 60, 0.16, 0.3);
  }

  // =============================================================== which blocks become puzzles
  var SEL = [
    '[data-slab]', '.section h2', '.section .prose', '.contact-form', '.contact-info', '.social-link',
    '.win.shell', '.doc-stat', '.doc-file', '.tool-group', '.eng-head', '.finding', '.phase-row', '.hero-term'
  ].join(',');

  // the block's real place on the page, ignoring any transform it is still easing out of (the cards enter with a
  // translateY + rotateX, and measuring that would put the pieces in the wrong spot)
  function layoutRect(el) {
    try {
      if (el.offsetWidth === undefined || el.offsetParent === null) { return el.getBoundingClientRect(); }
      var x = 0, y = 0, n = el;
      while (n && n !== document.body && n !== document.documentElement) {
        x += n.offsetLeft; y += n.offsetTop;
        var op = n.offsetParent;
        if (op && op !== document.body && op !== document.documentElement) { x += op.clientLeft; y += op.clientTop; }
        n = op;
      }
      x -= window.pageXOffset; y -= window.pageYOffset;
      return { left: x, top: y, width: el.offsetWidth, height: el.offsetHeight, right: x + el.offsetWidth, bottom: y + el.offsetHeight };
    } catch (e) { return el.getBoundingClientRect(); }
  }
  // jump every .reveal block of the page to its final resting state at once (no easing), so what is measured is what will be seen
  function settleReveals(view) {
    var items = view.querySelectorAll('.reveal');
    Array.prototype.forEach.call(items, function (n) { n.style.transition = 'none'; n.classList.add('is-in'); });
    void view.offsetHeight;
    Array.prototype.forEach.call(items, function (n) { n.style.transition = ''; });
  }

  function small() { return window.innerWidth < 700; }
  function currentView() { return document.querySelector('[data-view].is-active'); }

  function collect() {                                   // outermost blocks of the open page that are on screen
    var view = currentView(), vw = window.innerWidth, vh = window.innerHeight;
    if (!view) { return []; }
    var all = Array.prototype.slice.call(view.querySelectorAll(SEL));
    var out = all.filter(function (el) {
      var p = el.parentElement;
      while (p && p !== view) { if (all.indexOf(p) > -1) { return false; } p = p.parentElement; }
      var r = layoutRect(el);
      return r.width > 30 && r.height > 16 && r.bottom > 24 && r.top < vh && r.right > 0 && r.left < vw;
    });
    out.sort(function (a, b) { var ra = layoutRect(a), rb = layoutRect(b); return rb.width * rb.height - ra.width * ra.height; });
    return out.slice(0, small() ? 14 : 22);                  // the biggest blocks only: fewer copies = no lag
  }

  // =============================================================== the jigsaw outlines (shared edges)
  // One shared edge = 10 points p0..p9 (3 cubic Béziers p0-p3, p3-p6, p6-p9) with a rounded knob in the middle.
  function mkEdge(x0, y0, x1, y1, horizontal, L) {
    var flip = Math.random() < 0.5 ? -1 : 1, j = 0.04;
    var t = 0.1 + rand(-0.008, 0.008), a = rand(-j, j), b = rand(-j, j), c = rand(-j, j), d = rand(-j, j), e = rand(-j, j);
    var along = [0, 0.2, 0.5 + b + d, 0.5 - t + b, 0.5 - 2 * t + b - d, 0.5 + 2 * t + b - d, 0.5 + t + b, 0.5 + b + d, 0.8, 1];
    var out = [0, a, -t + c, t + c, 3 * t + c, 3 * t + c, t + c, -t + c, e, 0];
    var pts = [], k;
    for (k = 0; k < 10; k++) {
      var l = along[k], w = out[k] * flip * L;
      pts.push(horizontal ? [x0 + l * (x1 - x0), y0 + w] : [x0 + w, y0 + l * (y1 - y0)]);
    }
    return pts;
  }
  function P(p, ox, oy) { return (p[0] - ox).toFixed(1) + ' ' + (p[1] - oy).toFixed(1); }
  function fwd(e, ox, oy) { return 'C' + P(e[1], ox, oy) + ' ' + P(e[2], ox, oy) + ' ' + P(e[3], ox, oy) + 'C' + P(e[4], ox, oy) + ' ' + P(e[5], ox, oy) + ' ' + P(e[6], ox, oy) + 'C' + P(e[7], ox, oy) + ' ' + P(e[8], ox, oy) + ' ' + P(e[9], ox, oy); }
  function rev(e, ox, oy) { return 'C' + P(e[8], ox, oy) + ' ' + P(e[7], ox, oy) + ' ' + P(e[6], ox, oy) + 'C' + P(e[5], ox, oy) + ' ' + P(e[4], ox, oy) + ' ' + P(e[3], ox, oy) + 'C' + P(e[2], ox, oy) + ' ' + P(e[1], ox, oy) + ' ' + P(e[0], ox, oy); }
  function pieceOutline(r, c, cols, rows, cw, ch, h, v, ox, oy) {
    var x0 = c * cw, x1 = x0 + cw, y0 = r * ch, y1 = y0 + ch;
    var d = 'M' + P([x0, y0], ox, oy);
    d += r === 0 ? 'L' + P([x1, y0], ox, oy) : fwd(h[r][c], ox, oy);
    d += c === cols - 1 ? 'L' + P([x1, y1], ox, oy) : fwd(v[r][c + 1], ox, oy);
    d += r === rows - 1 ? 'L' + P([x0, y1], ox, oy) : rev(h[r + 1][c], ox, oy);
    d += c === 0 ? 'L' + P([x0, y0], ox, oy) : rev(v[r][c], ox, oy);
    return d + 'Z';
  }

  // =============================================================== cutting the blocks into small pieces
  // wrappers that copy the block's ancestors (display: contents, no boxes), so CSS like ".section h2" still matches in the copy
  function chainFor(el) {
    var anc = [], p = el.parentElement;
    while (p && p !== document.body && p !== document.documentElement) { anc.unshift(p); p = p.parentElement; }
    var rootN = null, cur = null;
    anc.forEach(function (a) {
      var w = a.cloneNode(false);
      w.removeAttribute('id'); w.removeAttribute('hidden'); w.removeAttribute('style'); w.style.display = 'contents';
      if (cur) { cur.appendChild(w); } else { rootN = w; }
      cur = w;
    });
    return { root: rootN, mount: cur, depth: anc.length };
  }

  function buildStage(blocks) {
    var vw = window.innerWidth, vh = window.innerHeight, small = vw < 700;
    var area = 0, rects = blocks.map(function (b) { var r = layoutRect(b); area += r.width * r.height; return r; });
    var budget = small ? 22 : 36, target = Math.max(small ? 110 : 140, Math.sqrt(area / budget));   // a few dozen big pieces in total (each piece is a live copy of its block)
    var acc = (window.Theme && window.Theme.pal && window.Theme.pal.a) || '0,255,156';
    var stage = document.createElement('div');
    stage.className = 'pz-stage';
    stage.style.setProperty('--pz-acc', acc);
    var accStr = acc;
    stage.setAttribute('aria-hidden', 'true');
    stage.setAttribute('inert', '');
    var block = function (e) { e.preventDefault(); };
    stage.addEventListener('wheel', block, { passive: false });
    stage.addEventListener('touchmove', block, { passive: false });
    var pieces = [], frag = document.createDocumentFragment();

    blocks.forEach(function (el, bi) {
      var r = rects[bi], w = r.width, h = r.height, tg = target;
      var cols = Math.max(1, Math.round(w / tg)), rows = Math.max(1, Math.round(h / tg));
      while (cols * rows > 6) { tg *= 1.2; cols = Math.max(1, Math.round(w / tg)); rows = Math.max(1, Math.round(h / tg)); }
      var cw = w / cols, ch = h / rows, m = Math.ceil(0.36 * Math.max(cw, ch)), hh = [], vv = [], rr, cc;
      for (rr = 0; rr <= rows; rr++) { hh[rr] = []; for (cc = 0; cc < cols; cc++) { hh[rr][cc] = (rr === 0 || rr === rows) ? null : mkEdge(cc * cw, rr * ch, (cc + 1) * cw, rr * ch, true, cw); } }
      for (rr = 0; rr < rows; rr++) { vv[rr] = []; for (cc = 0; cc <= cols; cc++) { vv[rr][cc] = (cc === 0 || cc === cols) ? null : mkEdge(cc * cw, rr * ch, cc * cw, (rr + 1) * ch, false, ch); } }

      // one prepared copy of the block inside its ancestor wrappers
      var chain = chainFor(el), tpl = el.cloneNode(true);
      tpl.removeAttribute('hidden');
      Array.prototype.forEach.call(tpl.querySelectorAll('script,iframe,video,audio,canvas,style,noscript'), function (n) { if (n.parentNode) { n.parentNode.removeChild(n); } });
      Array.prototype.forEach.call(tpl.querySelectorAll('[data-final]'), function (n) { n.textContent = n.getAttribute('data-final'); });
      Array.prototype.forEach.call(tpl.querySelectorAll('[data-count]'), function (n) { n.textContent = n.getAttribute('data-count'); });
      Array.prototype.forEach.call(tpl.querySelectorAll('input,textarea,select,button'), function (n) { n.removeAttribute('name'); n.removeAttribute('autofocus'); });
      tpl.style.cssText += ';position:absolute;margin:0;width:' + w.toFixed(1) + 'px;height:' + h.toFixed(1) + 'px;box-sizing:border-box;transform:none;visibility:visible;opacity:1;';
      if (chain.mount) { chain.mount.appendChild(tpl); } else { chain.root = tpl; }

      for (rr = 0; rr < rows; rr++) {
        for (cc = 0; cc < cols; cc++) {
          var ox = cc * cw - m, oy = rr * ch - m, bw = cw + 2 * m, bh = ch + 2 * m;
          var el1 = document.createElement('div');
          el1.className = 'pz-piece';
          el1.style.cssText = 'left:' + (r.left + ox).toFixed(1) + 'px;top:' + (r.top + oy).toFixed(1) + 'px;width:' + bw.toFixed(1) + 'px;height:' + bh.toFixed(1) + 'px;';
          var clip = document.createElement('div');
          clip.className = 'pz-clip';
          var dd = pieceOutline(rr, cc, cols, rows, cw, ch, hh, vv, ox, oy);
          clip.style.clipPath = 'path("' + dd + '")';
          clip.style.webkitClipPath = clip.style.clipPath;
          var back = document.createElement('i'); back.className = 'pz-back';
          var inst = chain.root.cloneNode(true), node = inst, k;
          for (k = 0; k < chain.depth; k++) { node = node.firstElementChild; }
          node.style.left = (-ox).toFixed(1) + 'px'; node.style.top = (-oy).toFixed(1) + 'px';
          var gloss = document.createElement('i'); gloss.className = 'pz-gloss';
          clip.appendChild(back); clip.appendChild(inst); clip.appendChild(gloss);
          el1.appendChild(clip);
          el1.insertAdjacentHTML('beforeend', '<svg class="pz-o" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" viewBox="0 0 ' + bw.toFixed(1) + ' ' + bh.toFixed(1) + '"><path d="' + dd + '" fill="none" stroke="rgba(' + acc + ',.85)" stroke-width="1.1"/></svg>');
          frag.appendChild(el1);
          pieces.push({ el: el1, cx: r.left + cc * cw + cw / 2, cy: r.top + rr * ch + ch / 2 });
        }
      }
    });
    stage.appendChild(frag);
    return { el: stage, pieces: pieces, blocks: blocks, saved: [], vw: vw, vh: vh, acc: accStr };
  }

  function hideBlocks(S) {                              // the real blocks hide exactly while their pieces are on screen
    S.blocks.forEach(function (b) { S.saved.push(b.style.visibility); b.style.visibility = 'hidden'; b.style.setProperty('opacity', '0', 'important'); });
  }
  function showBlocks(S) {
    S.blocks.forEach(function (b, i) { b.style.visibility = S.saved[i] || ''; b.style.removeProperty('opacity'); });
    S.saved = [];
  }
  function removeStage(S) { if (S.el.parentNode) { S.el.parentNode.removeChild(S.el); } }

  // one sound at most per 40 ms, so 200 pieces are a patter of clicks and not a wall of noise
  function binSound(S, ms, kind, pan) {
    var key = Math.floor(ms / 70);
    S.bins = S.bins || {};
    if (S.bins[key]) { return; }
    S.bins[key] = 1;
    if (kind === 'snap') { sndSnap(ms / 1000, pan); } else { sndLift(ms / 1000, pan); }
  }

  function waitAll(list) {
    return Promise.all(list.map(function (a) { return a.finished.catch(function () { /* cancelled */ }); }));
  }

  // =============================================================== the two halves
  // the pieces pop loose, scramble in every direction (not in order) and fall away backwards in 3D.
  // Only transforms are animated (they run on the GPU, no repaint); pieces vanish by shrinking, not by fading.
  var GONE = 0.001;
  function tf(dx, dy, dz, rx, ry, rz, sc) {             // cheap transform: no rotateX/Y, so no 3D re-projection per piece
    return 'translate3d(' + dx.toFixed(0) + 'px,' + dy.toFixed(0) + 'px,0) rotate(' + rz.toFixed(0) + 'deg) scale(' + sc.toFixed(2) + ')';
  }
  function scatter() {
    var ang = rand(0, Math.PI * 2), dist = rand(100, 300);
    return { dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist * 0.8, rz: rand(-90, 90) };
  }
  function disassemble(S) {
    var anims = [];
    sndShuffle(0);
    S.pieces.forEach(function (p) {
      var s = scatter(), delay = rand(0, 60), dur = rand(230, 290);
      anims.push(p.el.animate([
        { transform: tf(0, 0, 0, 0, 0, 0, 1), easing: 'cubic-bezier(.5,0,.9,.6)' },
        { offset: 0.92, transform: tf(s.dx, s.dy, 0, 0, 0, s.rz, 0.6) },
        { transform: tf(s.dx, s.dy, 0, 0, 0, s.rz, GONE) }
      ], { duration: dur, delay: delay, fill: 'both' }));
      binSound(S, delay + dur * 0.1, 'lift', (p.cx / S.vw - 0.5) * 1.5);
    });
    return waitAll(anims);
  }

  // the pieces fly straight in from the scramble and click into place
  function assemble(S, lead) {
    var anims = [];
    lead = lead || 0;
    sndShuffle(lead / 1000);
    S.pieces.forEach(function (p) {
      var s = scatter(), delay = lead + rand(0, 90), dur = rand(240, 300);
      anims.push(p.el.animate([
        { offset: 0, transform: tf(s.dx, s.dy, 0, 0, 0, s.rz, GONE), easing: 'steps(1, end)' },
        { offset: 0.02, transform: tf(s.dx, s.dy, 0, 0, 0, s.rz, 0.6), easing: 'cubic-bezier(.2,.8,.25,1)' },
        { offset: 0.88, transform: tf(0, 0, 0, 0, 0, 0, 1.03), easing: 'ease-out' },
        { offset: 1, transform: tf(0, 0, 0, 0, 0, 0, 1) }
      ], { duration: dur, delay: delay, fill: 'both' }));
      binSound(S, delay + dur * 0.88, 'snap', (p.cx / S.vw - 0.5) * 1.5);
    });
    return waitAll(anims);
  }

  // the finished puzzle rests for a beat (all pieces in place, seams visible), then fades as one layer
  // while the rest of the new page (everything that was not a puzzle) fades in beneath it
  function hold() {
    sndDone(0.02);
    return new Promise(function (res) { setTimeout(res, 60); });
  }
  function dissolve(S, view) {
    showBlocks(S);
    if (view) { view.style.removeProperty('opacity'); view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }); }
    S.el.style.pointerEvents = 'none';
    root.classList.remove('pz-busy');
    return waitAll([S.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' })]);
  }

  // While the pieces move, the heavy redraw loops of the page (matrix rain, 3D background, hero scene) wait: they check
  // window.__pzPause every frame and carry on by themselves when it is false again, so the pieces get the whole GPU.
  var pauseTimer = null;
  function slowOthers(on) {
    window.__pzPause = !!on;
    clearTimeout(pauseTimer);
    if (on) { pauseTimer = setTimeout(function () { window.__pzPause = false; }, 3000); }   // failsafe: never stay paused
  }

  var gen = 0, run = null;   // gen: which transition is the current one (an older one stops quietly); run: what it has on screen

  function finish(g) {
    if (g !== undefined && g !== gen) { return; }
    slowOthers(false);
    if (pendingView) { pendingView.style.removeProperty('opacity'); pendingView = null; }
    root.classList.remove('pz-busy');
    busy = false; claimed = false; run = null;
    var next = queued; queued = null;
    if (next) { setTimeout(function () { go(next); }, 30); }
  }

  // the browser's Back / Forward button (or the site's back button) in the middle of a transition: drop what is on
  // screen at once and put everything back in place, so the next transition starts from a clean page
  function abortRun() {
    gen++;
    if (run) {
      document.removeEventListener('viewchange', run.onView);
      clearTimeout(run.timer);
      [run.oldS, run.S].forEach(function (S) { if (S) { showBlocks(S); removeStage(S); } });
    }
    slowOthers(false);
    if (pendingView) { pendingView.style.removeProperty('opacity'); pendingView = null; }
    root.classList.remove('pz-busy');
    busy = false; claimed = false; queued = null; run = null;
  }

  // The old page's pieces start moving at once (transform animations run on the GPU, they do not wait for the page's
  // own thread). While they fly, the page is switched and the NEW page is cut into pieces behind them, so that heavy
  // work is hidden inside the animation instead of being a pause before the assembly. The new pieces then start
  // arriving while the last old ones are still leaving.
  // fromHistory: the visitor pressed Back / Forward, so the address has already changed (nothing to set).
  function go(name, fromHistory) {
    if (busy) {
      if (!fromHistory) { queued = name; return; }
      abortRun();
    }
    var cur = currentView();
    if (!cur || cur.getAttribute('data-view') === name) { return; }
    busy = true; claimed = true;
    var my = ++gen;
    run = { oldS: null, S: null, timer: null, onView: null };
    function alive() { return my === gen; }
    audioInit();
    slowOthers(true);
    var blocks = collect(), oldS = null, t0 = performance.now(), disP = Promise.resolve();
    root.classList.add('pz-busy');                                    // no clicks while the pieces are in the air
    if (blocks.length) {
      oldS = buildStage(blocks); document.body.appendChild(oldS.el); hideBlocks(oldS);
      run.oldS = oldS;
      disP = disassemble(oldS).then(function () { if (alive()) { removeStage(oldS); } });
    }

    var done = false, timer = null;
    function onView() {
      if (done || !alive()) { return; }
      done = true; clearTimeout(timer);
      document.removeEventListener('viewchange', onView);
      if (oldS) { showBlocks(oldS); }                                 // the old page is hidden now
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
      var nv = currentView();
      if (nv) { settleReveals(nv); }
      var nb = collect();
      if (!nb.length || !nv) { disP.then(function () { finish(my); }); return; }
      var S = buildStage(nb);
      run.S = S;
      document.body.appendChild(S.el);
      hideBlocks(S);                                                  // the new blocks never show on their own
      nv.style.setProperty('opacity', '0', 'important');              // and neither does the rest of the page: it fades in at the end
      pendingView = nv;
      var lead = oldS ? Math.max(0, 140 - (performance.now() - t0)) : 0;
      assemble(S, lead).then(function () { return disP; })
        .then(function () { return alive() ? hold() : null; })
        .then(function () { return alive() ? dissolve(S, nv) : null; })
        .then(function () { if (!alive()) { return; } pendingView = null; removeStage(S); finish(my); });
    }
    run.onView = onView;
    document.addEventListener('viewchange', onView);
    timer = setTimeout(onView, 600);                                  // safety net if the page did not change
    run.timer = timer;
    if (!fromHistory) { setTimeout(function () { if (alive()) { location.hash = name === 'home' ? 'top' : name; } }, oldS ? 40 : 0); }
  }

  // =============================================================== which clicks count
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a || a.closest('#guide')) { return; }                       // Byte's own links and tour are not touched
    var boot = document.getElementById('boot');
    if (boot && !boot.hidden) { return; }
    var name = a.getAttribute('href').slice(1);
    if (name === 'top') { name = 'home'; }
    if (!name || !document.querySelector('[data-view="' + name + '"]')) { return; }
    var cur = currentView();
    if (cur && cur.getAttribute('data-view') === name && !busy) { return; }
    e.preventDefault();
    var nc = document.getElementById('nav-check'); if (nc) { nc.checked = false; } // close the phone menu
    Array.prototype.forEach.call(document.querySelectorAll('.nav-links > a'), function (l) { l.classList.toggle('is-active', l.getAttribute('href').slice(1) === name); });
    go(name);
  });

  // Browser Back / Forward (and the site's back button, which uses history.back()) get the same jigsaw transition.
  // Only steps between pages that js/backnav.js tagged (history.state.i) count; hash changes made by Byte's tour or
  // the terminal carry no tag, so they keep their own effect.
  window.addEventListener('popstate', function (e) {
    var st = e.state;
    if (!st || typeof st.i !== 'number') { return; }
    var boot = document.getElementById('boot');
    if (boot && !boot.hidden) { return; }
    var h = '';
    try { h = decodeURIComponent(location.hash.slice(1)); } catch (x) { h = ''; }
    var name = (h === '' || h === 'top') ? 'home' : h;
    if (!document.querySelector('[data-view="' + name + '"]')) { return; }
    var nc = document.getElementById('nav-check'); if (nc) { nc.checked = false; }
    go(name, true);
  });
})();
