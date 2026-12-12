// Colour themes. Loaded in <head> so the saved theme is applied before the first paint (no flash).
// One palette change recolours: the CSS variables, the 2D canvases (they read Theme.pal), and every three.js scene
// (Theme.retint maps each existing colour by hue, so warnings stay amber and danger stays red).
(function () {
  'use strict';
  var THEMES = [
    { id: 'matrix',  name: 'Matrix',  accent: '#00ff9c', cyan: '#00e5ff' },
    { id: 'ice',     name: 'Ice',     accent: '#4dc8ff', cyan: '#a5b4ff' },
    { id: 'amber',   name: 'Amber',   accent: '#ffb000', cyan: '#ff7a3d' },
    { id: 'crimson', name: 'Crimson', accent: '#ff3d6e', cyan: '#ff9d5c' }
  ];
  var BASE_A = 154, BASE_C = 186; // hues of the original green and cyan
  var KEY = 'portfolio-theme';

  function hexToRgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function rgbToHex(r, g, b) { function p(n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); } return '#' + p(r) + p(g) + p(b); }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) { h = (g - b) / d + (g < b ? 6 : 0); } else if (mx === g) { h = (b - r) / d + 2; } else { h = (r - g) / d + 4; }
      h *= 60;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    function f(p, q, t) { if (t < 0) { t += 1; } if (t > 1) { t -= 1; } if (t < 1 / 6) { return p + (q - p) * 6 * t; } if (t < 1 / 2) { return q; } if (t < 2 / 3) { return p + (q - p) * (2 / 3 - t) * 6; } return p; }
    if (!s) { return [l * 255, l * 255, l * 255]; }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  function hueDist(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

  THEMES.forEach(function (t) {
    t.hA = rgbToHsl.apply(null, hexToRgb(t.accent))[0];
    t.hC = rgbToHsl.apply(null, hexToRgb(t.cyan))[0];
  });

  var Theme = { list: THEMES, index: 0, id: 'matrix', pal: { a: '0,255,156', c: '0,229,255', ha: '#00ff9c', hc: '#00e5ff', hb: '#00ffd5' }, rgb: null };
  Theme.rgb = Theme.pal; // alias: Theme.rgb.a / Theme.rgb.c

  // map one colour (given as h,s,l) of the ORIGINAL green/cyan palette to the active theme
  function mapHSL(h, s, l) {
    var t = THEMES[Theme.index];
    if (Theme.index === 0 || s < 0.1) { return [h, s, l]; }
    var dA = hueDist(h, BASE_A), dC = hueDist(h, BASE_C);
    if (Math.min(dA, dC) > 34) { return [h, s, l]; }             // amber, red, white, grey: unchanged
    if (dA <= dC) { return [h + (t.hA - BASE_A), s, l]; }
    return [h + (t.hC - BASE_C), s, l];
  }
  Theme.hex = function (orig) { // '#00ff9c' -> hex in the active theme
    var rgb = hexToRgb(orig), hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]), m = mapHSL(hsl[0], hsl[1], hsl[2]), o = hslToRgb(m[0], m[1], m[2]);
    return rgbToHex(o[0], o[1], o[2]);
  };
  Theme.num = function (n) { return parseInt(Theme.hex('#' + ('000000' + n.toString(16)).slice(-6)).slice(1), 16); }; // 0x00ff9c -> number

  // three.js: re-colour a whole scene from the colours it was built with
  function tintColor(c, holder, key) {
    var store = holder.__thm || (holder.__thm = {});
    var orig = store[key] || (store[key] = c.clone());
    var T = window.THREE, hsl = {};
    orig.getHSL(hsl, T.SRGBColorSpace);
    var m = mapHSL(hsl.h * 360, hsl.s, hsl.l);
    c.setHSL(((m[0] % 360) + 360) % 360 / 360, m[1], m[2], T.SRGBColorSpace);
  }
  Theme.retint = function (root) {
    var T = window.THREE;
    if (!T || !root) { return; }
    root.traverse(function (o) {
      var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach(function (m) {
        if (m.color && m.color.isColor) { tintColor(m.color, m, 'color'); }
        if (m.emissive && m.emissive.isColor) { tintColor(m.emissive, m, 'emissive'); }
      });
      if (o.isLight && o.color) { tintColor(o.color, o, 'color'); }
      var g = o.geometry, att = g && g.attributes && g.attributes.color;
      if (att && att.array) { // e.g. the floor grid uses vertex colours
        var orig = g.__thmColors || (g.__thmColors = att.array.slice()), c = new T.Color(), hsl = {}, i;
        for (i = 0; i < att.count; i++) {
          c.setRGB(orig[i * att.itemSize], orig[i * att.itemSize + 1], orig[i * att.itemSize + 2]);
          c.getHSL(hsl, T.SRGBColorSpace);
          var m = mapHSL(hsl.h * 360, hsl.s, hsl.l);
          c.setHSL(((m[0] % 360) + 360) % 360 / 360, m[1], m[2], T.SRGBColorSpace);
          att.array[i * att.itemSize] = c.r; att.array[i * att.itemSize + 1] = c.g; att.array[i * att.itemSize + 2] = c.b;
        }
        att.needsUpdate = true;
      }
    });
    if (root.fog && root.fog.color) { tintColor(root.fog.color, root.fog, 'fog'); }
  };

  // ------------------------------------------------------------ apply: CSS variables + palette + event
  function derive(t) {
    var h = t.hA, rs = document.documentElement.style;
    function hsl(s, l) { var c = hslToRgb(h, s, l); return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])]; }
    function set(k, v) { rs.setProperty(k, v); }
    function css(c) { return 'rgb(' + c.join(',') + ')'; }
    var bg = hsl(0.6, 0.024), alt = hsl(0.6, 0.05), card = hsl(0.57, 0.07);
    set('--accent', t.accent); set('--cyan', t.cyan);
    set('--accent2', css(hsl(0.85, 0.3)));
    set('--bg', css(bg)); set('--bg-alt', css(alt)); set('--card-bg', css(card));
    set('--border', css(hsl(0.55, 0.15))); set('--text', css(hsl(0.7, 0.9))); set('--muted', css(hsl(0.25, 0.62)));
    set('--accent-rgb', hexToRgb(t.accent).join(', ')); set('--cyan-rgb', hexToRgb(t.cyan).join(', '));
    set('--bg-rgb', bg.join(', ')); set('--alt-rgb', alt.join(', ')); set('--card-rgb', card.join(', '));
  }
  var VARS = ['--accent', '--cyan', '--accent2', '--bg', '--bg-alt', '--card-bg', '--border', '--text', '--muted', '--accent-rgb', '--cyan-rgb', '--bg-rgb', '--alt-rgb', '--card-rgb'];

  Theme.set = function (id, silent) {
    var idx = 0, i;
    for (i = 0; i < THEMES.length; i++) { if (THEMES[i].id === id) { idx = i; } }
    Theme.index = idx; Theme.id = THEMES[idx].id;
    var t = THEMES[idx], rs = document.documentElement.style;
    if (idx === 0) { VARS.forEach(function (v) { rs.removeProperty(v); }); } else { derive(t); }
    document.documentElement.setAttribute('data-theme', Theme.id);
    var p = Theme.pal;
    p.a = hexToRgb(Theme.hex('#00ff9c')).join(','); p.c = hexToRgb(Theme.hex('#00e5ff')).join(',');
    p.ha = Theme.hex('#00ff9c'); p.hc = Theme.hex('#00e5ff'); p.hb = Theme.hex('#00ffd5');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) { meta.setAttribute('content', idx === 0 ? '#020806' : getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#020806'); }
    try { localStorage.setItem(KEY, Theme.id); } catch (e) { /* private mode */ }
    if (!silent) { document.dispatchEvent(new CustomEvent('themechange', { detail: t })); }
  };
  Theme.next = function () { Theme.set(THEMES[(Theme.index + 1) % THEMES.length].id); };
  Theme.current = function () { return THEMES[Theme.index]; };

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { saved = null; }
  Theme.set(saved || 'matrix', true);
  window.Theme = Theme;
})();
