import fs from 'node:fs';
import path from 'node:path';

const srcCandidates = [
  path.resolve('node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'),
  path.resolve('node_modules/@babylonjs/havok/lib/umd/HavokPhysics.wasm'),
];
const destDir = path.resolve('public/wasm');
const dest = path.join(destDir, 'HavokPhysics.wasm');

fs.mkdirSync(destDir, { recursive: true });
for (const src of srcCandidates) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`[havok] copied ${src} -> ${dest} (${(fs.statSync(dest).size / 1024).toFixed(1)} KB)`);
    process.exit(0);
  }
}
console.warn('[havok] HavokPhysics.wasm not found in node_modules');
