// shared menu toggle for the static pages (privacy/licensing) — the app's
// React header does the same job there; this keeps the bar + menu working
// where React isn't running. External file because the asset CSP bans inline.
(function () {
  var mb = document.getElementById('menuBtn');
  var mn = document.getElementById('menu');
  var mc = document.getElementById('menuClose');
  if (!mb || !mn || !mc) return;
  mb.onclick = function () { mn.hidden = false; mb.setAttribute('aria-expanded', 'true'); };
  mc.onclick = function () { mn.hidden = true; mb.setAttribute('aria-expanded', 'false'); mb.focus(); };
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !mn.hidden) { mn.hidden = true; mb.setAttribute('aria-expanded', 'false'); }
  });
})();
