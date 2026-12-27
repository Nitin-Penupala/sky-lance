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
import { CameraMode } from '../core/types';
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
  public ammo = 600;
  public maxAmmo = 600;
  public missiles = 8;
  public maxMissiles = 8;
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

  private surfaces: ProceduralControlSurfaces;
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
    this.rotation = Quaternion.RotationYawPitchRoll(headingYaw, 0, 0);
    this.speed = 152;
    this.throttle = 0.68;
    this.afterburner = false;
    this.stalling = false;
    this.hp = this.maxHp;
    this.ammo = this.maxAmmo;
    this.missiles = this.maxMissiles;
    this.flares = this.maxFlares;
    this.flareCooldown = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.yawRate = 0;
    this.visualNode.setEnabled(true);
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);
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
  } {
    const inCockpit = cameraMode === 'cockpit';
    this.cockpitFrame.setEnabled(inCockpit);
    this.vapourCone.setEnabled(!inCockpit && this.vapourCone.isEnabled());
    this.surfaces.canopy.isVisible = this.canopyBlend > 0.05 && !inCockpit;

    if (input.toggleGear) this.gearDown = !this.gearDown;
    if (input.toggleCanopy) this.canopyOpen = !this.canopyOpen;
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);

    // Smooth throttle ramp (feels weighty & predictable holding touch ▲/▼ chevrons)
    if (input.throttleDelta !== 0) {
      this.throttle += input.throttleDelta * dt * 0.42;
    } else if (this.throttle > 1.0 && !input.afterburner) {
      this.throttle -= dt * 0.35;
    }
    const maxThr = input.afterburner ? 1.32 : 1.0;
    this.throttle = Math.max(0.18, Math.min(maxThr, this.throttle));
    this.afterburner = input.afterburner || this.throttle > 1.02;

    // Realistic heavy fighter-jet aerodynamic inertia & damped angular rates (never twitchy!)
    const authority = Math.max(0.32, Math.min(1.0, this.speed / 135));
    const targetPitch = input.pitch * 1.12 * authority;
    const targetRoll = -input.roll * 1.65 * authority;
    const targetYaw = input.yaw * 0.62 * authority;

    const blend = Math.min(1, dt * 3.8);
    this.pitchRate += (targetPitch - this.pitchRate) * blend;
    this.rollRate += (targetRoll - this.rollRate) * blend;
    this.yawRate += (targetYaw - this.yawRate) * blend;

    // Apply local rotation delta (pitch around local X, yaw around local Y, roll around local Z)
    const dq = Quaternion.RotationYawPitchRoll(this.yawRate * dt, -this.pitchRate * dt, this.rollRate * dt);
    this.rotation.multiplyInPlace(dq);
    this.rotation.normalize();

    // Bank-to-turn assist (makes arcade canyon carving feel super cinematic!)
    const fwd = this.getForward();
    const right = this.getRight();
    const up = this.getUp();
    const bankSin = -right.y;
    const bankTurnYaw = bankSin * 0.85 * authority * dt;
    if (Math.abs(bankTurnYaw) > 0.0001) {
      const worldTurn = Quaternion.RotationAxis(Vector3.Up(), bankTurnYaw);
      this.rotation = worldTurn.multiply(this.rotation);
      this.rotation.normalize();
    }

    // Subtle pitch-level gentle assist when no input and flying upright
    if (Math.abs(input.roll) < 0.05 && Math.abs(bankSin) < 0.35 && up.y > 0.4) {
      const lvl = Quaternion.RotationAxis(fwd, -bankSin * 0.25 * dt);
      this.rotation = lvl.multiply(this.rotation);
    }

    // Speed dynamics: thrust vs drag vs pitch gravity component + stall at low speed
    const targetSpeed = 62 + this.throttle * 185 + (this.afterburner ? 68 : 0);
    const accel = this.afterburner ? 62 : 34;
    const gravityEffect = -fwd.y * 28;
    this.speed += ((targetSpeed - this.speed) * (accel / 120) + gravityEffect) * dt;
    this.speed = Math.max(42, Math.min(355, this.speed));
    this.stalling = this.speed < 72;

    if (this.stalling) {
      // Gentle stall nose-drop recovery cue
      const drop = Quaternion.RotationYawPitchRoll(0, 0.35 * dt, 0);
      this.rotation.multiplyInPlace(drop);
      this.rotation.normalize();
    }

    // Integrate momentum velocity
    const desiredVel = this.getForward().scale(this.speed);
    this.velocity.x += (desiredVel.x - this.velocity.x) * Math.min(1, dt * 4.8);
    this.velocity.y += (desiredVel.y - this.velocity.y) * Math.min(1, dt * 4.8);
    this.velocity.z += (desiredVel.z - this.velocity.z) * Math.min(1, dt * 4.8);
    if (this.stalling) {
      this.velocity.y -= 18 * dt;
    }

    this.position.addInPlace(this.velocity.scale(dt));

    // Soft world horizontal boundary (turn back gently before edge)
    const maxR = 4000;
    if (Math.abs(this.position.x) > maxR) this.position.x = Math.sign(this.position.x) * maxR;
    if (this.position.z > 3900) this.position.z = 3900;
    if (this.position.z < -3600) this.position.z = -3600;
    if (this.position.y > 1450) this.position.y = 1450;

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

    // Approximate G-force telemetry
    this.gForce = 1.0 + Math.abs(this.pitchRate) * (this.speed / 58) * 1.45;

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

    return { crashed, crashReason, crashNormal, crashPos };
  }
}
