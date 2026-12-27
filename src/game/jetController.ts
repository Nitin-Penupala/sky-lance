import {
  CascadedShadowGenerator,
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { loadNormalizedModel } from '../assets/loader';
import { ControlInput } from '../core/input';
import { CameraMode, DifficultyConfig } from '../core/types';
import { getTerrainHeight, getTerrainNormal } from '../render/terrainData';
import { VfxManager } from '../render/vfx';

export interface ProceduralControlSurfaces {
  root: TransformNode;
  aileronL: Mesh;
  aileronR: Mesh;
  elevatorL: Mesh;
  elevatorR: Mesh;
  rudderL: Mesh;
  rudderR: Mesh;
  gearGroup: TransformNode;
  canopy: Mesh;
}

export class PlayerJet {
  public root: TransformNode;
  public visualNode: TransformNode;
  public position: Vector3;
  public rotation = Quaternion.Identity();
  public velocity = new Vector3(0, 0, 145);

  public speed = 152; // m/s (~295 knots)
  public throttle = 0.65; // 0..1.35
  public afterburner = false;
  public stalling = false;
  public gForce = 1.0;

  public hp = 100;
  public maxHp = 100;
  public ammo = 60;
  public maxAmmo = 60;
  public ammoReloading = false;
  public ammoReloadTimer = 0;
  public readonly ammoReloadSec = 2.6;
  public ammoIdleTimer = 0;
  public missiles = 2;
  public maxMissiles = 2;
  public missileRegenTimer = 0;
  public readonly missileRegenSec = 4.5;
  public flares = 16;
  public maxFlares = 16;
  public flareCooldown = 0;

  public gearDown = false;
  public gearBlend = 0;
  public canopyOpen = false;
  public canopyBlend = 0;

  public abCones: Mesh[] = [];
  public vapourCone!: Mesh;
  public contrailL!: ReturnType<VfxManager['createContrailEmitter']>;
  public contrailR!: ReturnType<VfxManager['createContrailEmitter']>;
  public cockpitFrame: TransformNode;

  // Difficulty multipliers applied to flight model
  private difficulty: DifficultyConfig;

  private surfaces: ProceduralControlSurfaces;
  // Sky Fighters 3D style coordinated bank-to-turn state (prevents unwanted inverted spinning!)
  private headingYaw = 0;
  private flightPitch = 0; // radians (+ = nose down in LH Babylon Y-up Euler, handled cleanly below)
  private flightBank = 0; // radians (+ = left wing up / right bank in LH)
  private pitchRate = 0;
  private rollRate = 0;
  private yawRate = 0;

  constructor(scene: Scene, vfx: VfxManager) {
    this.root = new TransformNode('player_jet_root', scene);
    this.visualNode = new TransformNode('player_jet_visual', scene);
    this.visualNode.parent = this.root;
    this.position = new Vector3(0, 118, -1420);
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;

    // Minimal procedural articulated control-surface overlays & gear/canopy (blended smoothly)
    this.surfaces = this.createControlSurfaces(scene);
    this.cockpitFrame = this.createCockpitFrame(scene);
    this.cockpitFrame.setEnabled(false);

    this.abCones = vfx.createAfterburnerCones(this.visualNode, [
      new Vector3(-0.62, -0.02, -9.9),
      new Vector3(0.62, -0.02, -9.9),
    ]);
    this.vapourCone = vfx.createVapourCone(this.visualNode);
    this.contrailL = vfx.createContrailEmitter(this.visualNode, new Vector3(-6.7, 0.05, -2.5));
    this.contrailR = vfx.createContrailEmitter(this.visualNode, new Vector3(6.7, 0.05, -2.5));

    // Default to normal difficulty; overridden by setDifficulty()
    this.difficulty = {
      id: 'normal',
      name: 'NORMAL',
      enemyDamageMult: 1.0,
      playerDamageMult: 1.0,
      enemyReactionTimeOffsetMs: 0,
      lockTimeMult: 1.0,
      maxSimultaneousEnemies: 3,
      aiAggressionMult: 1.0,
      checkpointIntervalMult: 1.0,
      stallSpeedMult: 1.0,
      gForceLimitMult: 1.0,
    };
  }

  public setDifficulty(diff: DifficultyConfig) {
    this.difficulty = diff;
  }

  public async loadModel(scene: Scene, shadowGen: CascadedShadowGenerator | null) {
    const loaded = await loadNormalizedModel(scene, 'player_jet', {
      targetDimension: 'length',
    });
    loaded.root.parent = this.visualNode;
    if (shadowGen) {
      for (const m of loaded.meshes) {
        shadowGen.addShadowCaster(m, false);
        m.receiveShadows = true;
      }
    }
  }

  private createControlSurfaces(scene: Scene): ProceduralControlSurfaces {
    const root = new TransformNode('player_ctrl_surfaces', scene);
    root.parent = this.visualNode;

    const metal = new PBRMaterial('ctrlSurfaceMat', scene);
    metal.albedoColor = new Color3(0.38, 0.41, 0.44);
    metal.metallic = 0.6;
    metal.roughness = 0.42;

    const mk = (name: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      m.parent = root;
      m.position.set(x, y, z);
      m.material = metal;
      m.isPickable = false;
      return m;
    };

    const aileronL = mk('aileronL', 2.4, 0.09, 0.72, -5.1, -0.05, -3.1);
    const aileronR = mk('aileronR', 2.4, 0.09, 0.72, 5.1, -0.05, -3.1);
    const elevatorL = mk('elevatorL', 2.1, 0.09, 1.0, -2.9, -0.12, -7.2);
    const elevatorR = mk('elevatorR', 2.1, 0.09, 1.0, 2.9, -0.12, -7.2);
    const rudderL = mk('rudderL', 0.1, 1.6, 0.75, -1.55, 1.45, -7.2);
    const rudderR = mk('rudderR', 0.1, 1.6, 0.75, 1.55, 1.45, -7.2);
    rudderL.rotation.z = 0.25;
    rudderR.rotation.z = -0.25;
    // Hide mismatched proxy boxes so the downloaded F/A-18 silhouette stays razor clean
    for (const s of [aileronL, aileronR, elevatorL, elevatorR, rudderL, rudderR]) {
      s.isVisible = false;
    }

    // Authentic wingtip navigation strobes (red port / green starboard)
    const navRed = new PBRMaterial('navRed', scene);
    navRed.emissiveColor = new Color3(2.8, 0.25, 0.15);
    navRed.disableLighting = true;
    const navGreen = new PBRMaterial('navGreen', scene);
    navGreen.emissiveColor = new Color3(0.2, 2.6, 0.65);
    navGreen.disableLighting = true;
    const tipL = MeshBuilder.CreateSphere('navTipL', { diameter: 0.22, segments: 6 }, scene);
    tipL.parent = root;
    tipL.position.set(-6.6, -0.02, -1.2);
    tipL.material = navRed;
    const tipR = MeshBuilder.CreateSphere('navTipR', { diameter: 0.22, segments: 6 }, scene);
    tipR.parent = root;
    tipR.position.set(6.6, -0.02, -1.2);
    tipR.material = navGreen;

    // Retractable landing gear struts
    const gearGroup = new TransformNode('landing_gear', scene);
    gearGroup.parent = root;
    const wheelMat = new PBRMaterial('wheelMat', scene);
    wheelMat.albedoColor = new Color3(0.08, 0.08, 0.09);
    wheelMat.roughness = 0.85;
    wheelMat.metallic = 0.05;
    for (const [gx, gz] of [[0, 4.2], [-1.8, -1.2], [1.8, -1.2]]) {
      const strut = MeshBuilder.CreateCylinder(`strut_${gx}`, { diameter: 0.16, height: 1.5 }, scene);
      strut.parent = gearGroup;
      strut.position.set(gx, -1.0, gz);
      strut.material = metal;
      const wheel = MeshBuilder.CreateCylinder(`wheel_${gx}`, { diameter: 0.65, height: 0.28 }, scene);
      wheel.parent = gearGroup;
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(gx, -1.75, gz);
      wheel.material = wheelMat;
    }

    // Subtle hinged canopy glass overlay (hidden until user opens canopy with H)
    const canopyMat = new PBRMaterial('canopyOverlayMat', scene);
    canopyMat.albedoColor = new Color3(0.16, 0.24, 0.30);
    canopyMat.metallic = 0.2;
    canopyMat.roughness = 0.08;
    canopyMat.alpha = 0.28;
    const canopy = MeshBuilder.CreateCapsule('canopy_anim', { radius: 0.52, height: 3.1 }, scene);
    canopy.parent = root;
    canopy.rotation.x = Math.PI / 2;
    canopy.position.set(0, 0.86, 3.6);
    canopy.scaling.set(0.95, 1.0, 0.68);
    canopy.material = canopyMat;
    canopy.isVisible = false;

    return { root, aileronL, aileronR, elevatorL, elevatorR, rudderL, rudderR, gearGroup, canopy };
  }

  private createCockpitFrame(scene: Scene): TransformNode {
    const g = new TransformNode('cockpit_frame', scene);
    g.parent = this.root;
    const darkMat = new PBRMaterial('cockpitDark', scene);
    darkMat.albedoColor = new Color3(0.05, 0.055, 0.065);
    darkMat.roughness = 0.58;
    darkMat.metallic = 0.55;

    // Sleek low fighter glareshield + slim edge canopy bow struts centered directly ahead of pilot eye
    const glare = MeshBuilder.CreateBox('glareshield', { width: 1.85, height: 0.14, depth: 0.55 }, scene);
    glare.parent = g;
    glare.position.set(0, 0.58, 4.92);
    glare.rotation.x = 0.15;
    glare.material = darkMat;

    const archL = MeshBuilder.CreateBox('archL', { width: 0.038, height: 1.55, depth: 0.05 }, scene);
    archL.parent = g;
    archL.position.set(-0.68, 1.18, 4.78);
    archL.rotation.z = -0.32;
    archL.material = darkMat;

    const archR = MeshBuilder.CreateBox('archR', { width: 0.038, height: 1.55, depth: 0.05 }, scene);
    archR.parent = g;
    archR.position.set(0.68, 1.18, 4.78);
    archR.rotation.z = 0.32;
    archR.material = darkMat;

    const hudGlass = MeshBuilder.CreatePlane('hud_combiner_glass', { width: 0.54, height: 0.34 }, scene);
    hudGlass.parent = g;
    hudGlass.position.set(0, 0.88, 4.86);
    const glassMat = new PBRMaterial('hudGlassMat', scene);
    glassMat.albedoColor = new Color3(0.35, 0.9, 0.62);
    glassMat.emissiveColor = new Color3(0.05, 0.14, 0.09);
    glassMat.roughness = 0.05;
    glassMat.alpha = 0.09;
    glassMat.disableDepthWrite = true;
    hudGlass.material = glassMat;
    hudGlass.isVisible = false;

    return g;
  }

  public getForward(): Vector3 {
    return Vector3.TransformNormal(Vector3.Forward(), this.root.getWorldMatrix()).normalize();
  }

  public getUp(): Vector3 {
    return Vector3.TransformNormal(Vector3.Up(), this.root.getWorldMatrix()).normalize();
  }

  public getRight(): Vector3 {
    return Vector3.TransformNormal(Vector3.Right(), this.root.getWorldMatrix()).normalize();
  }

  public reset(pos = new Vector3(0, 118, -1420), headingYaw = 0) {
    this.position.copyFrom(pos);
    this.headingYaw = headingYaw;
    this.flightPitch = 0;
    this.flightBank = 0;
    this.rotation = Quaternion.RotationYawPitchRoll(headingYaw, 0, 0);
    this.speed = 165;
    this.throttle = 0.65;
    this.afterburner = false;
    this.stalling = false;
    this.hp = this.maxHp;
    this.ammo = this.maxAmmo;
    this.ammoReloading = false;
    this.ammoReloadTimer = 0;
    this.ammoIdleTimer = 0;
    this.missiles = this.maxMissiles;
    this.missileRegenTimer = 0;
    this.flares = this.maxFlares;
    this.flareCooldown = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.yawRate = 0;
    this.visualNode.setEnabled(true);
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);
    // Prime velocity forward along exact nose heading so frame 1 after cutscene never slips/drops!
    this.velocity.copyFrom(this.getForward().scale(this.speed));
  }

  public update(
    dt: number,
    input: ControlInput,
    cameraMode: CameraMode
  ): {
    crashed: boolean;
    crashReason: string;
    crashNormal: Vector3;
    crashPos: Vector3;
    oobWarning: 'none' | 'warn' | 'critical';
    oobForcedTurn: boolean;
  } {
    const inCockpit = cameraMode === 'cockpit';
    this.cockpitFrame.setEnabled(inCockpit);
    this.vapourCone.setEnabled(!inCockpit && this.vapourCone.isEnabled());
    this.surfaces.canopy.isVisible = this.canopyBlend > 0.05 && !inCockpit;

    if (input.toggleGear) this.gearDown = !this.gearDown;
    if (input.toggleCanopy) this.canopyOpen = !this.canopyOpen;
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);

    // 2-missile auto-regeneration cooldown (1 missile every 4.5 s up to max 2)
    if (this.missiles < this.maxMissiles) {
      this.missileRegenTimer += dt;
      if (this.missileRegenTimer >= this.missileRegenSec) {
        this.missileRegenTimer -= this.missileRegenSec;
        this.missiles = Math.min(this.maxMissiles, this.missiles + 1);
      }
    } else {
      this.missileRegenTimer = 0;
    }

    // Cannon 60-round magazine reload (instant on empty, or smart tactical reload after 2.0 s idle)
    if (this.ammoReloading) {
      this.ammoReloadTimer += dt;
      if (this.ammoReloadTimer >= this.ammoReloadSec) {
        this.ammo = this.maxAmmo;
        this.ammoReloading = false;
        this.ammoReloadTimer = 0;
        this.ammoIdleTimer = 0;
      }
    } else if (this.ammo < this.maxAmmo && !input.fireCannon) {
      this.ammoIdleTimer += dt;
      if (this.ammoIdleTimer >= 2.0) {
        this.ammoReloading = true;
        this.ammoReloadTimer = 0;
        this.ammoIdleTimer = 0;
      }
    } else if (input.fireCannon) {
      this.ammoIdleTimer = 0;
    }

    // Smooth throttle ramp or direct slider target (Metalstorm-style right-thumb drag rail!)
    const maxThr = input.afterburner ? 1.32 : 1.0;
    if (input.throttleTarget !== null && input.throttleTarget !== undefined) {
      const clampedT = Math.max(0.22, Math.min(maxThr, input.throttleTarget));
      this.throttle += (clampedT - this.throttle) * Math.min(1, dt * 6.5);
    } else if (input.throttleDelta !== 0) {
      this.throttle += input.throttleDelta * dt * 0.48;
    } else if (this.throttle > 1.0 && !input.afterburner) {
      this.throttle -= dt * 0.35;
    }
    this.throttle = Math.max(0.22, Math.min(maxThr, this.throttle));
    this.afterburner = input.afterburner || this.throttle > 1.02;

    // -------------------------------------------------------------------------
    // Sky Fighters 3D (com.Bingo.Fighter) inspired coordinated bank-to-turn physics:
    // • Left/Right smoothly banks up to ±68° and carves a tight turn (auto-levels on release!)
    // • Up/Down pitches cleanly within ±62° with gentle horizon stabilization on release
    // • Tight speed-dependent turn radius (slowing slightly makes dogfight turns razor-sharp)
    // • Crisp grip with subtle momentum curve — no unwanted 360° upside-down spin or mushy slip
    // -------------------------------------------------------------------------
    const maxBank = 1.12; // ~64 degrees silky fighter bank
    const targetBank = -input.roll * maxBank;
    const bankBlend = Math.abs(input.roll) > 0.04 ? 4.2 : 3.2; // silky buttery banking & auto-level
    const prevBank = this.flightBank;
    this.flightBank += (targetBank - this.flightBank) * Math.min(1, dt * bankBlend);
    this.rollRate = (this.flightBank - prevBank) / Math.max(0.001, dt);

    // Turning rate tightens naturally when flying slower (classic arcade dogfight sweet spot!)
    const turnAgility = 1.18 - Math.min(0.42, Math.max(0, (this.speed - 120) / 360));
    const bankTurnRate = -Math.sin(this.flightBank) * 1.05 * turnAgility;
    const directYawRate = input.yaw * 0.65;
    this.yawRate += (bankTurnRate + directYawRate - this.yawRate) * Math.min(1, dt * 5.6);
    this.headingYaw += this.yawRate * dt;

    // Pitch control: silky damped response + gentle horizon stabilization when stick released
    const targetPitchRate = input.pitch * 0.92 * turnAgility;
    this.pitchRate += (targetPitchRate - this.pitchRate) * Math.min(1, dt * 4.8);
    this.flightPitch += -this.pitchRate * dt;
    if (Math.abs(input.pitch) < 0.04) {
      // Gently level out pitch toward horizon when player releases stick
      this.flightPitch += (0 - this.flightPitch) * Math.min(1, dt * 0.72);
    }
    const maxPitch = 1.08; // ~62 degrees climb/dive clamp
    this.flightPitch = Math.max(-maxPitch, Math.min(maxPitch, this.flightPitch));

    // Reconstruct clean gimbal-free orientation quaternion
    this.rotation = Quaternion.RotationYawPitchRoll(this.headingYaw, this.flightPitch, this.flightBank);
    this.rotation.normalize();

    // Update world transform first so getForward() matches the exact nose vector
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);
    const fwd = this.getForward();

    // Responsive arcade airspeed envelope (108 m/s airbrake .. 168 m/s cruise .. 315 m/s afterburner)
    // Gentle climb/dive energy exchange without annoying random mid-dogfight stalls
    const targetSpeed = 92 + this.throttle * 142 + (this.afterburner ? 82 : 0);
    const accel = this.afterburner ? 68 : 44;
    const gravityEffect = -fwd.y * 22;
    this.speed += ((targetSpeed - this.speed) * (accel / 100) + gravityEffect) * dt;
    // Difficulty: stall speed multiplier (higher = easier to stall)
    const stallSpeed = 96 * this.difficulty.stallSpeedMult;
    this.stalling = this.speed < stallSpeed + 12;
    this.speed = Math.max(stallSpeed, Math.min(325, this.speed));

    // Crisp velocity alignment (tight agile grip — jet goes right where the nose points!)
    const desiredVel = fwd.scale(this.speed);
    this.velocity.x += (desiredVel.x - this.velocity.x) * Math.min(1, dt * 11.5);
    this.velocity.y += (desiredVel.y - this.velocity.y) * Math.min(1, dt * 11.5);
    this.velocity.z += (desiredVel.z - this.velocity.z) * Math.min(1, dt * 11.5);

    this.position.addInPlace(this.velocity.scale(dt));

    // Massive 27 km x 27 km open airspace sandbox & 4,500 m ceiling with smart OOB warning
    const distFromCenter = Math.hypot(this.position.x, this.position.z - 600);
    let oobWarning: 'none' | 'warn' | 'critical' = 'none';
    let oobForcedTurn = false;
    if (distFromCenter > 12800 || this.position.y > 4320) {
      oobWarning = 'critical';
    } else if (distFromCenter > 10600 || this.position.y > 3950) {
      oobWarning = 'warn';
    }
    // Hard outer wall safety clamp
    if (distFromCenter > 13600) {
      const s = 13600 / distFromCenter;
      this.position.x *= s;
      this.position.z = 600 + (this.position.z - 600) * s;
      oobForcedTurn = true;
    }
    if (this.position.y > 4500) {
      this.position.y = 4500;
      if (this.flightPitch < 0) this.flightPitch *= 0.5;
    }

    // Multi-point airframe crash detection (nose, center fuselage, left & right wingtips)
    // Any terrain, canyon valley wall, ridge, or sea collision = INSTANT KILL
    const curFwd = this.getForward();
    const curRight = this.getRight();
    const samplePts = [
      this.position.add(curFwd.scale(8.4)), // nose cone
      this.position.clone(), // fuselage center
      this.position.add(curRight.scale(-6.6)).add(curFwd.scale(-1.2)), // left wingtip
      this.position.add(curRight.scale(6.6)).add(curFwd.scale(-1.2)), // right wingtip
    ];

    let crashed = false;
    let crashReason = '';
    let crashNormal = Vector3.Up();
    let crashPos = this.position.clone();

    for (const pt of samplePts) {
      const terrainH = getTerrainHeight(pt.x, pt.z);
      const isWater = terrainH <= 0.2;
      const surfaceY = isWater ? 0 : terrainH;
      const clearance = isWater ? 2.2 : 2.6;

      if (pt.y <= surfaceY + clearance) {
        crashed = true;
        crashPos = new Vector3(pt.x, surfaceY + 0.5, pt.z);
        if (isWater) {
          crashReason = 'SEA IMPACT';
          crashNormal = Vector3.Up();
        } else {
          const [nx, ny, nz] = getTerrainNormal(pt.x, pt.z, 6);
          crashNormal = new Vector3(nx, ny, nz).normalize();
          crashReason = ny < 0.78 ? 'CANYON WALL IMPACT' : 'VALLEY FLOOR IMPACT';
        }
        this.hp = 0;
        this.position.y = Math.max(this.position.y, surfaceY + 2.0);
        this.visualNode.setEnabled(false);
        this.contrailL.emitRate = 0;
        this.contrailR.emitRate = 0;
        break;
      }
    }

    // Approximate G-force telemetry (reflects both pitch pulls & high-G banked turns!)
    let rawG = 1.0 + (Math.abs(this.pitchRate) + Math.abs(this.yawRate) * 0.9) * (this.speed / 65) * 1.3;
    // Difficulty: G-force limit multiplier (higher = more tolerance before effects)
    this.gForce = Math.min(rawG, 9.0 * this.difficulty.gForceLimitMult);

    // Smooth blended control surface animations
    this.surfaces.aileronL.rotation.x += (-input.roll * 0.48 - this.surfaces.aileronL.rotation.x) * Math.min(1, dt * 12);
    this.surfaces.aileronR.rotation.x += (input.roll * 0.48 - this.surfaces.aileronR.rotation.x) * Math.min(1, dt * 12);
    this.surfaces.elevatorL.rotation.x += (input.pitch * 0.42 - this.surfaces.elevatorL.rotation.x) * Math.min(1, dt * 12);
    this.surfaces.elevatorR.rotation.x += (input.pitch * 0.42 - this.surfaces.elevatorR.rotation.x) * Math.min(1, dt * 12);
    this.surfaces.rudderL.rotation.y += (input.yaw * 0.35 - this.surfaces.rudderL.rotation.y) * Math.min(1, dt * 12);
    this.surfaces.rudderR.rotation.y += (input.yaw * 0.35 - this.surfaces.rudderR.rotation.y) * Math.min(1, dt * 12);

    // Landing gear & canopy smooth blend
    this.gearBlend += ((this.gearDown ? 1 : 0) - this.gearBlend) * Math.min(1, dt * 3.5);
    this.surfaces.gearGroup.scaling.y = Math.max(0.01, this.gearBlend);
    this.surfaces.gearGroup.setEnabled(this.gearBlend > 0.04);

    this.canopyBlend += ((this.canopyOpen ? 1 : 0) - this.canopyBlend) * Math.min(1, dt * 3.0);
    this.surfaces.canopy.position.y = 0.86 + this.canopyBlend * 0.55;
    this.surfaces.canopy.rotation.x = Math.PI / 2 - this.canopyBlend * 0.45;

    // Contrails appear naturally at altitude or hard high-G pulls
    const contrailRate = crashed ? 0 : this.position.y > 220 || this.gForce > 3.6 ? 55 : this.afterburner ? 22 : 0;
    this.contrailL.emitRate = contrailRate;
    this.contrailR.emitRate = contrailRate;

    // Push transform to scene
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);

    return { crashed, crashReason, crashNormal, crashPos, oobWarning, oobForcedTurn };
  }

  /**
   * Dramatic autopilot bank/turn-back toward the center of Solara airspace after repeated OOB warnings.
   */
  public forceReturnToAirspace() {
    const toCenterX = 0 - this.position.x;
    const toCenterZ = 600 - this.position.z;
    this.headingYaw = Math.atan2(toCenterX, toCenterZ);
    this.flightBank = 0.85; // crisp dramatic wing-over bank visual
    this.flightPitch = this.position.y > 3800 ? 0.25 : 0; // gentle dive if at ceiling
    this.yawRate = 0;
    this.pitchRate = 0;
    this.position.x *= 0.94;
    this.position.z = 600 + (this.position.z - 600) * 0.94;
    if (this.position.y > 4200) this.position.y = 4150;
    this.rotation = Quaternion.RotationYawPitchRoll(this.headingYaw, this.flightPitch, this.flightBank);
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);
    this.velocity.copyFrom(this.getForward().scale(this.speed));
  }
}
