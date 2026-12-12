// Byte: the talking hacker guide.
// - Is modelled in real 3D (js/byte3d.js, flat 2D canvas fallback) (no images), types every sentence like a person, and speaks it out loud
//   with the browser's built-in speech (voice can be muted with one click).
// - Gives a spoken tour of every page, reacts when you hover things or jump to another page,
//   keeps chatting while you look around, and answers typed questions about the portfolio.
// - Everything he says comes from the portfolio's own data (read from the data-guide attribute), so it
//   always matches what you edit in the admin panel.
// No inline scripts or inline styles are used (strict Content-Security-Policy). If anything here ever
// fails, only Byte disappears; the rest of the site keeps working.
(function () {
  'use strict';

  try {
    init();
  } catch (err) {
    if (window.console && console.error) { console.error('[guide] could not start:', err); }
    var g = document.getElementById('guide');
    if (g) { g.hidden = true; }
  }

  function init() {
    var root = document.getElementById('guide');
    if (!root) { return; }

    // ------------------------------------------------------------ elements
    function $(id) { return document.getElementById(id); }
    var el = {
      bubble: $('g-bubble'), you: $('g-you'), say: $('g-say'), live: $('g-live'), chips: $('g-chips'),
      voice: $('g-voice'), pause: $('g-pause'), skip: $('g-skip'), hide: $('g-hide'),
      ask: $('g-ask'), input: $('g-input'), avatar: $('g-avatar'), canvas: $('g-canvas')
    };
    for (var key in el) { if (Object.prototype.hasOwnProperty.call(el, key) && !el[key]) { return; } }

    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var finePointer = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);

    // ------------------------------------------------------------ data (all public portfolio content)
    var raw;
    try { raw = JSON.parse(root.getAttribute('data-guide') || '{}'); } catch (e) { return; }
    if (!raw || typeof raw !== 'object') { return; }

    function str(v) { return (typeof v === 'string' || typeof v === 'number') ? String(v).replace(/\s+/g, ' ').trim() : ''; }
    function arr(v) { return Array.isArray(v) ? v : []; }

    var D = {
      name: str(raw.name), tagline: str(raw.tagline), location: str(raw.location), email: str(raw.email),
      about: str(raw.about), philosophy: str(raw.philosophy), career: str(raw.career),
      cats: [], projects: [], method: [], certs: [], social: []
    };
    D.first = D.name ? D.name.split(' ')[0] : '';
    if (raw.skills && typeof raw.skills === 'object') {
      Object.keys(raw.skills).forEach(function (k) {
        var name = str(k);
        if (name) { D.cats.push({ name: name, items: arr(raw.skills[k]).map(str).filter(Boolean) }); }
      });
    }
    arr(raw.projects).forEach(function (p) {
      if (p && str(p.title)) { D.projects.push({ title: str(p.title), desc: str(p.desc), url: str(p.url), repo: str(p.repo) }); }
    });
    arr(raw.method).forEach(function (m) {
      if (m && str(m.title)) { D.method.push({ n: str(m.n), title: str(m.title), desc: str(m.desc) }); }
    });
    arr(raw.certs).forEach(function (c) { if (str(c)) { D.certs.push(str(c)); } });
    arr(raw.social).forEach(function (s) { if (s && str(s.label)) { D.social.push({ label: str(s.label), url: str(s.url) }); } });
    // the pentest report on the docs page (null when there is none)
    D.docs = null;
    if (raw.docs && typeof raw.docs === 'object' && arr(raw.docs.engagements).length) {
      (function () {
        var rd = raw.docs, cn = (rd.counts && typeof rd.counts === 'object') ? rd.counts : {};
        var dd = {
          title: str(rd.title), subtitle: str(rd.subtitle), summary: str(rd.summary), notice: str(rd.notice),
          pages: Number(rd.pages) || 0, pdf: str(rd.pdf), total: Number(rd.total) || 0,
          counts: { critical: Number(cn.critical) || 0, high: Number(cn.high) || 0, medium: Number(cn.medium) || 0, low: Number(cn.low) || 0 },
          engs: [], findings: [], roadmap: [], tools: []
        };
        arr(rd.engagements).forEach(function (e) {
          if (!e || !str(e.name)) { return; }
          var eng = { id: str(e.id), name: str(e.name), target: str(e.target), result: str(e.result), intro: str(e.intro), steps: [], findings: [] };
          arr(e.steps).forEach(function (st) { if (Array.isArray(st) && str(st[0])) { eng.steps.push({ title: str(st[0]), text: str(st[1]) }); } });
          arr(e.findings).forEach(function (f) {
            if (!f || !str(f.id)) { return; }
            var fd = { id: str(f.id), title: str(f.title), sev: str(f.severity).toLowerCase(), desc: str(f.description), impact: str(f.impact), fix: str(f.fix), eng: eng };
            eng.findings.push(fd);
            dd.findings.push(fd);
          });
          dd.engs.push(eng);
        });
        arr(rd.roadmap).forEach(function (r) { if (Array.isArray(r) && str(r[0])) { dd.roadmap.push({ text: str(r[0]), ids: str(r[1]) }); } });
        arr(rd.tools).forEach(function (g) { if (Array.isArray(g)) { arr(g[1]).forEach(function (t) { if (str(t)) { dd.tools.push(str(t)); } }); } });
        if (dd.engs.length) { D.docs = dd; }
      })();
    }
    var total = 0;
    D.cats.forEach(function (c) { total += c.items.length; });

    var who = D.first || 'the owner';
    function poss(n) { return /s$/i.test(n) ? n + "'" : n + "'s"; }
    var whose = D.first ? poss(D.first) : 'this';

    // ------------------------------------------------------------ small helpers
    function rand(a, b) { return a + Math.random() * (b - a); }
    function pick(a) { return a[(Math.random() * a.length) | 0]; }
    // A "bag" hands out every item once, in random order, before repeating any (no back-to-back repeats).
    function bag(items) {
      var left = [], last = null;
      return function () {
        if (!items.length) { return ''; }
        if (!left.length) {
          left = items.slice();
          for (var i = left.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0, t = left[i]; left[i] = left[j]; left[j] = t; }
          if (left.length > 1 && left[left.length - 1] === last) { left.unshift(left.pop()); }
        }
        last = left.pop();
        return last;
      };
    }
    function list(items, max) {
      var n = items.length, shown = items.slice(0, max || n);
      if (!n) { return ''; }
      if (n > shown.length) { return shown.join(', ') + ', and ' + (n - shown.length) + ' more'; }
      if (n === 1) { return shown[0]; }
      if (n === 2) { return shown[0] + ' and ' + shown[1]; }
      return shown.slice(0, -1).join(', ') + ', and ' + shown[n - 1];
    }
    function sentences(text) { return (text.match(/[^.!?]+(?:[.!?]+|$)\s*/g) || [text]).map(function (s) { return s.trim(); }).filter(Boolean); }
    function cutWords(text, max) {
      if (text.length <= max) { return text; }
      var c = text.slice(0, max), sp = c.lastIndexOf(' ');
      return (sp > max * 0.5 ? c.slice(0, sp) : c).replace(/[\s,;:\-]+$/, '') + '...';
    }
    // first sentence, shortened if it is very long
    function firstSentence(text, max) {
      if (!text) { return ''; }
      var s = sentences(text)[0] || text;
      return cutWords(s, max);
    }
    // as many whole sentences as fit; "cut" says whether there was more
    function brief(text, max) {
      if (!text) { return { text: '', cut: false }; }
      var ss = sentences(text), out = '', used = 0;
      for (var i = 0; i < ss.length; i++) {
        if (out && (out + ' ' + ss[i]).length > max) { break; }
        out = out ? out + ' ' + ss[i] : ss[i];
        used++;
      }
      var cut = used < ss.length;
      if (out.length > max) { out = cutWords(out, max); cut = true; }
      return { text: out, cut: cut };
    }
    function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim(); }
    function hasPhrase(nq, phrase) { return !!phrase && (' ' + nq + ' ').indexOf(' ' + phrase + ' ') > -1; }
    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
    function qs(sel, scope) { try { return (scope || document).querySelector(sel); } catch (e) { return null; } }
    function qa(sel, scope) { try { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); } catch (e) { return []; } }
    function textOf(n) { return n ? str(n.textContent) : ''; }

    // ------------------------------------------------------------ page helpers
    function hasView(name) { return !!qs('[data-view="' + name + '"]'); }
    function currentView() {
      var a = qs('[data-view].is-active');
      return a ? a.getAttribute('data-view') : 'home';
    }
    function lightboxOpen() { var lb = $('lightbox'); return !!(lb && !lb.hidden); }

    var tools = qa('.tool-tile').map(function (t) {
      return { name: textOf(qs('h4', t)), tag: textOf(qs('.tool-tag', t)), feat: t.classList.contains('feat') };
    }).filter(function (t) { return t.name; });

    // ------------------------------------------------------------ state
    var started = false, minimized = false, paused = false;
    var voiceOn = true, gestured = false, chatterOn = true;
    var tourActive = false, tourIndex = -1, resumeIndex = -1, everToured = false, declined = false;
    var runId = 0, flowActive = false, speaking = 0;
    var expectedView = null, quietCount = 0, chatterTimer = null;
    var bubbleFull = '', typeTimer = null;

    try {
      if (sessionStorage.getItem('byte-voice') === '0') { voiceOn = false; }
      if (sessionStorage.getItem('byte-min') === '1') { minimized = true; }
    } catch (e) { /* storage blocked: defaults are fine */ }
    function store(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } }

    var STOP = { stop: true }; // thrown to unwind a conversation that was interrupted
    function live(id) { if (id !== runId) { throw STOP; } }
    function nap(id, ms) { return new Promise(function (res) { setTimeout(res, ms); }).then(function () { live(id); }); }
    function gate(id) {
      return (function loop() { return paused ? nap(id, 140).then(loop) : Promise.resolve(); })();
    }
    function wait(id, ms) { return nap(id, ms).then(function () { return gate(id); }); }

    // ------------------------------------------------------------ speech (browser built-in voice)
    var synth = window.speechSynthesis, canSpeak = !!(synth && window.SpeechSynthesisUtterance);
    var voice = null, speechSeq = 0, speechDone = null;

    if (canSpeak) {
      pickVoice();
      try {
        if (synth.addEventListener) { synth.addEventListener('voiceschanged', pickVoice); } else { synth.onvoiceschanged = pickVoice; }
      } catch (e) { /* ignore */ }
      window.addEventListener('pagehide', function () { try { synth.cancel(); } catch (e) { /* ignore */ } });
    }

    // ---- moods: every line has one. It shapes the voice (speed, pitch, volume, pauses) and Byte's face and typing.
    var MOODS = {                                                       // a teenager: brighter, quicker, shorter pauses
      calm:    { rate: 1.04, pitch: 1.12, vol: 0.95, gap: 0.80 },   // relaxed, easy, talking to a friend
      wry:     { rate: 1.08, pitch: 1.22, vol: 1.00, gap: 0.75 },   // teasing, playful
      tense:   { rate: 1.00, pitch: 1.00, vol: 0.82, gap: 0.95 },   // lower and hushed, a bit worried
      low:     { rate: 0.92, pitch: 0.95, vol: 0.82, gap: 1.10 },   // quiet, a little sad
      curious: { rate: 1.06, pitch: 1.24, vol: 0.98, gap: 0.80 },
      happy:   { rate: 1.10, pitch: 1.28, vol: 1.00, gap: 0.75 },   // warm, smiling
      excited: { rate: 1.16, pitch: 1.34, vol: 1.00, gap: 0.70 }    // fast and bright
    };
    var curMood = 'calm', moodTimer = null, uttActive = false, lastBoundary = 0;
    function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function jitter(v, amt) { return v * (1 + (Math.random() * 2 - 1) * amt); }
    function guessMood(t) {
      if (/\?\s*$/.test(t)) { return 'curious'; }
      if (/\b(attack\w*|exploit\w*|vulnerab\w*|critical|danger\w*|breach\w*|phishing|watching|tracking|paranoi\w*|unsafe|never)\b/i.test(t)) { return 'tense'; }
      if (/\b(sorry|empty|nothing here|alone|goodbye|no one|nobody)\b/i.test(t)) { return 'low'; }
      if (/!/.test(t) || /\b(wow|awesome|amazing|incredible|finally|yes)\b/i.test(t)) { return 'excited'; }
      if (/\b(thanks|thank you|welcome|hello|hi|hey|glad|love|nice|cool|fun|joke|funny)\b/i.test(t)) { return 'happy'; }
      return 'calm';
    }
    function parseMood(text) { // lines can start with {calm} {wry} {tense} {low} {curious}; otherwise it is guessed
      var m = /^\{(calm|wry|tense|low|curious|happy|excited)\}\s*/.exec(text);
      return m ? { mood: m[1], text: text.slice(m[0].length) } : { mood: guessMood(text), text: text };
    }
    function setMood(m) { curMood = m; clearTimeout(moodTimer); }
    function relaxMood(ms) { clearTimeout(moodTimer); moodTimer = setTimeout(function () { curMood = 'calm'; }, ms); }

    // ---- voice: prefers a young-sounding male voice with a clear American accent (natural/neural voices sound best)
    function speechFix(t) {
      return String(t)
        .replace(/([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, function (m, a, b) { return a.replace(/[._]/g, ' ') + ' at ' + b.replace(/\./g, ' dot '); })
        .replace(/\b([A-Z])\.(?=\s)/g, '$1')
        .replace(/\bsudo\b/gi, 'soo doo').replace(/\bnmap\b/gi, 'en map').replace(/\bgobuster\b/gi, 'go buster')
        .replace(/\bXSS\b/g, 'X S S').replace(/\bIDOR\b/g, 'eye door').replace(/\bMySQL\b/gi, 'my S Q L')
        .replace(/\.{3,}|\u2026/g, '\u2026')                       // keep ellipses: they become slow, trailing pauses
        .replace(/\s*[|]\s*/g, ', ').replace(/--/g, ' ').replace(/[\/\\]/g, ' ').replace(/[*_`#~<>=^]/g, ' ')
        .replace(/\s*[\u2014\u2013]\s*/g, ' \u2014 ').replace(/&/g, ' and ')  // keep dashes: a short held breath
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
        .replace(/\s+/g, ' ').trim();
    }
    // breaks text into phrases and remembers how each one ended (comma, full stop, question, ellipsis ...)
    function phrasesOf(text) {
      var s = text.replace(/([.!?\u2026]+|[,;:\u2014])(\s+)/g, function (m, p, sp, off, str) {
        var before = str.slice(Math.max(0, off - 4), off);
        if (p === '.' && (/\b(Mr|Mrs|Ms|Dr|vs|St|Jr|etc)$/i.test(before) || /(^|\s)[A-Za-z]$/.test(before))) { return m; } // abbreviations, initials
        return p + '\u0001';
      });
      return s.split('\u0001').map(function (p) {
        p = p.trim();
        if (!p) { return null; }
        var m = /([.!?\u2026,;:\u2014]+)$/.exec(p), punct = m ? m[1] : '', body = m ? p.slice(0, -punct.length).trim() : p;
        var lead = /^\u2026+/.test(body); body = body.replace(/^\u2026+\s*/, '');
        var kind = /\u2026/.test(punct) ? 'trail' : /\?/.test(punct) ? 'q' : /!/.test(punct) ? 'ex' : /\./.test(punct) ? 'stmt'
          : /[;:]/.test(punct) ? 'semi' : /\u2014/.test(punct) ? 'dash' : punct === ',' ? 'comma' : 'end';
        return { body: body, kind: kind, wc: body.split(/\s+/).length, lead: lead };
      }).filter(function (x) { return x && /[a-z0-9]/i.test(x.body); });
    }
    var GAPS = { stmt: 0, q: 0, ex: 0, end: 0, trail: 220 };   // the voice itself pauses at commas and full stops; Byte adds a beat only for "..."
    // feelings: each phrase is coloured by what it says (a little more pitch and speed when happy, lower and softer when worried or sad)
    var F_EXC = /\b(wow|cool|awesome|amazing|incredible|love|great|nice|fun|yes|yeah|finally|look|watch|alive|real|best|favou?rite|proud|beautiful|perfect)\b/i;
    var F_WARM = /\b(thanks|thank you|welcome|hello|hi|hey|friend|glad|happy|enjoy|please)\b/i;
    var F_FUN = /\b(ha|haha|joke|funny|kidding|lol|technically|oops|ouch)\b/i;
    var F_WORRY = /\b(careful|never|danger\w*|warning|attack\w*|breach\w*|unsafe|watching|scary|afraid|risk\w*|nervous)\b/i;
    var F_SAD = /\b(sorry|sad|alone|gone|miss|nobody|empty|goodbye)\b/i;
    function feel(ph) {
      var b = ph.body, f = { p: 0, r: 0, v: 0 };
      if (ph.kind === 'ex') { f.p += 0.08; f.r += 0.05; f.v += 0.05; }
      if (F_EXC.test(b)) { f.p += 0.06; f.r += 0.04; }
      if (F_WARM.test(b)) { f.p += 0.04; f.r -= 0.01; }
      if (F_FUN.test(b)) { f.p += 0.08; f.r += 0.03; }
      if (F_WORRY.test(b)) { f.p -= 0.07; f.r -= 0.05; f.v -= 0.1; }
      if (F_SAD.test(b)) { f.p -= 0.1; f.r -= 0.1; f.v -= 0.1; }
      return f;
    }
    // the performance: one entry per SENTENCE (commas stay inside it, with their punctuation, so the voice phrases it
    // the way a person reads: a quick breath at a comma, a longer one at a full stop). Each sentence has its own
    // speed, pitch and volume; the next sentence is queued before this one ends, so there is no dead air between them.
    var END_MARK = { stmt: '.', q: '?', ex: '!', trail: '\u2026', end: '.' };
    function utterancePlan(text, mood) {
      var M = MOODS[mood] || MOODS.calm, parts = phrasesOf(speechFix(text)), chunks = [], cur = null, plan = [];
      parts.forEach(function (ph) {
        var piece = ph.body + (ph.kind === 'comma' ? ',' : ph.kind === 'semi' ? ';' : ph.kind === 'dash' ? ' \u2014' : END_MARK[ph.kind] || '');
        if (!cur) { cur = { body: '', wc: 0, lead: ph.lead, kind: ph.kind }; }
        cur.body += (cur.body ? ' ' : '') + piece; cur.wc += ph.wc; cur.kind = ph.kind;
        if (END_MARK[ph.kind]) { chunks.push(cur); cur = null; }
      });
      if (cur) { cur.body += '.'; chunks.push(cur); }
      chunks.forEach(function (ch, idx) {
        if (ch.lead && plan.length) { plan[plan.length - 1].gap += 200; }        // "...Don't worry": the dots become a held breath
        var rate = jitter(M.rate, 0.03), pitch = jitter(M.pitch, 0.025), vol = M.vol, last = idx === chunks.length - 1;
        var gap = (GAPS[ch.kind] || 0) * M.gap;
        var f = feel(ch);
        rate *= 1 + f.r; pitch += f.p; vol = clampN(vol + f.v, 0.3, 1);
        if (ch.kind === 'stmt') { pitch -= 0.02; }                                // a statement settles at the end
        if (ch.kind === 'q') { pitch += 0.07; }                                   // a question lifts
        if (ch.kind === 'trail') { rate *= 0.93; pitch -= 0.04; vol *= 0.92; }    // trailing off
        if ((ch.kind === 'stmt' || ch.kind === 'ex') && ch.wc <= 3) { rate *= 0.95; pitch += 0.05; gap += 90; } // a short "Okay." lands with a small beat
        if (ch.wc > 12) { rate *= 1.03; }
        plan.push({ t: ch.body, rate: rate, pitch: pitch, vol: vol, gap: last ? 0 : gap });
      });
      return plan;
    }
    function estimateSpeechMs(text, mood) {
      return utterancePlan(text, mood).reduce(function (a, it) { return a + it.t.length * 56 / Math.max(0.5, it.rate) + it.gap + 150; }, 200);
    }
    function pickVoice() {
      if (!canSpeak) { return; }
      var vs = [];
      try { vs = synth.getVoices() || []; } catch (e) { vs = []; }
      if (!vs.length) { return; }
      var en = vs.filter(function (v) { return /^en([-_]|$)/i.test(v.lang || ''); });
      var us = en.filter(function (v) { return /^en[-_]US/i.test(v.lang || ''); });     // a clear American accent first
      var pool = us.length ? us : en;
      // young-sounding male voices, natural/neural ones first (they have the best accent and the most feeling);
      // old or robotic ones (Fred, David, Mark, George, Daniel ...) are skipped unless nothing else exists
      var prefs = [/andrew.*(natural|online)/i, /brian.*(natural|online)/i, /ryan.*(natural|online)/i, /eric.*(natural|online)/i, /steffan.*(natural|online)/i,
        /guy.*(natural|online)/i, /christopher.*(natural|online)/i, /\baaron\b/i, /\bevan\b/i, /\bnathan\b/i, /google us english/i, /\btom\b/i, /\balex\b/i,
        /(natural|neural|premium|enhanced).*male|male.*(natural|neural)/i, /(natural|neural|premium|enhanced)/i];
      var old = /(fred|david|mark|george|daniel|ralph|bruce|albert|junior|zira|hazel|susan)/i;
      voice = null;
      for (var i = 0; i < prefs.length && !voice; i++) {
        for (var j = 0; j < pool.length; j++) { if (prefs[i].test(pool[j].name) && !old.test(pool[j].name)) { voice = pool[j]; break; } }
      }
      if (!voice) { voice = pool.filter(function (v) { return !old.test(v.name); })[0] || pool[0] || null; }
    }
    function voiceActive() { return voiceOn && canSpeak && gestured && !minimized; }

    function speakText(text, mood) {
      return new Promise(function (resolve) {
        var plan = utterancePlan(text, mood);
        if (!plan.length) { resolve(); return; }
        var sid = ++speechSeq, over = false, guard = null, gapT = null, qn = 0;
        function finish() {
          if (over) { return; }
          over = true; clearTimeout(guard); clearTimeout(gapT); uttActive = false;
          if (speechDone === finish) { speechDone = null; }
          resolve();
        }
        guard = setTimeout(finish, Math.max(5000, text.length * 170 + plan.length * 900 + 4000)); // never hang if a browser forgets onend
        speechDone = finish;
        try { if (synth.paused) { synth.resume(); } } catch (e) { /* ignore */ }
        function endOf(k) {
          if (over || sid !== speechSeq) { return; }
          if (k >= plan.length - 1) { finish(); return; }
          if (qn > k + 1) { return; }                                   // the next sentence is already waiting in the speech queue
          clearTimeout(gapT); gapT = setTimeout(pump, plan[k].gap);
        }
        function queueOne(k) {
          var it = plan[k], u, ended = false, ft = null;
          try { u = new SpeechSynthesisUtterance(it.t); } catch (e) { endOf(k); return; }
          if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'en-US'; }
          u.rate = clampN(it.rate, 0.5, 1.5); u.pitch = clampN(it.pitch, 0.1, 2); u.volume = clampN(it.vol, 0.2, 1);
          function done() {
            if (ended) { return; }
            ended = true; clearTimeout(ft); uttActive = false;
            endOf(k);
          }
          u.onstart = function () { uttActive = true; ft = setTimeout(done, Math.max(2500, it.t.length * 200 + 1500)); }; // some browsers drop onend
          u.onboundary = function () { lastBoundary = Date.now(); };
          u.onend = done; u.onerror = done;
          try { synth.speak(u); } catch (e) { done(); }
        }
        function pump() {                                               // queue sentences back to back; only a real pause waits
          if (over || sid !== speechSeq) { return; }
          while (qn < plan.length) { var k = qn++; queueOne(k); if (plan[k].gap > 60) { break; } }
        }
        gapT = setTimeout(pump, 40);                                    // a tiny breath before the first word
      });
    }
    function cancelSpeech() {
      speechSeq++; uttActive = false;
      if (canSpeak) { try { synth.cancel(); } catch (e) { /* ignore */ } }
      if (speechDone) { var d = speechDone; speechDone = null; d(); }
    }

    // iPhones only allow speech after a tap: "unlock" it silently on the first touch
    var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    function markGesture() {
      if (gestured) { return; }
      gestured = true;
      if (canSpeak && isIOS) {
        try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) { /* ignore */ }
      }
    }
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, markGesture, { capture: true, passive: true }); });

    // ------------------------------------------------------------ bubble: typing like a person
    var sayNode = document.createTextNode('');
    var caret = document.createElement('span');
    caret.className = 'g-caret';
    caret.setAttribute('aria-hidden', 'true');
    el.say.textContent = '';
    el.say.appendChild(sayNode);
    el.say.appendChild(caret);

    function scrollBubble() { el.bubble.scrollTop = el.bubble.scrollHeight; }
    function finishBubble() { sayNode.nodeValue = bubbleFull; scrollBubble(); }
    function setYou(t) { el.you.textContent = t; el.you.hidden = !t; }

    var TYPE_PAUSE = { ',': 95, ';': 150, ':': 140, '.': 260, '!': 220, '?': 300, '\u2026': 420, '\u2014': 130 };
    function typeText(id, text, withVoice, mood) {
      return new Promise(function (resolve, reject) {
        bubbleFull = text;
        el.live.textContent = text; // screen readers get the whole sentence once, not letter by letter
        if (reduceMotion) { sayNode.nodeValue = text; scrollBubble(); resolve(); return; }
        var M = MOODS[mood] || MOODS.calm;
        // with voice on, the typing pace follows the estimated length of the spoken line, so words appear roughly as they are said
        var base = withVoice ? clampN(estimateSpeechMs(text, mood) * 0.78 / Math.max(1, text.length) - 6, 30, 78) : 22 + (M.gap - 1) * 10;
        var i = 0;
        sayNode.nodeValue = '';
        (function step() {
          if (id !== runId) { reject(STOP); return; }
          i++;
          sayNode.nodeValue = text.slice(0, i);
          scrollBubble();
          if (i >= text.length) { resolve(); return; }
          var ch = text.charAt(i - 1), nx = text.charAt(i);
          var d = base * (0.7 + Math.random() * 0.6);                    // uneven, like real fingers
          if (TYPE_PAUSE[ch] && (nx === ' ' || nx === '')) { d += TYPE_PAUSE[ch] * M.gap; }
          if (ch === ' ' && Math.random() < 0.06) { d += 90 + Math.random() * 170; } // a small hesitation before a word
          typeTimer = setTimeout(step, d);
        })();
      });
    }

    function paintSpeaking() { if (reduceMotion) { drawAvatar(performance.now()); } }

    // say(): types the sentence, speaks it (if voice is on) and resolves when both are done.
    function say(id, text) {
      live(id);
      return gate(id).then(function () {
        live(id);
        var pm = parseMood(String(text || '').trim());
        text = pm.text;
        if (!text) { return; }
        setMood(pm.mood);
        var v = voiceActive();
        speaking++; paintSpeaking();
        var done = function () { speaking--; paintSpeaking(); };
        var spoken = v ? nap(id, 60).then(function () { return speakText(text, pm.mood); }) : Promise.resolve();
        return Promise.all([typeText(id, text, v, pm.mood), spoken]).then(function () {
          done(); relaxMood(2600);
          return nap(id, v ? 260 : Math.min(2600, 450 + text.length * 26)); // a beat to read / breathe
        }, function (err) { done(); throw err; });
      });
    }

    // ------------------------------------------------------------ chips (quick replies)
    function clearChips() { while (el.chips.firstChild) { el.chips.removeChild(el.chips.firstChild); } }
    function setChips(items) {
      clearChips();
      items.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = c[0];
        b.addEventListener('click', function () { noteActivity(); c[1](); });
        el.chips.appendChild(b);
      });
    }

    // ------------------------------------------------------------ spotlight on the thing he is talking about
    var spotEl = null;
    function unspot() { if (spotEl) { spotEl.classList.remove('g-spot'); spotEl = null; } }
    function spot(node) {
      unspot();
      if (!node || !node.classList) { return; }
      spotEl = node;
      node.classList.add('g-spot');
      try { node.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); }
      catch (e) { try { node.scrollIntoView(); } catch (e2) { /* ignore */ } }
    }

    // ------------------------------------------------------------ conversation control
    function interrupt() {
      runId++;
      flowActive = false;
      cancelSpeech();
      unspot();
      finishBubble();
    }
    // Start a new conversation flow; it interrupts whatever Byte was saying.
    function runFlow(fn, opts) {
      opts = opts || {};
      interrupt();
      var id = runId;
      flowActive = true;
      if (!opts.keepChips) { clearChips(); }
      setYou(opts.you || '');
      Promise.resolve().then(function () { return fn(id); }).catch(function (e) {
        if (e !== STOP) {
          if (window.console && console.error) { console.error('[guide]', e); }
          if (id === runId) { tourActive = false; }
        }
      }).then(function () { if (id === runId) { flowActive = false; } });
    }
    function suspendTour() {
      if (tourActive) { resumeIndex = tourIndex; tourActive = false; unspot(); }
    }
    function noteActivity() { quietCount = 0; scheduleChatter(); }

    function goTo(id, view) {
      live(id);
      if (!view || currentView() === view || !hasView(view)) { return Promise.resolve(); }
      expectedView = view;
      setTimeout(function () { if (expectedView === view) { expectedView = null; } }, 2500);
      location.hash = view === 'home' ? 'top' : view;
      var t0 = Date.now();
      return (function loop() {
        if (currentView() === view || Date.now() - t0 > 2500) { return nap(id, reduceMotion ? 100 : 750); }
        return nap(id, 60).then(loop);
      })();
    }

    // ------------------------------------------------------------ what Byte knows how to say about each page
    function ownWords() { return 'In ' + (D.first ? poss(D.first) : "the owner's") + ' own words. '; }

    function homeBeats() {
      var b = [];
      b.push({ t: (D.name ? '{calm}We start at the front door. This is ' + D.name + '.' : '{calm}We start at the front door.') + (D.tagline ? ' The tagline reads: ' + D.tagline + '. Simple. Honest. I like that.' : ''), spot: qs('#hero-term') });
      if (D.location) { b.push({ t: '{calm}Home base. ' + D.location + '. Somewhere out there, a router is blinking in a window. That\'s where all of this started.', spot: qs('.hero .location') }); }
      var parts = [];
      if (total) { parts.push(plural(total, 'skill')); }
      if (D.projects.length) { parts.push(plural(D.projects.length, 'project')); }
      if (D.certs.length) { parts.push(plural(D.certs.length, 'certificate')); }
      if (parts.length) { b.push({ t: '{calm}The numbers. ' + list(parts) + '. Numbers don\'t lie. People do. ...These are just numbers.', spot: qs('.hero .stats') }); }
      b.push({ t: "{calm}Now look at that desk. It isn't a video. It's alive. The big screen types its own commands, from the real lab report. Hover over it and the world gets closer. Click, and it moves on to the next command. Nobody's at the keyboard. ...And still, the keys light up.", spot: qs('.hero-3d') });
      b.push({ t: "{wry}Behind everything, there's a tunnel. Every time you change pages, it rushes forward. Feels like falling. ...It's just math. And nobody's attacking you. I checked. I always check.", spot: null });
      return b;
    }
    function aboutBeats() {
      var bands = qa('[data-view="about"]');
      var proseOf = function (band) { return band ? qs('.prose', band) : null; };
      var b = [];
      if (D.about) {
        var a = brief(D.about, 260);
        b.push({ t: "{calm}The about page. Every system has a story. Who built it. Why. " + ownWords() + a.text + (a.cut ? " There's more on the page. If you want all of it." : ''), spot: proseOf(bands[0]) });
      }
      if (D.philosophy && bands.length > 1) {
        var p = brief(D.philosophy, 240);
        b.push({ t: "{calm}And this is how he thinks about security. " + ownWords() + p.text, spot: proseOf(bands[1]) });
      }
      if (D.career && bands.length > 1) {
        var c = brief(D.career, 240);
        b.push({ t: '{calm}Last thing here. The goal. Where this is all going. ' + ownWords() + c.text, spot: proseOf(bands[bands.length - 1]) });
      }
      return b;
    }
    function cardFor(cards, name) {
      for (var i = 0; i < cards.length; i++) { if (textOf(qs('h3', cards[i])) === name) { return cards[i]; } }
      return null;
    }
    function skillsBeats() {
      var b = [], cards = qa('[data-view="skills"] .skill-card');
      var withItems = D.cats.filter(function (c) { return c.items.length; });
      if (withItems.length) {
        b.push({ t: '{calm}Skills. ' + plural(withItems.length, 'category', 'categories') + '. ' + plural(total, 'skill') + ', learned the hard way. I\'ll walk you through them.', spot: qs('.skills-grid') });
        var connectors = ['First, ', 'Then, ', 'Next, ', 'After that, ', 'And ', 'Also, ', 'And then '];
        withItems.slice(0, 7).forEach(function (c, i) {
          var lead = (i === withItems.length - 1 && i > 0) ? 'Finally, ' : connectors[i % connectors.length];
          b.push({ t: lead + c.name + ': ' + list(c.items, 6) + '.', spot: cardFor(cards, c.name) });
        });
        if (withItems.length > 7) { b.push({ t: 'And ' + plural(withItems.length - 7, 'more category', 'more categories') + " further down. I'll leave those for you to find.", spot: null }); }
      }
      if (tools.length) {
        b.push({ t: '{wry}Below that, the toolkit. ' + list(tools.map(function (t) { return t.name; })) + '. The usual suspects. Every one of them works both ways. ...That\'s the point.', spot: qs('.toolkit-grid') });
        if (tools.some(function (t) { return t.feat; })) {
          b.push({ t: "{tense}Hydra is the featured one. That demo button runs a simulation. Harmless. Nothing leaves this page. Rule one: only touch systems you own. Or ones where somebody gave you permission. In writing. Always in writing.", spot: qs('.tool-tile.feat') });
        }
      }
      return b;
    }
    function linksNote(p) {
      if (p.url && p.repo) { return " There's a live demo and the source code is linked."; }
      if (p.url) { return " There's a live demo you can open."; }
      if (p.repo) { return ' The source code is linked.'; }
      return '';
    }
    function projectsBeats() {
      var b = [], n = D.projects.length;
      if (!n) { return b; }
      var cards = qa('[data-view="projects"] .project-card');
      var cardOf = function (i) { return cards.length === n ? cards[i] : null; };
      b.push({ t: '{calm}Projects. This is where ideas stop being ideas, and start running. ' + (n === 1 ? "There's one." : 'There are ' + n + '.'), spot: qs('.project-grid') });
      D.projects.slice(0, 6).forEach(function (p, i) {
        b.push({ t: 'Number ' + (i + 1) + '. ' + p.title + '. ' + firstSentence(p.desc, 200) + linksNote(p), spot: cardOf(i) });
      });
      if (n > 6) { b.push({ t: 'And ' + plural(n - 6, 'more') + ' further down.', spot: null }); }
      if (qa('.shot-link').length) { b.push({ t: '{wry}Click the report cover. It opens full size. Go ahead. I won\'t watch. ...I\'m always watching.', spot: null }); }
      return b;
    }
    function methodBeats() {
      var b = [], n = D.method.length;
      if (!n) { return b; }
      var cards = qa('[data-view="methodology"] .method-step');
      b.push({ t: '{calm}Methodology. Order. Process. The difference between a hacker and somebody who got lucky. ' + plural(n, 'step') + '.', spot: qs('.methodology-grid') });
      D.method.slice(0, 6).forEach(function (m, i) {
        b.push({ t: 'Step ' + (i + 1) + '. ' + m.title + '. ' + firstSentence(m.desc, 170), spot: cards.length === n ? cards[i] : null });
      });
      if (n > 6) { b.push({ t: 'And ' + plural(n - 6, 'more step') + ' below.', spot: null }); }
      return b;
    }
    function certBeats() {
      if (!D.certs.length) { return [{ t: "{low}No certificates yet. ...Everyone starts somewhere.", spot: null }]; }
      return [{ t: '{calm}Certificates. ' + plural(D.certs.length, 'certificate') + '. Proof somebody sat through the hours. ' + list(D.certs, 5) + '. Click one to look closer.', spot: qs('.cert-showcase') }];
    }
    function sevSummary(c) {
      var parts = [];
      ['critical', 'high', 'medium', 'low'].forEach(function (k) { if (c[k]) { parts.push(c[k] + ' ' + k); } });
      return list(parts);
    }
    function docsBeats() {
      var d = D.docs;
      if (!d) { return [{ t: 'The docs page is empty for now. Check back later.', spot: null }]; }
      var b = [];
      b.push({ t: '{calm}Documentation. Most people skip this part. It\'s where the work actually matters. This is ' + poss(who) + ' pentest report. ' + d.title + (d.pages ? ', ' + plural(d.pages, 'page') : '') + '. Open it. Download it. It\'s all there.', spot: qs('.doc-file') });
      b.push({ t: '{tense}' + plural(d.engs.length, 'machine') + '. ' + plural(d.total, 'finding') + ': ' + sevSummary(d.counts) + '. Every one of them in an isolated lab, on machines built to be broken. Nothing real was harmed.', spot: qs('.doc-stats') });
      d.engs.slice(0, 4).forEach(function (eng) {
        b.push({ t: eng.name + '. ' + eng.intro + (eng.result ? ' Result: ' + eng.result + '.' : ''), spot: qs('#eng-' + eng.id) });
      });
      if (d.roadmap.length) {
        var first = d.roadmap[0].text;
        b.push({ t: '{calm}And the fix list. In order. Number one: ' + first.charAt(0).toLowerCase() + first.slice(1) + '.', spot: qs('.roadmap') });
      }
      b.push({ t: '{calm}Open any finding. It shows what it was. The impact. The fix. Break it. Then fix it. That\'s the job.', spot: qs('.finding-list') });
      return b;
    }
    function shellBeats() {
      var hasHints = qa('.shell-hint button').length > 0;
      var b = [
        { t: "{wry}My favorite room. The terminal. It looks like bash. It isn't. It's a simulation... a safe one. Type help. It tells you what it can do.", spot: qs('#shell-win') }
      ];
      if (hasHints) {
        b.push({ t: '{calm}Watch. I\'ll ask it the oldest question there is. Who am I.', spot: qs('#shell-win'), act: function () { var btn = qs('.shell-hint button[data-cmd="whoami"]'); if (btn) { btn.click(); } } });
      }
      b.push({ t: '{wry}Try skills. Try projects. Try hydra --demo. And if you\'re feeling reckless... type sudo hack. Tab completes commands. The up arrow remembers what you did. Unlike people.', spot: null });
      return b;
    }
    function contactBeats() {
      var b = [];
      b.push({ t: (D.email ? '{calm}Last stop. Contact. If you want to reach ' + who + ': ' + D.email + '.' : '{calm}Last stop. Contact.'), spot: qs('.contact-info') });
      if (D.social.length) { b.push({ t: 'Or find ' + who + ' online. ' + list(D.social.map(function (s) { return s.label; })) + '.', spot: qs('.social-list') }); }
      b.push({ t: '{wry}Or use the form. It opens your email app with the message ready. You just hit send.', spot: qs('.contact-form') });
      return b;
    }
    var STEPS = [
      { view: 'home', beats: homeBeats }, { view: 'about', beats: aboutBeats }, { view: 'skills', beats: skillsBeats },
      { view: 'projects', beats: projectsBeats }, { view: 'methodology', beats: methodBeats },
      { view: 'certificates', beats: certBeats }, { view: 'docs', beats: docsBeats }, { view: 'shell', beats: shellBeats }, { view: 'contact', beats: contactBeats }
    ];
    function stepIndexFor(view) {
      for (var i = 0; i < STEPS.length; i++) { if (STEPS[i].view === view) { return i; } }
      return -1;
    }

    // short version of each page, used when you jump there yourself or ask for it
    function quick(view) {
      var catNames = D.cats.filter(function (c) { return c.items.length; }).map(function (c) { return c.name; });
      switch (view) {
        case 'home': return ["{calm}Home. Hover over the desk and you move closer to the screen. Click it, and the next command runs."];
        case 'about':
          if (!D.about) { return ['{low}The about page is empty. For now.']; }
          return ['{calm}' + ownWords() + brief(D.about, 230).text, 'The rest is on the page.'];
        case 'skills':
          if (!catNames.length) { return ['No skills are listed yet.']; }
          return ['{calm}Skills. ' + plural(total, 'skill') + ' across ' + plural(catNames.length, 'category', 'categories') + '. ' + list(catNames, 6) + '.', 'Hover over a card. I tend to comment.'];
        case 'projects':
          if (!D.projects.length) { return ['No projects are listed yet.']; }
          return ['{calm}' + plural(D.projects.length, 'project') + '. ' + list(D.projects.map(function (p) { return p.title; }), 5) + '.', 'Hover over a card for the details. Click a screenshot to see it bigger.'];
        case 'methodology':
          if (!D.method.length) { return ['Nothing here yet.']; }
          return ['{calm}The process. ' + plural(D.method.length, 'step') + '. ' + list(D.method.map(function (m) { return m.title; }), 6) + '.'];
        case 'certificates':
          if (!D.certs.length) { return ['No certificates have been uploaded yet.']; }
          return ['{calm}' + plural(D.certs.length, 'certificate') + '. ' + list(D.certs, 4) + '.', 'Click one to look closer.'];
        case 'docs':
          if (!D.docs) { return ['Nothing in the docs yet.']; }
          return ['{calm}' + D.docs.title + (D.docs.pages ? ', ' + plural(D.docs.pages, 'page') : '') + '. ' + plural(D.docs.engs.length, 'machine') + ' tested. ' + plural(D.docs.total, 'finding') + '.', 'Open a finding. Read what it was. Then read the fix.'];
        case 'shell': return ['{wry}The terminal. Type help. Or press a button if you\'d rather not type. ...Or type sudo hack.'];
        case 'contact':
          return [D.email ? '{calm}Email ' + who + ': ' + D.email + '. Or use the form.' : '{calm}Use the form. It goes straight to him.'];
        default: return [];
      }
    }

    // ------------------------------------------------------------ the tour
    // mode: 'intro' (fresh start), 'resume' (picking up after a pause) or '' (skipping ahead)
    function tourFlow(id, start, mode) {
      tourActive = true; everToured = true; resumeIndex = -1; tourIndex = start - 1;
      var p = Promise.resolve();
      if (mode === 'resume') { p = p.then(function () { return say(id, pick(['{calm}Okay. Where were we.', '{calm}Right. Back to it.'])); }); }
      else if (mode === 'intro') { p = p.then(function () { return say(id, "{calm}Okay. Follow me. I'll talk. You watch. If it's too much, pause me. I won't take it personally. ...I'll take it a little personally."); }); }

      function stepLoop(i) {
        if (i >= STEPS.length) { return Promise.resolve(); }
        var step = STEPS[i];
        if (!hasView(step.view)) { return stepLoop(i + 1); }
        tourIndex = i;
        return goTo(id, step.view).then(function () {
          var beats = step.beats();
          return (function beatLoop(j) {
            if (j >= beats.length) { return Promise.resolve(); }
            live(id);
            var bt = beats[j];
            spot(bt.spot || null);
            if (bt.act) { try { bt.act(); } catch (e) { /* ignore */ } }
            return say(id, bt.t).then(function () { return beatLoop(j + 1); });
          })(0);
        }).then(function () { unspot(); return stepLoop(i + 1); });
      }
      return p.then(function () { return stepLoop(start); }).then(function () {
        tourActive = false; tourIndex = -1; unspot();
        return say(id, "{low}That's the tour. Thanks for listening. Most people don't.");
      }).then(function () {
        return say(id, "{calm}I'll stay here. If you want to know something, ask. Skills. Projects. Certificates. How to reach " + who + ". Or ask for a joke. ...I have a few. Don't expect much.");
      }).then(function () { live(id); setChips(menuChips()); });
    }
    function startTour() { runFlow(function (id) { return tourFlow(id, 0, 'intro'); }); }
    function continueTour() {
      var i = resumeIndex >= 0 ? resumeIndex : 0;
      runFlow(function (id) { return tourFlow(id, i, 'resume'); });
    }
    function stopTour() {
      tourActive = false; resumeIndex = -1;
      runFlow(function (id) {
        return say(id, '{calm}Okay. Stopping. No hard feelings. Explore on your own. Or ask me something.').then(function () { live(id); setChips(menuChips()); });
      });
    }
    function menuChips() {
      var chips = [['Take the tour', function () { submit('tour'); }], ['Skills', function () { submit('skills'); }],
        ['Projects', function () { submit('projects'); }]];
      if (D.docs) { chips.push(['Pentest report', function () { submit('report'); }]); }
      chips.push(['Contact', function () { submit('contact'); }], ['Tell me a joke', function () { submit('joke'); }]);
      return chips;
    }
    function resumeChips() { return [['Continue the tour', continueTour], ['Stop the tour', stopTour]]; }

    // ------------------------------------------------------------ small talk, jokes, chatter
    var jokes = bag([
      'Why do programmers prefer dark mode? Because light attracts bugs.',
      "There are only 10 kinds of people: those who understand binary and those who don't.",
      "I'd tell you a UDP joke, but you might not get it.",
      'A SQL query walks into a bar, walks up to two tables and asks: can I join you?',
      'Why was the computer cold? It left its Windows open.',
      "What's a hacker's favorite season? Phishing season.",
      'Why did the developer go broke? He used up all his cache.',
      'How many hackers does it take to change a light bulb? None. They just tell you it is a hardware problem.',
      "I changed all my passwords to 'incorrect'. Now whenever I forget one, my computer tells me: your password is incorrect."
    ]);
    var jokeTails = bag(['{wry}...That was supposed to be funny.', "{wry}I rehearsed that one. ...Not enough.", '{low}Yeah. I know.', "{wry}Laugh track not included. Want another?"]);
    var pokes = bag(["{tense}Don't touch the screen. ...I mean it.", '{wry}Yes? You rang?', '{calm}I felt that. Somewhere in the pixels.',
      "{wry}That's my face. ...Technically it's a void.", "{calm}You can click all day. I'm not going anywhere.", '{tense}Careful. Everything on this page is watching you. ...Including me.']);
    var nudges = bag([
      "{calm}The tour is still there. I wrote the whole thing. At three in the morning. Obviously.",
      "{wry}No rush. I'll sit here and look intimidating. ...Or sad. It's the same hoodie.",
      '{calm}Turn the sound on. I talk better than I type.'
    ]);
    var general = bag([
      "{calm}Real hackers spend most of their time reading documentation. Nobody tells you that. ...It's mostly reading.",
      '{tense}Use a password manager. Turn on two-factor. Everywhere. It\'s boring. It works.',
      "{calm}Ask me anything. Skills. Projects. Certificates. Contact. I'm better at answering than people are at asking.",
      "{tense}Still here. Checking the perimeter. Everything looks secure. ...Mostly.",
      '{calm}Unclench your jaw. Drop your shoulders. ...Okay. Back to it.',
      '{wry}I run on coffee. By coffee I mean JavaScript. ...Same effect.',
      "{calm}There's a terminal on this site. Open the shell page. Say hi from me.",
      '{tense}If it sounds too good to be true, it\'s a phishing email. It\'s always a phishing email.',
      "{tense}Updates are annoying. Unpatched software is worse. ...Update your things."
    ].concat(finePointer ? ["{calm}Move your mouse. The sparks follow it. ...I like that. It's the closest thing I have to company.", "{wry}My eyes follow your cursor. It isn't creepy. ...It's a feature."] : []));
    var viewLines = {
      home: bag(["{calm}That desk is real 3D. Hover over it. It'll show you its screen.", "{wry}Click the desk and the screen jumps to the next command. Go on.", "{calm}Change pages and watch the tunnel behind this one. It feels like falling. ...It's just math."]),
      about: bag(["{calm}Reading the bio. Good. Always know who you're dealing with.", '{calm}Ask me about ' + who + '. I\'ll tell you what I know.']),
      skills: bag(["{calm}Pick a skill and ask me about it. I'll tell you where it lives.", '{wry}Hover over the cards. I tend to comment.']),
      projects: bag(["{calm}Click a screenshot. It opens big. I'll pretend I'm not looking.", '{calm}Ask me about a project by name. I know them all.']),
      methodology: bag(['{calm}Good process beats clever tricks. Every time.']),
      certificates: bag(['{calm}Click a certificate. Inspect it. I would.']),
      docs: bag(['{calm}Ask me about a finding by name. MR-F5. Or a machine. Kioptrix.', '{calm}Open a finding. See the impact. See the fix. Reading reports is half the job.', '{tense}Ask me which findings were critical. I remember all of them.']),
      shell: bag(["{wry}Type help. Or sudo hack. Don't overthink it.", '{calm}Tab completes commands. Real hackers are lazy. ...Efficient. We say efficient.']),
      contact: bag(['{calm}Say hi through the form. It opens your email app.'])
    };
    function nextChatter() {
      if (!everToured && !declined && quietCount < 5 && Math.random() < 0.6) { return nudges(); }
      var vb = viewLines[currentView()];
      if (vb && Math.random() < 0.5) { return vb(); }
      return general();
    }
    function scheduleChatter() {
      clearTimeout(chatterTimer);
      var delay = Math.min(22000 + quietCount * 8000, 60000) + rand(0, 6000);
      chatterTimer = setTimeout(chatterTick, delay);
    }
    function chatterTick() {
      scheduleChatter(); // always plan the next one first, so nothing below can stop the chatter for good
      if (!started || !chatterOn || minimized || paused || flowActive || tourActive || document.hidden || lightboxOpen()) { return; }
      if (document.activeElement === el.input && el.input.value) { return; }
      var line = nextChatter();
      if (!line) { return; }
      quietCount++;
      runFlow(function (id) { return say(id, line); }, { keepChips: true });
    }

    // ------------------------------------------------------------ answering questions
    var SECTION_WORDS = [
      ['skills', /\bskills?\b/], ['projects', /\bprojects?\b/], ['methodology', /\bmethod\w*\b/],
      ['certificates', /\b(certs?|certificates?|credentials?)\b/], ['docs', /\b(docs?|documentation|reports?|write ?ups?)\b/], ['shell', /\b(terminal|shell|console)\b/],
      ['contact', /\bcontact\b/], ['about', /\b(about|bio)\b/], ['home', /\b(home|homepage|top)\b/]
    ];
    var NAV_VERB = /\b(go|open|show|take|jump|visit|see|bring|switch|navigate|head|display|view|check)\b/;
    var SKILL_STOP = ['basic', 'basics', 'concepts', 'testing', 'security', 'fundamentals', 'awareness', 'analysis', 'documentation', 'reporting', 'assessment', 'web', 'and'];

    function findSkill(nq) {
      var best = null, bestLen = 0;
      D.cats.forEach(function (c) {
        c.items.forEach(function (item) {
          var cands = [norm(item), norm(item).replace(/ (basic|basics)$/, '')];
          item.split(/[\/&()\u2014\u2013]/).forEach(function (part) {
            var n = norm(part);
            if (n.length >= 2 && SKILL_STOP.indexOf(n) === -1) { cands.push(n); }
          });
          cands.forEach(function (cand) {
            if (cand && hasPhrase(nq, cand) && cand.length > bestLen) { best = { item: item, cat: c.name }; bestLen = cand.length; }
          });
        });
      });
      return best;
    }
    function findTool(nq) {
      for (var i = 0; i < tools.length; i++) {
        var n = norm(tools[i].name);
        if (hasPhrase(nq, n)) { return tools[i]; }
        var toks = n.split(' ');
        for (var j = 0; j < toks.length; j++) { if (toks[j].length >= 4 && hasPhrase(nq, toks[j])) { return tools[i]; } }
      }
      return null;
    }
    var PROJ_STOP = ['project', 'system', 'application', 'website', 'portfolio', 'platform', 'with', 'from', 'that', 'this', 'tool'];
    function findProject(nq) {
      var best = null, bestScore = 0;
      D.projects.forEach(function (p) {
        var t = norm(p.title);
        if (!t) { return; }
        if (hasPhrase(nq, t)) { if (100 > bestScore) { best = p; bestScore = 100; } return; }
        var toks = t.split(' ').filter(function (w) { return w.length >= 4 && PROJ_STOP.indexOf(w) === -1; });
        var hits = toks.filter(function (w) { return hasPhrase(nq, w); }).length;
        if (hits >= 2 || (hits === 1 && toks.length <= 2)) { if (hits > bestScore) { best = p; bestScore = hits; } }
      });
      return best;
    }

    function skillsAnswer() {
      var cs = D.cats.filter(function (c) { return c.items.length; });
      if (!cs.length) { return ['No skills are listed yet.']; }
      var lines = [poss(who).replace(/^the owner's$/, "The owner's") + ' toolbox: ' + plural(total, 'skill') + ' across ' + plural(cs.length, 'category', 'categories') + '.'];
      cs.slice(0, 5).forEach(function (c) { lines.push(c.name + ': ' + list(c.items, 5) + '.'); });
      if (cs.length > 5) { lines.push('Plus ' + plural(cs.length - 5, 'more category', 'more categories') + ' on the skills page.'); }
      return lines;
    }
    function projectsAnswer() {
      if (!D.projects.length) { return ['No projects are listed yet.']; }
      var lines = [D.projects.length === 1 ? "There's 1 project." : 'There are ' + D.projects.length + ' projects.'];
      D.projects.slice(0, 5).forEach(function (p) { lines.push(p.title + '. ' + firstSentence(p.desc, 130)); });
      if (D.projects.length > 5) { lines.push('And ' + plural(D.projects.length - 5, 'more') + ' on the projects page.'); }
      return lines;
    }
    function contactAnswer(hiring) {
      var lines = [];
      if (hiring) { lines.push("{calm}Looking to hire someone? Or collaborate? ...Then you're in the right place."); }
      if (D.email) { lines.push('The best way is email. ' + D.email + '.'); }
      if (D.social.length) { lines.push('You can also find ' + who + ' on ' + list(D.social.map(function (s) { return s.label; })) + '.'); }
      lines.push('Or use the contact form. It only lets humans through. ...Supposedly.');
      return lines;
    }
    function bioAnswer() {
      var lines = [];
      if (D.name) { lines.push(D.name + (D.tagline ? '. ' + D.tagline + '.' : '.')); }
      if (D.location) { lines.push('Based in ' + D.location + '.'); }
      if (D.about) { lines.push(ownWords() + brief(D.about, 230).text); }
      if (!lines.length) { lines.push('The profile is still empty.'); }
      return lines;
    }
    function helpAnswer() {
      return ["{calm}I'm Byte. I live in the page. I'm one of the quiet ones.",
        'I can give you the tour. Explain the desk on the home page. Tell you about the skills, the projects, the methodology, the certificates' + (D.docs ? ', the pentest report' : '') + ', and how to reach him. Take you to any page. Or tell a joke.',
        'Try typing: skills. Open projects. Tell me about Hydra. How do I reach ' + who + '. Or tour.'];
    }

    var UNSAFE_A = /\b(hack|hacking|crack|cracking|break into|steal|ddos|dox|doxx|spy on|ransomware|malware|keylogger|phish|phishing)\b.*\b(account|accounts|facebook|instagram|tiktok|wifi|wi fi|my ex|someone|somebody|girlfriend|boyfriend|neighbor|neighbour|bank|phone|school|crush)\b/;
    var UNSAFE_B = /\b(teach me to hack|how to hack|how do i hack|hack into|write a (virus|malware|ransomware|keylogger)|make a (virus|malware|ransomware|keylogger))\b/;

    // ---- the pentest report: findings, machines, severity, fixes, the PDF
    var DOC_WORDS = /\b(pen ?tests?|penetration|vulnerabilit\w*|findings?|reports?|vulnhub|ctf|remediation|severity|critical|write ?ups?|engagements?|rooted|docs?|documentation)\b/;
    var FINDING_TOPICS = [
      [/\b(suid|set uid)\b/, 'MR-F5'], [/\b(theme editor|404 php)\b/, 'MR-F3'], [/\b(openfuck|mod ssl|buffer overflow)\b/, 'KIO-F2'],
      [/\b(ptrace|kmod)\b/, 'KIO-F3'], [/\b(samba|smb|null session|trans2open)\b/, 'KIO-F1'],
      [/\b(username enumeration|verbose (login )?errors?)\b/, 'MR-F1'], [/\b(lockout|rate limiting|credential hygiene|weak credentials?)\b/, 'MR-F2'],
      [/\b(world readable|password hash|md5)\b/, 'MR-F4']
    ];
    var DOC_FOLLOWUP = /\b(remediation|fix|fixes|roadmap|patch|prevent|mitigat\w*|legal|legit|authori[sz]ed|safe|ethical|pdf|download)\b|\btools? (were |was |did |are )?(used|use)\b/;
    function findingLines(f) {
      return [f.id + ', ' + f.sev + ' severity, from ' + f.eng.name + ': ' + f.title + '.', f.desc, 'Impact: ' + f.impact, 'The fix: ' + f.fix];
    }
    function engBase(e) { return norm(e.name.split(':')[0]); }
    function docsAnswer(q, R, nav) {
      var d = D.docs;
      if (!d) { return null; }
      function T(re) { return re.test(q); }
      var fnd = null, eng = null;
      d.findings.forEach(function (f) { if (!fnd && hasPhrase(q, norm(f.id))) { fnd = f; } });
      if (!fnd) {
        FINDING_TOPICS.forEach(function (t) {
          if (fnd || !t[0].test(q)) { return; }
          d.findings.forEach(function (f) { if (!fnd && f.id === t[1]) { fnd = f; } });
        });
      }
      d.engs.forEach(function (e) { var b = engBase(e); if (!eng && b && hasPhrase(q, b)) { eng = e; } });
      // while the visitor is looking at the docs page, follow-ups like "how do I fix these" need no report word
      var onDocs = currentView() === 'docs' && T(DOC_FOLLOWUP);
      if (!fnd && !eng && !T(DOC_WORDS) && !onDocs) { return null; }
      if (!fnd && !eng && T(/\b(tour|continue|resume)\b/)) { return null; }
      function opts(chips) { var o = { chips: chips }; if (nav) { o.view = 'docs'; } return o; }
      var pageChip = ['Show me the docs page', function () { submit('open docs'); }];
      var engChips = d.engs.slice(0, 3).map(function (e) { return [e.name.split(':')[0], function () { submit(e.name.split(':')[0]); }]; });

      if (fnd) {
        var sib = fnd.eng.findings.filter(function (x) { return x !== fnd; }).slice(0, 2).map(function (x) { return [x.id, function () { submit(x.id); }]; });
        return R(findingLines(fnd), opts(sib.concat([pageChip])));
      }
      if (eng) {
        var base = engBase(eng), lines = [], listed = false;
        if (T(/\b(findings?|vulnerabilit\w*|issues?|bugs?|weakness\w*)\b/)) {
          lines.push(eng.name + ' has ' + plural(eng.findings.length, 'finding') + '.');
          eng.findings.slice(0, 6).forEach(function (f) { lines.push(f.id + ', ' + f.sev + ': ' + f.title + '.'); });
          lines.push('Ask me about any of them by ID for the details.');
          listed = true;
        } else {
          lines.push(eng.name + (eng.target ? ' (target ' + eng.target + ')' : '') + '. ' + eng.intro);
          if (eng.result) { lines.push('Result: ' + eng.result + '.'); }
          if (eng.steps.length) { lines.push('The path, in order: ' + list(eng.steps.map(function (st) { return st.title.toLowerCase(); })) + '.'); }
          lines.push(plural(eng.findings.length, 'finding') + ' came out of it. Ask for the findings and I will list them.');
        }
        var more = listed ? d.engs.filter(function (x) { return x !== eng; }).slice(0, 2).map(function (x) { return [x.name.split(':')[0], function () { submit(x.name.split(':')[0]); }]; })
          : [['Its findings', function () { submit('findings in ' + base); }]];
        return R(lines, opts(more.concat([pageChip])));
      }
      if (T(/\b(severity|severities|critical|worst|serious|dangerous|high|medium)\b/)) {
        var crit = d.findings.filter(function (f) { return f.sev === 'critical'; });
        var lines2 = [plural(d.total, 'finding') + ': ' + sevSummary(d.counts) + '.'];
        if (crit.length) { lines2.push('The critical ones: ' + list(crit.map(function (f) { return f.id + ' (' + f.title + ')'; })) + '.'); }
        return R(lines2, opts(crit.slice(0, 2).map(function (f) { return [f.id, function () { submit(f.id); }]; }).concat([pageChip])));
      }
      if (T(/\b(remediation|fix|fixes|roadmap|patch|prevent|mitigat\w*|defen[cs]e|recommend\w*)\b/)) {
        if (!d.roadmap.length) { return R(['No fix list is published yet.']); }
        var lines3 = ['The fix list, in priority order:'];
        d.roadmap.slice(0, 3).forEach(function (r, i) { lines3.push((i + 1) + '. ' + r.text + '.'); });
        if (d.roadmap.length > 3) { lines3.push('There are ' + d.roadmap.length + ' in total on the docs page.'); }
        return R(lines3, opts([pageChip]));
      }
      if (T(/\b(pdf|download|file)\b/) && d.pdf) {
        return R(['The full report is a PDF' + (d.pages ? ' with ' + plural(d.pages, 'page') : '') + '. It is on the docs page: open it in a new tab or download it.'], { view: 'docs', chips: [pageChip] });
      }
      if (T(/\b(tools?|software|used)\b/) && d.tools.length && (T(DOC_WORDS) || onDocs)) {
        return R(['Tools used in the report: ' + list(d.tools, 12) + '.'], opts(engChips));
      }
      if (T(/\b(legal|legit|authori[sz]ed|lab|safe|real (systems?|targets?)|ethical)\b/) && d.notice) {
        return R([d.notice], opts(engChips));
      }
      if (!T(DOC_WORDS)) { return null; }
      var gl = [d.title + (d.pages ? ', ' + plural(d.pages, 'page') : '') + '. ' + (firstSentence(d.summary, 200) || ''),
        plural(d.engs.length, 'machine') + ' tested: ' + list(d.engs.map(function (e) { return e.name; })) + '. ' + plural(d.total, 'finding') + ': ' + sevSummary(d.counts) + '.'];
      if (nav) { gl.unshift('There you go.'); }
      return R(gl, { view: nav ? 'docs' : undefined, chips: engChips.concat([pageChip]) });
    }

    // returns { lines, view?, chips?, pre?, tour? }
    function answer(rawQ) {
      var q = norm(rawQ);
      function has(re) { return re.test(q); }
      function R(lines, extra) { var r = { lines: lines }; for (var k in (extra || {})) { r[k] = extra[k]; } return r; }
      var tourChip = [['Take the tour', function () { submit('tour'); }]];

      if (!q) { return R(["{wry}Cat got your keyboard? Type something. Or tap a button."]); }

      if (has(UNSAFE_A) || has(UNSAFE_B)) {
        return R(["{tense}No. I only test systems I own. Or ones where someone gave me permission. In writing.",
          'If you want the legitimate side of this, ask me about the skills. The methodology. The certificates.']);
      }
      if (has(/\b(mute|be quiet|shut up|silence|stop talking|quiet please|hush)\b/) || q === 'quiet' || q === 'shh') {
        return R(['{low}Okay. Going quiet. Text only. Say talk... or hit the voice button, when you want me back.'],
          { pre: function () { setVoice(false); chatterOn = false; }, chips: 'none' });
      }
      if (has(/\b(unmute|voice on|keep talking|say something|talk to me|speak up)\b/) || q === 'talk' || q === 'speak') {
        return R(["{calm}I'm back. Voice is on."], { pre: function () { chatterOn = true; setVoice(true); } });
      }
      if (has(/^(stop|cancel|end tour|exit|quit)\b/)) {
        return R(['{calm}Okay. Stopping. No hard feelings.'], { pre: function () { tourActive = false; resumeIndex = -1; } });
      }
      if (has(/^(continue|resume|go on|keep going|carry on)\b/)) {
        if (resumeIndex >= 0) { return R([], { tour: 'continue' }); }
        return R(["{calm}There's nothing to continue. Do you want the tour?"], { chips: tourChip });
      }
      if (D.docs) {
        var dr = docsAnswer(q, R, has(NAV_VERB));
        if (dr) { return dr; }
      }
      if (has(/\b(tour|show me around|guide me|start over|replay|walk me through|show me everything)\b/)) { return R([], { tour: 'start' }); }

      if (has(/^(hi|hello|hey|yo|sup|hola|howdy|greetings|good morning|good afternoon|good evening)\b/)) {
        return R([pick(['{calm}Hello.', '{calm}Hey.', '{wry}Oh. Hi.']) + ' What do you want to know? Skills. Projects. Certificates. Contact.']);
      }
      if (has(/\bhow are you\b|\bhow r u\b|\bwhat s up\b|\bwhats up\b|\bhow s it going\b|\bhow is it going\b/)) {
        return R(["{wry}Functioning. Mostly. A little tired. ...Mostly of watching people reuse passwords. What do you need?"]);
      }
      if (has(/\b(are you|r u) (real|human|a bot|an ai|ai|a robot|alive|a person)\b|\bis this ai\b|\bchatgpt\b/)) {
        return R(["{calm}I'm a script. Hand-written JavaScript in a hoodie, modelled in 3D. No AI model behind me. I only know this portfolio. ...But I know it well."]);
      }
      if (has(/\b(thanks|thank you|thx|cheers|appreciate it)\b/) || q === 'ty') { return R(["{calm}Anytime. That's what the ghost in the machine is for."]); }
      if (has(/^(bye|goodbye|see you|see ya|cya)\b|\bgotta go\b/)) { return R(["{calm}Okay. I'll be here. Stay safe out there. ...Stay a little paranoid."], { chips: 'none' }); }
      if (has(/\b(joke|funny|make me laugh|laugh)\b/)) { return R(['{wry}' + jokes(), jokeTails()], { chips: [['Another one', function () { submit('joke'); }]].concat(menuChips().slice(1, 4)) }); }
      if (has(/\b(awesome|cool|amazing|great|love it|nice|impressive|sick)\b/) && q.split(' ').length <= 5) {
        return R(["{wry}Stop. You're making my pixels uncomfortable."]);
      }
      if (has(/\b(who|what) (are|r) (you|u)\b|\byour name\b|\bwho s this\b|\bwhat can you do\b|\bwhat do you do\b|\bhelp\b|\bcommands\b|\boptions\b/)) { return R(helpAnswer()); }

      // jump to a page
      if (has(NAV_VERB)) {
        for (var i = 0; i < SECTION_WORDS.length; i++) {
          if (SECTION_WORDS[i][1].test(q) && hasView(SECTION_WORDS[i][0])) {
            var v = SECTION_WORDS[i][0];
            return R(['{calm}Here.'].concat(quick(v)), { view: v });
          }
        }
      }

      // the 3D parts of the site
      if (has(/\b(3d|three d|workstation|desk|monitors?|keyboard|tunnel|zoom|webgl|three js|animations?|effects?)\b/)) {
        return R(["{calm}The home page has a desk. Real 3D. The middle screen types its own commands. nmap. gobuster. a hydra demo. The attack path from the report. Every key it presses lights up on the keyboard.",
          'Hover over it to move closer. Click to jump to the next command. The cards on the other pages have depth too. Tilt them with your mouse.'],
          { chips: [['Take me home', function () { submit('open home'); }]] });
      }

      // how the site itself was made
      if (has(/\b(tech stack|made with|built with|built using|powered by|framework|how did you build)\b/) ||
          has(/\bhow (was|is|did)\b.*\b(site|website|portfolio|page|3d)\b.*\b(made|built|build|coded|create\w*|work\w*)\b/)) {
        return R(["{calm}Plain HTML, CSS and JavaScript. No frameworks, no database. The desk, the tunnel, and me... all WebGL. three js, bundled locally. The cards get their depth from CSS. It\'s all static files. ...Less to break into."]);
      }

      // specific things first: a skill, a tool, a project
      var tl = findTool(q);
      if (tl) {
        var lines = tl.name === 'Hydra' || /hydra/i.test(tl.name)
          ? ["{tense}Hydra audits logins. It checks whether password policies hold up. The demo on this site is a simulation. Nothing real. Only ever test systems you own. Or have written permission to test."]
          : [tl.name + ': ' + (tl.tag || 'part of the toolkit') + '. You will find it in the toolkit on the skills page.'];
        return R(lines, { chips: [['Show me the toolkit', function () { submit('open skills'); }]] });
      }
      var sk = findSkill(q);
      if (sk) { return R(['{calm}' + sk.item + ' is in ' + poss(who) + ' toolbox. Filed under ' + sk.cat + '.', 'Ask about another one. Or say skills, for the whole list.'], { chips: [['Show me the skills page', function () { submit('open skills'); }]] }); }
      var pr = findProject(q);
      if (pr) {
        var pl = [pr.title + '. ' + (firstSentence(pr.desc, 220) || 'No description yet.')];
        var ln = linksNote(pr).trim();
        if (ln) { pl.push(ln); }
        return R(pl, { chips: [['Show me the projects page', function () { submit('open projects'); }]] });
      }

      if (has(/\b(skills?|stack|technolog\w*|tools?|toolkit|languages?|good at|expertise|abilities)\b|\bwhat can (he|she|they) do\b/)) {
        return R(skillsAnswer(), { chips: [['Show me the skills page', function () { submit('open skills'); }]] });
      }
      if (has(/\b(projects?|built|apps?|applications?)\b/)) {
        return R(projectsAnswer(), { chips: [['Show me the projects page', function () { submit('open projects'); }]] });
      }
      if (has(/\b(method\w*|process|workflow|approach|steps)\b/)) {
        if (!D.method.length) { return R(['The methodology section is empty for now.']); }
        return R(['The process, step by step: ' + list(D.method.map(function (m) { return m.title; }), 6) + '.', 'Want the details? I can take you there.'],
          { chips: [['Show me the methodology', function () { submit('open methodology'); }]] });
      }
      if (has(/\b(certs?|certificates?|credentials?|qualifications?|training|courses?|diploma|degree|education|studies)\b/)) {
        if (!D.certs.length) { return R(['No certificates have been uploaded yet.']); }
        return R(['On display: ' + list(D.certs, 5) + '.', 'Click one on the certificates page to zoom in.'], { chips: [['Show me the certificates', function () { submit('open certificates'); }]] });
      }
      if (has(/\b(social|linkedin|github|twitter|instagram|facebook|youtube|tryhackme|hack the box|links?|profiles?)\b/)) {
        if (!D.social.length) { return R(['No social links are listed yet. Email or the contact form is the way to go.']); }
        return R(['You can find ' + who + ' on ' + list(D.social.map(function (s) { return s.label; })) + '. The links are on the contact page.'], { chips: [['Take me to contact', function () { submit('open contact'); }]] });
      }
      if (has(/\b(contact|email|e mail|mail|reach|hire|hiring|job|jobs|employ\w*|recruit\w*|work with|collaborat\w*|message|get in touch|phone)\b/)) {
        return R(contactAnswer(has(/\b(hire|hiring|job|jobs|employ\w*|recruit\w*|work with|collaborat\w*)\b/)), { chips: [['Take me to contact', function () { submit('open contact'); }]] });
      }
      if (has(/\b(location|located|based|country|city|lives?|living)\b|\bwhere (is|does|do|are) (he|she|they|the owner)\b|\bwhere .* from\b/) ||
          (D.first && has(new RegExp('\\bwhere\\b.*\\b' + norm(D.first).replace(/[^a-z0-9]/g, '') + '\\b')))) {
        return R([D.location ? who + ' is based in ' + D.location + '.' : 'No location is listed.']);
      }
      if (has(/\b(terminal|shell|command|commands|hydra|demo|sudo)\b/)) {
        return R(['The terminal is a safe, simulated bash prompt. Type help for the commands, try hydra --demo, or if you are brave, sudo hack.'],
          { chips: [['Open the terminal', function () { submit('open terminal'); }]] });
      }
      if (has(/\b(password|passwords|2fa|mfa|security tip|stay safe|protect)\b/)) {
        return R(['My top three: use a password manager, turn on two-factor everywhere, and update your software. Boring, and it stops most attacks.']);
      }
      if (has(/\b(who is|who s|who are|tell me about|about)\b/) || (D.first && hasPhrase(q, norm(D.first))) || has(/\b(bio|background|introduce|owner|him|her)\b/)) {
        return R(bioAnswer(), { chips: [['Take me to the about page', function () { submit('open about'); }]] });
      }
      return R(["{wry}That one got past my firewall. I can talk about skills. Projects. Methodology. Certificates. How to reach him. Or ask me for a joke."]);
    }

    // user asked something (typed or tapped)
    function submit(text) {
      text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (!text) { return; }
      noteActivity();
      markGesture();
      suspendTour();
      var res = answer(text);
      if (res.tour === 'start') { runFlow(function (id) { return tourFlow(id, 0, 'intro'); }, { you: text }); return; }
      if (res.tour === 'continue') { var i = resumeIndex; runFlow(function (id) { return tourFlow(id, i, 'resume'); }, { you: text }); return; }
      runFlow(function (id) {
        if (res.pre) { res.pre(); }
        var p = res.view ? goTo(id, res.view) : Promise.resolve();
        res.lines.forEach(function (line) { p = p.then(function () { return say(id, line); }); });
        return p.then(function () {
          live(id);
          if (resumeIndex >= 0) { setChips(resumeChips()); }
          else if (res.chips === 'none') { clearChips(); }
          else { setChips(res.chips || menuChips()); }
        });
      }, { you: text });
    }

    // ------------------------------------------------------------ controls
    function syncUI() {
      if (!canSpeak) {
        el.voice.textContent = 'voice: n/a'; el.voice.disabled = true; el.voice.setAttribute('aria-pressed', 'false');
        el.voice.title = "This browser can't speak. Byte will type instead.";
      } else {
        el.voice.textContent = voiceOn ? 'voice: on' : 'voice: off';
        el.voice.setAttribute('aria-pressed', voiceOn ? 'true' : 'false');
      }
      el.pause.textContent = paused ? 'resume' : 'pause';
      el.pause.setAttribute('aria-pressed', paused ? 'true' : 'false');
      root.classList.toggle('is-min', minimized);
      el.avatar.setAttribute('aria-label', minimized ? 'Byte, the hacker guide, is hidden. Click to bring him back.' : 'Byte, the hacker guide. Click to poke him.');
    }
    function setVoice(on) {
      voiceOn = !!on && canSpeak;
      store('byte-voice', voiceOn ? '1' : '0');
      if (!voiceOn) { cancelSpeech(); }
      syncUI();
    }
    function setMin(on) {
      minimized = !!on;
      store('byte-min', minimized ? '1' : '0');
      if (minimized) { suspendTour(); interrupt(); clearChips(); }
      syncUI();
      drawAvatar(performance.now());
    }

    el.voice.addEventListener('click', function () { markGesture(); noteActivity(); setVoice(!voiceOn); });
    el.pause.addEventListener('click', function () { noteActivity(); paused = !paused; syncUI(); });
    el.skip.addEventListener('click', function () {
      noteActivity(); paused = false; syncUI();
      if (tourActive) {
        var next = tourIndex + 1;
        runFlow(function (id) { return tourFlow(id, next, ''); });
      } else {
        interrupt();
        if (resumeIndex >= 0) { setChips(resumeChips()); }
      }
    });
    el.hide.addEventListener('click', function () { noteActivity(); setMin(true); });
    el.ask.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = el.input.value;
      el.input.value = '';
      submit(v);
    });
    el.avatar.addEventListener('click', function () {
      markGesture(); noteActivity();
      if (minimized) {
        setMin(false);
        runFlow(function (id) {
          return say(id, resumeIndex >= 0 ? 'Welcome back! Want to pick the tour up where we left off?' : "I'm back! What can I do for you?").then(function () {
            live(id); setChips(resumeIndex >= 0 ? resumeChips() : menuChips());
          });
        });
      } else if (!flowActive) {
        runFlow(function (id) { return say(id, pokes()); }, { keepChips: true });
      }
    });

    // a page change that Byte did not cause: you clicked the menu or used the back button
    document.addEventListener('viewchange', function (e) {
      var v = e.detail;
      if (expectedView && v === expectedView) { expectedView = null; return; }
      expectedView = null;
      if (!started || minimized) { return; }
      noteActivity();
      var wasTour = tourActive, idx = stepIndexFor(v);
      suspendTour();
      if (wasTour && idx >= 0) { resumeIndex = idx; }
      var lines = quick(v);
      if (!lines.length) { return; }
      runFlow(function (id) {
        var p = Promise.resolve();
        lines.forEach(function (line) { p = p.then(function () { return say(id, line); }); });
        return p.then(function () {
          live(id);
          if (resumeIndex >= 0) { setChips(resumeChips()); }
          else if (!everToured) { setChips([['Take the tour', startTour]]); }
        });
      });
    });

    // Byte comments (once per item) on things you hover for a moment
    var hoverEl = null, hoverTimer = null, lastHover = 0, seen = [];
    var HOVER = [
      ['.skill-card', function (n) {
        var c = D.cats.filter(function (x) { return x.name === textOf(qs('h3', n)); })[0];
        return c && c.items.length ? '{calm}' + c.name + '. ' + plural(c.items.length, 'skill') + ' in there. ' + list(c.items.slice(0, 3)) + '.' : '';
      }],
      ['.project-card', function (n) {
        var t = textOf(qs('.project-body h3', n));
        var p = D.projects.filter(function (x) { return x.title === t; })[0];
        return p ? p.title + '. ' + firstSentence(p.desc, 150) : '';
      }],
      ['.tool-tile', function (n) {
        var name = textOf(qs('h4', n)), tag = textOf(qs('.tool-tag', n));
        if (!name) { return ''; }
        return /hydra/i.test(name) ? '{tense}Hydra. Login auditing. The demo here is only a simulation. Go ahead. Press it.' : '{calm}' + name + '. ' + (tag || 'Part of the toolkit') + '.';
      }],
      ['.method-step', function (n) {
        var t = textOf(qs('h3', n));
        return t ? '{calm}Step ' + textOf(qs('.step-num', n)) + '. ' + t + '.' : '';
      }],
      ['.finding', function (n) {
        var id = textOf(qs('.f-id', n));
        var f = D.docs ? D.docs.findings.filter(function (x) { return x.id === id; })[0] : null;
        return f ? '{tense}' + f.id + '. ' + f.sev + '. ' + f.title + '. Click to open it.' : '';
      }],
      ['.doc-cover', function () { return D.docs ? '{calm}The cover of the report. Click it. Take a closer look.' : ''; }],
      ['.cert-figure', function (n) { var t = textOf(qs('figcaption', n)); return t ? '{calm}' + t + '. Click it to look closer.' : ''; }],
      ['.hero-3d', function () { return '{calm}That\'s the workstation. Hover to get closer to the screen. Click to skip to the next command. All of it is simulated. Nothing real gets scanned.'; }],
      ['.hero-pic-wrap', function () { return D.name ? "{wry}That's " + D.name + '. Looking suitably mysterious.' : ''; }]
    ];
    function hoverTarget(t) {
      if (!t || !t.closest) { return null; }
      for (var i = 0; i < HOVER.length; i++) {
        var n = t.closest(HOVER[i][0]);
        if (n) { return { node: n, fn: HOVER[i][1] }; }
      }
      return null;
    }
    if (finePointer) {
      document.addEventListener('pointerover', function (e) {
        var h = hoverTarget(e.target);
        if (!h) { return; }
        if (h.node === hoverEl) { return; }
        clearTimeout(hoverTimer);
        hoverEl = h.node;
        hoverTimer = setTimeout(function () {
          if (hoverEl !== h.node) { return; }
          if (!started || !chatterOn || minimized || paused || flowActive || tourActive || lightboxOpen()) { return; }
          if (seen.indexOf(h.node) > -1 || Date.now() - lastHover < 15000) { return; }
          var line = '';
          try { line = h.fn(h.node); } catch (err) { line = ''; }
          if (!line) { return; }
          seen.push(h.node); lastHover = Date.now();
          runFlow(function (id) { return say(id, line); }, { keepChips: true });
        }, 900);
      });
      document.addEventListener('pointerout', function (e) {
        if (hoverTarget(e.target)) { clearTimeout(hoverTimer); hoverEl = null; }
      });
    }

    var lastAct = Date.now();
    ['pointerdown', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, function () { quietCount = 0; lastAct = Date.now(); }, { passive: true });
    });
    // on a wide screen, if nobody talks to him for a while on the home page, Byte tucks his panel away so the 3D desk is not covered
    setInterval(function () {
      if (!started || minimized || tourActive || flowActive || paused || window.innerWidth < 900 || currentView() !== 'home') { return; }
      if (Date.now() - lastAct > 22000 && document.activeElement !== el.input) { setMin(true); }
    }, 4000);

    // ------------------------------------------------------------ Byte: real 3D (js/byte3d.js) with a flat 2D fallback
    var byte3d = (window.Byte3D && window.Byte3D.attach) ? window.Byte3D.attach(el.canvas, {
      talking: function () { return speaking > 0; },
      mood: function () { return curMood; },
      // the mouth follows the actual voice: it moves while a phrase is being spoken and rests in the pauses between phrases
      talkLevel: function () {
        if (speaking <= 0) { return 0; }
        if (!voiceActive()) { return 0.8; }
        if (!uttActive) { return 0; }
        return Date.now() - lastBoundary < 150 ? 1 : 0.62;
      }
    }) : null;
    var ctx = (!byte3d && el.canvas.getContext) ? el.canvas.getContext('2d') : null; // flat 2D Byte only when 3D is unavailable
    var mouse = { x: 0, y: 0, has: false };
    void('pointermove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true; }, { passive: true });
    var blinkAt = 1500, blinkUntil = 0, motes = [];
    var moteGlyphs = '01{}<>/;$#%&=+';
    for (var m = 0; m < 8; m++) { motes.push({ x: rand(18, 142), y: rand(14, 150), g: moteGlyphs.charAt((Math.random() * moteGlyphs.length) | 0), s: rand(0.12, 0.34) }); }

    function rr(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    function drawAvatar(t) {
      if (byte3d) { byte3d.start(); return; }
      if (!ctx) { return; }
      var W = 160, H = 180, talk = speaking > 0;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // soft glow behind him
      var g = ctx.createRadialGradient(80, 84, 6, 80, 84, 88);
      g.addColorStop(0, 'rgba(0,255,156,' + (0.17 + 0.05 * Math.sin(t / 600)).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,255,156,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // eyes follow the mouse
      var dx = 0, dy = 0;
      if (mouse.has) {
        var r = el.canvas.getBoundingClientRect();
        if (r.width > 0) {
          dx = Math.max(-1, Math.min(1, (mouse.x - (r.left + r.width * 0.5)) / 420));
          dy = Math.max(-1, Math.min(1, (mouse.y - (r.top + r.height * 0.4)) / 320));
        }
      }
      if (t > blinkAt) { blinkUntil = t + 130; blinkAt = t + 2200 + Math.random() * 3200; }
      var eyeOpen = t < blinkUntil ? 0.15 : 1;
      var bob = Math.sin(t / (talk ? 120 : 650)) * (talk ? 1.6 : 1.1);

      ctx.save();
      ctx.translate(0, bob);
      // shoulders
      ctx.beginPath(); ctx.moveTo(6, 184); ctx.bezierCurveTo(10, 148, 38, 130, 80, 130); ctx.bezierCurveTo(122, 130, 150, 148, 154, 184); ctx.closePath();
      ctx.fillStyle = '#071a12'; ctx.fill(); ctx.strokeStyle = '#0f5a3b'; ctx.lineWidth = 1.5; ctx.stroke();
      // hood
      ctx.beginPath(); ctx.moveTo(34, 128); ctx.bezierCurveTo(22, 46, 50, 8, 80, 8); ctx.bezierCurveTo(110, 8, 138, 46, 126, 128);
      ctx.bezierCurveTo(112, 140, 48, 140, 34, 128); ctx.closePath();
      ctx.fillStyle = '#0a2218'; ctx.fill(); ctx.strokeStyle = '#0b8a55'; ctx.lineWidth = 2; ctx.stroke();
      // face in the shadow
      ctx.beginPath(); ctx.moveTo(50, 118); ctx.bezierCurveTo(42, 62, 58, 30, 80, 30); ctx.bezierCurveTo(102, 30, 118, 62, 110, 118);
      ctx.bezierCurveTo(98, 130, 62, 130, 50, 118); ctx.closePath();
      ctx.fillStyle = '#010503'; ctx.fill(); ctx.strokeStyle = 'rgba(0,255,156,0.25)'; ctx.lineWidth = 1; ctx.stroke();
      // visor
      rr(53, 64, 54, 17, 6); ctx.fillStyle = 'rgba(0,229,255,0.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(0,229,255,0.75)'; ctx.lineWidth = 1.2; ctx.stroke();
      // glowing eyes
      ctx.shadowColor = '#00ff9c'; ctx.shadowBlur = 0; ctx.fillStyle = '#00ff9c';
      var eh = Math.max(1, 6 * eyeOpen), ey = 72.5 + dy * 1.6 - eh / 2;
      rr(63 + dx * 2.6, ey, 10, eh, Math.min(2.5, eh / 2)); ctx.fill();
      rr(87 + dx * 2.6, ey, 10, eh, Math.min(2.5, eh / 2)); ctx.fill();
      ctx.shadowBlur = 0;
      // mouth: sound bars while he talks, a quiet line when he does not
      for (var i = 0; i < 7; i++) {
        var h = talk ? 2 + Math.abs(Math.sin(t / 62 + i * 1.9)) * 9 * (0.55 + 0.45 * Math.sin(t / 230 + i)) : 2;
        ctx.fillStyle = talk ? 'rgba(0,255,156,0.95)' : 'rgba(0,255,156,0.4)';
        ctx.fillRect(62 + i * 6, 101 - h / 2, 3.6, h);
      }
      // hoodie strings
      ctx.strokeStyle = '#0f5a3b'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(70, 131); ctx.lineTo(67, 148); ctx.moveTo(90, 131); ctx.lineTo(93, 148); ctx.stroke();
      // laptop (we see the back of the lid) with a pulsing logo
      rr(26, 152, 108, 34, 7); ctx.fillStyle = '#06140d'; ctx.fill(); ctx.strokeStyle = '#0b8a55'; ctx.lineWidth = 1.5; ctx.stroke();
      var pulse = 0.55 + 0.35 * Math.sin(t / 420);
      ctx.shadowColor = '#00ff9c'; ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(0,255,156,' + pulse.toFixed(2) + ')'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(80, 168, 6.5, 0, 6.2832); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(80, 161); ctx.lineTo(80, 175); ctx.moveTo(73, 168); ctx.lineTo(87, 168); ctx.stroke();
      ctx.shadowBlur = 0;
      // hands typing on the laptop
      var ty = Math.sin(t / (talk ? 85 : 380)) * (talk ? 1.4 : 0.6);
      ctx.fillStyle = '#0c281c'; ctx.strokeStyle = '#0f5a3b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(48, 153 + ty, 9, 5, 0, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(112, 153 - ty, 9, 5, 0, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.restore();

      // floating code glyphs
      ctx.font = '9px monospace';
      motes.forEach(function (mo) {
        if (!reduceMotion) { mo.y -= mo.s; if (mo.y < 4) { mo.y = 150; mo.x = rand(18, 142); mo.g = moteGlyphs.charAt((Math.random() * moteGlyphs.length) | 0); } }
        ctx.fillStyle = 'rgba(0,255,156,' + Math.max(0.06, Math.min(0.5, mo.y / 300)).toFixed(2) + ')';
        ctx.fillText(mo.g, mo.x, mo.y);
      });
    }

    var raf = 0, lastDraw = 0;
    function loop(t) {
      raf = 0;
      if (document.hidden) { return; }
      if (t - lastDraw >= 30) { lastDraw = t; drawAvatar(t); }
      raf = requestAnimationFrame(loop);
    }
    function startLoop() { if (byte3d) { byte3d.start(); return; } if (!raf && !reduceMotion) { raf = requestAnimationFrame(loop); } }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { startLoop(); } });

    // ------------------------------------------------------------ go! (after the boot screen is gone)
    function begin() {
      started = true;
      root.hidden = false;
      void root.offsetWidth;
      root.classList.add('is-in');
      syncUI();
      drawAvatar(performance.now());
      startLoop();
      scheduleChatter();
      if (minimized) { return; }
      runFlow(function (id) {
        return say(id, "{calm}Hey. I'm Byte. I live in this page. ...Don't worry. I'm one of the quiet ones.").then(function () {
          return say(id, '{calm}Do you want the tour of ' + whose + ' portfolio? I\'ll do the talking. You just watch.' + (canSpeak ? " Turn the sound on. I'm easier to listen to than to read." : ''));
        }).then(function () {
          live(id);
          setChips([['Start the tour', startTour], ['Not now', function () {
            declined = true;
            runFlow(function (id2) {
              return say(id2, "{calm}Okay. No problem. I'll be here. Ask me something... or just look around. People usually do both.").then(function () {
                live(id2); setChips([['Take the tour', startTour], ['Tell me a joke', function () { submit('joke'); }]]);
              });
            });
          }]]);
        });
      });
    }
    (function whenReady() {
      var boot = $('boot'), t0 = Date.now();
      (function check() {
        var showing = boot && !boot.hidden && !boot.classList.contains('is-done');
        if (!showing || Date.now() - t0 > 20000) { setTimeout(begin, 400); return; }
        setTimeout(check, 200);
      })();
    })();
  }
})();
