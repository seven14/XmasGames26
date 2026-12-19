import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUserAgent, describeDevice, cleanDeviceInfo } from '../web/src/core/device-info.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

test('iPhone: names the OS and browser, admits the model is hidden', () => {
  assert.deepEqual(parseUserAgent(IPHONE), { browser: 'Safari 17.5', os: 'iOS 17.5', device: 'iPhone' });
  const d = describeDevice(cleanDeviceInfo({ ua: IPHONE, screen: [390, 844], dpr: 3, touch: 5 }));
  assert.match(d.phone, /exact model hidden/);
  assert.equal(d.screen, '390×844 @3x');
  assert.ok(d.note);
});

test('Android Chrome: model and OS version from hints win over the user agent', () => {
  const d = describeDevice(cleanDeviceInfo({ ua: PIXEL, model: 'Pixel 8', platform: 'Android', osVersion: '14.0.0', brands: 'Chromium 126.0.1, Google Chrome 126.0.1', mobile: true }));
  assert.equal(d.phone, 'Pixel 8');
  assert.equal(d.os, 'Android 14.0.0');
  assert.equal(d.browser, 'Google Chrome 126.0.1');
});

test('cleanDeviceInfo drops unknown fields, caps sizes and rejects junk', () => {
  assert.equal(cleanDeviceInfo('x'), null);
  assert.equal(cleanDeviceInfo({}), null);
  const c = cleanDeviceInfo({ ua: 'a'.repeat(5000), evil: '<script>', model: 'M<b>', screen: [1e9, 5] });
  assert.equal(c.ua.length, 220);
  assert.equal(c.evil, undefined);
  assert.equal(c.model, 'Mb');
  assert.equal(c.screen[0], 20000);
});
