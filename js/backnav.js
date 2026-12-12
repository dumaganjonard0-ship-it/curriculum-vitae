// Back button + clean browser history for the page switching.
// - Every page you open is tagged in the browser history (history.state = { i: n }), so the site always knows if
//   there is a previous page of its own to go back to.
// - A small "< back" button sits at the top of every page except Home. It goes back one step (same as the browser's
//   Back button, and with the same jigsaw transition from js/puzzle.js); if you opened a page directly it goes Home.
// No dependencies; works with "reduce motion" too (the transition is simply skipped then).
(function () {
  'use strict';
  var main = document.querySelector('main');
  if (!main || !window.history || !history.replaceState) { return; }

  function activeName() { var a = document.querySelector('[data-view].is-active'); return a ? a.getAttribute('data-view') : 'home'; }
  var LABELS = { home: 'home', about: 'about', skills: 'skills', projects: 'projects', methodology: 'methodology', certificates: 'certs', docs: 'docs', shell: 'shell', contact: 'contact' };
  function label(n) { return LABELS[n] || n; }

  // ---- where are we in this visit's history? (idx 0 = the page the visitor landed on)
  var st = history.state, idx = (st && typeof st.i === 'number') ? st.i : 0, trail = [];
  trail[idx] = activeName();
  try { history.replaceState({ i: idx }, ''); } catch (e) { /* ignore */ }

  // ---- the button
  var bar = document.createElement('div');
  bar.className = 'backbar';
  bar.hidden = true;
  bar.innerHTML = '<button type="button" class="back-btn" id="back-btn"><span class="back-arrow" aria-hidden="true">&lsaquo;</span><span class="back-text"></span></button>';
  main.insertBefore(bar, main.firstChild);
  var btn = bar.firstChild, txt = btn.querySelector('.back-text');

  function render() {
    var name = activeName();
    bar.hidden = (name === 'home');
    var prev = idx > 0 ? trail[idx - 1] : null;
    txt.textContent = prev ? 'back to ' + label(prev) : (idx > 0 ? 'back' : 'home');
    btn.setAttribute('aria-label', prev ? 'Go back to ' + label(prev) : (idx > 0 ? 'Go back' : 'Go to home'));
  }

  // every page change: a new page = one step forward (and forgets any "forward" pages); back/forward = read our tag
  document.addEventListener('viewchange', function (e) {
    var name = (e && e.detail) || activeName(), s = history.state;
    if (s && typeof s.i === 'number') { idx = s.i; }                     // the visitor stepped back / forward
    else { idx += 1; trail.length = idx; try { history.replaceState({ i: idx }, ''); } catch (x) { /* ignore */ } }
    trail[idx] = name;
    render();
  });

  btn.addEventListener('click', function () {
    if (idx > 0) { history.back(); return; }                              // same as the browser's Back button
    var a = document.createElement('a');                                  // nothing before this page: go Home (puzzle transition)
    a.href = '#top'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  });

  render();
})();
