// Static hosting: the contact form opens the visitor's email app instead of posting to PHP.
(function () {
  'use strict';
  var f = document.querySelector('.contact-form');
  if (!f) { return; }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = function (n) { return f.elements[n].value.trim(); };
    if (v('website')) { return; }
    location.href = 'mailto:' + f.dataset.mailto +
      '?subject=' + encodeURIComponent('Portfolio message from ' + v('name')) +
      '&body=' + encodeURIComponent(v('message') + '\n\n' + v('name') + ' <' + v('email') + '>');
  });
})();
