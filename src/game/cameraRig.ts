import { Curve3, UniversalCamera, Vector3 } from '@babylonjs/core';
import { CameraMode } from '../core/types';
import { CARRIER_POS, canyonCenterX, getTerrainHeight } from '../render/terrainData';

export interface PhotoModeState {
  active: boolean;
  fovDeg: number;
  dofEnabled: boolean;
  focusDistM: number;
  fStop: number;
  exposure: number;
  hideHud: boolean;
}

/**
 * Authored cinematic camera rig:
 * - Spring-arm chase camera with velocity lag, look-ahead, speed FOV curve, and terrain collision
 * - Harmonic damped shake curves (never raw random noise alone)
 * - Catmull-Rom title-screen flyover spline with slow dolly moves
 * - Free-flight Photo Mode camera with mouse-drag orbit and WASD/QE translation
 */
export class CameraRig {
  public camera: UniversalCamera;
  public posSmooth = new Vector3(0, 128, -1458);
  public targetSmooth = new Vector3(0, 118, -1350);

  private shakeIntensity = 0;
  private shakePhase = 0;
  private shakeFreq = 18;
  private lookAheadSmooth = new Vector3(0, 0, 1);

  private titleSpline: Vector3[];
  private titleTargetSpline: Vector3[];
  private titleT = 0;

  // Photo mode free-cam state
  public photo: PhotoModeState = {
    active: false,
    fovDeg: 42,
    dofEnabled: false,
    focusDistM: 32,
    fStop: 2.8,
    exposure: 1.0,
    hideHud: false,
  };
  private photoYaw = 0;
  private photoPitch = -0.1;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private photoKeys = new Set<string>();

  constructor(camera: UniversalCamera, canvas: HTMLCanvasElement) {
    this.camera = camera;

    // Sweeping sunrise title flyover spline: keeps USS Enterprise CVN-65 & banking F/A-18 heroically framed
    const camPts = [
      new Vector3(115, 76, CARRIER_POS.z + 240),
      new Vector3(145, 92, CARRIER_POS.z + 490),
      new Vector3(68, 126, CARRIER_POS.z + 520),
      new Vector3(-72, 124, CARRIER_POS.z + 495),
      new Vector3(-130, 82, CARRIER_POS.z + 260),
      new Vector3(0, 68, CARRIER_POS.z + 180),
    ];
    const tgtPts = [
      new Vector3(0, 72, CARRIER_POS.z + 260),
      new Vector3(0, 96, CARRIER_POS.z + 390),
      new Vector3(0, 108, CARRIER_POS.z + 420),
      new Vector3(0, 106, CARRIER_POS.z + 410),
      new Vector3(0, 68, CARRIER_POS.z + 240),
      new Vector3(0, 56, CARRIER_POS.z + 120),
    ];
    this.titleSpline = Curve3.CreateCatmullRomSpline(camPts, 48, true).getPoints();
    this.titleTargetSpline = Curve3.CreateCatmullRomSpline(tgtPts, 48, true).getPoints();

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.photo.active) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!this.photo.active || !this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.photoYaw += dx * 0.005;
      this.photoPitch = Math.max(-1.35, Math.min(1.35, this.photoPitch - dy * 0.005));
    });
    window.addEventListener('keydown', (e) => {
      if (this.photo.active) this.photoKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.photoKeys.delete(e.code);
    });
  }

  public addShake(amount: number, frequency = 19) {
    this.shakeIntensity = Math.min(1.8, Math.max(this.shakeIntensity, amount));
    this.shakeFreq = frequency;
  }

  public resetChase(pos: Vector3, fwd: Vector3) {
    this.posSmooth.copyFrom(pos).subtractInPlace(fwd.scale(28)).addInPlace(new Vector3(0, 6.8, 0));
    this.targetSmooth.copyFrom(pos).addInPlace(fwd.scale(95));
    this.lookAheadSmooth.copyFrom(fwd);
    this.shakeIntensity = 0;
  }

  public enterPhotoMode() {
    this.photo.active = true;
    const fwd = this.camera.getForwardRay().direction;
    this.photoYaw = Math.atan2(fwd.x, fwd.z);
    this.photoPitch = Math.asin(Math.max(-0.98, Math.min(0.98, fwd.y)));
    this.photo.fovDeg = Math.round((this.camera.fov * 180) / Math.PI);
  }

  public exitPhotoMode() {
    this.photo.active = false;
    this.photo.hideHud = false;
    this.photoKeys.clear();
  }

  public updatePhotoMode(dt: number) {
    const dir = new Vector3(
      Math.sin(this.photoYaw) * Math.cos(this.photoPitch),
      Math.sin(this.photoPitch),
      Math.cos(this.photoYaw) * Math.cos(this.photoPitch)
    ).normalize();
    const right = Vector3.Cross(Vector3.Up(), dir).normalize();
    const moveSpd = (this.photoKeys.has('ShiftLeft') ? 140 : 48) * dt;

    if (this.photoKeys.has('KeyW') || this.photoKeys.has('ArrowUp')) this.camera.position.addInPlace(dir.scale(moveSpd));
    if (this.photoKeys.has('KeyS') || this.photoKeys.has('ArrowDown')) this.camera.position.subtractInPlace(dir.scale(moveSpd));
    if (this.photoKeys.has('KeyD') || this.photoKeys.has('ArrowRight')) this.camera.position.addInPlace(right.scale(moveSpd));
    if (this.photoKeys.has('KeyA') || this.photoKeys.has('ArrowLeft')) this.camera.position.subtractInPlace(right.scale(moveSpd));
    if (this.photoKeys.has('KeyE')) this.camera.position.y += moveSpd;
    if (this.photoKeys.has('KeyQ')) this.camera.position.y -= moveSpd;

    const minFloor = Math.max(2.5, getTerrainHeight(this.camera.position.x, this.camera.position.z) + 2.5);
    if (this.camera.position.y < minFloor) this.camera.position.y = minFloor;

    this.camera.setTarget(this.camera.position.add(dir.scale(50)));
    this.camera.fov = (this.photo.fovDeg * Math.PI) / 180;
    this.camera.upVector.set(0, 1, 0);
  }

  public updateTitleFlyover(dt: number) {
    // Slow cinematic dolly along closed spline loop
    this.titleT = (this.titleT + dt * 0.022) % 1;
    const n = this.titleSpline.length;
    const idxF = this.titleT * n;
    const i0 = Math.floor(idxF) % n;
    const i1 = (i0 + 1) % n;
    const frac = idxF - Math.floor(idxF);

    const pos = Vector3.Lerp(this.titleSpline[i0], this.titleSpline[i1], frac);
    const tgt = Vector3.Lerp(this.titleTargetSpline[i0], this.titleTargetSpline[i1], frac);
    this.camera.position.copyFrom(pos);
    this.camera.setTarget(tgt);
    this.camera.upVector.set(0, 1, 0);
    // Slightly tighter cinema telephoto equivalent on title establishing shot
    this.camera.fov = 0.66;
  }

  public updateGameplay(
    dt: number,
    realDt: number,
    mode: CameraMode,
    playerPos: Vector3,
    fwd: Vector3,
    up: Vector3,
    right: Vector3,
    speed: number,
    afterburner: boolean,
    gForce: number,
    rollInput: number,
    lockTargetPos: Vector3 | null,
    nearMissFactor: number
  ) {
    // Decay authored damped harmonic shake
    this.shakePhase += realDt * this.shakeFreq;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - realDt * 2.2);
    const buffet = afterburner ? 0.09 : Math.max(0, (gForce - 3.2) * 0.045);
    const totalShake = this.shakeIntensity + buffet;
    const sx = Math.sin(this.shakePhase * 1.13) * 0.42 * totalShake;
    const sy = Math.cos(this.shakePhase * 1.67) * 0.34 * totalShake;

    // Authored speed-to-FOV ease curve (~39mm -> ~26mm wide under afterburner surge!)
    const speedT = Math.max(0, Math.min(1, (speed - 90) / 230));
    const easedSpeed = speedT * speedT * (3 - 2 * speedT);
    const targetFov = mode === 'cockpit'
      ? 0.78 + easedSpeed * 0.10 + (afterburner ? 0.05 : 0)
      : 0.69 + easedSpeed * 0.11 + (afterburner ? 0.06 : 0) - nearMissFactor * 0.08;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, realDt * 5.5);

    if (mode === 'cockpit') {
      const eye = playerPos.add(fwd.scale(4.15)).add(up.scale(1.12));
      this.camera.position.copyFrom(eye).addInPlace(right.scale(sx * 0.06)).addInPlace(up.scale(sy * 0.06));
      this.camera.setTarget(eye.add(fwd.scale(340)));
      this.camera.upVector.copyFrom(up);
      return;
    }

    // Spring-arm chase or lock-on with responsive Sky Fighters 3D style bank framing
    const lagBack = (afterburner ? 28.5 : 23.5) + easedSpeed * 3.5 - nearMissFactor * 4.0;
    const lookTarget = Vector3.Lerp(this.lookAheadSmooth, fwd, Math.min(1, dt * 7.5));
    this.lookAheadSmooth.copyFrom(lookTarget).normalize();

    let desiredPos: Vector3;
    let desiredTarget: Vector3;

    if (mode === 'lockon' && lockTargetPos) {
      const toT = lockTargetPos.subtract(playerPos).normalize();
      desiredPos = playerPos.subtract(toT.scale(26)).add(new Vector3(0, 7.8, 0)).add(right.scale(-rollInput * 2.0));
      desiredTarget = playerPos.add(toT.scale(140));
    } else {
      desiredPos = playerPos
        .subtract(fwd.scale(lagBack))
        .add(up.scale(5.4))
        .add(right.scale(-rollInput * 2.4));
      desiredTarget = playerPos.add(this.lookAheadSmooth.scale(105)).add(up.scale(1.1));
    }

    // Silky-smooth spring follow (zero micro-jitter even on mobile touchscreens!)
    const posA = Math.min(1, realDt * 6.4);
    const tgtA = Math.min(1, realDt * 8.8);
    this.posSmooth = Vector3.Lerp(this.posSmooth, desiredPos, posA);
    this.targetSmooth = Vector3.Lerp(this.targetSmooth, desiredTarget, tgtA);

    // Terrain & sea collision safety margin (never clips through canyon wall or sea)
    const camFloor = Math.max(4.5, getTerrainHeight(this.posSmooth.x, this.posSmooth.z) + 5.5);
    if (this.posSmooth.y < camFloor) {
      this.posSmooth.y = camFloor;
    }

    this.camera.position.copyFrom(this.posSmooth).addInPlace(right.scale(sx)).addInPlace(up.scale(sy));
    this.camera.setTarget(this.targetSmooth);
    this.camera.upVector.set(0, 1, 0);

    void canyonCenterX;
  }
}
