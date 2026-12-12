/* XG26 wear and tear: the in-between steps from polished to cardboard.
 *
 * The book loses polish a chapter at a time. Instead of jumping straight from
 * stationery to cardboard, panels pick up repairs gradually: sticky tape,
 * coffee-cup rings, glue blobs, mismatched cardboard patches, bubblegum and,
 * near the end, duct tape. Each kind starts at its own decay and adds more as
 * decay rises, so every chapter has a little more damage than the last.
 *
 *   window.XG26Wear.apply(element, decay, seed)
 *
 * draws the wear on a canvas laid over the element. Everything stays in the
 * element's padding band (and overhangs the edge), never over its text, so
 * contrast is untouched. Decorative only: no meaning, so colour is free.
 * Seeded, so a panel's damage is stable between renders. Classic script:
 * the storybook loads it and the game bridge loads it for every game.
 */
(function () {
  'use strict';
  if (window.XG26Wear) return;

  // When each kind of wear starts, and the decay step that adds one more.
  var KINDS = [
    { kind: 'tape',      from: 0.10, step: 0.12, max: 4 },
    { kind: 'coffee',    from: 0.22, step: 0.24, max: 3 },
    { kind: 'glue',      from: 0.32, step: 0.14, max: 4 },
    { kind: 'patch',     from: 0.42, step: 0.16, max: 3 },
    { kind: 'gum',       from: 0.52, step: 0.18, max: 3 },
    { kind: 'duct',      from: 0.68, step: 0.14, max: 3 }
  ];
  function counts(decay) {
    var out = {};
    KINDS.forEach(function (k) {
      out[k.kind] = decay < k.from ? 0 : Math.min(k.max, 1 + Math.floor((decay - k.from) / k.step));
    });
    return out;
  }

  function rng(seed) {
    var h = 2166136261;
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h += 0x6d2b79f5; var t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A spot on the element's edge: which side, how far along (0..1).
  function edgeSpot(r, w, h, avoid) {
    for (var tries = 0; tries < 12; tries++) {
      var side = Math.floor(r() * 4), t = 0.08 + r() * 0.84;
      var p = side === 0 ? { x: t * w, y: 0, nx: 0, ny: 1 } : side === 1 ? { x: w, y: t * h, nx: -1, ny: 0 }
        : side === 2 ? { x: t * w, y: h, nx: 0, ny: -1 } : { x: 0, y: t * h, nx: 1, ny: 0 };
      p.angle = side % 2 ? Math.PI / 2 : 0;
      if (!avoid.some(function (q) { return Math.hypot(q.x - p.x, q.y - p.y) < 70; })) { avoid.push(p); return p; }
    }
    return null;
  }
  function cornerSpot(r, w, h, avoid) {
    var order = [0, 1, 2, 3].sort(function () { return r() - 0.5; });
    for (var i = 0; i < 4; i++) {
      var c = order[i], p = { x: c % 2 ? w : 0, y: c > 1 ? h : 0 };
      p.angle = (c === 0 || c === 3) ? -Math.PI / 4 : Math.PI / 4;
      if (!avoid.some(function (q) { return Math.hypot(q.x - p.x, q.y - p.y) < 50; })) { avoid.push(p); return p; }
    }
    return null;
  }

  function tape(ctx, r, x, y, angle, band, duct) {
    var len = 46 + r() * 34, half = Math.min(band * 0.62, duct ? 11 : 9);
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle + (r() - 0.5) * 0.12);
    ctx.beginPath();
    ctx.moveTo(-len / 2, -half);
    for (var i = 0; i <= 4; i++) ctx.lineTo(-len / 2 + (i % 2 ? 3 : 0), -half + i * half / 2);
    ctx.lineTo(len / 2, half);
    for (var j = 0; j <= 4; j++) ctx.lineTo(len / 2 - (j % 2 ? 3 : 0), half - j * half / 2);
    ctx.closePath();
    ctx.fillStyle = duct ? 'rgba(150,156,158,0.95)' : 'rgba(238,228,190,0.72)'; ctx.fill();
    ctx.strokeStyle = duct ? 'rgba(90,96,98,0.7)' : 'rgba(160,140,90,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = duct ? 'rgba(200,205,206,0.5)' : 'rgba(255,255,255,0.35)';
    for (var k = -len / 2 + 6; k < len / 2 - 4; k += duct ? 4 : 9) { ctx.beginPath(); ctx.moveTo(k, -half + 2); ctx.lineTo(k + 2, half - 2); ctx.stroke(); }
    ctx.restore();
  }
  function coffee(ctx, r, p, band) {
    // Ring centred just outside the edge, so only an arc dips into the band.
    var R = 26 + r() * 16, cx = p.x - p.nx * (R - band * 0.85), cy = p.y - p.ny * (R - band * 0.85);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,78,38,0.07)'; ctx.fill();
    for (var i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(cx + (r() - 0.5) * 2, cy + (r() - 0.5) * 2, R - i * 1.5, r() * 6, r() * 6 + 4.5 + r() * 1.5);
      ctx.strokeStyle = 'rgba(112,70,32,' + (0.38 - i * 0.1) + ')'; ctx.lineWidth = 2.2 - i * 0.5; ctx.stroke();
    }
    ctx.restore();
  }
  function blob(ctx, r, x, y, rad, fill, shine, string) {
    ctx.save(); ctx.beginPath();
    for (var a = 0; a <= 12; a++) {
      var ang = a / 12 * Math.PI * 2, k = rad * (0.75 + r() * 0.35);
      if (a === 0) ctx.moveTo(x + Math.cos(ang) * k, y + Math.sin(ang) * k); else ctx.lineTo(x + Math.cos(ang) * k, y + Math.sin(ang) * k);
    }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x - rad * 0.3, y - rad * 0.3, rad * 0.28, rad * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = shine; ctx.fill();
    if (string) {
      ctx.beginPath(); ctx.moveTo(x + rad * 0.6, y); ctx.quadraticCurveTo(x + rad * 1.6, y + rad * 1.2, x + rad * 2.4, y - rad * 0.2);
      ctx.strokeStyle = fill; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.restore();
  }
  function patch(ctx, r, p, band) {
    var colors = ['#c49a64', '#b8895a', '#d4b07c', '#a87d4f', '#cfa36b'];
    var w = 54 + r() * 30, h = band * 1.7;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle + (r() - 0.5) * 0.1);
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'rgba(70,45,20,0.35)'; ctx.lineWidth = 1;
    for (var x = -w / 2 + 3; x < w / 2; x += 4) { ctx.beginPath(); ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(60,38,16,0.55)'; ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    tape(ctx, r, p.x + Math.cos(p.angle) * w * 0.45, p.y + Math.sin(p.angle) * w * 0.45, p.angle + Math.PI / 2, band, false);
  }

  // Gold corner flourishes: the polished book has four. As decay rises they
  // come off one by one (sticky tape takes their corners), and by the
  // cardboard chapters there are none.
  function flourishCount(decay) { return decay < 0.1 ? 4 : decay < 0.2 ? 3 : decay < 0.3 ? 2 : decay < 0.42 ? 1 : 0; }
  function flourish(ctx, x, y, sx, sy, size) {
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
    var s = size;
    ctx.strokeStyle = '#a8803e'; ctx.fillStyle = '#a8803e'; ctx.lineWidth = Math.max(1, s / 14); ctx.lineCap = 'round';
    // two scrolls running along each edge from the corner, curling inward
    [[1, 0], [0, 1]].forEach(function (d) {
      var ax = d[0], ay = d[1];
      ctx.beginPath();
      ctx.moveTo(s * 0.18, s * 0.18);
      ctx.bezierCurveTo(s * (0.18 + ax * 0.5), s * (0.18 + ay * 0.5), s * (0.18 + ax * 0.9 + ay * 0.22), s * (0.18 + ay * 0.9 + ax * 0.22),
        s * (0.18 + ax * 0.62 + ay * 0.3), s * (0.18 + ay * 0.62 + ax * 0.3));
      ctx.stroke();
      ctx.beginPath(); ctx.arc(s * (0.18 + ax * 0.6 + ay * 0.28), s * (0.18 + ay * 0.6 + ax * 0.28), s * 0.05, 0, Math.PI * 2); ctx.fill();
    });
    // a small lozenge on the corner
    ctx.beginPath(); ctx.moveTo(s * 0.18, s * 0.02); ctx.lineTo(s * 0.34, s * 0.18); ctx.lineTo(s * 0.18, s * 0.34); ctx.lineTo(s * 0.02, s * 0.18); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw(el, canvas, decay, seed) {
    var pad = 12, rect = el.getBoundingClientRect();
    var w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    var cs = getComputedStyle(el);
    var band = Math.max(10, Math.min(parseFloat(cs.paddingTop) || 16, parseFloat(cs.paddingLeft) || 16) - 3);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round((w + pad * 2) * dpr); canvas.height = Math.round((h + pad * 2) * dpr);
    canvas.style.width = (w + pad * 2) + 'px'; canvas.style.height = (h + pad * 2) + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, pad * dpr, pad * dpr);
    ctx.clearRect(-pad, -pad, w + pad * 2, h + pad * 2);
    // One random stream per kind, so raising the decay adds wear without
    // moving what was already there.
    var n = counts(decay), used = [], p, i, r;
    var key = seed + ':' + Math.round(w / 40) + 'x' + Math.round(h / 40) + ':';
    // Flourishes sit just inside the inner rule; they claim their corners
    // first, so tape goes to the corners they have already lost.
    var corners = [[0, 0, 1, 1], [w, 0, -1, 1], [w, h, -1, -1], [0, h, 1, -1]], f = flourishCount(decay);
    var fs = Math.min(42, Math.max(20, band * 1.7));
    for (i = 0; i < f; i++) {
      var c = corners[i];
      flourish(ctx, c[0] + c[2] * 3, c[1] + c[3] * 3, c[2], c[3], fs);
      used.push({ x: c[0], y: c[1] });
    }
    r = rng(key + 'patch');
    for (i = 0; i < n.patch; i++) if ((p = edgeSpot(r, w, h, used))) patch(ctx, r, p, band);
    r = rng(key + 'coffee');
    for (i = 0; i < n.coffee; i++) if ((p = edgeSpot(r, w, h, used))) coffee(ctx, r, p, band);
    r = rng(key + 'tape');
    for (i = 0; i < n.tape; i++) if ((p = i % 2 ? edgeSpot(r, w, h, used) : cornerSpot(r, w, h, used))) tape(ctx, r, p.x, p.y, p.angle, band, false);
    r = rng(key + 'duct');
    for (i = 0; i < n.duct; i++) if ((p = cornerSpot(r, w, h, used) || edgeSpot(r, w, h, used))) tape(ctx, r, p.x, p.y, p.angle, band, true);
    r = rng(key + 'glue');
    for (i = 0; i < n.glue; i++) if ((p = edgeSpot(r, w, h, used))) blob(ctx, r, p.x, p.y, Math.min(band * 0.75, 8 + r() * 4), 'rgba(250,248,232,0.62)', 'rgba(255,255,255,0.8)', r() < 0.4);
    r = rng(key + 'gum');
    for (i = 0; i < n.gum; i++) if ((p = edgeSpot(r, w, h, used))) blob(ctx, r, p.x, p.y, Math.min(band * 0.8, 9 + r() * 4), '#ef86b0', 'rgba(255,225,238,0.85)', r() < 0.6);
    void rect;
  }

  function apply(el, decay, seed) {
    if (!el) return;
    var d = Math.max(0, Math.min(1, Number(decay) || 0));
    var canvas = el.querySelector(':scope > canvas[data-wear]');
    var any = flourishCount(d) > 0 || KINDS.some(function (k) { return d >= k.from; });
    if (!any) { if (canvas) canvas.remove(); return; }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.setAttribute('data-wear', ''); canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;left:-12px;top:-12px;pointer-events:none;z-index:2';
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.appendChild(canvas);
    }
    var redraw = function () { draw(el, canvas, d, String(seed || el.id || 'wear')); };
    redraw();
    if (el._xgWear) el._xgWear.disconnect();
    if (window.ResizeObserver) { el._xgWear = new ResizeObserver(redraw); el._xgWear.observe(el); }
  }

  window.XG26Wear = { apply: apply, counts: counts, KINDS: KINDS };
})();
