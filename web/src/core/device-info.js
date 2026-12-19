// Describes a player's device for the admin view: browser, OS and phone model.
// Pure functions, shared by the client (collect) and the Worker (clean, label).
//
// What can be known: Chromium on Android reports the exact model and OS version
// through client hints. Safari and Firefox (so every iPhone and iPad) do not:
// the page can only see "iPhone" or "iPad", an OS version from the user agent
// (iOS freezes it at the real major version, minor often rounded), and the
// screen size, which narrows the model down but cannot name it.

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n);

// Read what the browser will tell us. Always resolves; missing fields are blank.
export async function collectDeviceInfo(win = globalThis) {
  const nav = win.navigator || {}, scr = win.screen || {};
  const out = {
    ua: str(nav.userAgent, 220),
    touch: Number(nav.maxTouchPoints) || 0,
    screen: [Math.round(scr.width) || 0, Math.round(scr.height) || 0],
    dpr: Math.round((win.devicePixelRatio || 1) * 100) / 100,
    lang: str(nav.language, 16),
    mem: Number(nav.deviceMemory) || 0,
    cores: Number(nav.hardwareConcurrency) || 0,
    gpu: !!nav.gpu,
    standalone: !!(nav.standalone || (win.matchMedia && win.matchMedia('(display-mode: standalone)').matches))
  };
  const data = nav.userAgentData;
  if (data) {
    out.brands = (data.brands || []).map(b => b.brand + ' ' + b.version).filter(b => !/Not.?A.?Brand/i.test(b)).join(', ');
    out.mobile = !!data.mobile;
    out.platform = str(data.platform, 30);
    if (typeof data.getHighEntropyValues === 'function') {
      try {
        const v = await data.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']);
        out.model = str(v.model, 60);
        out.osVersion = str(v.platformVersion, 30);
        if (v.fullVersionList) out.brands = v.fullVersionList.filter(b => !/Not.?A.?Brand/i.test(b.brand)).map(b => b.brand + ' ' + b.version).join(', ');
      } catch (_) { /* blocked: keep what we have */ }
    }
  }
  return out;
}

// Keep only known fields, with sizes capped. The Worker runs this on anything a client sends.
export function cleanDeviceInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const out = {
    ua: str(raw.ua, 220), brands: str(raw.brands, 160), platform: str(raw.platform, 30), model: str(raw.model, 60),
    osVersion: str(raw.osVersion, 30), lang: str(raw.lang, 16),
    screen: Array.isArray(raw.screen) ? [n(raw.screen[0], 20000), n(raw.screen[1], 20000)] : [0, 0],
    dpr: Math.min(10, Math.round((Number(raw.dpr) || 0) * 100) / 100), touch: n(raw.touch, 100),
    mem: n(raw.mem, 1024), cores: n(raw.cores, 1024),
    mobile: !!raw.mobile, gpu: !!raw.gpu, standalone: !!raw.standalone
  };
  return out.ua || out.platform || out.model ? out : null;
}

// Browser and OS names from the user agent. Order matters: Edge, Opera and
// Samsung Internet all say "Chrome", and every iOS browser says "Safari".
export function parseUserAgent(ua) {
  ua = String(ua || '');
  let browser = '', os = '', device = '';
  let m;
  if ((m = ua.match(/\b(CriOS|FxiOS|EdgiOS|OPiOS)\/([\d.]+)/))) browser = { CriOS: 'Chrome', FxiOS: 'Firefox', EdgiOS: 'Edge', OPiOS: 'Opera' }[m[1]] + ' ' + m[2].split('.')[0] + ' (iOS)';
  else if ((m = ua.match(/\bSamsungBrowser\/([\d.]+)/))) browser = 'Samsung Internet ' + m[1].split('.')[0];
  else if ((m = ua.match(/\b(?:EdgA?|Edg)\/([\d.]+)/))) browser = 'Edge ' + m[1].split('.')[0];
  else if ((m = ua.match(/\bOPR\/([\d.]+)/))) browser = 'Opera ' + m[1].split('.')[0];
  else if ((m = ua.match(/\bFirefox\/([\d.]+)/))) browser = 'Firefox ' + m[1].split('.')[0];
  else if ((m = ua.match(/\bChrome\/([\d.]+)/))) browser = 'Chrome ' + m[1].split('.')[0];
  else if ((m = ua.match(/\bVersion\/([\d.]+).*Safari/))) browser = 'Safari ' + m[1];
  if ((m = ua.match(/\b(iPhone|iPad|iPod)\b.*?OS (\d+)[_.](\d+)/))) { os = 'iOS ' + m[2] + '.' + m[3]; device = m[1]; }
  else if ((m = ua.match(/Android ([\d.]+)/))) {
    os = 'Android ' + m[1];
    const model = ua.match(/Android [\d.]+; ([^;)]+)/);
    if (model && !/^(K|Mobile|wv|U)$/.test(model[1].trim())) device = model[1].trim().replace(/ Build\/.*/, '');
  }
  else if (/\bCrOS\b/.test(ua)) os = 'ChromeOS';
  else if ((m = ua.match(/Windows NT ([\d.]+)/))) os = 'Windows ' + ({ '10.0': '10/11', '6.3': '8.1', '6.1': '7' }[m[1]] || m[1]);
  else if ((m = ua.match(/Mac OS X ([\d_.]+)/))) os = 'macOS ' + m[1].replace(/_/g, '.');
  else if (/Linux/.test(ua)) os = 'Linux';
  return { browser, os, device };
}

// One-line labels for the admin view, with an honest note on what is unknown.
export function describeDevice(info) {
  if (!info) return { phone: 'not reported', os: '', browser: '', screen: '', note: 'This device has not reported yet. It does on its next sync.' };
  const p = parseUserAgent(info.ua);
  let os = p.os;
  if (/android/i.test(info.platform) && info.osVersion) os = 'Android ' + info.osVersion.replace(/^"|"$/g, '');
  else if (/^(Windows|macOS|Linux|Chrome OS)$/i.test(info.platform) && info.osVersion && !os.includes(info.osVersion)) os = (info.platform + ' ' + info.osVersion).trim();
  const browser = info.brands && /Chrom|Edge|Opera|Brave/i.test(info.brands) ? (info.brands.split(', ').pop() || p.browser) : p.browser;
  const [w, h] = info.screen || [0, 0];
  const screen = w && h ? `${Math.min(w, h)}×${Math.max(w, h)} @${info.dpr || 1}x` : '';
  let phone = info.model || p.device;
  let note = '';
  if (/^(iPhone|iPad|iPod)$/.test(p.device)) {
    phone = p.device + ' (exact model hidden by Apple)';
    note = 'Apple does not reveal the model to web pages. The screen size narrows it down.';
  } else if (!phone) {
    phone = info.mobile || info.touch > 1 ? 'phone or tablet (model not reported)' : 'computer';
    if (info.touch > 1 && !info.mobile) note = 'Model not reported by this browser.';
  }
  return { phone, os, browser, screen, note };
}
