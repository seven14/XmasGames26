// Draws the home-screen icons (web/src/core/icon.js) into web/icons/.
// The PNGs are build output, not committed: npm run serve, npm run dev and
// the deploy workflow run this first.
import { mkdir, writeFile } from 'node:fs/promises';
import { ICON_SIZES, iconPNG } from '../web/src/core/icon.js';

const dir = new URL('../web/icons/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const size of ICON_SIZES) await writeFile(new URL(`${size}.png`, dir), await iconPNG(size));
console.log(`icons: ${ICON_SIZES.join(', ')} px written to web/icons/`);
