import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  Scene,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
} from '@babylonjs/core';

function createSoftParticleTex(scene: Scene, name: string, inner: string, mid: string): Texture {
  const sz = 128;
  const dt = new DynamicTexture(name, { width: sz, height: sz }, scene, true);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(sz / 2, sz / 2, 2, sz / 2, sz / 2, sz / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, sz, sz);
  dt.hasAlpha = true;
  dt.update(true);
  return dt;
}

function createVapourRingTex(scene: Scene): Texture {
  const sz = 256;
  const dt = new DynamicTexture('vapourConeTex', { width: sz, height: sz }, scene, true);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, sz, sz);
  // Soft vertical alpha gradient along cone side (transparent at base & tip, wispy cloud mid-cone)
  const g = ctx.createLinearGradient(0, 0, 0, sz);
  g.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  g.addColorStop(0.32, 'rgba(240,245,252,0.52)');
  g.addColorStop(0.62, 'rgba(232,240,248,0.28)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, sz, sz);
  dt.hasAlpha = true;
  dt.update(true);
  return dt;
}

function createFlamePlumeTex(scene: Scene): Texture {
  const sz = 128;
  const dt = new DynamicTexture('flamePlumeTex', { width: sz, height: sz }, scene, true);
  const ctx = dt.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, sz, sz);
  // Hot white-blue shock diamond nozzle transitioning to warm amber tail fading cleanly to zero
  const g = ctx.createLinearGradient(0, sz, 0, 0);
  g.addColorStop(0.0, 'rgba(255, 252, 240, 0.98)');
  g.addColorStop(0.18, 'rgba(180, 220, 255, 0.88)');
  g.addColorStop(0.45, 'rgba(255, 165, 62, 0.72)');
  g.addColorStop(0.78, 'rgba(255, 92, 20, 0.25)');
  g.addColorStop(1.0, 'rgba(255, 60, 10, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, sz, sz);
  dt.hasAlpha = true;
  dt.update(true);
  return dt;
}

export class VfxManager {
  private scene: Scene;
  private smokeTex: Texture;
  private sparkTex: Texture;
  private flameTex: Texture;
  private vapourMat: StandardMaterial;
  private abMat: StandardMaterial;
  private flareMat: StandardMaterial;

  private explosions: Array<{ ps: ParticleSystem; age: number; maxAge: number }> = [];
  private fadingTrails: Array<{ ps: ParticleSystem; emitter: Mesh; age: number; maxAge: number }> = [];
  private activeFlares: Array<{ mesh: Mesh; vel: Vector3; age: number; life: number }> = [];
  private debris: Array<{ mesh: Mesh; vel: Vector3; rotVel: Vector3; age: number; life: number }> = [];
  private debrisMat: StandardMaterial;
  private dustPool: ParticleSystem;
  private sprayPool: ParticleSystem;
  private dustEmitter: Mesh;
  private sprayEmitter: Mesh;

  constructor(scene: Scene) {
    this.scene = scene;
    this.smokeTex = createSoftParticleTex(scene, 'vfxSmoke', 'rgba(245,235,220,0.85)', 'rgba(180,165,152,0.35)');
    this.sparkTex = createSoftParticleTex(scene, 'vfxSpark', 'rgba(255,244,210,1.0)', 'rgba(255,140,40,0.65)');
    this.flameTex = createFlamePlumeTex(scene);

    this.vapourMat = new StandardMaterial('vapourConeMat', scene);
    const vTex = createVapourRingTex(scene);
    this.vapourMat.diffuseTexture = vTex;
    this.vapourMat.opacityTexture = vTex;
    this.vapourMat.emissiveColor = new Color3(0.95, 0.96, 0.98);
    this.vapourMat.diffuseColor = Color3.White();
    this.vapourMat.specularColor = Color3.Black();
    this.vapourMat.disableLighting = true;
    this.vapourMat.disableDepthWrite = true;
    this.vapourMat.alpha = 0.0;
    this.vapourMat.backFaceCulling = false;

    this.abMat = new StandardMaterial('afterburnerMat', scene);
    this.abMat.diffuseTexture = this.flameTex;
    this.abMat.opacityTexture = this.flameTex;
    this.abMat.emissiveTexture = this.flameTex;
    this.abMat.emissiveColor = new Color3(2.2, 1.35, 0.72);
    this.abMat.diffuseColor = Color3.Black();
    this.abMat.disableLighting = true;
    this.abMat.disableDepthWrite = true;
    this.abMat.alpha = 0.0;
    this.abMat.backFaceCulling = false;

    this.flareMat = new StandardMaterial('flareMat', scene);
    this.flareMat.emissiveColor = new Color3(3.2, 2.3, 1.1);
    this.flareMat.diffuseColor = Color3.White();
    this.flareMat.disableLighting = true;

    this.debrisMat = new StandardMaterial('crashDebrisMat', scene);
    this.debrisMat.emissiveColor = new Color3(1.6, 0.55, 0.14);
    this.debrisMat.diffuseColor = new Color3(0.22, 0.22, 0.24);

    // Pooled low-altitude desert dust plume (zero cost at rest when emitRate=0)
    this.dustEmitter = MeshBuilder.CreateBox('dust_emitter', { size: 0.1 }, scene);
    this.dustEmitter.isVisible = false;
    this.dustPool = new ParticleSystem('canyon_dust_pool', 160, scene);
    this.dustPool.particleTexture = this.smokeTex;
    this.dustPool.emitter = this.dustEmitter;
    this.dustPool.minEmitBox = new Vector3(-6, 0, -6);
    this.dustPool.maxEmitBox = new Vector3(6, 1.5, 6);
    this.dustPool.color1 = new Color4(0.76, 0.58, 0.42, 0.34);
    this.dustPool.color2 = new Color4(0.62, 0.45, 0.31, 0.22);
    this.dustPool.colorDead = new Color4(0.55, 0.42, 0.30, 0.0);
    this.dustPool.minSize = 4.5;
    this.dustPool.maxSize = 18.0;
    this.dustPool.minLifeTime = 0.85;
    this.dustPool.maxLifeTime = 1.9;
    this.dustPool.emitRate = 0;
    this.dustPool.gravity = new Vector3(0, 2.5, 0);
    this.dustPool.minEmitPower = 4;
    this.dustPool.maxEmitPower = 14;
    this.dustPool.start();

    // Pooled low-altitude ocean sea-spray rooster tail (zero cost at rest)
    this.sprayEmitter = MeshBuilder.CreateBox('spray_emitter', { size: 0.1 }, scene);
    this.sprayEmitter.isVisible = false;
    this.sprayPool = new ParticleSystem('ocean_spray_pool', 160, scene);
    this.sprayPool.particleTexture = this.smokeTex;
    this.sprayPool.emitter = this.sprayEmitter;
    this.sprayPool.minEmitBox = new Vector3(-5, 0, -5);
    this.sprayPool.maxEmitBox = new Vector3(5, 0.8, 5);
    this.sprayPool.color1 = new Color4(0.92, 0.96, 1.0, 0.38);
    this.sprayPool.color2 = new Color4(0.78, 0.88, 0.95, 0.22);
    this.sprayPool.colorDead = new Color4(0.85, 0.92, 0.96, 0.0);
    this.sprayPool.minSize = 3.2;
    this.sprayPool.maxSize = 14.0;
    this.sprayPool.minLifeTime = 0.65;
    this.sprayPool.maxLifeTime = 1.35;
    this.sprayPool.emitRate = 0;
    this.sprayPool.gravity = new Vector3(0, -4.5, 0);
    this.sprayPool.minEmitPower = 5;
    this.sprayPool.maxEmitPower = 16;
    this.sprayPool.start();
  }

  public updateSurfaceContact(playerPos: Vector3, groundY: number, speed: number) {
    const overSea = groundY <= 0.5;
    const altAgl = playerPos.y - Math.max(0, groundY);
    if (altAgl < 32 && speed > 75) {
      const intensity = Math.max(0, 1 - altAgl / 32) * Math.min(1.2, speed / 180);
      if (overSea) {
        this.sprayEmitter.position.set(playerPos.x, 0.4, playerPos.z);
        this.sprayPool.emitRate = Math.round(95 * intensity);
        this.dustPool.emitRate = 0;
      } else {
        this.dustEmitter.position.set(playerPos.x, groundY + 0.6, playerPos.z);
        this.dustPool.emitRate = Math.round(85 * intensity);
        this.sprayPool.emitRate = 0;
      }
    } else {
      this.dustPool.emitRate = 0;
      this.sprayPool.emitRate = 0;
    }
  }

  public createAfterburnerCones(parent: TransformNode, offsets: Vector3[]): Mesh[] {
    return offsets.map((off, idx) => {
      const cone = MeshBuilder.CreateCylinder(
        `ab_cone_${parent.name}_${idx}`,
        { diameterTop: 0.1, diameterBottom: 0.86, height: 5.4, tessellation: 16, cap: Mesh.NO_CAP },
        this.scene
      );
      cone.parent = parent;
      cone.rotation.x = -Math.PI / 2;
      cone.position.copyFrom(off);
      const m = this.abMat.clone(`abMat_${parent.name}_${idx}`);
      m.alphaMode = 2; // ALPHA_ADD for glowing jet plasma
      cone.material = m;
      cone.isPickable = false;
      return cone;
    });
  }

  public createVapourCone(parent: TransformNode): Mesh {
    const cone = MeshBuilder.CreateCylinder(
      `vapour_${parent.name}`,
      { diameterTop: 12.8, diameterBottom: 1.4, height: 3.6, tessellation: 32, cap: Mesh.NO_CAP, sideOrientation: Mesh.DOUBLESIDE },
      this.scene
    );
    cone.parent = parent;
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.25, -1.8);
    cone.material = this.vapourMat;
    cone.isPickable = false;
    return cone;
  }

  public createContrailEmitter(parent: TransformNode, localPos: Vector3): ParticleSystem {
    const emitterMesh = MeshBuilder.CreateBox(`contrail_em_${parent.name}_${localPos.x}`, { size: 0.1 }, this.scene);
    emitterMesh.parent = parent;
    emitterMesh.position.copyFrom(localPos);
    emitterMesh.isVisible = false;
    emitterMesh.isPickable = false;

    const ps = new ParticleSystem(`contrail_${parent.name}_${localPos.x}`, 260, this.scene);
    ps.particleTexture = this.smokeTex;
    ps.emitter = emitterMesh;
    ps.minEmitBox = new Vector3(-0.08, -0.08, -0.08);
    ps.maxEmitBox = new Vector3(0.08, 0.08, 0.08);
    ps.color1 = new Color4(0.96, 0.95, 0.94, 0.16);
    ps.color2 = new Color4(0.92, 0.90, 0.88, 0.08);
    ps.colorDead = new Color4(0.88, 0.86, 0.84, 0.0);
    ps.minSize = 0.28;
    ps.maxSize = 1.45;
    ps.minLifeTime = 1.2;
    ps.maxLifeTime = 2.4;
    ps.emitRate = 0;
    ps.gravity = Vector3.Zero();
    ps.minEmitPower = 0;
    ps.maxEmitPower = 1.2;
    ps.start();
    return ps;
  }

  /**
   * Attaches a bright rocket exhaust core streak + lingering billowing smoke trail to a missile.
   */
  public attachMissileStreak(missileMesh: Mesh, fromPlayer: boolean): { flame: Mesh; smoke: ParticleSystem; emitter: Mesh } {
    // 1. Bright elongated additive exhaust flame core
    const flame = MeshBuilder.CreateCylinder(
      `msl_flame_${performance.now()}`,
      { diameterTop: 0.08, diameterBottom: 0.92, height: 11.5, tessellation: 10, cap: Mesh.NO_CAP },
      this.scene
    );
    flame.parent = missileMesh;
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0, -6.2);
    const fMat = this.abMat.clone(`mslFlameMat_${performance.now()}`);
    fMat.alpha = 0.96;
    fMat.alphaMode = 2; // ALPHA_ADD
    fMat.emissiveColor = fromPlayer ? new Color3(2.8, 2.0, 0.95) : new Color3(2.8, 0.95, 0.45);
    flame.material = fMat;
    flame.isPickable = false;

    // 2. Persistent world-space billowing white/silver smoke trail (lingers dramatically after launch & impact!)
    const emitter = MeshBuilder.CreateBox(`msl_em_${performance.now()}`, { size: 0.1 }, this.scene);
    emitter.parent = missileMesh;
    emitter.position.set(0, 0, -2.0);
    emitter.isVisible = false;
    emitter.isPickable = false;

    const smoke = new ParticleSystem(`msl_smoke_${performance.now()}`, 320, this.scene);
    smoke.particleTexture = this.smokeTex;
    smoke.emitter = emitter;
    smoke.minEmitBox = new Vector3(-0.35, -0.35, -0.35);
    smoke.maxEmitBox = new Vector3(0.35, 0.35, 0.35);
    smoke.color1 = fromPlayer ? new Color4(1.0, 0.97, 0.92, 0.85) : new Color4(0.95, 0.72, 0.62, 0.8);
    smoke.color2 = fromPlayer ? new Color4(0.88, 0.88, 0.92, 0.56) : new Color4(0.68, 0.58, 0.58, 0.52);
    smoke.colorDead = new Color4(0.82, 0.82, 0.84, 0.0);
    smoke.minSize = 0.75;
    smoke.maxSize = 4.8;
    smoke.minLifeTime = 1.8;
    smoke.maxLifeTime = 3.4;
    smoke.emitRate = 180;
    smoke.gravity = new Vector3(0, 0.6, 0);
    smoke.minEmitPower = 1;
    smoke.maxEmitPower = 5;
    smoke.start();

    return { flame, smoke, emitter };
  }

  /**
   * Stops emitting new smoke and lets the missile streak fade naturally in the sky after detonation.
   */
  public detachMissileStreak(streak: { flame: Mesh; smoke: ParticleSystem; emitter: Mesh }, lastPos: Vector3) {
    streak.flame.material?.dispose();
    streak.flame.dispose();
    streak.emitter.setParent(null);
    streak.emitter.position.copyFrom(lastPos);
    streak.smoke.stop();
    this.fadingTrails.push({ ps: streak.smoke, emitter: streak.emitter, age: 0, maxAge: 3.3 });
  }

  public spawnExplosion(position: Vector3, scale = 1.0) {
    const ps = new ParticleSystem(`explosion_${performance.now()}`, Math.round(180 * scale), this.scene);
    ps.particleTexture = this.sparkTex;
    ps.emitter = position.clone();
    ps.minEmitBox = new Vector3(-2 * scale, -2 * scale, -2 * scale);
    ps.maxEmitBox = new Vector3(2 * scale, 2 * scale, 2 * scale);
    ps.color1 = new Color4(1.0, 0.82, 0.38, 1.0);
    ps.color2 = new Color4(0.95, 0.36, 0.10, 0.9);
    ps.colorDead = new Color4(0.18, 0.15, 0.14, 0.0);
    ps.minSize = 5 * scale;
    ps.maxSize = 22 * scale;
    ps.minLifeTime = 0.35;
    ps.maxLifeTime = 1.15;
    ps.emitRate = 950;
    ps.manualEmitCount = Math.round(120 * scale);
    ps.minEmitPower = 24 * scale;
    ps.maxEmitPower = 85 * scale;
    ps.direction1 = new Vector3(-1, -0.4, -1);
    ps.direction2 = new Vector3(1, 1.2, 1);
    ps.gravity = new Vector3(0, -14, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.start();

    const smoke = new ParticleSystem(`explosionSmoke_${performance.now()}`, Math.round(110 * scale), this.scene);
    smoke.particleTexture = this.smokeTex;
    smoke.emitter = position.clone();
    smoke.minEmitBox = new Vector3(-3 * scale, -1 * scale, -3 * scale);
    smoke.maxEmitBox = new Vector3(3 * scale, 3 * scale, 3 * scale);
    smoke.color1 = new Color4(0.32, 0.27, 0.24, 0.72);
    smoke.color2 = new Color4(0.16, 0.14, 0.13, 0.45);
    smoke.colorDead = new Color4(0.12, 0.11, 0.11, 0.0);
    smoke.minSize = 8 * scale;
    smoke.maxSize = 36 * scale;
    smoke.minLifeTime = 1.1;
    smoke.maxLifeTime = 2.8;
    smoke.manualEmitCount = Math.round(70 * scale);
    smoke.minEmitPower = 10 * scale;
    smoke.maxEmitPower = 38 * scale;
    smoke.direction1 = new Vector3(-1, 0.2, -1);
    smoke.direction2 = new Vector3(1, 1.4, 1);
    smoke.gravity = new Vector3(0, 6, 0);
    smoke.start();

    this.explosions.push({ ps, age: 0, maxAge: 1.5 });
    this.explosions.push({ ps: smoke, age: 0, maxAge: 3.2 });
  }

  public spawnFlareBurst(position: Vector3, forward: Vector3, right: Vector3, baseVel: Vector3) {
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const orb = MeshBuilder.CreateSphere(`flare_${performance.now()}_${i}`, { diameter: 1.4, segments: 6 }, this.scene);
      orb.position.copyFrom(position);
      orb.material = this.flareMat;
      const vel = baseVel
        .scale(0.55)
        .add(right.scale(side * (26 + Math.random() * 14)))
        .add(forward.scale(-18 - Math.random() * 12))
        .add(new Vector3(0, -14 - Math.random() * 10, 0));
      this.activeFlares.push({ mesh: orb, vel, age: 0, life: 2.2 });
    }
  }

  public spawnCrashDebris(position: Vector3, impactVel: Vector3, surfaceNormal: Vector3) {
    // Bounce glowing twisted jet fragments forward & upward away from the valley wall/floor
    const baseSpeed = Math.max(25, Math.min(95, impactVel.length() * 0.45));
    const bounceDir = impactVel
      .normalize()
      .subtract(surfaceNormal.scale(2 * Vector3.Dot(impactVel.normalize(), surfaceNormal)))
      .normalize();

    for (let i = 0; i < 16; i++) {
      const piece = MeshBuilder.CreateBox(
        `debris_${performance.now()}_${i}`,
        { width: 0.6 + Math.random() * 1.8, height: 0.2 + Math.random() * 0.6, depth: 0.8 + Math.random() * 2.2 },
        this.scene
      );
      piece.position.copyFrom(position).addInPlace(surfaceNormal.scale(1.5 + Math.random() * 2.5));
      piece.material = this.debrisMat;
      const spread = new Vector3((Math.random() - 0.5) * 42, 10 + Math.random() * 34, (Math.random() - 0.5) * 42);
      const vel = bounceDir.scale(baseSpeed * (0.45 + Math.random() * 0.65)).add(spread);
      const rotVel = new Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      this.debris.push({ mesh: piece, vel, rotVel, age: 0, life: 2.6 + Math.random() * 1.4 });
    }
    this.spawnExplosion(position.add(surfaceNormal.scale(3.0)), 2.5);
  }

  public clearDebris() {
    for (const d of this.debris) d.mesh.dispose();
    this.debris = [];
  }

  public update(dt: number, vapourStrength: number, afterburnerFactor: number, abCones: Mesh[], vapourCone: Mesh) {
    const targetV = Math.max(0, Math.min(0.46, vapourStrength));
    this.vapourMat.alpha += (targetV - this.vapourMat.alpha) * Math.min(1, dt * 8);
    vapourCone.setEnabled(this.vapourMat.alpha > 0.015);
    if (vapourCone.isEnabled()) {
      const pulse = 1 + Math.sin(performance.now() * 0.025) * 0.04;
      vapourCone.scaling.set(pulse, 1, pulse);
    }

    for (const cone of abCones) {
      const m = cone.material as StandardMaterial;
      m.alpha += (afterburnerFactor * 0.92 - m.alpha) * Math.min(1, dt * 10);
      cone.setEnabled(m.alpha > 0.02);
      if (cone.isEnabled()) {
        const flicker = 0.88 + Math.random() * 0.28;
        cone.scaling.set(
          0.78 + afterburnerFactor * 0.28,
          flicker * (0.55 + afterburnerFactor * 0.95),
          0.78 + afterburnerFactor * 0.28
        );
      }
    }

    for (let i = this.activeFlares.length - 1; i >= 0; i--) {
      const f = this.activeFlares[i];
      f.age += dt;
      f.vel.y -= 9.8 * dt;
      f.vel.scaleInPlace(Math.max(0, 1 - dt * 0.55));
      f.mesh.position.addInPlace(f.vel.scale(dt));
      const s = Math.max(0.1, 1 - f.age / f.life);
      f.mesh.scaling.setAll(s * 1.4);
      if (f.age >= f.life) {
        f.mesh.dispose();
        this.activeFlares.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.age += dt;
      if (e.age >= e.maxAge) {
        e.ps.dispose();
        this.explosions.splice(i, 1);
      }
    }

    for (let i = this.fadingTrails.length - 1; i >= 0; i--) {
      const t = this.fadingTrails[i];
      t.age += dt;
      if (t.age >= t.maxAge) {
        t.ps.dispose();
        t.emitter.dispose();
        this.fadingTrails.splice(i, 1);
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      d.vel.y -= 24 * dt;
      d.mesh.position.addInPlace(d.vel.scale(dt));
      d.mesh.rotation.addInPlace(d.rotVel.scale(dt));
      if (d.age >= d.life) {
        d.mesh.dispose();
        this.debris.splice(i, 1);
      }
    }
  }

  public getActiveFlarePositions(): Vector3[] {
    return this.activeFlares.map((f) => f.mesh.position);
  }
}
