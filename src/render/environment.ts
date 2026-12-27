import {
  CascadedShadowGenerator,
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Effect,
  HDRCubeTexture,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  ShaderMaterial,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import { HDRI_ASSET } from '../assets/manifest';
import { QualityPresetConfig } from '../core/types';
import type { ZoneMood } from '../game/worldZones';
import { WORLD_HALF, WORLD_SIZE, fbm, getTerrainHeight, getTerrainNormal, smoothstep, computeSplatWeights } from './terrainData';

export interface WorldEnvironment {
  sunLight: DirectionalLight;
  hemiLight: HemisphericLight;
  sunDirection: Vector3;
  sunFrom: Vector3;
  sunDisc: Mesh;
  terrain: Mesh;
  ocean: Mesh;
  cloudsRoot: TransformNode;
  cloudMeshes: Mesh[];
  volumeClouds: Mesh | null;
  shadowGenerator: CascadedShadowGenerator | null;
  skyMesh: Mesh;
  update: (time: number, camPos: Vector3, playerAlt: number) => void;
  blendMood: (mood: ZoneMood, dt: number, lightningFlash: number, instant?: boolean) => void;
  applyPreset: (preset: QualityPresetConfig) => void;
}

function createProceduralSandstoneTextures(scene: Scene) {
  const size = 1024;
  const detailTex = new DynamicTexture('sandstoneDetail', { width: size, height: size }, scene, true);
  const dCtx = detailTex.getContext() as CanvasRenderingContext2D;
  const img = dCtx.createImageData(size, size);

  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm(u * 6, v * 6, 3) * 1.8;
      const strata = Math.sin(v * Math.PI * 10 + warp) * 0.5 + 0.5;
      const grain = fbm(u * 28, v * 28, 4);
      const fine = fbm(u * 64 + 7.1, v * 64 - 2.3, 2);
      const cracks = Math.abs(fbm(u * 14 + 3, v * 14, 3) - 0.5) * 2;
      heights[y * size + x] = strata * 0.32 + grain * 0.40 + fine * 0.16 + cracks * 0.12;

      const lum = Math.max(0.72, Math.min(1.0, 0.87 + (strata - 0.5) * 0.12 + (grain - 0.5) * 0.16 + (fine - 0.5) * 0.08 + (cracks - 0.5) * 0.08));
      const idx = (y * size + x) * 4;
      const val = Math.round(lum * 255);
      img.data[idx] = Math.min(255, Math.round(val * 1.03));
      img.data[idx + 1] = Math.round(val * 0.99);
      img.data[idx + 2] = Math.round(val * 0.94);
      img.data[idx + 3] = 255;
    }
  }
  dCtx.putImageData(img, 0, 0);
  detailTex.update(true);
  detailTex.wrapU = Texture.WRAP_ADDRESSMODE;
  detailTex.wrapV = Texture.WRAP_ADDRESSMODE;
  detailTex.uScale = 28;
  detailTex.vScale = 28;

  // Crisp 1024px tangent-space RGB normal map (stronger micro-relief without contour banding!)
  const normalTex = new DynamicTexture('sandstoneNormal', { width: size, height: size }, scene, true);
  const nCtx = normalTex.getContext() as CanvasRenderingContext2D;
  const nImg = nCtx.createImageData(size, size);
  const strength = 3.8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heights[y * size + ((x - 1 + size) % size)];
      const hR = heights[y * size + ((x + 1) % size)];
      const hD = heights[((y - 1 + size) % size) * size + x];
      const hU = heights[((y + 1) % size) * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  normalTex.update(true);
  normalTex.wrapU = Texture.WRAP_ADDRESSMODE;
  normalTex.wrapV = Texture.WRAP_ADDRESSMODE;
  normalTex.uScale = 28;
  normalTex.vScale = 28;

  return { detailTex, bumpTex: normalTex };
}

function buildTerrainMesh(scene: Scene, subdivisions: number): Mesh {
  const existing = scene.getMeshByName('desert_canyon_terrain');
  if (existing) existing.dispose();

  const mesh = new Mesh('desert_canyon_terrain', scene);
  const segs = subdivisions;
  const count = (segs + 1) * (segs + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 4);

  const step = WORLD_SIZE / segs;

  // Restrained, photographic Wadi Rum / Red Sea canyon palette
  const wetSand = [0.29, 0.25, 0.20];
  const drySand = [0.66, 0.52, 0.38];
  const terracotta = [0.58, 0.33, 0.22];
  const darkStrata = [0.38, 0.22, 0.16];
  const ochreCap = [0.64, 0.47, 0.31];
  const screeGrey = [0.46, 0.36, 0.28];
  const shrubOlive = [0.28, 0.29, 0.19];

  const mix = (a: number[], b: number[], t: number): number[] => {
    const k = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };

  let p = 0;
  let uIdx = 0;
  let cIdx = 0;
  for (let iz = 0; iz <= segs; iz++) {
    const z = -WORLD_HALF + iz * step;
    for (let ix = 0; ix <= segs; ix++) {
      const x = -WORLD_HALF + ix * step;
      const y = getTerrainHeight(x, z);
      const [nx, ny, nz] = getTerrainNormal(x, z, Math.max(8, step * 0.4));

      positions[p] = x;
      positions[p + 1] = y;
      positions[p + 2] = z;
      normals[p] = nx;
      normals[p + 1] = ny;
      normals[p + 2] = nz;
      p += 3;

      uvs[uIdx] = ix / segs;
      uvs[uIdx + 1] = iz / segs;
      uIdx += 2;

      // Blend by elevation, slope, talus scree, and soft geological sandstone strata
      const slope = 1 - ny; // 0 = flat, 1 = vertical cliff
      const strataBand = Math.sin(y * 0.095 + fbm(x * 0.0011, z * 0.0011, 2) * 2.6) * 0.5 + 0.5;
      const rockColor = mix(darkStrata, terracotta, strataBand * 0.9);
      const cliffColor = mix(rockColor, ochreCap, smoothstep(0.58, 0.94, strataBand) * 0.7);

      let col = mix(drySand, cliffColor, smoothstep(0.14, 0.42, slope));
      // Subtle scree talus transition along canyon wall base
      const screeMask = smoothstep(0.08, 0.20, slope) * (1 - smoothstep(0.24, 0.40, slope));
      col = mix(col, screeGrey, screeMask * 0.42);
      // Add subtle plateau cap rock on high flat mesas
      col = mix(col, ochreCap, smoothstep(115, 220, y) * (1 - smoothstep(0.15, 0.4, slope)) * 0.58);
      // Sparse arid scrub tint in sheltered flats
      const scrubPatch = fbm(x * 0.003, z * 0.003, 2);
      col = mix(col, shrubOlive, smoothstep(0.56, 0.76, scrubPatch) * smoothstep(20, 60, y) * (1 - smoothstep(0.08, 0.25, slope)) * 0.38);
      // Coastal damp shoreline
      const shoreMask = 1 - smoothstep(-2, 16, y);
      col = mix(col, wetSand, shoreMask * 0.9);

      // Subtle micro variation so large faces never read flat
      const macroVar = 0.9 + fbm(x * 0.0018, z * 0.0018, 2) * 0.2;

      // ---- Industry-standard terrain splatting weights (stored in vertex colors alpha channel + extra via modified RGB) ----
      const splat = computeSplatWeights(x, z, y, slope);
      // Pack splat weights into the color's alpha channel as a combined "material index" hint,
      // and bake dominant layer brightness into the RGB tint so PBR material can lerp per-layer properties.
      const dominantWeight = Math.max(splat.rock, splat.scree, splat.scrub, splat.shore, splat.plateau);
      const splatAlpha = Math.min(1, dominantWeight * 1.3); // emphasize dominant layer

      colors[cIdx] = Math.min(1, col[0] * macroVar);
      colors[cIdx + 1] = Math.min(1, col[1] * macroVar);
      colors[cIdx + 2] = Math.min(1, col[2] * macroVar);
      colors[cIdx + 3] = splatAlpha;
      cIdx += 4;
    }
  }

  const indices = new Uint32Array(segs * segs * 6);
  let iPtr = 0;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      // Winding facing +Y in Babylon left-handed space (CCW viewed from above -> LH normal up)
      indices[iPtr++] = a;
      indices[iPtr++] = b;
      indices[iPtr++] = c;
      indices[iPtr++] = b;
      indices[iPtr++] = d;
      indices[iPtr++] = c;
    }
  }

  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.colors = colors;
  vd.indices = indices;
  vd.applyToMesh(mesh);

  const mat = new PBRMaterial('terrainMat', scene);
  const { detailTex, bumpTex } = createProceduralSandstoneTextures(scene);
  mat.albedoTexture = detailTex;
  mat.bumpTexture = bumpTex;
  mat.bumpTexture.level = 0.72;
  mat.invertNormalMapX = false;
  mat.invertNormalMapY = false;
  mat.metallic = 0.0;
  mat.roughness = 0.93;
  mat.environmentIntensity = 0.65;
  mat.useAmbientOcclusionFromMetallicTextureRed = false;
  mat.directIntensity = 1.1;
  mat.backFaceCulling = true;

  mesh.material = mat;
  mesh.receiveShadows = true;
  mesh.freezeWorldMatrix();
  mesh.alwaysSelectAsActiveMesh = false;
  return mesh;
}

function registerOceanShaders() {
  if (Effect.ShadersStore['skyLanceOceanVertexShader']) return;

  Effect.ShadersStore['skyLanceOceanVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    uniform mat4 world;
    uniform float uTime;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWave;

    float waveH(vec2 p, float t) {
      float h = 0.0;
      h += sin(p.x * 0.018 + t * 1.15) * 0.55;
      h += sin(p.y * 0.024 - t * 0.92 + p.x * 0.008) * 0.42;
      h += sin((p.x + p.y) * 0.047 + t * 1.85) * 0.18;
      return h;
    }

    void main(void) {
      vec3 pos = position;
      vec4 wp = world * vec4(pos, 1.0);
      float h = waveH(wp.xz, uTime);
      float hx = waveH(wp.xz + vec2(3.5, 0.0), uTime);
      float hz = waveH(wp.xz + vec2(0.0, 3.5), uTime);
      vec3 n = normalize(vec3(h - hx, 3.5, h - hz));
      pos.y += h;
      wp = world * vec4(pos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = n;
      vWave = h;
      gl_Position = worldViewProjection * vec4(pos, 1.0);
    }
  `;

  Effect.ShadersStore['skyLanceOceanFragmentShader'] = `
    precision highp float;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWave;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uZenithColor;
    uniform float uTime;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main(void) {
      vec2 uv = vWorldPos.xz;
      float r1 = noise(uv * 0.08 + vec2(uTime * 0.14, -uTime * 0.11));
      float r2 = noise(uv * 0.21 + vec2(-uTime * 0.22, uTime * 0.16));
      float r3 = noise(uv * 0.55 + vec2(uTime * 0.35, uTime * 0.21));
      vec3 microN = normalize(vec3(
        (r1 - 0.5) * 0.24 + (r2 - 0.5) * 0.18 + (r3 - 0.5) * 0.11,
        1.0,
        (r1 - 0.5) * 0.24 - (r2 - 0.5) * 0.18 + (r3 - 0.5) * 0.11
      ));
      vec3 N = normalize(vNormal + (microN - vec3(0.0, 1.0, 0.0)) * 0.65);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(-uSunDir);

      float ndv = max(dot(N, V), 0.0);
      float fresnel = pow(1.0 - ndv, 4.2);
      fresnel = clamp(0.04 + fresnel * 0.96, 0.04, 0.95);

      // Deeper realistic sapphire-marine ocean with subtle coastal turquoise subsurface scatter
      vec3 deepColor = vec3(0.012, 0.048, 0.095);
      vec3 shallowColor = vec3(0.038, 0.175, 0.215);
      float coastApprox = smoothstep(-1250.0, -640.0, vWorldPos.z);
      vec3 waterCol = mix(deepColor, shallowColor, coastApprox);
      // Sunlit wave crest subsurface glow
      float sss = pow(max(dot(V, -L), 0.0), 3.0) * smoothstep(-0.1, 0.85, vWave) * 0.14;
      waterCol += vec3(0.04, 0.20, 0.18) * sss;

      // Sky reflection gradient
      vec3 R = reflect(-V, N);
      float skyT = clamp(R.y * 1.6, 0.0, 1.0);
      vec3 skyRefl = mix(uHorizonColor, uZenithColor, pow(skyT, 0.62));

      // Warm sunrise sun glitter path (crisp GGX-like tight core + warm broad shimmer)
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float specTight = pow(ndh, 520.0) * 4.8;
      float specBroad = pow(ndh, 32.0) * 0.42;
      vec3 sunGlow = uSunColor * (specTight + specBroad);

      vec3 col = mix(waterCol, skyRefl, fresnel) + sunGlow;

      // Soft whitecap crest foam on higher swells & near coastline
      float foam = smoothstep(0.54, 1.10, vWave + r2 * 0.48) * 0.28 + smoothstep(-810.0, -690.0, vWorldPos.z) * r3 * 0.18;
      col = mix(col, vec3(0.9, 0.93, 0.95), clamp(foam, 0.0, 0.5));

      // Carrier wake foam strip — additive whitewater trail behind CVN-65
      float wakeDist = abs(vWorldPos.z - (-1850.0 + 390.0));
      float wakeX = smoothstep(-35.0, 35.0, vWorldPos.x - 0.0);
      float wake = smoothstep(60.0, 10.0, wakeDist) * wakeX * 0.35;
      col = mix(col, vec3(0.88, 0.92, 0.96), wake);

      // Aerial perspective fade into warm sunrise horizon haze
      float dist = length(uCamPos - vWorldPos);
      float fogF = clamp(1.0 - exp(-pow(dist * 0.000175, 1.35)), 0.0, 0.95);
      col = mix(col, uHorizonColor, fogF);

      // Subtle filmic gamma prep (pipeline applies ACES)
      gl_FragColor = vec4(col, 0.96);
    }
  `;
}

function buildOceanMesh(scene: Scene, sunDir: Vector3): { mesh: Mesh; mat: ShaderMaterial } {
  registerOceanShaders();
  const mesh = MeshBuilder.CreateGround(
    'coastal_ocean',
    { width: 52000, height: 52000, subdivisions: 96 },
    scene
  );
  mesh.position.y = 0;

  const mat = new ShaderMaterial(
    'oceanShader',
    scene,
    { vertex: 'skyLanceOcean', fragment: 'skyLanceOcean' },
    {
      attributes: ['position', 'uv'],
      uniforms: [
        'worldViewProjection',
        'world',
        'uTime',
        'uCamPos',
        'uSunDir',
        'uSunColor',
        'uHorizonColor',
        'uZenithColor',
      ],
      needAlphaBlending: false,
    }
  );
  mat.setFloat('uTime', 0);
  mat.setVector3('uCamPos', Vector3.Zero());
  mat.setVector3('uSunDir', sunDir);
  mat.setVector3('uSunColor', new Vector3(1.0, 0.68, 0.42));
  mat.setVector3('uHorizonColor', new Vector3(0.84, 0.66, 0.50));
  mat.setVector3('uZenithColor', new Vector3(0.16, 0.28, 0.44));
  mat.backFaceCulling = true;

  mesh.material = mat;
  mesh.receiveShadows = false;
  return { mesh, mat };
}

function createCloudPuffTexture(scene: Scene): DynamicTexture {
  const sz = 512;
  const tex = new DynamicTexture('cloudPuffTex', { width: sz, height: sz }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, sz, sz);
  // Multi-lobed photographic cumulus lit warmly on sunlit crown, cool lavender-slate underside
  const blobs = [
    [256, 290, 155, 0.56, 'bottom'],
    [168, 295, 118, 0.48, 'bottom'],
    [346, 292, 124, 0.48, 'bottom'],
    [216, 218, 134, 0.66, 'top'],
    [300, 224, 118, 0.62, 'top'],
    [258, 174, 102, 0.58, 'top'],
    [118, 306, 86, 0.36, 'bottom'],
    [392, 304, 88, 0.36, 'bottom'],
  ] as const;
  for (const [bx, by, br, alpha, side] of blobs) {
    const g = ctx.createRadialGradient(bx, by - br * 0.22, br * 0.08, bx, by, br);
    if (side === 'top') {
      g.addColorStop(0, `rgba(255, 248, 236, ${alpha})`);
      g.addColorStop(0.55, `rgba(238, 222, 206, ${alpha * 0.58})`);
      g.addColorStop(1, 'rgba(205, 194, 194, 0)');
    } else {
      g.addColorStop(0, `rgba(220, 206, 198, ${alpha * 0.9})`);
      g.addColorStop(0.58, `rgba(176, 170, 180, ${alpha * 0.48})`);
      g.addColorStop(1, 'rgba(155, 152, 166, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.hasAlpha = true;
  tex.update(true);
  return tex;
}

function buildClouds(scene: Scene, count: number): { root: TransformNode; meshes: Mesh[] } {
  const root = new TransformNode('clouds_root', scene);
  const tex = createCloudPuffTexture(scene);
  const mat = new StandardMaterial('cloudMat', scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = new Color3(0.58, 0.48, 0.42);
  mat.diffuseColor = new Color3(0.98, 0.92, 0.86);
  mat.specularColor = Color3.Black();
  mat.useAlphaFromDiffuseTexture = true;
  mat.disableLighting = true;
  mat.backFaceCulling = false;
  mat.alpha = 0.78;
  mat.disableDepthWrite = true;

  const meshes: Mesh[] = [];
  let seed = 4219;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Create multi-layered cumulus decks respecting preset count (cuts massive mobile overdraw!)
  const total = Math.max(8, Math.min(36, count));
  for (let i = 0; i < total; i++) {
    const clusterX = (rnd() - 0.5) * 6400;
    const clusterY = i < 14 ? 220 + rnd() * 140 : 340 + rnd() * 440;
    const clusterZ = -2600 + rnd() * 6800;
    const w = 420 + rnd() * 560;
    const h = 165 + rnd() * 195;

    const plane = MeshBuilder.CreatePlane(`cloud_${i}`, { width: w, height: h }, scene);
    plane.parent = root;
    plane.material = mat;
    plane.billboardMode = Mesh.BILLBOARDMODE_Y;
    plane.position.set(clusterX, clusterY, clusterZ);
    plane.isPickable = false;
    plane.receiveShadows = false;
    meshes.push(plane);
  }
  return { root, meshes };
}

export function createWorldEnvironment(scene: Scene, preset: QualityPresetConfig): WorldEnvironment {
  // Low golden coastal sunrise matching Alkantstrand Sunrise HDRI
  // Light shines FROM east-northeast horizon (+X, +Y, +Z) toward carrier & canyon walls for dramatic long shadows!
  const sunFrom = new Vector3(0.76, 0.24, 0.60).normalize();
  const sunDirection = sunFrom.scale(-1);

  scene.clearColor = new Color4(0.76, 0.60, 0.46, 1.0);

  // Subtle warm atmospheric height haze / aerial perspective
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.000145;
  scene.fogColor = new Color3(0.83, 0.66, 0.52);

  // Load CC0 Poly Haven HDRI for physically accurate PBR IBL reflections
  const hdrTex = new HDRCubeTexture(HDRI_ASSET.file, scene, 256, false, true, false, true);
  scene.environmentTexture = hdrTex;
  scene.environmentIntensity = 0.85;

  // Razor-sharp procedural atmospheric sunrise sky dome shader (eliminates blurry low-res HDRI mountain photos!)
  if (!Effect.ShadersStore['skyLanceSkyVertexShader']) {
    Effect.ShadersStore['skyLanceSkyVertexShader'] = `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 vDir;
      void main(void) {
        vDir = normalize(position);
        gl_Position = worldViewProjection * vec4(position, 1.0);
      }
    `;
    Effect.ShadersStore['skyLanceSkyFragmentShader'] = `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uSunFrom;
      uniform vec3 uHorizonColor;
      uniform vec3 uZenithColor;
      uniform vec3 uSunColor;
      uniform float uStormMix;
      void main(void) {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.15, 1.0);
        float grad = pow(clamp(h, 0.0, 1.0), 0.52);
        vec3 sky = mix(uHorizonColor, uZenithColor, grad);

        // Warm golden horizon atmospheric scattering belt
        float belt = exp(-abs(h - 0.015) * 9.5);
        sky = mix(sky, mix(uSunColor, uHorizonColor, 0.45), belt * (0.48 - uStormMix * 0.35));

        // Crisp Mie solar glow & tight solar disc — softened halo to kill horizon seam
        float sDot = max(dot(d, normalize(uSunFrom)), 0.0);
        float mieHalo = pow(sDot, 12.0) * 0.35 + pow(sDot, 200.0) * 0.9;
        float sunCore = smoothstep(0.9988, 0.9997, sDot) * 2.0;
        sky += uSunColor * (mieHalo + sunCore) * (1.0 - uStormMix * 0.85);

        // Anti-seam: gentle wrap-around tint so HDRI horizon never shows a hard split
        float seamKill = 1.0 - abs(d.x); // strongest at east/west horizon edges
        vec3 seamTint = mix(uHorizonColor, uZenithColor, 0.35) * seamKill * 0.15 * (1.0 - uStormMix);
        sky += seamTint;

        // Subtle high-altitude cirrus wisp streaks above horizon
        float wisp = sin(d.x * 22.0 + d.z * 9.0) * cos(d.z * 16.0 - d.x * 11.0);
        float cirrusMask = smoothstep(0.12, 0.32, h) * (1.0 - smoothstep(0.55, 0.85, h)) * smoothstep(0.35, 0.9, wisp);
        sky = mix(sky, vec3(0.96, 0.89, 0.82), cirrusMask * 0.14 * (1.0 - uStormMix * 0.7));

        // Ground bounce below horizon
        if (d.y < 0.0) {
          sky = mix(uHorizonColor * 0.72, uHorizonColor * 0.42, clamp(-d.y * 5.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `;
  }

  const skyMesh = MeshBuilder.CreateSphere('skyBox', { diameter: 56000, segments: 32, sideOrientation: Mesh.BACKSIDE }, scene);
  const skyMat = new ShaderMaterial(
    'skyShader',
    scene,
    { vertex: 'skyLanceSky', fragment: 'skyLanceSky' },
    {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'uSunFrom', 'uHorizonColor', 'uZenithColor', 'uSunColor', 'uStormMix'],
    }
  );
  skyMat.setVector3('uSunFrom', sunFrom);
  skyMat.setVector3('uHorizonColor', new Vector3(0.86, 0.70, 0.56));
  skyMat.setVector3('uZenithColor', new Vector3(0.14, 0.28, 0.49));
  skyMat.setVector3('uSunColor', new Vector3(1.0, 0.82, 0.60));
  skyMat.setFloat('uStormMix', 0.0);
  skyMat.backFaceCulling = false;
  skyMat.disableDepthWrite = true;
  skyMesh.material = skyMat;
  skyMesh.infiniteDistance = true;

  // Primary shadow-casting sunrise sun
  const sunLight = new DirectionalLight('sunLight', sunDirection, scene);
  sunLight.position = sunFrom.scale(2400);
  sunLight.intensity = 4.5;
  sunLight.diffuse = new Color3(1.0, 0.79, 0.57);
  sunLight.specular = new Color3(1.0, 0.86, 0.68);

  // Soft glowing solar disc texture (zero hard disc edge for volumetric light shafts)
  const sunTex = new DynamicTexture('sunGlowTex', { width: 256, height: 256 }, scene, true);
  const sCtx = sunTex.getContext() as CanvasRenderingContext2D;
  const sg = sCtx.createRadialGradient(128, 128, 8, 128, 128, 128);
  sg.addColorStop(0.0, 'rgba(255, 248, 228, 1.0)');
  sg.addColorStop(0.22, 'rgba(255, 212, 152, 0.72)');
  sg.addColorStop(0.55, 'rgba(255, 168, 96, 0.18)');
  sg.addColorStop(1.0, 'rgba(255, 140, 60, 0.0)');
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 256, 256);
  sunTex.hasAlpha = true;
  sunTex.update(true);

  const sunDisc = MeshBuilder.CreatePlane('sunDisc', { size: 1550 }, scene);
  sunDisc.billboardMode = Mesh.BILLBOARDMODE_ALL;
  sunDisc.position = sunFrom.scale(11500);
  const sunDiscMat = new StandardMaterial('sunDiscMat', scene);
  sunDiscMat.diffuseTexture = sunTex;
  sunDiscMat.opacityTexture = sunTex;
  sunDiscMat.emissiveTexture = sunTex;
  sunDiscMat.emissiveColor = new Color3(2.4, 1.8, 1.2);
  sunDiscMat.diffuseColor = Color3.Black();
  sunDiscMat.disableLighting = true;
  sunDiscMat.disableDepthWrite = true;
  sunDiscMat.fogEnabled = false;
  sunDisc.material = sunDiscMat;
  sunDisc.isPickable = false;

  // Sky/desert bounce fill light
  const hemiLight = new HemisphericLight('hemiLight', new Vector3(0, 1, 0), scene);
  hemiLight.intensity = 0.55;
  hemiLight.diffuse = new Color3(0.70, 0.78, 0.92);
  hemiLight.groundColor = new Color3(0.46, 0.31, 0.21);

  // Cascaded shadow generator (mobile uses lean 2-cascade QUALITY_LOW for crisp fps!)
  const isMobileEnv =
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) ||
    window.matchMedia('(pointer: coarse)').matches;
  let shadowGenerator: CascadedShadowGenerator | null = null;
  if (preset.enableShadows) {
    shadowGenerator = new CascadedShadowGenerator(isMobileEnv ? Math.min(1024, preset.shadowMapSize) : preset.shadowMapSize, sunLight);
    shadowGenerator.numCascades = isMobileEnv ? 2 : preset.shadowCascades;
    shadowGenerator.lambda = 0.78;
    shadowGenerator.autoCalcDepthBounds = !isMobileEnv;
    shadowGenerator.shadowMaxZ = isMobileEnv ? 1100 : 1800;
    shadowGenerator.cascadeBlendPercentage = 0.08;
    shadowGenerator.stabilizeCascades = true;
    shadowGenerator.filteringQuality = isMobileEnv ? CascadedShadowGenerator.QUALITY_LOW : CascadedShadowGenerator.QUALITY_MEDIUM;
    shadowGenerator.bias = 0.0025;
    shadowGenerator.normalBias = 0.04;
    shadowGenerator.darkness = 0.28;
  }

  let terrain = buildTerrainMesh(scene, isMobileEnv ? Math.min(156, preset.terrainSubdivisions) : preset.terrainSubdivisions);
  const { mesh: ocean, mat: oceanMat } = buildOceanMesh(scene, sunDirection);
  const clouds = buildClouds(scene, preset.cloudLayers);
  const cloudMeshes = clouds.meshes;

  // Volumetric raymarched cloud shell (desktop High/Ultra; billboard clouds on mobile)
  const volumeClouds = !isMobileEnv && (preset.id === 'High' || preset.id === 'Ultra')
    ? buildVolumetricClouds(scene)
    : null;

  // Volumetric raymarched cloud layer (industry-standard altitude-based cumulus)
  function buildVolumetricClouds(scene: Scene): Mesh {
    if (!Effect.ShadersStore['skyLanceCloudVertexShader']) {
      Effect.ShadersStore['skyLanceCloudVertexShader'] = `
        precision highp float;
        attribute vec3 position;
        uniform mat4 worldViewProjection;
        varying vec3 vWorldPos;
        void main(void) {
          vWorldPos = (world * vec4(position, 1.0)).xyz;
          gl_Position = worldViewProjection * vec4(position, 1.0);
        }
      `;
      Effect.ShadersStore['skyLanceCloudFragmentShader'] = `
        precision highp float;
        varying vec3 vWorldPos;
        uniform vec3 uCamPos;
        uniform float uTime;
        uniform vec3 uCloudColor;
        uniform float uCloudDensity;
        uniform float uCloudCoverage;

        float hash(vec3 p) {
          p = fract(p * vec3(127.1, 311.7, 74.7));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        float noise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                         mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                         mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }

        float fbmCloud(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          vec3 shift = vec3(100.0);
          for (int i = 0; i < 5; ++i) {
            v += a * noise(p);
            shift *= 1.92;
            a *= 0.53;
            p = p * shift.xyz + shift;
          }
          return v;
        }

        float raymarchCloud(vec3 ro, vec3 rd, out vec3 col) {
          const int steps = 40;
          const float stepSize = 60.0;
          const float cloudTop = 1200.0;
          const float cloudBottom = 400.0;
          float t = 0.0;
          col = vec3(0);
          float densitySum = 0.0;
          for (int i = 0; i < steps; ++i) {
            vec3 p = ro + rd * t;
            if (p.y < cloudBottom || p.y > cloudTop) break;
            float d = fbmCloud(p * 0.0015 + vec3(uTime * 0.005));
            float dens = smoothstep(uCloudCoverage - 0.1, uCloudCoverage + 0.3, d);
            dens *= uCloudDensity;
            float alpha = dens * stepSize * 0.0015;
            col = mix(col, uCloudColor, alpha * (1.0 - densitySum));
            densitySum += alpha * (1.0 - densitySum);
            if (densitySum > 0.98) break;
            t += stepSize;
          }
          return densitySum;
        }

        void main(void) {
          vec3 dir = normalize(vWorldPos - uCamPos);
          vec3 col;
          float dens = raymarchCloud(uCamPos, dir, col);
          // Sky light absorption through cloud thickness
          vec3 sky = mix(uCloudColor * 0.4, vec3(0.14, 0.28, 0.49), 1.0 - dens);
          gl_FragColor = vec4(mix(sky, col, dens), dens * 0.85);
        }
      `;
    }

    const mesh = MeshBuilder.CreateBox('volumetric_clouds', { size: 40000 }, scene);
    mesh.position.y = 800;
    const mat = new ShaderMaterial('cloudVolumeShader', scene, {
      vertex: 'skyLanceCloud',
      fragment: 'skyLanceCloud',
    }, {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'uCamPos', 'uTime', 'uCloudColor', 'uCloudDensity', 'uCloudCoverage'],
    });
    mat.setVector3('uCloudColor', new Vector3(0.95, 0.92, 0.88));
    mat.setFloat('uCloudDensity', 0.45);
    mat.setFloat('uCloudCoverage', 0.55);
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.fogEnabled = false;
    mesh.material = mat;
    mesh.infiniteDistance = true;
    mesh.isPickable = false;
    return mesh;
  }

  const update = (time: number, camPos: Vector3, playerAlt: number) => {
    oceanMat.setFloat('uTime', time);
    oceanMat.setVector3('uCamPos', camPos);

    // Drift clouds gently with the coastal sunrise breeze (skip disabled clouds!)
    for (let i = 0; i < cloudMeshes.length; i++) {
      const c = cloudMeshes[i];
      if (!c.isEnabled()) continue;
      c.position.x += 0.012 * (i % 3 + 1);
      if (c.position.x > 3400) c.position.x = -3400;
      const d = Vector3.DistanceSquared(c.position, camPos);
      if (d < 48400) {
        c.visibility = Math.max(0.08, (Math.sqrt(d) - 45) / 175);
      } else if (c.visibility !== 1.0) {
        c.visibility = 1.0;
      }
    }

    // Animate volumetric cloud shell (camera-relative, always surrounds player)
    if (volumeClouds) {
      volumeClouds.position.copyFrom(camPos).addInPlace(new Vector3(0, 800, 0));
      const vMat = volumeClouds.material as ShaderMaterial;
      vMat.setFloat('uTime', time);
      vMat.setVector3('uCamPos', camPos);
      // Shift cloud density in storm vs clear zones
      const stormMix = scene.fogColor.b > 0.35 ? 0.75 : 0.45;
      vMat.setFloat('uCloudDensity', stormMix);
    }
    void playerAlt;
  };

  let curHorizon = new Vector3(0.84, 0.66, 0.50);
  let curZenith = new Vector3(0.16, 0.28, 0.44);
  const blendMood = (mood: ZoneMood, dt: number, lightningFlash: number, instant = false) => {
    const a = instant ? 1.0 : Math.min(1, dt * 1.15);
    const flashBoost = lightningFlash > 0.08 ? lightningFlash * 0.55 : 0;

    scene.fogColor = Color3.Lerp(scene.fogColor, mood.fogColor, a);
    scene.fogDensity += (mood.fogDensity - scene.fogDensity) * a;
    sunLight.diffuse = Color3.Lerp(sunLight.diffuse, mood.sunDiffuse, a);
    sunLight.intensity += (mood.sunIntensity + flashBoost * 4.5 - sunLight.intensity) * a;
    hemiLight.diffuse = Color3.Lerp(hemiLight.diffuse, mood.hemiDiffuse, a);
    hemiLight.groundColor = Color3.Lerp(hemiLight.groundColor, mood.hemiGround, a);
    hemiLight.intensity += (mood.hemiIntensity + flashBoost * 1.1 - hemiLight.intensity) * a;
    scene.environmentIntensity += (mood.envIntensity + flashBoost * 0.45 - scene.environmentIntensity) * a;

    // Sync clearColor & skybox tint smoothly for storm front vs sunrise coast vs high ridge
    scene.clearColor = new Color4(
      scene.fogColor.r * 0.92 + flashBoost * 0.35,
      scene.fogColor.g * 0.92 + flashBoost * 0.4,
      scene.fogColor.b * 0.95 + flashBoost * 0.5,
      1.0
    );
    sunDisc.setEnabled(!mood.stormLightning);

    curHorizon = Vector3.Lerp(curHorizon, new Vector3(...mood.horizonVec), a);
    curZenith = Vector3.Lerp(curZenith, new Vector3(...mood.zenithVec), a);
    oceanMat.setVector3('uHorizonColor', curHorizon);
    oceanMat.setVector3('uZenithColor', curZenith);
    skyMat.setVector3('uHorizonColor', curHorizon);
    skyMat.setVector3('uZenithColor', curZenith);
    skyMat.setVector3('uSunColor', new Vector3(mood.sunDiffuse.r, mood.sunDiffuse.g, mood.sunDiffuse.b));
    skyMat.setFloat('uStormMix', mood.stormLightning ? 1.0 : 0.0);
  };

  const applyPreset = (next: QualityPresetConfig) => {
    if (shadowGenerator) {
      shadowGenerator.getShadowMap()?.dispose();
      shadowGenerator.dispose();
      shadowGenerator = null;
    }
    if (next.enableShadows) {
      shadowGenerator = new CascadedShadowGenerator(isMobileEnv ? Math.min(1024, next.shadowMapSize) : next.shadowMapSize, sunLight);
      shadowGenerator.numCascades = isMobileEnv ? 2 : next.shadowCascades;
      shadowGenerator.lambda = 0.78;
      shadowGenerator.autoCalcDepthBounds = !isMobileEnv;
      shadowGenerator.shadowMaxZ = isMobileEnv ? 1100 : 1800;
      shadowGenerator.cascadeBlendPercentage = 0.08;
      shadowGenerator.stabilizeCascades = true;
      shadowGenerator.filteringQuality = isMobileEnv ? CascadedShadowGenerator.QUALITY_LOW : CascadedShadowGenerator.QUALITY_MEDIUM;
      shadowGenerator.bias = 0.0025;
      shadowGenerator.normalBias = 0.04;
      shadowGenerator.darkness = 0.28;
    }
    // Toggle cloud visibility to match preset budget
    for (let i = 0; i < cloudMeshes.length; i++) {
      cloudMeshes[i].setEnabled(i < next.cloudLayers);
    }
    // Keep terrain intact if already good; avoid stutter during live switch
    void Matrix;
    void Quaternion;
    void terrain;
  };

  return {
    sunLight,
    hemiLight,
    sunDirection,
    sunFrom,
    sunDisc,
    terrain,
    ocean,
    cloudsRoot: clouds.root,
    cloudMeshes,
    volumeClouds,
    shadowGenerator,
    skyMesh,
    update,
    blendMood,
    applyPreset,
  };
}
