/* XG26 full screen and "Add to Home Screen" help. Classic script: the
 * storybook loads it directly and the game bridge loads it for every game.
 *
 *   window.XG26FS.mode()     'standalone' (opened from the home screen),
 *                            'api' (real full screen: Android, desktop, iPad)
 *                            or 'homescreen' (iPhone: Safari has no page
 *                            full screen, so the answer is the home screen)
 *   window.XG26FS.active()   true while full screen or standalone
 *   window.XG26FS.toggle()   enter or leave real full screen
 *   window.XG26FS.label()    the honest button text for the current state
 *   window.XG26FS.steps()    Add to Home Screen steps for this device
 *   window.XG26FS.on(fn)     call fn(isFullScreen) whenever full screen
 *                            starts or ends, however it happened (the
 *                            toggle, Esc, the back gesture); returns an off()
 *
 * Full screen ends whenever a page changes (book to game and back). Where
 * the browser shows no notice, the player's next tap on the new page turns it
 * back on. Android Chrome shows a "To exit full screen" bar on every entry,
 * so on Android it is not re-entered on its own (that bar would pop up after
 * every game and chapter); the Home Screen install is the way to stay full
 * screen there. Leaving full screen yourself (Esc, back gesture) turns it off.
 * It also adds the manifest and iPhone home-screen tags to the page.
 */
(function () {
  'use strict';
  if (window.XG26FS) return;
  var script = document.currentScript;
  var root = script && script.src ? new URL('../', script.src).href : './';
  var KEY = 'xg26.fullscreen';
  var de = document.documentElement;

  function head(tag, attrs) {
    var sel = tag + Object.keys(attrs).filter(function (k) { return k === 'name' || k === 'rel'; })
      .map(function (k) { return '[' + k + '="' + attrs[k] + '"]'; }).join('');
    if (document.head.querySelector(sel)) return;
    var n = document.createElement(tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    document.head.appendChild(n);
  }
  head('link', { rel: 'manifest', href: root + 'manifest.webmanifest' });
  head('link', { rel: 'apple-touch-icon', href: root + 'icons/180.png' });
  head('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
  head('meta', { name: 'apple-mobile-web-app-title', content: 'XG26' });

  var ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/.test(navigator.userAgent);
  function standalone() {
    // display-mode: fullscreen also matches a browser page in full screen,
    // so it only counts as the home-screen app when no element is full screen.
    return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches ||
      (matchMedia('(display-mode: fullscreen)').matches && !element());
  }
  function apiAvailable() {
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) && (de.requestFullscreen || de.webkitRequestFullscreen));
  }
  function element() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function mode() { return standalone() ? 'standalone' : apiAvailable() ? 'api' : 'homescreen'; }
  function active() { return standalone() || !!element(); }
  function remember(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {} }
  function wanted() { try { return localStorage.getItem(KEY) === '1'; } catch (_) { return false; } }

  function enter() {
    var req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!req) return Promise.resolve(false);
    try {
      var p = req.call(de, { navigationUI: 'hide' });
      return Promise.resolve(p).then(function () { remember(true); return true; }, function () { return false; });
    } catch (_) { return Promise.resolve(false); }
  }
  function leave() {
    remember(false);
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit && element()) { try { return Promise.resolve(exit.call(document)).then(function () { return true; }, function () { return false; }); } catch (_) {} }
    return Promise.resolve(true);
  }
  function toggle() { return element() ? leave() : enter(); }
  function label() {
    var m = mode();
    if (m === 'standalone') return 'Full screen: on (home screen app)';
    if (m === 'homescreen') return 'Full screen: add to Home Screen';
    return element() ? 'Exit full screen' : 'Full screen';
  }
  function steps() {
    if (ios) return [
      'Open this page in Safari.',
      'Tap the Share button (the square with an arrow pointing up). On iPhone it is at the bottom of the screen; on iPad, at the top.',
      'Scroll down and tap "Add to Home Screen". If you do not see it, tap "Edit Actions" first.',
      'Tap "Add". The XG26 ornament icon appears on your Home Screen.',
      'Open XG26 from that icon. It runs full screen with no Safari bars, and your progress comes with it.'
    ];
    if (android) return [
      'Open the Chrome menu (⋮, top right).',
      'Tap "Add to Home screen" or "Install app", then "Install".',
      'Open XG26 from the new icon. It runs full screen.'
    ];
    return ['Use the Full screen button, or your browser\'s install option, to play without browser bars.'];
  }

  var listeners = [];
  function on(fn) {
    listeners.push(fn);
    return function off() { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }
  function onChange() {
    if (!element() && !standalone()) remember(false);
    var now = !!element();
    listeners.slice().forEach(function (fn) { try { fn(now); } catch (_) {} });
  }
  document.addEventListener('fullscreenchange', onChange);
  document.addEventListener('webkitfullscreenchange', onChange);
  // Turned on before a page change? The next tap or key brings it back.
  if (wanted() && mode() === 'api' && !android) {
    var resume = function () {
      window.removeEventListener('pointerup', resume, true);
      window.removeEventListener('keydown', resume, true);
      if (!element() && wanted()) enter();
    };
    window.addEventListener('pointerup', resume, true);
    window.addEventListener('keydown', resume, true);
  }

  window.XG26FS = { mode: mode, active: active, toggle: toggle, enter: enter, leave: leave, label: label, steps: steps, on: on, isOn: function () { return !!element(); }, ios: ios, android: android };
})();
