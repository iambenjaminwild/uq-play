/* Shared site chrome for the static pages (privacy/licensing).
 * Generates the same header + full-screen menu markup that SiteHeader.tsx
 * renders in the app — keep the two in sync. Styled by site-menu.css.
 * External file because the asset CSP bans inline scripts. */
(function () {
  var doc = document.documentElement;

  var ICONS = {
    moon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M6 .278a.77.77 0 0 1 .08.858 7.2 7.2 0 0 0-.878 3.46c0 4.021 3.278 7.277 7.318 7.277q.792-.001 1.533-.16a.79.79 0 0 1 .81.316.73.73 0 0 1-.031.893A8.35 8.35 0 0 1 8.344 16C3.734 16 0 12.286 0 7.71 0 4.266 2.114 1.312 5.124.06A.75.75 0 0 1 6 .278"/><path d="M10.794 3.148a.217.217 0 0 1 .412 0l.387 1.162c.173.518.579.924 1.097 1.097l1.162.387a.217.217 0 0 1 0 .412l-1.162.387a1.73 1.73 0 0 0-1.097 1.097l-.387 1.162a.217.217 0 0 1-.412 0l-.387-1.162A1.73 1.73 0 0 0 9.31 6.593l-1.162-.387a.217.217 0 0 1 0-.412l1.162-.387a1.73 1.73 0 0 0 1.097-1.097zM13.863.099a.145.145 0 0 1 .274 0l.258.774c.115.346.386.617.732.732l.774.258a.145.145 0 0 1 0 .274l-.774.258a1.16 1.16 0 0 0-.732.732l-.258.774a.145.145 0 0 1-.274 0l-.258-.774a1.16 1.16 0 0 0-.732-.732l-.774-.258a.145.145 0 0 1-.274 0l-.258-.774a1.16 1.16 0 0 0-.732-.732l-.774-.258c.346-.115.617-.386.732-.732z"/></svg>',
    sun: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 0a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 0m0 13a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 13m8-5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2a.5.5 0 0 1 .5.5M3 8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2A.5.5 0 0 1 3 8m10.657-5.657a.5.5 0 0 1 0 .707l-1.414 1.415a.5.5 0 0 1-.707-.708l1.414-1.414a.5.5 0 0 1 .707 0m-9.193 9.193a.5.5 0 0 1 0 .707L3.05 13.657a.5.5 0 0 1-.707-.707l1.414-1.414a.5.5 0 0 1 .707 0m9.193 2.121a.5.5 0 0 1-.707 0l-1.414-1.414a.5.5 0 0 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .707M4.464 4.465a.5.5 0 0 1-.707 0L2.343 3.05a.5.5 0 1 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .708"/></svg>',
    list: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M2.5 12a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5m0-4a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5m0-4a.5.5 0 0 1 .5-.5h10a.5.5 0 0 1 0 1H3a.5.5 0 0 1-.5-.5"/></svg>',
    x: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708-.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8z"/></svg>',
    info: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16"/><path d="m8.93 6.588-2.29.287-.082.38.45.083c.294.07.352.176.288.469l-.738 3.468c-.194.897.105 1.319.808 1.319.545 0 1.178-.252 1.465-.598l.088-.416c-.2.176-.492.246-.686.246-.275 0-.375-.193-.304-.533zM9 4.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0"/></svg>',
    help: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16"/><path d="M5.255 5.786a.237.237 0 0 0 .241.247h.825c.138 0 .248-.113.266-.25.09-.656.54-1.134 1.342-1.134.686 0 1.314.343 1.314 1.168 0 .635-.374.927-.965 1.371-.673.489-1.206 1.06-1.168 1.987l.003.217a.25.25 0 0 0 .25.246h.811a.25.25 0 0 0 .25-.25v-.105c0-.718.273-.927 1.01-1.486.609-.463 1.244-.977 1.244-2.056 0-1.511-1.276-2.241-2.673-2.241-1.267 0-2.655.59-2.75 2.286m1.557 5.763c0 .533.425.927 1.01.927.609 0 1.028-.394 1.028-.927 0-.552-.42-.94-1.029-.94-.584 0-1.009.388-1.009.94"/></svg>',
    shield: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M5.338 1.59a61 61 0 0 0-2.837.856.48.48 0 0 0-.328.39c-.554 4.157.726 7.19 2.253 9.188a10.7 10.7 0 0 0 2.287 2.233c.346.244.652.42.893.533q.18.085.293.118a1 1 0 0 0 .101.025 1 1 0 0 0 .1-.025q.114-.034.294-.118c.24-.113.547-.29.893-.533a10.7 10.7 0 0 0 2.287-2.233c1.527-1.997 2.807-5.031 2.253-9.188a.48.48 0 0 0-.328-.39c-.651-.213-1.75-.56-2.837-.855C9.552 1.29 8.531 1.067 8 1.067c-.53 0-1.552.223-2.662.524zM5.072.56C6.157.265 7.31 0 8 0s1.843.265 2.928.56c1.11.3 2.229.655 2.887.87a1.54 1.54 0 0 1 1.044 1.262c.596 4.477-.787 7.795-2.465 9.99a11.8 11.8 0 0 1-2.517 2.453 7 7 0 0 1-1.048.625c-.28.132-.581.24-.829.24s-.548-.108-.829-.24a7 7 0 0 1-1.048.625 11.8 11.8 0 0 1-2.517-2.453C1.928 10.487.545 7.169 1.141 2.692A1.54 1.54 0 0 1 2.185 1.43 63 63 0 0 1 5.072.56"/><path d="M9.5 6.5a1.5 1.5 0 0 1-1 1.415l.385 1.99a.5.5 0 0 1-.491.595h-.788a.5.5 0 0 1-.49-.595l.384-1.99a1.5 1.5 0 1 1 2-1.415"/></svg>',
    file: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M5 4a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zm-.5 2.5A.5.5 0 0 1 5 6h6a.5.5 0 0 1 0 1H5a.5.5 0 0 1-.5-.5M5 8a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zm0 2a.5.5 0 0 0 0 1h3a.5.5 0 0 0 0-1z"/><path d="M2 2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm10-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1"/></svg>',
    star: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z"/></svg>',
    arrow: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M15 8a.5.5 0 0 0-.5-.5H2.707l3.147-3.146a.5.5 0 1 0-.708-.708l-4 4a.5.5 0 0 0 0 .708l4 4a.5.5 0 0 0 .708-.708L2.707 8.5H14.5A.5.5 0 0 0 15 8"/></svg>',
    uq: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M14 0a.5.5 0 0 1 .5.5V2h.5a1 1 0 0 1 1 1v2H0V3a1 1 0 0 1 1-1h12.5V.5A.5.5 0 0 1 14 0M2 3.5a.5.5 0 1 0 1 0 .5.5 0 0 0-1 0m2 0a.5.5 0 1 0 1 0 .5.5 0 0 0-1 0m7.5.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1m1.5-.5a.5.5 0 1 0 1 0 .5.5 0 0 0-1 0M9.5 3h-3a.5.5 0 0 0 0 1h3a.5.5 0 0 0 0-1M6 10.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m-1.5.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1m7 1a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3m.5-1.5a.5.5 0 1 1-1 0 .5.5 0 0 1 1 0"/><path d="M0 6h16v8a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1zm2 4.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0m7 0a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0"/></svg>',
    download: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M.5 9.9a.5.5 0 0 1 .5.5v2.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5a.5.5 0 0 1 1 0v2.5a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2v-2.5a.5.5 0 0 1 .5-.5"/><path d="M7.646 11.854a.5.5 0 0 0 .708 0l3-3a.5.5 0 0 0-.708-.708L8.5 10.293V1.5a.5.5 0 0 0-1 0v8.793L5.354 8.146a.5.5 0 1 0-.708.708z"/></svg>',
    rocket: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M12.17 9.53c2.307-2.592 3.278-4.684 3.641-6.218.21-.887.214-1.58.16-2.065a3.6 3.6 0 0 0-.108-.563 2 2 0 0 0-.078-.23V.453c-.073-.164-.168-.234-.352-.295a2 2 0 0 0-.16-.045 4 4 0 0 0-.57-.093c-.49-.044-1.19-.03-2.08.188-1.536.374-3.618 1.343-6.161 3.604l-2.4.238h-.006a2.55 2.55 0 0 0-1.524.734L.15 7.17a.512.512 0 0 0 .433.868l1.896-.271c.28-.04.592.013.955.132.232.076.437.16.655.248l.203.083c.196.816.66 1.58 1.275 2.195.613.614 1.376 1.08 2.191 1.277l.082.202c.089.218.173.424.249.657.118.363.172.676.132.956l-.271 1.9a.512.512 0 0 0 .867.433l2.382-2.386c.41-.41.668-.949.732-1.526zm.11-3.699c-.797.8-1.93.961-2.528.362-.598-.6-.436-1.733.361-2.532.798-.799 1.93-.96 2.528-.361s.437 1.732-.36 2.531Z"/><path d="M5.205 10.787a7.6 7.6 0 0 0 1.804 1.352c-1.118 1.007-4.929 2.028-5.054 1.903-.126-.127.737-4.189 1.839-5.18.346.69.837 1.35 1.411 1.925"/></svg>',
  };

  function icon(name, size) {
    return '<span class="icon" style="width:' + size + 'px;height:' + size + 'px" aria-hidden="true">' + ICONS[name] + '</span>';
  }

  function themeBtn() {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'site-hdr-btn theme-btn';
    b.setAttribute('aria-pressed', 'false');
    return b;
  }

  /* build the chrome — same markup as SiteHeader.tsx */
  var header = document.createElement('header');
  header.className = 'site-header';
  /* sub-pages opt in with <body data-back> — same back button the app's
   * SiteHeader shows on its info pages, pinned to the header's left */
  if (document.body.hasAttribute('data-back')) {
    header.classList.add('has-back');
    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'site-hdr-btn site-back-btn';
    back.setAttribute('aria-label', 'Back');
    back.innerHTML = icon('arrow', 20);
    back.addEventListener('click', function () {
      var ref = document.referrer;
      if (ref && ref.indexOf(location.origin) === 0 && history.length > 1) history.back();
      else location.href = '/';
    });
    header.appendChild(back);
  }
  var hActions = document.createElement('div');
  hActions.className = 'site-hdr-actions';
  var themeA = themeBtn();
  var menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'site-hdr-btn';
  menuBtn.setAttribute('aria-label', 'Menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.innerHTML = icon('list', 22);
  hActions.appendChild(themeA);
  hActions.appendChild(menuBtn);
  header.appendChild(hActions);

  var nav = document.createElement('nav');
  nav.className = 'site-menu-full';
  nav.hidden = true;
  nav.setAttribute('aria-label', 'Site menu');
  var top = document.createElement('div');
  top.className = 'site-menu-top';
  var mActions = document.createElement('div');
  mActions.className = 'site-hdr-actions';
  var themeB = themeBtn();
  var closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'site-hdr-btn';
  closeBtn.setAttribute('aria-label', 'Close menu');
  closeBtn.innerHTML = icon('x', 20);
  mActions.appendChild(themeB);
  mActions.appendChild(closeBtn);
  top.appendChild(mActions);

  var body = document.createElement('div');
  body.className = 'site-menu-body';
  body.innerHTML =
    '<div class="site-brand-row">' +
      '<div class="site-brand" aria-label="UQ STAGE"><span class="wq">UQ</span><span class="ws">STAGE</span></div>' +
      '<span class="site-alpha">ALPHA</span>' +
    '</div>';
  var items = [
    ['/#/about', 'info', 'About UQ Stage'],
    ['/#/help', 'help', 'Help & joining'],
    ['/#/whatsnew', 'star', "What's new"],
  ];
  for (var i = 0; i < items.length; i++) {
    var a = document.createElement('a');
    a.className = 'site-menu-item';
    a.href = items[i][0];
    a.innerHTML = icon(items[i][1], 20) + ' ' + items[i][2];
    body.appendChild(a);
  }
  /* external — the host app guests can download for their own party */
  var sep = document.createElement('div');
  sep.className = 'site-menu-sep';
  sep.innerHTML = '<span>Host your own party</span>';
  body.appendChild(sep);
  var how = document.createElement('a');
  how.className = 'site-menu-item';
  how.href = '/#/host';
  how.innerHTML = icon('rocket', 20) + ' How to host';
  body.appendChild(how);
  var ext = [
    ['https://ultraqueue.benjaminwild.co.uk/', 'uq', 'UltraQueue'],
    ['https://ultraqueue.benjaminwild.co.uk/download.html', 'download', 'Download UQ'],
  ];
  for (var j = 0; j < ext.length; j++) {
    var ea = document.createElement('a');
    ea.className = 'site-menu-item';
    ea.href = ext[j][0];
    ea.target = '_blank';
    ea.rel = 'noopener';
    ea.innerHTML = icon(ext[j][1], 20) + ' ' + ext[j][2];
    body.appendChild(ea);
  }
  var sep2 = document.createElement('div');
  sep2.className = 'site-menu-sep';
  sep2.innerHTML = '<span>Privacy</span>';
  body.appendChild(sep2);
  var priv = document.createElement('a');
  priv.className = 'site-menu-item';
  priv.href = '/privacy.html';
  priv.innerHTML = icon('shield', 20) + ' Privacy';
  body.appendChild(priv);
  var foot = document.createElement('div');
  foot.className = 'site-menu-foot';
  body.appendChild(foot);
  nav.appendChild(top);
  nav.appendChild(body);

  document.body.prepend(nav);
  document.body.prepend(header);

  /* live build version — same "v0.3.5 · <commit>" line the app menu shows */
  fetch('/api/health').then(function (r) { return r.json(); }).then(function (j) {
    if (j.version) foot.textContent = 'v' + j.version + (j.commit ? ' · ' + j.commit : '');
  }).catch(function () {});

  /* theme — same 'uqtheme' key the app uses */
  var saved = null;
  try { saved = localStorage.getItem('uqtheme'); } catch (e) {}
  var mq = matchMedia('(prefers-color-scheme: dark)');
  var themeBtns = [themeA, themeB];
  function apply(v) {
    var dark = v === 'dark' || (v !== 'light' && mq.matches);
    doc.dataset.theme = dark ? 'dark' : 'light';
    for (var i = 0; i < themeBtns.length; i++) {
      themeBtns[i].setAttribute('aria-pressed', dark ? 'true' : 'false');
      themeBtns[i].setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
      themeBtns[i].innerHTML = icon(dark ? 'sun' : 'moon', 20);
    }
  }
  apply(saved);
  mq.addEventListener('change', function () { if (!localStorage.getItem('uqtheme')) apply(null); });
  function toggle() {
    var next = doc.dataset.theme !== 'light' ? 'light' : 'dark';
    try { localStorage.setItem('uqtheme', next); } catch (e) {}
    apply(next);
  }
  themeA.onclick = toggle;
  themeB.onclick = toggle;

  /* menu open/close — mirrors SiteHeader's animated close */
  var closing = false;
  function open() {
    nav.hidden = false;
    closing = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    var first = body.querySelector('.site-menu-item');
    if (first) first.focus();
  }
  function close() {
    if (closing) return;
    closing = true;
    nav.classList.add('closing');
    setTimeout(function () {
      nav.hidden = true;
      nav.classList.remove('closing');
      closing = false;
      menuBtn.setAttribute('aria-expanded', 'false');
    }, 170);
    menuBtn.focus();
  }
  menuBtn.onclick = open;
  closeBtn.onclick = close;
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !nav.hidden) close();
  });
})();
