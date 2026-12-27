import {
  AbstractMesh,
  Color3,
  MeshBuilder,
  MeshoptCompression,
  PBRMaterial,
  Scene,
  SceneLoader,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import { ASSET_MANIFEST, AssetManifestEntry } from './manifest';

// Bundle MIT Meshopt WASM decoder locally so ALL GLBs load 100% offline in Android APK (no preview.babylonjs.com CDN!)
MeshoptCompression.Configuration = {
  decoder: {
    url: './wasm/meshopt_decoder.js',
  },
};

export interface LoadedModel {
  root: TransformNode;
  meshes: AbstractMesh[];
  size: Vector3;
}

/**
 * Loads a GLB from manifest, scales to real-world metres, centers horizontally,
 * optionally grounds pivot to Y=0, and corrects PBR roughness/metalness so nothing looks plastic.
 */
export async function loadNormalizedModel(
  scene: Scene,
  key: keyof typeof ASSET_MANIFEST,
  opts?: {
    tintColor?: Color3;
    yawOffset?: number;
    pitchOffset?: number;
    rollOffset?: number;
    targetDimension?: 'length' | 'max';
  }
): Promise<LoadedModel> {
  const entry: AssetManifestEntry = ASSET_MANIFEST[key];
  const root = new TransformNode(`asset_${key}_${Math.floor(Math.random() * 10000)}`, scene);

  try {
    const res = await SceneLoader.ImportMeshAsync('', './assets/', `${key}.glb`, scene);
    const meshes = res.meshes.filter((m) => m.getTotalVertices() > 0);
    const inner = new TransformNode(`inner_${key}`, scene);
    inner.parent = root;

    for (const m of res.meshes) {
      if (!m.parent) m.parent = inner;
    }

    // Refine PBR materials for natural filmic metal/paint response
    for (const m of meshes) {
      m.isPickable = false;
      const mat = m.material;
      if (mat && mat instanceof PBRMaterial) {
        if (key === 'canyon_rock_a' || key === 'canyon_rock_b') {
          mat.roughness = Math.max(0.84, mat.roughness ?? 0.9);
          mat.metallic = Math.min(0.05, mat.metallic ?? 0.02);
        } else if (key === 'carrier') {
          mat.roughness = Math.max(0.55, mat.roughness ?? 0.7);
          mat.environmentIntensity = 0.85;
        } else if (key === 'player_jet' || key === 'enemy_jet') {
          mat.environmentIntensity = 1.0;
          mat.roughness = Math.max(0.28, Math.min(0.75, mat.roughness ?? 0.45));
          if (opts?.tintColor) {
            mat.albedoColor = opts.tintColor;
          }
        }
      }
    }

    // Compute world bounds before scaling
    inner.computeWorldMatrix(true);
    let min = new Vector3(Infinity, Infinity, Infinity);
    let max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) {
      m.computeWorldMatrix(true);
      const bb = m.getBoundingInfo().boundingBox;
      min = Vector3.Minimize(min, bb.minimumWorld);
      max = Vector3.Maximize(max, bb.maximumWorld);
    }

    const rawSize = max.subtract(min);
    const rawCenter = min.add(max).scale(0.5);

    // Choose scale so longest horizontal axis matches targetLengthMeters
    const horizMax = Math.max(rawSize.x, rawSize.z, 0.001);
    const overallMax = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
    const ref = opts?.targetDimension === 'max' ? overallMax : horizMax;
    const scaleFactor = entry.targetLengthMeters / ref;

    // If a Sketchfab model is oriented sideways (X longer than Z), auto-align nose along Z unless yawOffset overrides
    let autoYaw = 0;
    if (key === 'player_jet' || key === 'enemy_jet' || key === 'carrier' || key === 'missile') {
      if (rawSize.x > rawSize.z * 1.15) {
        autoYaw = Math.PI / 2;
      }
    }

    inner.scaling.setAll(scaleFactor);
    inner.position.set(
      -rawCenter.x * scaleFactor,
      entry.groundPivot ? -min.y * scaleFactor : -rawCenter.y * scaleFactor,
      -rawCenter.z * scaleFactor
    );

    const alignNode = new TransformNode(`align_${key}`, scene);
    alignNode.parent = root;
    inner.parent = alignNode;
    alignNode.rotation.set(opts?.pitchOffset ?? 0, (opts?.yawOffset ?? 0) + autoYaw, opts?.rollOffset ?? 0);

    const finalSize = rawSize.scale(scaleFactor);
    return { root, meshes, size: finalSize };
  } catch (err) {
    console.warn(`[assets] Failed to load ${key}.glb, using placeholder mesh:`, err);
    const box = MeshBuilder.CreateBox(
      `placeholder_${key}`,
      {
        width: key === 'carrier' ? 76 : entry.targetLengthMeters * 0.6,
        height: key === 'carrier' ? 24 : entry.targetLengthMeters * 0.35,
        depth: entry.targetLengthMeters,
      },
      scene
    );
    const pbr = new PBRMaterial(`phMat_${key}`, scene);
    pbr.albedoColor = opts?.tintColor ?? new Color3(0.45, 0.47, 0.5);
    pbr.metallic = 0.25;
    pbr.roughness = 0.6;
    box.material = pbr;
    box.parent = root;
    if (entry.groundPivot) {
      box.position.y = (key === 'carrier' ? 24 : entry.targetLengthMeters * 0.35) * 0.5;
    }
    return {
      root,
      meshes: [box],
      size: new Vector3(entry.targetLengthMeters, entry.targetLengthMeters * 0.35, entry.targetLengthMeters),
    };
  }
}
