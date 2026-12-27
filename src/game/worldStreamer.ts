import {
  CascadedShadowGenerator,
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PointLight,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { loadNormalizedModel } from '../assets/loader';
import { CARRIER_POS, getTerrainHeight } from '../render/terrainData';
import { POINTS_OF_INTEREST, WORLD_ZONES, ZoneId } from './worldZones';

interface StreamedChunk {
  zoneId: ZoneId;
  root: TransformNode;
  loaded: boolean;
  loading: boolean;
  active: boolean;
}

/**
 * Tile / chunk streamer for the 5 Solara Archipelago airspace zones:
 * - Lazy-loads zone GLBs (city_skyline, destroyer, lighthouse) when player approaches
 * - Unloads / deactivates distant zone chunks to stay well under draw-call & VRAM budgets
 * - Hosts the Storm Front cumulonimbus wall + periodic 3D lightning bolts & flash light
 * - Hosts spinning translucent Recon Cache beacons (POIs every 20-40s of flight)
 */
export class WorldStreamer {
  private scene: Scene;
  private shadowGen: CascadedShadowGenerator | null;
  private chunks = new Map<ZoneId, StreamedChunk>();
  private poiBeacons = new Map<string, Mesh>();

  // Storm front lightning FX
  private lightningLight: PointLight;
  private lightningBolts: Mesh[] = [];
  private lightningTimer = 3.2;
  private lightningFlash = 0;

  public activeZoneCount = 0;
  public loadedZones: ZoneId[] = [];

  constructor(scene: Scene, shadowGen: CascadedShadowGenerator | null) {
    this.scene = scene;
    this.shadowGen = shadowGen;

    for (const z of WORLD_ZONES) {
      const root = new TransformNode(`zone_chunk_${z.id}`, scene);
      this.chunks.set(z.id, { zoneId: z.id, root, loaded: false, loading: false, active: false });
    }

    this.lightningLight = new PointLight('storm_lightning_light', new Vector3(180, 420, 3550), scene);
    this.lightningLight.diffuse = new Color3(0.76, 0.85, 1.0);
    this.lightningLight.intensity = 0;
    this.lightningLight.range = 3400;

    this.buildPoiBeacons();
    this.buildStormWallStatic();
  }

  private buildPoiBeacons() {
    const mat = new StandardMaterial('poiCollectibleMat', this.scene);
    mat.emissiveColor = new Color3(0.95, 0.82, 0.42);
    mat.diffuseColor = Color3.White();
    mat.disableLighting = true;
    mat.alpha = 0.82;

    for (const poi of POINTS_OF_INTEREST) {
      if (poi.kind !== 'collectible') continue;
      const gy = Math.max(0, getTerrainHeight(poi.x, poi.z));
      const beacon = MeshBuilder.CreatePolyhedron(`poi_${poi.id}`, { type: 1, size: 12 }, this.scene);
      beacon.position.set(poi.x, Math.max(poi.altHint, gy + 42), poi.z);
      beacon.material = mat;
      beacon.isPickable = false;
      this.poiBeacons.set(poi.id, beacon);
    }
  }

  private buildStormWallStatic() {
    const chunk = this.chunks.get('storm')!;
    const sz = 256;
    const dt = new DynamicTexture('stormCloudTex', { width: sz, height: sz }, this.scene, true);
    const ctx = dt.getContext() as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, sz, sz);
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    g.addColorStop(0.0, 'rgba(118, 134, 162, 0.34)');
    g.addColorStop(0.45, 'rgba(98, 114, 144, 0.20)');
    g.addColorStop(0.78, 'rgba(84, 98, 126, 0.06)');
    g.addColorStop(1.0, 'rgba(72, 86, 112, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, sz, sz);
    dt.hasAlpha = true;
    dt.update(true);

    const stormMat = new StandardMaterial('stormWallMat', this.scene);
    stormMat.diffuseTexture = dt;
    stormMat.opacityTexture = dt;
    stormMat.emissiveColor = new Color3(0.36, 0.42, 0.52);
    stormMat.diffuseColor = Color3.White();
    stormMat.disableLighting = true;
    stormMat.disableDepthWrite = true;
    stormMat.backFaceCulling = false;

    // Atmospheric slate-blue distant cumulonimbus bank in northern storm sector (no black smudge over horizon!)
    let seed = 9182;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 14; i++) {
      const w = 680 + rnd() * 560;
      const h = 340 + rnd() * 260;
      const card = MeshBuilder.CreatePlane(`storm_cloud_${i}`, { width: w, height: h }, this.scene);
      card.parent = chunk.root;
      card.billboardMode = Mesh.BILLBOARDMODE_Y;
      card.position.set(-1650 + rnd() * 3300, 390 + rnd() * 280, 3450 + rnd() * 980);
      card.material = stormMat;
      card.isPickable = false;
    }

    // Tall metallic stormwall relay spire landmark inside the Storm Eye
    const spireMat = new PBRMaterial('stormSpireMat', this.scene);
    spireMat.albedoColor = new Color3(0.28, 0.30, 0.36);
    spireMat.metallic = 0.72;
    spireMat.roughness = 0.38;
    const gy = Math.max(0, getTerrainHeight(180, 3550));
    const spire = MeshBuilder.CreateCylinder('storm_spire_landmark', { diameterTop: 4, diameterBottom: 28, height: 290, tessellation: 8 }, this.scene);
    spire.parent = chunk.root;
    spire.position.set(180, gy + 140, 3550);
    spire.material = spireMat;

    const beaconTop = MeshBuilder.CreateSphere('storm_spire_beacon', { diameter: 14 }, this.scene);
    beaconTop.parent = chunk.root;
    const bMat = new StandardMaterial('stormBeaconMat', this.scene);
    bMat.emissiveColor = new Color3(2.8, 0.65, 0.45);
    bMat.disableLighting = true;
    beaconTop.material = bMat;
    beaconTop.position.set(180, gy + 288, 3550);

    // 3D lightning bolt meshes (toggled during storm flashes)
    const boltMat = new StandardMaterial('lightningBoltMat', this.scene);
    boltMat.emissiveColor = new Color3(3.4, 3.8, 5.2);
    boltMat.disableLighting = true;
    for (let b = 0; b < 3; b++) {
      const bolt = MeshBuilder.CreateCylinder(`lightning_bolt_${b}`, { diameterTop: 1.8, diameterBottom: 4.2, height: 420, tessellation: 5 }, this.scene);
      bolt.parent = chunk.root;
      bolt.position.set(-480 + b * 620, 240, 3380 + b * 160);
      bolt.rotation.z = (b - 1) * 0.12;
      bolt.material = boltMat;
      bolt.setEnabled(false);
      this.lightningBolts.push(bolt);
    }

    chunk.loaded = true;
    chunk.active = true;
  }

  public async ensureZoneLoaded(zoneId: ZoneId) {
    const chunk = this.chunks.get(zoneId);
    if (!chunk || chunk.loaded || chunk.loading) return;
    chunk.loading = true;

    try {
      if (zoneId === 'city') {
        // Solara Skyline cluster (modular reuse of Sketchfab city_skyline GLB on flat coastal bay terrace!)
        const placements = [
          { x: 2050, z: 1080, yaw: 0.25, scale: 0.85 },
          { x: 2520, z: 1290, yaw: 1.85, scale: 0.72 },
          { x: 1920, z: 1560, yaw: -0.55, scale: 0.68 },
        ];
        for (const p of placements) {
          const gy = Math.max(12, getTerrainHeight(p.x, p.z));
          const city = await loadNormalizedModel(this.scene, 'city_skyline', { targetDimension: 'length' });
          city.root.parent = chunk.root;
          city.root.position.set(p.x, gy - 12, p.z);
          city.root.rotation.y = p.yaw;
          city.root.scaling.setAll(p.scale);
          // Warm glass daylight bounce feel
          for (const m of city.meshes) {
            if (m.material && m.material instanceof PBRMaterial) {
              m.material.environmentIntensity = 1.05;
              m.material.roughness = Math.max(0.32, m.material.roughness ?? 0.55);
            }
          }
        }
        // Coastal harbor lighthouse landmark on Solara Bay cape
        const lh = await loadNormalizedModel(this.scene, 'lighthouse', { targetDimension: 'max' });
        const lhx = 1360;
        const lhz = -80;
        const lhy = Math.max(4, getTerrainHeight(lhx, lhz));
        lh.root.parent = chunk.root;
        lh.root.position.set(lhx, lhy - 2, lhz);
        lh.root.scaling.setAll(1.75);
      } else if (zoneId === 'sea') {
        // DDG-1000 Stealth Destroyer escort group flanking USS Enterprise CVN-65
        const escorts = [
          { x: CARRIER_POS.x + 290, z: CARRIER_POS.z - 150, yaw: 0.04 },
          { x: CARRIER_POS.x - 460, z: CARRIER_POS.z + 180, yaw: -0.05 },
        ];
        for (const e of escorts) {
          const ship = await loadNormalizedModel(this.scene, 'destroyer', { targetDimension: 'length' });
          ship.root.parent = chunk.root;
          ship.root.position.set(e.x, -2.5, e.z);
          ship.root.rotation.y = e.yaw;
        }
      } else if (zoneId === 'ridge') {
        // Mountain Radar Ridge iconic skyline radome & RLS P-35 array crowning high ridge
        const rx = -2080;
        const rz = 1980;
        const gy = Math.max(120, getTerrainHeight(rx, rz));

        const radomeMat = new PBRMaterial('summitRadomeMat', this.scene);
        radomeMat.albedoColor = new Color3(0.86, 0.88, 0.90);
        radomeMat.roughness = 0.44;
        radomeMat.metallic = 0.06;

        const baseMat = new PBRMaterial('summitBaseMat', this.scene);
        baseMat.albedoColor = new Color3(0.28, 0.30, 0.34);
        baseMat.roughness = 0.86;

        const apron = MeshBuilder.CreateCylinder('ridge_apron', { diameter: 195, height: 14, tessellation: 18 }, this.scene);
        apron.parent = chunk.root;
        apron.position.set(rx + 10, gy - 3, rz);
        apron.material = baseMat;

        const pedestal = MeshBuilder.CreateCylinder('ridge_pedestal', { diameter: 42, height: 48, tessellation: 14 }, this.scene);
        pedestal.parent = chunk.root;
        pedestal.position.set(rx, gy + 18, rz);
        pedestal.material = baseMat;

        const collar = MeshBuilder.CreateTorus('ridge_collar', { diameter: 48, thickness: 4.5, tessellation: 24 }, this.scene);
        collar.parent = chunk.root;
        collar.position.set(rx, gy + 41, rz);
        collar.material = baseMat;

        const dome = MeshBuilder.CreateSphere('ridge_radome_landmark', { diameter: 58, segments: 18 }, this.scene);
        dome.parent = chunk.root;
        dome.position.set(rx, gy + 58, rz);
        dome.material = radomeMat;
        if (this.shadowGen) {
          this.shadowGen.addShadowCaster(dome, false);
          this.shadowGen.addShadowCaster(pedestal, false);
        }

        // Companion smaller radome seated on concrete base + Sketchfab radar tower
        const subPed = MeshBuilder.CreateCylinder('ridge_sub_ped', { diameter: 28, height: 22, tessellation: 12 }, this.scene);
        subPed.parent = chunk.root;
        const sy = Math.max(100, getTerrainHeight(rx + 68, rz - 32));
        subPed.position.set(rx + 68, sy + 5, rz - 32);
        subPed.material = baseMat;

        const dome2 = MeshBuilder.CreateSphere('ridge_radome_sub', { diameter: 34, segments: 14 }, this.scene);
        dome2.parent = chunk.root;
        dome2.position.set(rx + 68, sy + 24, rz - 32);
        dome2.material = radomeMat;

        const auxTower = await loadNormalizedModel(this.scene, 'radar_tower', { targetDimension: 'length' });
        const tx = rx - 78;
        const tz = rz + 46;
        auxTower.root.parent = chunk.root;
        auxTower.root.position.set(tx, Math.max(100, getTerrainHeight(tx, tz)) - 2, tz);
        auxTower.root.scaling.setAll(1.5);
      }

      chunk.loaded = true;
      chunk.active = true;
    } catch (err) {
      console.warn(`[streamer] Error streaming zone ${zoneId}:`, err);
    } finally {
      chunk.loading = false;
    }
  }

  public update(
    dt: number,
    playerPos: Vector3,
    collectedPois: string[],
    onCollectPoi: (id: string, label: string) => void
  ): { lightningIntensity: number } {
    this.activeZoneCount = 0;
    this.loadedZones = [];

    for (const zDef of WORLD_ZONES) {
      const chunk = this.chunks.get(zDef.id)!;
      const dist = Math.hypot(playerPos.x - zDef.landmarkPos.x, playerPos.z - zDef.landmarkPos.z);

      if (dist < zDef.loadRadius) {
        if (!chunk.loaded && !chunk.loading) {
          void this.ensureZoneLoaded(zDef.id);
        }
        if (chunk.loaded && !chunk.active) {
          chunk.active = true;
          chunk.root.setEnabled(true);
        }
      } else if (dist > zDef.unloadRadius && zDef.id !== 'storm' && chunk.loaded && chunk.active) {
        chunk.active = false;
        chunk.root.setEnabled(false);
      }

      if (chunk.loaded && chunk.active) {
        this.activeZoneCount++;
        this.loadedZones.push(zDef.id);
      }
    }

    // Rotate collectible recon caches & check pickup
    for (const [poiId, mesh] of this.poiBeacons.entries()) {
      if (collectedPois.includes(poiId)) {
        mesh.setEnabled(false);
        continue;
      }
      mesh.setEnabled(true);
      mesh.rotation.y += dt * 1.4;
      mesh.rotation.x += dt * 0.4;
      if (Vector3.Distance(playerPos, mesh.position) < 95) {
        const def = POINTS_OF_INTEREST.find((p) => p.id === poiId);
        if (def) onCollectPoi(def.id, def.label);
        mesh.setEnabled(false);
      }
    }

    // Storm Front periodic lightning flashes & thunderbolts
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 3.6 + Math.random() * 4.5;
      this.lightningFlash = 1.0;
      const idx = Math.floor(Math.random() * this.lightningBolts.length);
      this.lightningBolts.forEach((b, i) => b.setEnabled(i === idx));
      this.lightningLight.position.copyFrom(this.lightningBolts[idx].position);
    }

    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    this.lightningLight.intensity = this.lightningFlash > 0.1 ? this.lightningFlash * 28000 : 0;
    if (this.lightningFlash < 0.25) {
      this.lightningBolts.forEach((b) => b.setEnabled(false));
    }

    return { lightningIntensity: this.lightningFlash };
  }

  public forceLightningPreview() {
    this.lightningFlash = 0.9;
    this.lightningTimer = 3.5;
    this.lightningBolts.forEach((b, i) => b.setEnabled(i === 1));
    if (this.lightningBolts[1]) this.lightningLight.position.copyFrom(this.lightningBolts[1].position);
  }

  public getChunkActive(zoneId: ZoneId): boolean {
    return this.chunks.get(zoneId)?.active ?? false;
  }
}
