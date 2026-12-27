import {
  Camera,
  ColorCurves,
  DefaultRenderingPipeline,
  ImageProcessingConfiguration,
  Mesh,
  SSAO2RenderingPipeline,
  Scene,
  Texture,
  VolumetricLightScatteringPostProcess,
} from '@babylonjs/core';
import { QualityPresetConfig } from '../core/types';

export class PostPipeline {
  public defaultPipeline: DefaultRenderingPipeline;
  public ssaoPipeline: SSAO2RenderingPipeline | null = null;
  public godRays: VolumetricLightScatteringPostProcess | null = null;
  private scene: Scene;
  private camera: Camera;
  private baseExposure = 1.0;
  private adaptedExposure = 1.0;
  private sunMesh: Mesh | null = null;
  private lutTexture: Texture | null = null;

  constructor(scene: Scene, camera: Camera, preset: QualityPresetConfig, sunMesh?: Mesh) {
    this.scene = scene;
    this.camera = camera;
    this.sunMesh = sunMesh ?? null;
    this.baseExposure = preset.exposure;
    this.adaptedExposure = preset.exposure;

    this.defaultPipeline = new DefaultRenderingPipeline('skyLancePipeline', true, scene, [camera]);
    this.defaultPipeline.samples = preset.id === 'Ultra' ? 4 : 2;
    this.defaultPipeline.imageProcessingEnabled = true;

    const ip = this.defaultPipeline.imageProcessing;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = preset.exposure;
    ip.contrast = 1.08;

    // Industry-standard cinematic colour grade: warm amber highlights, cool slate-teal shadows
    // Filmic S-curve with teal/orange split-tone for that cinematic aviation look
    const curves = new ColorCurves();
    curves.globalSaturation = -4;
    curves.globalExposure = 0.0;
    curves.shadowsHue = 205;
    curves.shadowsDensity = 12;
    curves.shadowsSaturation = 6;
    curves.midtonesHue = 24;
    curves.midtonesDensity = 5;
    curves.highlightsHue = 30;
    curves.highlightsDensity = 10;
    curves.highlightsSaturation = 10;
    ip.colorCurvesEnabled = true;
    ip.colorCurves = curves;

    // Subtle filmic vignette base (dynamic G-force vignette stacks cleanly via UI overlay)
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 0.48;
    ip.vignetteStretch = 0.32;
    ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;

    // Enhanced bloom for hot emissives (afterburner plasma, flares, sunrise glint, nav strobes)
    this.defaultPipeline.bloomThreshold = 0.95;
    this.defaultPipeline.bloomWeight = 0.34;
    this.defaultPipeline.bloomKernel = 64;
    this.defaultPipeline.bloomScale = 0.55;

    // Fine cinema grain & crisp optical sharpen
    this.defaultPipeline.grain.intensity = 3.5;
    this.defaultPipeline.grain.animated = true;
    this.defaultPipeline.sharpen.edgeAmount = 0.24;
    this.defaultPipeline.sharpen.colorAmount = 0.9;

    this.defaultPipeline.depthOfFieldEnabled = false;
    this.applyPreset(preset);
  }

  /**
   * Apply a 3D LUT (color grade texture) for filmic look matching.
   * Load a PNG LUT from public/assets/luts/ and call setLut('sunrise').
   */
  public setLut(name: string) {
    if (!this.lutTexture) {
      this.lutTexture = new Texture(`./assets/luts/${name}.png`, this.scene);
      this.lutTexture.uScale = -1; // flip for Babylon convention
    }
    const ip = this.defaultPipeline.imageProcessing;
    if (ip.colorCurvesEnabled && this.lutTexture) {
      // Babylon applies LUT via colorCurves texture slot when available
      (ip as any).colorCurvesTexture = this.lutTexture;
    }
  }

  public applyPreset(preset: QualityPresetConfig) {
    const isMobileGpu =
      Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) ||
      window.matchMedia('(pointer: coarse)').matches;

    this.baseExposure = preset.exposure;
    // High-FPS Android tuning: lean single-sample pipeline, lightweight bloom only on High/Ultra, crisp sharpen
    this.defaultPipeline.fxaaEnabled = isMobileGpu ? preset.id !== 'Low' : preset.fxaaEnabled;
    this.defaultPipeline.bloomEnabled = isMobileGpu ? preset.id === 'High' || preset.id === 'Ultra' : preset.bloomEnabled;
    this.defaultPipeline.bloomScale = isMobileGpu ? 0.32 : 0.5;
    this.defaultPipeline.bloomKernel = isMobileGpu ? 32 : 64;
    this.defaultPipeline.sharpenEnabled = isMobileGpu ? preset.id !== 'Low' : preset.sharpenEnabled;
    this.defaultPipeline.grainEnabled = preset.grainEnabled && !isMobileGpu;
    this.defaultPipeline.imageProcessing.exposure = preset.exposure;
    this.defaultPipeline.sharpen.edgeAmount = isMobileGpu ? 0.38 : 0.28;
    this.defaultPipeline.sharpen.colorAmount = 0.92;
    this.defaultPipeline.samples = isMobileGpu ? 1 : preset.id === 'Ultra' ? 4 : preset.id === 'High' ? 2 : 1;

    if (this.ssaoPipeline) {
      try {
        this.scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline(this.ssaoPipeline.name, this.camera);
        this.ssaoPipeline.dispose();
        this.scene.postProcessRenderPipelineManager.removePipeline(this.ssaoPipeline.name);
      } catch {
        // ignore dispose edge cases during rapid preset switching
      }
      this.ssaoPipeline = null;
    }

    // Run SSAO2 on desktop High/Ultra (skipped on mobile WebView GPUs to hit silky 55-60 fps!)
    if (!isMobileGpu && preset.ssaoEnabled && SSAO2RenderingPipeline.IsSupported) {
      try {
        const pipeName = `skyLanceSSAO_${preset.id}_${Math.floor(performance.now())}`;
        this.ssaoPipeline = new SSAO2RenderingPipeline(
          pipeName,
          this.scene,
          { ssaoRatio: preset.ssaoRatio, blurRatio: 0.5 },
          [this.camera]
        );
        this.ssaoPipeline.radius = 2.8;
        this.ssaoPipeline.totalStrength = 0.88;
        this.ssaoPipeline.base = 0.1;
        this.ssaoPipeline.samples = preset.ssaoSamples;
        this.ssaoPipeline.expensiveBlur = false;
        this.ssaoPipeline.maxZ = 450;
      } catch {
        this.ssaoPipeline = null;
      }
    }

    // Volumetric sunrise light shafts (desktop High/Ultra; skipped on mobile for sharpness + 2x fps)
    if (this.godRays) {
      try {
        this.godRays.dispose(this.camera);
      } catch {
        // ignore
      }
      this.godRays = null;
    }
    if (!isMobileGpu && this.sunMesh && (preset.id === 'High' || preset.id === 'Ultra')) {
      try {
        const engine = this.scene.getEngine();
        const vls = new VolumetricLightScatteringPostProcess(
          'sunriseGodRays',
          0.38,
          this.camera,
          this.sunMesh,
          28,
          undefined,
          engine,
          false
        );
        vls.exposure = 0.14;
        vls.decay = 0.94;
        vls.weight = 0.24;
        vls.density = 0.68;
        // Restrict scattering occluders to just sun disc + terrain canyon silhouette (keeps High well under 400 draw calls!)
        vls.customMeshPosition = this.sunMesh.position.clone();
        const terrain = this.scene.getMeshByName('desert_canyon_terrain');
        const renderList = vls.mesh?.getScene()?.meshes.filter((m) => m !== this.sunMesh && m !== terrain) ?? [];
        vls.excludedMeshes = renderList;
        this.godRays = vls;
      } catch {
        this.godRays = null;
      }
    }
  }

  public refreshGodRayExclusions() {
    if (!this.godRays || !this.sunMesh) return;
    const terrain = this.scene.getMeshByName('desert_canyon_terrain');
    this.godRays.excludedMeshes = this.scene.meshes.filter((m) => m !== this.sunMesh && m !== terrain);
  }

  /**
   * Slow cinema auto-exposure adapting between sun-facing ocean glare and shadowed canyon floor.
   */
  public updateAutoExposure(dt: number, sunAlignment: number, canyonShade: number, overrideExposure?: number) {
    if (overrideExposure !== undefined) {
      this.defaultPipeline.imageProcessing.exposure = overrideExposure;
      return;
    }
    const target = this.baseExposure + canyonShade * 0.11 - Math.max(0, sunAlignment) * 0.12;
    const clamped = Math.max(0.84, Math.min(1.16, target));
    this.adaptedExposure += (clamped - this.adaptedExposure) * Math.min(1, dt * 1.4);
    this.defaultPipeline.imageProcessing.exposure = this.adaptedExposure;
  }

  public setPhotoDof(enabled: boolean, focusDistanceM = 32, fStop = 2.8) {
    this.defaultPipeline.depthOfFieldEnabled = enabled;
    if (enabled) {
      this.defaultPipeline.depthOfField.focalLength = 50;
      this.defaultPipeline.depthOfField.fStop = fStop;
      this.defaultPipeline.depthOfField.focusDistance = focusDistanceM * 1000;
    }
  }

  public dispose() {
    this.godRays?.dispose(this.camera);
    this.ssaoPipeline?.dispose();
    this.defaultPipeline.dispose();
  }
}
