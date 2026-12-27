import { CascadedShadowGenerator, Color3, Mesh, Quaternion, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { loadNormalizedModel } from '../assets/loader';
import { AIState, DifficultyConfig } from '../core/types';
import { getTerrainHeight } from '../render/terrainData';
import { VfxManager } from '../render/vfx';

export class EnemyJet {
  public id: string;
  public label: string;
  public root: TransformNode;
  public position: Vector3;
  public rotation = Quaternion.Identity();
  public velocity = Vector3.Zero();
  public speed = 135;

  public hp = 100;
  public maxHp = 100;
  public alive = true;
  public hitRadius = 19;

  public aiState: AIState = 'patrol';
  private stateTimer = 0;
  private fireCooldown = 2.0;
  private missileCooldown = 9.0;
  private patrolCenter: Vector3;
  private patrolAngle: number;
  private abCones: Mesh[] = [];
  private lastDistToPlayer = 9999;
  private flybyCooldown = 0;

  // Difficulty multipliers applied to this enemy's AI
  private difficulty: DifficultyConfig;

  constructor(id: string, label: string, spawn: Vector3, patrolCenter: Vector3, angle: number, scene: Scene, vfx: VfxManager) {
    this.id = id;
    this.label = label;
    this.root = new TransformNode(`enemy_${id}`, scene);
    this.position = spawn.clone();
    this.patrolCenter = patrolCenter.clone();
    this.patrolAngle = angle;
    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;

    this.abCones = vfx.createAfterburnerCones(this.root, [new Vector3(0, 0, -10.5)]);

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
    const loaded = await loadNormalizedModel(scene, 'enemy_jet', {
      tintColor: new Color3(0.42, 0.44, 0.47),
      targetDimension: 'length',
    });
    loaded.root.parent = this.root;
    if (shadowGen) {
      for (const m of loaded.meshes) {
        shadowGen.addShadowCaster(m, false);
        m.receiveShadows = true;
      }
    }
  }

  public getForward(): Vector3 {
    return Vector3.TransformNormal(Vector3.Forward(), this.root.getWorldMatrix()).normalize();
  }

  public update(
    dt: number,
    playerPos: Vector3,
    playerForward: Vector3,
    incomingMissileDist: number,
    onFireCannon: (origin: Vector3, dir: Vector3) => void,
    onFireMissile: (origin: Vector3, dir: Vector3) => void,
    onFlyby: (closingSpeed: number, dist: number) => void
  ) {
    if (!this.alive) return;

    this.stateTimer += dt;
    // Difficulty: slower/faster reaction time
    const reactionOffset = this.difficulty.enemyReactionTimeOffsetMs / 1000;
    this.fireCooldown -= dt * (1 + reactionOffset);
    this.missileCooldown -= dt * (1 + reactionOffset);
    this.flybyCooldown = Math.max(0, this.flybyCooldown - dt);

    const toPlayer = playerPos.subtract(this.position);
    const dist = toPlayer.length();
    const closing = (this.lastDistToPlayer - dist) / Math.max(0.001, dt);
    if (dist < 115 && this.lastDistToPlayer >= 115 && this.flybyCooldown <= 0) {
      onFlyby(closing, dist);
      this.flybyCooldown = 5.0;
    }
    this.lastDistToPlayer = dist;

    // Smooth AI state transitions with STRICT arena containment (ZERO runaway bandits!)
    const distFromPatrol = Vector3.Distance(this.position, this.patrolCenter);
    const arenaR = Math.hypot(this.position.x, this.position.z - 900);
    if (arenaR > 4200 || distFromPatrol > 3400) {
      // Hard leash back toward patrol center inside active airspace
      this.aiState = 'pursue';
      this.stateTimer = 0;
    } else if (incomingMissileDist < 420) {
      this.aiState = 'break';
      this.stateTimer = 0;
    } else if (dist > 2600) {
      this.aiState = 'pursue';
      this.stateTimer = 0;
    } else if (dist < 1850 && this.aiState === 'patrol') {
      this.aiState = 'pursue';
      this.stateTimer = 0;
    } else if (this.aiState === 'pursue' && dist < 240) {
      this.aiState = 'evade';
      this.stateTimer = 0;
    } else if ((this.aiState === 'evade' || this.aiState === 'break') && this.stateTimer > 3.6 / this.difficulty.aiAggressionMult) {
      this.aiState = dist < 2800 ? 'pursue' : 'patrol';
      this.stateTimer = 0;
    }

    // Choose desired target point (keep patrol/pursue firmly inside combat airspace!)
    let goal = this.patrolCenter.clone();
    if (arenaR > 4200 || distFromPatrol > 3600) {
      goal.set(this.patrolCenter.x, Math.min(900, Math.max(220, this.patrolCenter.y)), this.patrolCenter.z);
      this.speed += (210 * this.difficulty.aiAggressionMult - this.speed) * dt;
    } else if (this.aiState === 'patrol') {
      this.patrolAngle += dt * 0.22;
      goal.set(
        this.patrolCenter.x + Math.cos(this.patrolAngle) * 760,
        this.patrolCenter.y + Math.sin(this.patrolAngle * 1.4) * 55,
        this.patrolCenter.z + Math.sin(this.patrolAngle) * 760
      );
      this.speed += (128 * this.difficulty.aiAggressionMult - this.speed) * dt;
    } else if (this.aiState === 'pursue') {
      goal.copyFrom(playerPos).addInPlace(playerForward.scale(40));
      this.speed += (165 * this.difficulty.aiAggressionMult - this.speed) * dt;
    } else if (this.aiState === 'evade') {
      const side = this.id.endsWith('1') || this.id.endsWith('3') ? 1 : -1;
      const away = this.position.subtract(playerPos).normalize();
      goal = this.position
        .add(away.scale(500))
        .add(new Vector3(side * 420, 120, 220));
      this.speed += (188 * this.difficulty.aiAggressionMult - this.speed) * dt;
    } else if (this.aiState === 'break') {
      const breakSide = Math.sin(this.stateTimer * 3.1) >= 0 ? 1 : -1;
      goal = this.position.add(new Vector3(breakSide * 480, 90, -240));
      this.speed += (205 * this.difficulty.aiAggressionMult - this.speed) * dt;
    }

    // Terrain, sea avoidance cushion & altitude cap so bandits stay inside the dogfight envelope
    const gY = Math.max(0, getTerrainHeight(this.position.x, this.position.z));
    if (goal.y < gY + 95) goal.y = gY + 130;
    if (goal.y > 680) goal.y = 560;
    if (this.position.y < gY + 65) goal.y = gY + 200;

    const desiredDir = goal.subtract(this.position).normalize();
    const curFwd = this.getForward();

    // Smooth steering toward desired direction with bank angle visual
    const targetRot = Quaternion.FromLookDirectionLH(desiredDir, Vector3.Up());
    const turnRate = (this.aiState === 'break' ? 2.4 : this.aiState === 'evade' ? 1.9 : 1.25) * this.difficulty.aiAggressionMult;
    Quaternion.SlerpToRef(this.rotation, targetRot, Math.min(1, dt * turnRate), this.rotation);
    this.rotation.normalize();

    this.velocity = this.getForward().scale(this.speed);
    this.position.addInPlace(this.velocity.scale(dt));

    // Hard ground safety floor, max combat ceiling & hard horizontal sandbox containment
    const curFloor = Math.max(0, getTerrainHeight(this.position.x, this.position.z));
    if (this.position.y < curFloor + 32) {
      this.position.y = curFloor + 32;
    } else if (this.position.y > 1400) {
      this.position.y = 1400;
    }
    const curArenaR = Math.hypot(this.position.x, this.position.z - 900);
    if (curArenaR > 5400) {
      const k = 5400 / curArenaR;
      this.position.x *= k;
      this.position.z = 900 + (this.position.z - 900) * k;
      const inward = new Vector3(-this.position.x, 0, 900 - this.position.z).normalize();
      this.rotation = Quaternion.FromLookDirectionLH(inward, Vector3.Up());
    }

    this.root.position.copyFrom(this.position);
    this.root.rotationQuaternion = this.rotation;
    this.root.computeWorldMatrix(true);

    // Update enemy afterburner cones
    const abStrength = this.aiState === 'break' || this.aiState === 'evade' ? 0.85 : 0.35;
    for (const c of this.abCones) {
      c.setEnabled(true);
      c.scaling.set(0.75, abStrength * (0.85 + Math.random() * 0.25), 0.75);
    }

    // Fair engagement firing when player is within forward cone
    if (this.aiState === 'pursue' && dist < 950) {
      const align = Vector3.Dot(curFwd, toPlayer.normalize());
      if (align > 0.91 && this.fireCooldown <= 0) {
        onFireCannon(this.position.add(curFwd.scale(10)), toPlayer.normalize());
        this.fireCooldown = 0.28 * (1 / this.difficulty.aiAggressionMult);
      }
      if (align > 0.93 && dist > 320 && this.missileCooldown <= 0) {
        onFireMissile(this.position.add(curFwd.scale(11)), curFwd);
        this.missileCooldown = 14.0 * (1 / this.difficulty.aiAggressionMult);
      }
    }
  }
}
