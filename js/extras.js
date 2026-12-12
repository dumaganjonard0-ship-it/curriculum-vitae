// Navbar extras: the theme cube. Each press rolls the little 3D cube one face (= the next colour palette).
// The palette itself is handled by js/theme.js; every canvas and 3D scene listens for the 'themechange' event.
(function () {
  'use strict';
  var btn = document.getElementById('theme-btn');
  if (!btn) { return; }
  var cube = btn.querySelector('.cube');
  if (!window.Theme || !cube) { btn.hidden = true; return; }

  var rot = -window.Theme.index * 90; // face i sits at rotateX(i * 90deg); turning the cube by -i * 90deg shows it
  function applyRot() { cube.style.setProperty('--r', rot + 'deg'); }
  function label() {
    var t = window.Theme.current();
    btn.title = 'Theme: ' + t.name + ' (click for the next one)';
    btn.setAttribute('aria-label', 'Colour theme: ' + t.name + '. Press to change it.');
  }

  cube.style.transition = 'none'; applyRot(); void cube.offsetWidth; cube.style.transition = ''; // no roll on page load
  label();
  btn.addEventListener('click', function () {
    window.Theme.next();
    rot -= 90; applyRot(); label();
  });
})();
