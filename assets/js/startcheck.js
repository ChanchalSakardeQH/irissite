// 3.34.1: if the page's main script can't start (a file missing or out of date on the server, an old copy in the
// browser's cache), say so instead of leaving "Loading…" on the screen. Plain script (not a module), so it runs even
// when the modules fail.
(function () {
  var errors = [];
  window.addEventListener('error', function (e) {
    var m = (e && (e.message || (e.error && e.error.message))) || '';
    var src = e && e.target && e.target.src ? ' (' + String(e.target.src).split('/').pop() + ')' : '';
    if (m || src) errors.push((m || 'A script could not be loaded') + src);
  }, true);
  window.addEventListener('load', function () {
    setTimeout(function () {
      var el = document.getElementById('gate') || document.getElementById('msg');
      // 3.35: only when "Loading…" is still showing (the print page hides it, with its text, once the documents are shown)
      if (!el || el.hidden || el.closest('[hidden]') || !el.offsetParent || !/^\s*Loading/.test(el.textContent || '')) return;
      var docs = document.getElementById('docs');
      if (docs && docs.children.length) return;
      // 3.48.1: the page's code is running but waiting (slow connection): the slow-step note says so, not this
      if (window.ssStep && !errors.length) return;
      var box = document.createElement('div');
      box.className = 'callout warn-note';
      box.setAttribute('role', 'alert');
      box.innerHTML = '<h2>The page didn’t start</h2><p>Please press <b>Ctrl + F5</b> (on a phone: close and reopen the page) to load the latest version. '
        + 'If this message comes back, the website files on the server are incomplete — tell the person who maintains the website, with the line below.</p>'
        + '<p class="muted small-note" id="startcheck-detail"></p>';
      el.replaceWith(box);
      document.getElementById('startcheck-detail').textContent = errors.length ? errors.slice(0, 3).join(' · ') : 'No error was reported by the browser.';
    }, 12000);
  });
  // 3.48.1: a step that takes too long (a slow or blocked connection to the website or to Google's sign-in servers):
  // say which, without waiting for the whole page to finish loading.
  var WHERE = {
    'data file': 'the website server (GitHub Pages)',
    'sign-in service': 'Google’s servers (gstatic.com / Firebase); an ad-blocker, antivirus or office / college network can block them',
    'who is signed in': 'Google’s sign-in servers (Firebase); an ad-blocker, antivirus or office / college network can block them'
  };
  function slowCheck() {
    var el = document.getElementById('gate');
    if (!el || el.hidden || !/^\s*Loading/.test(el.textContent || '') || document.getElementById('slow-note')) return;
    var st = window.ssStep || { step: '(the website files)', at: 0 }, secs = st.at ? Math.round((Date.now() - st.at) / 1000) : 0, where = 'the website server (GitHub Pages)';
    for (var k in WHERE) if (st.step.indexOf(k) >= 0) where = WHERE[k];
    var box = document.createElement('div');
    box.className = 'callout warn-note'; box.id = 'slow-note'; box.setAttribute('role', 'status');
    box.innerHTML = '<p><b>Still loading.</b> Waiting for <span id="slow-step"></span>' + (secs ? ' for ' + secs + ' seconds' : '') + ': this comes from <span id="slow-where"></span>.</p>'
      + '<p class="small-note">Try: <b>Ctrl + F5</b>; another browser or a private window; mobile data instead of Wi-Fi; pausing the ad-blocker for this site. If it stays, send a screenshot of this box (and of <b>F12 → Console</b>) to the person who maintains the website.</p>';
    el.after(box);
    document.getElementById('slow-step').textContent = st.step.replace(/[()]/g, '');
    document.getElementById('slow-where').textContent = where;
    // gone as soon as the page moves on
    var t = setInterval(function () { if (el.hidden || !/^\s*Loading/.test(el.textContent || '')) { box.remove(); clearInterval(t); } }, 1000);
  }
  document.addEventListener('DOMContentLoaded', function () { setTimeout(slowCheck, 15000); setTimeout(function () { var b = document.getElementById('slow-note'); if (b) b.remove(); slowCheck(); }, 45000); });
})();
