// Jacob's 3D model: it builds, stays inside the Arena's vertex budget at low
// detail, and every triangle has finite positions and unit normals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildJacob, transform } from '../web/src/art/jacob3d.js';

function count(pose, detail) {
  let tris = 0, bad = 0;
  buildJacob({ tri(a, b, c, na, nb, nc) {
    tris++;
    for (const v of [...a, ...b, ...c]) if (!Number.isFinite(v)) bad++;
    for (const n of [na, nb, nc]) if (Math.abs(Math.hypot(...n) - 1) > 1e-6) bad++;
  } }, pose, transform({}), detail);
  return { tris, bad };
}

test('every action builds clean geometry', () => {
  for (const action of ['idle', 'goalie', 'swat', 'spin', 'thumbs', 'wave', 'walk']) {
    const r = count({ action, actionT: 0.5, t: 1.3, mask: action === 'goalie' }, 1);
    assert.ok(r.tris > 500, action + ' has geometry');
    assert.equal(r.bad, 0, action + ' is finite');
  }
});

test('low detail fits the Arena vertex budget', () => {
  const { tris } = count({ action: 'goalie', mask: true }, 1);
  assert.ok(tris * 3 < 40000, `${tris} triangles is too many for the prop list`);
});
