// Byte speaks with a male voice only. No male voice on the device = he types silently.
(function () {
  var s = window.speechSynthesis;
  if (!s) { return; }
  var male = /\b(andrew|brian|ryan|eric|steffan|guy|christopher|roger|aaron|evan|nathan|tom|alex|david|mark|daniel|george|james|fred|male)\b/i;
  var all = s.getVoices.bind(s), speak = s.speak.bind(s);
  function men() { return all().filter(function (v) { return /^en/i.test(v.lang) && male.test(v.name); }); }
  s.getVoices = men;
  s.speak = function (u) {
    if (u.volume !== 0) {
      var v = men()[0];
      if (!v) { setTimeout(function () { if (u.onend) { u.onend(); } }, 50); return; }
      if (!u.voice || !male.test(u.voice.name)) { u.voice = v; u.lang = v.lang; }
      u.pitch = Math.min(u.pitch, 0.9);
    }
    speak(u);
  };
})();
