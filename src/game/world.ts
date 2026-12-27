import {
  CascadedShadowGenerator,
  Color3,
  HavokPlugin,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PhysicsAggregate,
  PhysicsShapeType,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import HavokPhysics from '@babylonjs/havok';
import { loadNormalizedModel } from '../assets/loader';
import {
  CANYON_CHECKPOINTS,
  CARRIER_POS,
  RADAR_SITE_COORDS,
  canyonCenterX,
  canyonHalfWidth,
  getTerrainHeight,
  getTerrainNormal,
} from '../render/terrainData';

export interface RadarTarget {
  id: string;
  label: string;
  root: TransformNode;
  dishNode: TransformNode;
  position: Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitRadius: number;
}

export interface GameWorldObjects {
  carrierRoot: TransformNode;
  carrierPos: Vector3;
  radars: RadarTarget[];
  checkpointRings: Mesh[];
  havokReady: boolean;
  rockInstancedCount: number;
}

export async function initHavokPhysics(scene: Scene): Promise<boolean> {
  try {
    const havok = await HavokPhysics({
      locateFile: () => './wasm/HavokPhysics.wasm',
    });
    const plugin = new HavokPlugin(true, havok);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    return true;
  } catch (err) {
    console.warn('[havok] Physics init fallback (continuing with analytic collision):', err);
    return false;
  }
}

export async function buildWorldObjects(
  scene: Scene,
  shadowGen: CascadedShadowGenerator | null,
  rockTargetCount: number
): Promise<GameWorldObjects> {
  const havokReady = await initHavokPhysics(scene);

  // 1. Aircraft carrier anchored offshore facing +Z toward the desert coastline & canyon mouth
  const carrierModel = await loadNormalizedModel(scene, 'carrier', {
    targetDimension: 'length',
  });
  const carrierRoot = carrierModel.root;
  // groundPivot: true sets keel at Y=0; log size so we verify waterline depth accurately
  const draftSink = Math.max(2, Math.min(8, carrierModel.size.y * 0.08));
  carrierRoot.position.set(CARRIER_POS.x, -draftSink, CARRIER_POS.z);
  carrierRoot.rotation.y = 0;

  if (shadowGen) {
    for (const m of carrierModel.meshes) {
      shadowGen.addShadowCaster(m, false);
      m.receiveShadows = true;
    }
  }

  // Subtle carrier deck wake foam strip on ocean surface
  const wakeMat = new StandardMaterial('carrierWakeMat', scene);
  wakeMat.emissiveColor = new Color3(0.55, 0.58, 0.60);
  wakeMat.diffuseColor = Color3.White();
  wakeMat.alpha = 0.22;
  wakeMat.disableLighting = true;
  const wake = MeshBuilder.CreateGround('carrier_wake', { width: 58, height: 680 }, scene);
  wake.position.set(CARRIER_POS.x, 0.35, CARRIER_POS.z - 390);
  wake.material = wakeMat;

  // Subtle carrier repair zone beacon ring (refined translucent marine teal)
  const beaconMat = new StandardMaterial('repairBeaconMat', scene);
  beaconMat.emissiveColor = new Color3(0.32, 0.78, 0.62);
  beaconMat.alpha = 0.08;
  beaconMat.disableLighting = true;
  beaconMat.disableDepthWrite = true;
  const beacon = MeshBuilder.CreateTorus(
    'carrier_repair_zone',
    { diameter: 165, thickness: 0.9, tessellation: 64 },
    scene
  );
  beacon.position.set(CARRIER_POS.x, 22.5, CARRIER_POS.z);
  beacon.material = beaconMat;

  // Optional static Havok box collider for carrier deck
  if (havokReady) {
    try {
      const col = MeshBuilder.CreateBox('carrier_col', { width: 68, height: 22, depth: 320 }, scene);
      col.position.set(CARRIER_POS.x, 8, CARRIER_POS.z);
      col.isVisible = false;
      new PhysicsAggregate(col, PhysicsShapeType.BOX, { mass: 0 }, scene);
    } catch {
      // ignore collider fallback
    }
  }

  // 2. Grounded radar stations on canyon rim overlooks
  const radars: RadarTarget[] = [];
  for (const site of RADAR_SITE_COORDS) {
    const gy = getTerrainHeight(site.x, site.z);
    const loaded = await loadNormalizedModel(scene, site.kind, {
      targetDimension: 'length',
    });
    const rRoot = loaded.root;
    // Sink 1.5m into ground so legs never float on sloped mesa rims
    rRoot.position.set(site.x, gy - 1.5, site.z);
    const dishNode = loaded.root;

    // Ground contact pad / concrete foundation apron so radar visually anchors into sandstone
    const pad = MeshBuilder.CreateCylinder(
      `pad_${site.id}`,
      { diameter: 26, height: 6.5, tessellation: 14 },
      scene
    );
    const padMat = new PBRMaterial(`padMat_${site.id}`, scene);
    padMat.albedoColor = new Color3(0.46, 0.38, 0.30);
    padMat.roughness = 0.94;
    padMat.metallic = 0.04;
    pad.material = padMat;
    pad.position.set(site.x, gy - 3.0, site.z);
    pad.receiveShadows = true;

    if (shadowGen) {
      for (const m of loaded.meshes) {
        shadowGen.addShadowCaster(m, false);
        m.receiveShadows = true;
      }
      shadowGen.addShadowCaster(pad, false);
    }

    radars.push({
      id: site.id,
      label: site.label,
      root: rRoot,
      dishNode,
      position: new Vector3(site.x, gy + 8, site.z),
      hp: 100,
      maxHp: 100,
      alive: true,
      hitRadius: 24,
    });
  }

  // 3. Canyon run subtle tactical waypoint rings (restrained opacity so canyon photography leads)
  const ringMat = new StandardMaterial('checkpointRingMat', scene);
  ringMat.emissiveColor = new Color3(0.95, 0.76, 0.44);
  ringMat.diffuseColor = Color3.Black();
  ringMat.alpha = 0.16;
  ringMat.disableLighting = true;
  ringMat.disableDepthWrite = true;
  const checkpointRings: Mesh[] = CANYON_CHECKPOINTS.map((cp) => {
    const torus = MeshBuilder.CreateTorus(
      `cp_ring_${cp.id}`,
      { diameter: cp.radius * 1.1, thickness: 0.95, tessellation: 56 },
      scene
    );
    torus.position.set(cp.x, cp.y, cp.z);
    torus.rotation.x = Math.PI / 2;
    torus.material = ringMat.clone(`cpMat_${cp.id}`);
    torus.isPickable = false;
    return torus;
  });

  // 4. Thin-instanced Sketchfab desert sandstone rocks along canyon walls & rims
  let rockInstancedCount = 0;
  const rockKeys: Array<'canyon_rock_a' | 'canyon_rock_b'> = ['canyon_rock_a', 'canyon_rock_b'];
  const perKind = Math.floor(rockTargetCount / rockKeys.length);

  let seed = 8831;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const key of rockKeys) {
    const loaded = await loadNormalizedModel(scene, key, { targetDimension: 'length' });
    const srcMesh = loaded.meshes.find((m) => m instanceof Mesh) as Mesh | undefined;
    if (!srcMesh) continue;

    // Bake normalized transform directly into vertices, then CLEAR rotationQuaternion so thin instances stay in world Y-up space!
    srcMesh.computeWorldMatrix(true);
    srcMesh.bakeTransformIntoVertices(srcMesh.getWorldMatrix());
    srcMesh.setParent(null);
    loaded.root.dispose();
    srcMesh.rotationQuaternion = null;
    srcMesh.position.set(0, 0, 0);
    srcMesh.rotation.set(0, 0, 0);
    srcMesh.scaling.setAll(1);
    srcMesh.refreshBoundingInfo(true);
    const bb = srcMesh.getBoundingInfo().boundingBox;
    const cxOff = (bb.minimum.x + bb.maximum.x) * 0.5;
    const czOff = (bb.minimum.z + bb.maximum.z) * 0.5;
    const minY = bb.minimum.y;
    // Shift vertices so bottom sits strictly at local Y=0 (impossible to float!)
    srcMesh.bakeTransformIntoVertices(Matrix.Translation(-cxOff, -minY, -czOff));
    srcMesh.refreshBoundingInfo(true);
    srcMesh.isPickable = false;
    srcMesh.receiveShadows = true;

    const matrices = new Float32Array(perKind * 16);
    const mat4 = new Matrix();
    const pos = new Vector3();
    const rot = new Quaternion();
    const scale = new Vector3();
    let placed = 0;

    for (let attempt = 0; attempt < perKind * 6 && placed < perKind; attempt++) {
      const z = -560 + rnd() * 3600;
      const side = rnd() > 0.5 ? 1 : -1;
      const cx = canyonCenterX(z);
      const hw = canyonHalfWidth(z);
      // Place solidly on canyon walls/talus/rims (never blocking flight corridor or floating!)
      const distOut = hw * (1.02 + rnd() * 1.9);
      const x = cx + side * distOut;
      const y = getTerrainHeight(x, z);
      if (y < 14) continue;

      const [, ny] = getTerrainNormal(x, z, 10);
      if (ny < 0.52) continue;

      const baseScale = 0.55 + rnd() * 1.35;
      scale.set(
        baseScale * (0.85 + rnd() * 0.45),
        baseScale * (0.65 + rnd() * 0.45),
        baseScale * (0.85 + rnd() * 0.45)
      );
      Quaternion.RotationYawPitchRollToRef(rnd() * Math.PI * 2, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08, rot);
      // Sample exact terrain height and embed 25% of rock height solidly underground
      const rockHalfEmbed = Math.max(2.5, (bb.maximum.y - bb.minimum.y) * baseScale * 0.25);
      pos.set(x, y - rockHalfEmbed, z);
      Matrix.ComposeToRef(scale, rot, pos, mat4);
      mat4.copyToArray(matrices, placed * 16);
      placed++;
    }

    if (placed > 0) {
      srcMesh.thinInstanceSetBuffer('matrix', matrices.subarray(0, placed * 16), 16, true);
      srcMesh.thinInstanceRefreshBoundingInfo(true);
      rockInstancedCount += placed;
    } else {
      srcMesh.dispose();
    }
  }

  return {
    carrierRoot,
    carrierPos: new Vector3(CARRIER_POS.x, 18, CARRIER_POS.z),
    radars,
    checkpointRings,
    havokReady,
    rockInstancedCount,
  };
}
