export interface ControlInput {
  pitch: number; // -1..1 (positive = nose up)
  roll: number; // -1..1 (positive = bank right)
  yaw: number; // -1..1 (positive = rudder right)
  throttleDelta: number; // -1..1
  throttleTarget?: number | null; // optional direct 0..1.32 target (mobile throttle slider)
  afterburner: boolean;
  fireCannon: boolean;
  fireMissile: boolean;
  fireFlare: boolean;
  toggleCamera: boolean;
  cycleTarget: boolean;
  pausePressed: boolean;
  toggleGear: boolean;
  toggleCanopy: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerX = 0; // -1..1
  private pointerY = 0; // -1..1
  private mouseDownLeft = false;
  private mouseDownRight = false;

  // One-shot latches
  private missileLatch = false;
  private flareLatch = false;
  private cameraLatch = false;
  private targetLatch = false;
  private pauseLatch = false;
  private gearLatch = false;
  private canopyLatch = false;

  // Touch state (raw + silky low-pass EMA smoothed!)
  private touchPitch = 0;
  private touchRoll = 0;
  private smoothPitch = 0;
  private smoothRoll = 0;
  private touchThrottleDelta = 0;
  private touchThrottleTarget: number | null = null;
  private touchFire = false;
  private touchAfterburner = false;

  // Bot override for automated self-improvement testing
  public botOverride: Partial<ControlInput> | null = null;
  public invertPitch = false;
  public sensitivity = 1.0;
  public controlRemap: Record<string, string> = {}; // action -> key code (e.g., { missile: 'KeyM' })

  private canvas: HTMLCanvasElement;
  private listeners: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.attach();
  }

  private addListener<K extends keyof WindowEventMap>(
    target: Window | HTMLElement,
    type: K | string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions
  ) {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler));
  }

  private attach() {
    this.addListener(window, 'keydown', ((e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      const already = this.keys.has(e.code);
      this.keys.add(e.code);
      if (!already) {
        if (this.isActionKey(e.code, 'missile')) this.missileLatch = true;
        if (this.isActionKey(e.code, 'flare')) this.flareLatch = true;
        if (this.isActionKey(e.code, 'camera')) this.cameraLatch = true;
        if (this.isActionKey(e.code, 'target')) {
          e.preventDefault();
          this.targetLatch = true;
        }
        if (this.isActionKey(e.code, 'pause')) this.pauseLatch = true;
        if (this.isActionKey(e.code, 'gear')) this.gearLatch = true;
        if (this.isActionKey(e.code, 'canopy')) this.canopyLatch = true;
        if (this.isActionKey(e.code, 'cannon')) {
          // Space is also the jump key for scrolling; prevent page scroll when remapped to cannon
          if (e.code === 'Space') e.preventDefault();
        }
      }
    }) as EventListener);

    this.addListener(window, 'keyup', ((e: KeyboardEvent) => {
      this.keys.delete(e.code);
    }) as EventListener);

    this.addListener(window, 'blur', (() => {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
    }) as EventListener);

    this.addListener(this.canvas, 'mousemove', ((e: MouseEvent) => {
      if (document.pointerLockElement === this.canvas) {
        this.pointerX = Math.max(-1, Math.min(1, this.pointerX + e.movementX * 0.0028 * this.sensitivity));
        this.pointerY = Math.max(-1, Math.min(1, this.pointerY + e.movementY * 0.0028 * this.sensitivity));
        this.pointerActive = true;
      } else {
        this.pointerActive = false;
      }
    }) as EventListener);

    this.addListener(this.canvas, 'mousedown', ((e: MouseEvent) => {
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) {
        this.mouseDownRight = true;
        this.missileLatch = true;
      }
    }) as EventListener);

    this.addListener(window, 'mouseup', ((e: MouseEvent) => {
      if (e.button === 0) this.mouseDownLeft = false;
      if (e.button === 2) this.mouseDownRight = false;
    }) as EventListener);

    this.addListener(this.canvas, 'contextmenu', ((e: Event) => e.preventDefault()) as EventListener);
  }

  public resetControls() {
    this.touchPitch = 0;
    this.touchRoll = 0;
    this.smoothPitch = 0;
    this.smoothRoll = 0;
    this.touchThrottleDelta = 0;
    this.touchThrottleTarget = null;
    this.touchFire = false;
    this.touchAfterburner = false;
    this.pointerX = 0;
    this.pointerY = 0;
  }

  /**
   * Check if a key code triggers the given action, considering both defaults and remaps.
   */
  public isActionKey(code: string, action: string): boolean {
    // Check remap first
    const remapped = this.controlRemap[action];
    if (remapped && code === remapped) return true;
    // Defaults
    switch (action) {
      case 'missile': return code === 'KeyM' || code === 'KeyE';
      case 'flare': return code === 'KeyF' || code === 'KeyX';
      case 'camera': return code === 'KeyC' || code === 'KeyV';
      case 'target': return code === 'Tab' || code === 'KeyT';
      case 'pause': return code === 'Escape' || code === 'KeyP';
      case 'gear': return code === 'KeyG';
      case 'canopy': return code === 'KeyH';
      case 'cannon': return code === 'Space';
      default: return false;
    }
  }

  public setTouchStick(roll: number, pitch: number) {
    // Realistic progressive curve with comfortable deadzone so small thumb moves give smooth control
    const shape = (v: number) => {
      const a = Math.abs(v);
      const dead = 0.08;
      if (a < dead) return 0;
      const n = Math.min(1, (a - dead) / (1 - dead));
      return Math.sign(v) * Math.pow(n, 1.85);
    };
    this.touchRoll = shape(roll);
    this.touchPitch = shape(pitch);
  }

  public setTouchThrottle(delta: number) {
    this.touchThrottleDelta = Math.max(-1, Math.min(1, delta));
    this.touchThrottleTarget = null;
  }

  public setTouchThrottleTarget(target01: number | null) {
    if (target01 === null) {
      this.touchThrottleTarget = null;
      return;
    }
    // Map slider 0..1 cleanly to idle..afterburner (0.1..1.32)
    this.touchThrottleTarget = 0.1 + Math.max(0, Math.min(1, target01)) * 1.22;
    this.touchAfterburner = target01 >= 0.84;
  }

  public setTouchFire(firing: boolean) {
    this.touchFire = firing;
  }

  public setTouchAfterburner(active: boolean) {
    this.touchAfterburner = active;
  }

  public triggerMissile() {
    this.missileLatch = true;
  }

  public triggerFlare() {
    this.flareLatch = true;
  }

  public triggerCameraToggle() {
    this.cameraLatch = true;
  }

  public triggerTargetCycle() {
    this.targetLatch = true;
  }

  public triggerPause() {
    this.pauseLatch = true;
  }

  public read(): ControlInput {
    const out: ControlInput = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttleDelta: 0,
      afterburner: false,
      fireCannon: false,
      fireMissile: this.missileLatch,
      fireFlare: this.flareLatch,
      toggleCamera: this.cameraLatch,
      cycleTarget: this.targetLatch,
      pausePressed: this.pauseLatch,
      toggleGear: this.gearLatch,
      toggleCanopy: this.canopyLatch,
    };

    this.missileLatch = false;
    this.flareLatch = false;
    this.cameraLatch = false;
    this.targetLatch = false;
    this.pauseLatch = false;
    this.gearLatch = false;
    this.canopyLatch = false;

    if (this.botOverride) {
      return { ...out, ...this.botOverride };
    }

    // Keyboard pitch & roll (arcade natural: S/Down pulls nose up, W/Up pushes nose down OR invert)
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitch += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitch -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll -= 1;
    if (this.keys.has('KeyQ')) yaw -= 1;
    if (this.keys.has('KeyZ') || this.keys.has('KeyR')) yaw += 1;

    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      out.throttleDelta += 1;
      out.afterburner = true;
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      out.throttleDelta -= 1;
    }
    if (this.keys.has('Equal') || this.keys.has('NumpadAdd')) out.throttleDelta += 1;
    if (this.keys.has('Minus') || this.keys.has('NumpadSubtract')) out.throttleDelta -= 1;

    out.fireCannon = this.keys.has('Space') || this.mouseDownLeft || this.touchFire;
    out.throttleTarget = this.touchThrottleTarget;
    if (this.touchAfterburner) {
      out.afterburner = true;
      if (this.touchThrottleTarget === null) out.throttleDelta = 1;
    }
    if (this.mouseDownRight) out.fireMissile = true;

    // Gentle recenter for pointer-lock mouse steering
    if (this.pointerActive) {
      roll += this.pointerX;
      pitch += this.pointerY;
      this.pointerX *= 0.94;
      this.pointerY *= 0.94;
    }

    // Touch controls
    roll += this.touchRoll;
    pitch += this.touchPitch;
    out.throttleDelta += this.touchThrottleDelta;

    // Gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads.find((p) => p && p.connected);
    if (pad) {
      const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      roll += dead(pad.axes[0] || 0);
      pitch += dead(pad.axes[1] || 0);
      yaw += dead(pad.axes[2] || 0);
      const r2 = pad.buttons[7]?.value || 0;
      const l2 = pad.buttons[6]?.value || 0;
      if (r2 > 0.1) out.throttleDelta += r2;
      if (l2 > 0.1) out.throttleDelta -= l2;
      if (r2 > 0.85) out.afterburner = true;
      if (pad.buttons[0]?.pressed) out.fireCannon = true;
      if (pad.buttons[1]?.pressed) out.fireMissile = true;
      if (pad.buttons[2]?.pressed) out.fireFlare = true;
      if (pad.buttons[3]?.pressed) out.toggleCamera = true;
      if (pad.buttons[9]?.pressed) out.pausePressed = true;
    }

    // Low-pass filter virtual stick + combined axes so flight feels silky smooth on Android touchscreens
    const rawRoll = Math.max(-1, Math.min(1, roll));
    const rawPitch = Math.max(-1, Math.min(1, pitch));
    this.smoothRoll += (rawRoll - this.smoothRoll) * 0.24;
    this.smoothPitch += (rawPitch - this.smoothPitch) * 0.24;

    const sign = this.invertPitch ? -1 : 1;
    // Apply user sensitivity smoothly across pitch/roll/yaw (default 0.65 = weighty, realistic jet handling)
    const sens = Math.max(0.35, Math.min(1.5, this.sensitivity));
    out.pitch = Math.max(-1, Math.min(1, this.smoothPitch * sign * sens));
    out.roll = Math.max(-1, Math.min(1, this.smoothRoll * sens));
    out.yaw = Math.max(-1, Math.min(1, yaw * sens));
    out.throttleDelta = Math.max(-1, Math.min(1, out.throttleDelta));

    return out;
  }

  public dispose() {
    for (const fn of this.listeners) fn();
    this.listeners = [];
  }
}
