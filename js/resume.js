// Resume page: the print button (inline handlers are blocked by the site's CSP) + a little 3D tilt on the paper (screen only).
(function () {
  'use strict';
  var btn = document.getElementById('print-btn');
  if (btn) { btn.addEventListener('click', function () { window.print(); }); }
})();
