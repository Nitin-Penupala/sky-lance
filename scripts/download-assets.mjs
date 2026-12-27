import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rawDir = path.resolve('.cache/raw-assets');
const outDir = path.resolve('public/assets');
const envDir = path.resolve('public/env');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(envDir, { recursive: true });
fs.mkdirSync(path.resolve('public/audio/music'), { recursive: true });

const envContent = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const tokenMatch = envContent.match(/SKETCHFAB_API_TOKEN=(.+)/);
const token = tokenMatch ? tokenMatch[1].trim() : process.env.SKETCHFAB_API_TOKEN || '';

if (!token) {
  console.error('SKETCHFAB_API_TOKEN missing in .env');
  process.exit(1);
}

const ASSETS = [
  {
    key: 'player_jet',
    uid: 'f71e9fea01e24fea9b1b380161d21d38',
    name: 'Boeing F/A-18E/F "Super Hornet"',
    author: 'andertan',
    license: 'CC Attribution',
    maxTex: 2048,
    simplifyRatio: null,
  },
  {
    key: 'enemy_jet',
    uid: 'c9ffa1b6f7af44b4b40ceaad119eb8ba',
    name: 'Vought F-118 Raider',
    author: 'Rhine_Lab_Muelsyse',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
  {
    key: 'carrier',
    uid: 'f1b46fa2de8f409cbbe693f7f10dc3b8',
    name: 'USS Enterprise CVN-65 Aircraft Carrier',
    author: 'MirzaArrafiERV_45',
    license: 'CC Attribution',
    maxTex: 2048,
    simplifyRatio: null,
  },
  {
    key: 'radar_tower',
    uid: '8f57ca27d2f24ae1b73986f132edede6',
    name: 'RTS Radar Tower',
    author: 'sabriayes',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
  {
    key: 'radar_p35',
    uid: '7cabcbaabd5045309532876d8e53804c',
    name: 'RLS P-35',
    author: 'manyakasia',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
  {
    key: 'canyon_rock_a',
    uid: '5982ce0dc8a14014bb313c11e3065675',
    name: 'Sandstone | Rock | Desert',
    author: 'yadrogames',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
  {
    key: 'canyon_rock_b',
    uid: 'aaea0c74a3c44c9da7722c215c66a05f',
    name: 'Sandstone | Rock | Desert (B)',
    author: 'yadrogames',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
  {
    key: 'missile',
    uid: 'caaf15b49bac4144b6c6be577c2b872a',
    name: 'AIM-9 missile',
    author: 'rickslash',
    license: 'CC Attribution',
    maxTex: 1024,
    simplifyRatio: null,
  },
];

async function downloadFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${dest}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function fetchSketchfabGlb(asset) {
  const outGlb = path.join(outDir, `${asset.key}.glb`);
  const rawGlb = path.join(rawDir, `${asset.key}.raw.glb`);

  if (fs.existsSync(outGlb) && fs.statSync(outGlb).size > 1000) {
    console.log(`[skip] ${asset.key}.glb already optimized (${(fs.statSync(outGlb).size / 1048576).toFixed(2)} MB)`);
    return { key: asset.key, status: 'cached', size: fs.statSync(outGlb).size };
  }

  console.log(`[fetch] ${asset.key} (${asset.uid}) ...`);
  const metaRes = await fetch(`https://api.sketchfab.com/v3/models/${asset.uid}/download`, {
    headers: { Authorization: `Token ${token}` },
  });
  if (metaRes.status === 401) {
    throw new Error('Sketchfab 401 Unauthorized: check token or use OAuth Bearer token.');
  }
  if (!metaRes.ok) {
    throw new Error(`Sketchfab download endpoint ${metaRes.status} for ${asset.key}`);
  }
  const meta = await metaRes.json();
  const glbUrl = meta.glb?.url;
  if (!glbUrl) {
    throw new Error(`No GLB URL returned for ${asset.key}`);
  }

  const rawBytes = await downloadFile(glbUrl, rawGlb);
  console.log(`  downloaded raw ${(rawBytes / 1048576).toFixed(2)} MB`);

  try {
    const args = [
      '--yes',
      '@gltf-transform/cli',
      'optimize',
      rawGlb,
      outGlb,
      '--compress', 'meshopt',
      '--texture-compress', 'webp',
      '--texture-size', String(asset.maxTex),
    ];
    execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    const outBytes = fs.statSync(outGlb).size;
    console.log(`  optimized -> ${(outBytes / 1048576).toFixed(2)} MB (${Math.round((1 - outBytes / rawBytes) * 100)}% saved)`);
    return { key: asset.key, status: 'ok', rawSize: rawBytes, outSize: outBytes };
  } catch (err) {
    console.warn(`  gltf-transform failed for ${asset.key}, copying raw GLB as fallback:`, err.message);
    fs.copyFileSync(rawGlb, outGlb);
    return { key: asset.key, status: 'raw_fallback', rawSize: rawBytes, outSize: rawBytes };
  }
}

// Download Poly Haven 2K Sunrise HDRI
const hdrDest = path.join(envDir, 'alkantstrand_sunrise_2k.hdr');
if (!fs.existsSync(hdrDest)) {
  console.log('[fetch] Poly Haven alkantstrand_sunrise_2k.hdr ...');
  const phRes = await fetch('https://api.polyhaven.com/files/alkantstrand_sunrise');
  const phMeta = await phRes.json();
  const hdrUrl = phMeta.hdri?.['2k']?.hdr?.url;
  if (hdrUrl) {
    const sz = await downloadFile(hdrUrl, hdrDest);
    console.log(`  saved HDRI ${(sz / 1048576).toFixed(2)} MB`);
  }
} else {
  console.log('[skip] alkantstrand_sunrise_2k.hdr already exists');
}

const results = [];
for (const asset of ASSETS) {
  try {
    results.push(await fetchSketchfabGlb(asset));
  } catch (err) {
    console.error(`[error] ${asset.key}:`, err.message);
    results.push({ key: asset.key, status: 'error', error: err.message });
  }
}
console.log('\nSummary:');
console.table(results);
