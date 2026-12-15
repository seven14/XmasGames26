/* XG26 device orientation help. Classic script: the storybook loads it
 * directly and the game bridge loads it for every game.
 *
 *   window.XG26Orient.best(id)     'portrait', 'landscape' or 'any' for a
 *                                  game id, or for the storybook ('book')
 *   window.XG26Orient.badge(pref)  a small badge element for that preference,
 *                                  or null when the preference is 'any' or the
 *                                  device has no touch screen. It glitters
 *                                  while the screen is the wrong way round
 *                                  and sits still once it is right. It
 *                                  follows rotation on its own.
 *   window.XG26Orient.current()    'portrait' or 'landscape'
 *   window.XG26Orient.wanted()     true on touch devices (or with ?orient)
 *   window.XG26Orient.autoRotate() plain steps to turn on auto-rotate here
 *
 * The badge reads the same with colour taken away: the words change
 * ("Turn sideways" or "Landscape ✓"), the glittering badge has ✦ marks and a
 * dashed edge, and the settled one has a solid edge and a tick.
 * Styles are in css/glow.css, which both the page and the game frame load.
 */
(function () {
  'use strict';
  if (window.XG26Orient) return;

  // Which way up each game plays best. Change a line to change the badge.
  // Everything not listed is best held upright, like the book.
  var BEST = {
    'book': 'portrait',
    'santas-coming': 'landscape',      // refuses to run upright
    'parallel-parking': 'landscape',   // steering and drive under two thumbs
    'carol-skill-issues': 'landscape', // four pads in a row
    'ornament-pool': 'landscape',      // the whole arena in view
    'eula': 'any'                      // it asks for the wrong way round on purpose
  };
  function best(id) { return BEST[id] || 'portrait'; }

  var params = new URLSearchParams(location.search);
  function wanted() {
    return params.has('orient') || matchMedia('(pointer: coarse)').matches;
  }
  var query = matchMedia('(orientation: landscape)');
  function current() { return query.matches ? 'landscape' : 'portrait'; }

  var ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function autoRotate() {
    if (ios) return [
      'Swipe down from the top right corner of the screen to open Control Center. On an iPhone with a Home button, swipe up from the bottom edge instead.',
      'Find the button with a padlock inside a circular arrow. It is Portrait Orientation Lock.',
      'If it is lit up, tap it once so it is off. The screen can now turn sideways.'
    ];
    return [
      'Swipe down twice from the top of the screen to open Quick Settings.',
      'Find "Auto-rotate". On some phones it shows as "Portrait" or "Landscape" instead; tap it until it says Auto-rotate.',
      'If you cannot find it, tap the pencil or edit icon to add it to the panel.'
    ];
  }

  function svgPhone() {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '22'); s.setAttribute('height', '22');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'xg-orient-icon');
    var r = document.createElementNS(ns, 'rect');
    [['x', 7], ['y', 2], ['width', 10], ['height', 20], ['rx', 2.2], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', 2]]
      .forEach(function (a) { r.setAttribute(a[0], a[1]); });
    var d = document.createElementNS(ns, 'circle');
    [['cx', 12], ['cy', 19], ['r', 1], ['fill', 'currentColor']].forEach(function (a) { d.setAttribute(a[0], a[1]); });
    s.append(r, d);
    return s;
  }

  function badge(pref) {
    if (!pref || pref === 'any' || !wanted()) return null;
    var box = document.createElement('div');
    box.className = 'xg-orient';
    box.setAttribute('data-ui', 'orient-badge');
    box.setAttribute('data-pref', pref);
    box.setAttribute('role', 'status');
    var icon = svgPhone();
    var text = document.createElement('span'); text.className = 'xg-orient-text';
    var marks = document.createElement('span'); marks.className = 'xg-orient-marks'; marks.setAttribute('aria-hidden', 'true');
    marks.innerHTML = '<i>✦</i><i>✦</i><i>✦</i>';
    box.append(icon, text, marks);
    function update() {
      var ok = current() === pref;
      box.setAttribute('data-need', ok ? '0' : '1');
      text.textContent = ok ? (pref === 'landscape' ? 'Landscape ✓' : 'Upright ✓')
        : (pref === 'landscape' ? 'Turn sideways (landscape)' : 'Turn upright (portrait)');
      box.title = pref === 'landscape' ? 'This part plays best with the phone held sideways.' : 'This part plays best with the phone held upright.';
    }
    function tick() { if (!box.isConnected && box._seen) { query.removeEventListener('change', tick); return; } if (box.isConnected) box._seen = true; update(); }
    query.addEventListener('change', tick);
    update();
    return box;
  }

  window.XG26Orient = { best: best, badge: badge, current: current, wanted: wanted, autoRotate: autoRotate };
})();
