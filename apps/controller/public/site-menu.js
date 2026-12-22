// shared header behaviour for the static pages (privacy/licensing) — the
// app's React header does the same job there; this keeps the bar + menu +
// theme switch working where React isn't running. External file because
// the asset CSP bans inline scripts.
(function () {
  var doc = document.documentElement;

  /* theme — same 'uqtheme' key the app uses */
  var saved = null;
  try { saved = localStorage.getItem('uqtheme'); } catch (e) {}
  var mq = matchMedia('(prefers-color-scheme: dark)');
  function apply(v) {
    var dark = v === 'dark' || (v !== 'light' && mq.matches);
    doc.dataset.theme = dark ? 'dark' : 'light';
    var btns = document.querySelectorAll('.theme-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', dark ? 'true' : 'false');
      btns[i].querySelector('.ic-moon').style.display = dark ? 'none' : '';
      btns[i].querySelector('.ic-sun').style.display = dark ? '' : 'none';
    }
  }
  apply(saved);
  mq.addEventListener('change', function () { if (!localStorage.getItem('uqtheme')) apply(null); });
  function toggle() {
    var dark = doc.dataset.theme !== 'light';
    var next = dark ? 'light' : 'dark';
    try { localStorage.setItem('uqtheme', next); } catch (e) {}
    apply(next);
  }
  var tb = document.querySelectorAll('.theme-btn');
  for (var i = 0; i < tb.length; i++) tb[i].onclick = toggle;

  /* menu */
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
