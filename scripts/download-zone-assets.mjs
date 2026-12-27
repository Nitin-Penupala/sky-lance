import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rawDir = path.resolve('.cache/raw-assets');
const outDir = path.resolve('public/assets');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const envContent = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const tokenMatch = envContent.match(/SKETCHFAB_API_TOKEN=(.+)/);
const token = tokenMatch ? tokenMatch[1].trim() : process.env.SKETCHFAB_API_TOKEN || '';
if (!token) {
  console.error('SKETCHFAB_API_TOKEN missing in .env');
  process.exit(1);
}

const ZONE_ASSETS = [
  { key: 'city_skyline', uid: 'b0035b8713b048bb8ddf311ee67c28c8', maxTex: 1024 },
  { key: 'destroyer', uid: 'f521d9c702284768adeeddef199389a0', maxTex: 1024 },
  { key: 'lighthouse', uid: 'f4c4bc0bdfe14e35bc08e6221a35802e', maxTex: 1024 },
];

for (const asset of ZONE_ASSETS) {
  const outGlb = path.join(outDir, `${asset.key}.glb`);
  const rawGlb = path.join(rawDir, `${asset.key}.raw.glb`);
  if (fs.existsSync(outGlb) && fs.statSync(outGlb).size > 1000) {
    console.log(`[skip] ${asset.key}.glb already exists`);
    continue;
  }
  console.log(`[fetch] ${asset.key} (${asset.uid}) ...`);
  const metaRes = await fetch(`https://api.sketchfab.com/v3/models/${asset.uid}/download`, {
    headers: { Authorization: `Token ${token}` },
  });
  if (!metaRes.ok) {
    console.error(`[error] ${asset.key} meta HTTP ${metaRes.status}`);
    continue;
  }
  const meta = await metaRes.json();
  const glbUrl = meta.glb?.url;
  if (!glbUrl) {
    console.error(`[error] no GLB url for ${asset.key}`);
    continue;
  }
  const binRes = await fetch(glbUrl);
  const buf = Buffer.from(await binRes.arrayBuffer());
  fs.writeFileSync(rawGlb, buf);
  console.log(`  raw ${(buf.length / 1048576).toFixed(2)} MB`);

  try {
    execFileSync(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['--yes', '@gltf-transform/cli', 'optimize', rawGlb, outGlb, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(asset.maxTex)],
      { stdio: 'inherit', shell: process.platform === 'win32' }
    );
    console.log(`  optimized -> ${(fs.statSync(outGlb).size / 1048576).toFixed(2)} MB`);
  } catch (err) {
    console.warn(`  fallback copy raw for ${asset.key}:`, err.message);
    fs.copyFileSync(rawGlb, outGlb);
  }
}
