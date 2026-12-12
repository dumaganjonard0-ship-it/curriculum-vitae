// Caps every animation loop at about 30 frames per second.
(function () {
  var raf = window.requestAnimationFrame.bind(window), queue = new Map(), id = 0, last = 0, on = false;
  function step(t) {
    if (t - last < 32) { raf(step); return; }
    last = t; var run = queue; queue = new Map(); on = false;
    run.forEach(function (cb) { try { cb(t); } catch (e) { setTimeout(function () { throw e; }); } });
  }
  window.requestAnimationFrame = function (cb) { queue.set(++id, cb); if (!on) { on = true; raf(step); } return id; };
  window.cancelAnimationFrame = function (i) { queue.delete(i); };
})();
