// Byte's original voice: young American male (Andrew first), original pitch. Never a female voice.
(function () {
  var s = window.speechSynthesis;
  if (!s) { return; }
  var order = ['andrew', 'brian', 'ryan', 'eric', 'steffan', 'guy', 'christopher', 'roger', 'aaron', 'evan', 'nathan', 'tom', 'alex', 'david', 'mark', 'daniel', 'george', 'james', 'fred', 'male'];
  var all = s.getVoices.bind(s), speak = s.speak.bind(s);
  function rank(v) {
    for (var i = 0; i < order.length; i++) { if (new RegExp('\\b' + order[i] + '\\b', 'i').test(v.name)) { return i * 2 + (/natural|neural/i.test(v.name) ? 0 : 1) + (/natural|neural/i.test(v.name) ? 0 : 100); } }
    return -1;
  }
  function men() { return all().filter(function (v) { return /^en/i.test(v.lang) && rank(v) >= 0; }).sort(function (a, b) { return rank(a) - rank(b); }); }
  s.getVoices = men;
  s.speak = function (u) {
    if (u.volume !== 0) {
      var v = men()[0];
      if (!v) { setTimeout(function () { if (u.onend) { u.onend(); } }, 50); return; }
      u.voice = v; u.lang = v.lang;
    }
    speak(u);
  };
})();
