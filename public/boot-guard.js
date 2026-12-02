/* Boot guard: turns a silent black screen into a readable message.
   Classic same-origin script (allowed by CSP script-src 'self'); contains no secrets. */
(function () {
  var lastError = '';
  function remember(message) { if (message && !lastError) lastError = String(message).slice(0, 300); }
  window.addEventListener('error', function (e) { remember(e && e.message); });
  window.addEventListener('unhandledrejection', function (e) { remember(e && e.reason && (e.reason.message || e.reason)); });
  function show() {
    var root = document.getElementById('root');
    if (!root || root.childElementCount > 0 || document.getElementById('boot-error')) return;
    var detail = lastError || window.__primeBootError || 'The application did not start.';
    var box = document.createElement('div');
    box.id = 'boot-error';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'max-width:520px;margin:12vh auto;padding:24px;font:15px/1.6 system-ui,sans-serif;color:#e8e4da;background:#141414;border:1px solid #3a3426;border-radius:14px';
    var h = document.createElement('h2'); h.textContent = 'PRIME TUBE Admin could not start'; h.style.cssText = 'margin:0 0 8px;font-size:18px';
    var p = document.createElement('p'); p.textContent = 'Try a hard refresh. If this keeps happening, check that the latest deploy finished and that the Firebase environment variables were set before building.'; p.style.cssText = 'margin:0 0 12px;opacity:.85';
    var c = document.createElement('code'); c.textContent = detail; c.style.cssText = 'display:block;padding:10px;background:#0b0b0b;border-radius:8px;font-size:12px;word-break:break-word;color:#f5f5f5';
    var b = document.createElement('button'); b.textContent = 'Reload'; b.style.cssText = 'margin-top:14px;padding:10px 18px;border:0;border-radius:10px;background:#f5f5f5;color:#0a0a0a;font-weight:700;cursor:pointer';
    b.onclick = function () { location.reload(); };
    box.appendChild(h); box.appendChild(p); box.appendChild(c); box.appendChild(b); document.body.appendChild(box);
  }
  window.addEventListener('prime:boot-failed', show);
  setTimeout(show, 8000);
})();
