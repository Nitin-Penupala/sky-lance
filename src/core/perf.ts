import { Engine, Scene, SceneInstrumentation } from '@babylonjs/core';
import { PerfSnapshot, QualityPresetId } from './types';

export class PerfMonitor {
  private engine: Engine;
  private scene: Scene;
  private inst: SceneInstrumentation;
  private frameTimes: number[] = [];
  private maxSamples = 360;
  private lastPerfTime = performance.now();

  constructor(engine: Engine, scene: Scene) {
    this.engine = engine;
    this.scene = scene;
    this.inst = new SceneInstrumentation(scene);
    this.inst.captureActiveMeshesEvaluationTime = false;
  }

  public tick() {
    const now = performance.now();
    const dt = now - this.lastPerfTime;
    this.lastPerfTime = now;
    if (dt > 0 && dt < 2000) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length > this.maxSamples) {
        this.frameTimes.shift();
      }
    }
  }

  public reset() {
    this.frameTimes = [];
  }

  public snapshot(preset: QualityPresetId): PerfSnapshot {
    const fps = this.engine.getFps();
    const n = this.frameTimes.length;
    let avgMs = n > 0 ? this.frameTimes.reduce((a, b) => a + b, 0) / n : 16.67;
    const avgFps = avgMs > 0 ? 1000 / avgMs : fps;

    // 1% low fps = 1000 / 99th percentile frame time
    let onePercentLow = avgFps;
    if (n >= 10) {
      const sorted = [...this.frameTimes].sort((a, b) => b - a);
      const idx = Math.max(0, Math.floor(n * 0.01));
      const p99 = sorted[idx] || avgMs;
      onePercentLow = p99 > 0 ? 1000 / p99 : avgFps;
    }

    // Approximate texture memory
    let texBytes = 0;
    for (const tex of this.scene.textures) {
      const sz = tex.getBaseSize();
      if (sz.width > 0 && sz.height > 0) {
        // approximate compressed / mipmapped footprint (~1.33x RGBA8 or ~0.5x compressed)
        texBytes += sz.width * sz.height * 4 * 0.45;
      }
    }

    return {
      fps: Math.round(fps),
      avgFps: Math.round(avgFps),
      onePercentLow: Math.round(onePercentLow),
      frameTimeMs: Number(avgMs.toFixed(1)),
      drawCalls: this.inst.drawCallsCounter.current,
      triangles: this.scene.getActiveIndices() / 3,
      activeMeshes: this.scene.getActiveMeshes().length,
      textureMemoryMB: Number((texBytes / 1048576).toFixed(1)),
      preset,
    };
  }

  public dispose() {
    this.inst.dispose();
  }
}
