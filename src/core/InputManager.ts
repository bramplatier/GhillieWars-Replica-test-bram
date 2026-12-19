export class InputManager {
  private readonly keysDown = new Set<string>();
  private readonly keysPressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mousePressed = new Set<number>();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private wheelDelta = 0;
  private pointerLocked = false;
  private pointerLockEnabled = false;
  private prevGamepadCrouchHeld = 0;
  private prevGamepadButtons = new Set<number>();
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    // Prevent browser scrolling/tab hijacking while playing
    if (
      this.pointerLockEnabled &&
      (code === 'Space' ||
        code === 'Tab' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'AltLeft' ||
        code === 'AltRight' ||
        code === 'PageUp' ||
        code === 'PageDown')
    ) {
      e.preventDefault();
    }
    if (!this.keysDown.has(code)) {
      this.keysPressed.add(code);
    }
    this.keysDown.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.pointerLocked || this.pointerLockEnabled) {
      // Even if pointer lock isn't granted in headless/sandbox environments,
      // allow relative drag-look while primary/secondary button or lock is active.
      if (this.pointerLocked) {
        this.mouseDeltaX += e.movementX;
        this.mouseDeltaY += e.movementY;
      }
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    // Ignore clicks on interactive UI elements so closing Quick Camo / clicking Map never fires!
    if (e.target !== this.canvas) return;
    if (!this.mouseButtons.has(e.button)) {
      this.mousePressed.add(e.button);
    }
    this.mouseButtons.add(e.button);
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.pointerLockEnabled) {
      this.wheelDelta += Math.sign(e.deltaY);
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.pointerLockEnabled) {
      e.preventDefault();
    }
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.mouseButtons.clear();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
  };

  setGameplayActive(active: boolean): void {
    this.pointerLockEnabled = active;
    if (!active && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  requestPointerLock(): void {
    if (!this.pointerLockEnabled) return;
    try {
      if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        const maybePromise = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      }
    } catch {
      // Safe no-op in restricted browser panes
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  isMouseDown(button: number): boolean {
    return this.mouseButtons.has(button);
  }

  wasMousePressed(button: number): boolean {
    return this.mousePressed.has(button);
  }

  consumeMouseDelta(): { x: number; y: number } {
    const dx = this.mouseDeltaX;
    const dy = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return { x: dx, y: dy };
  }

  consumeWheelDelta(): number {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  pollGamepad(dt: number): {
    moveX: number;
    moveY: number;
    lookX: number;
    lookY: number;
    ads: boolean;
    firePressed: boolean;
    crouchTap: boolean;
    proneHold: boolean;
    sprint: boolean;
    reloadPressed: boolean;
  } {
    const res = {
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      ads: false,
      firePressed: false,
      crouchTap: false,
      proneHold: false,
      sprint: false,
      reloadPressed: false
    };
    const pads = navigator.getGamepads?.();
    if (!pads) return res;
    const pad = pads.find((p) => p && p.connected);
    if (!pad) return res;

    const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    res.moveX = dz(pad.axes[0] ?? 0);
    res.moveY = -dz(pad.axes[1] ?? 0);
    res.lookX = dz(pad.axes[2] ?? 0);
    res.lookY = dz(pad.axes[3] ?? 0);
    res.ads = (pad.buttons[6]?.value ?? 0) > 0.35;
    res.sprint = !!pad.buttons[10]?.pressed;

    const fireDown = (pad.buttons[7]?.value ?? 0) > 0.5;
    if (fireDown && !this.prevGamepadButtons.has(7)) res.firePressed = true;
    fireDown ? this.prevGamepadButtons.add(7) : this.prevGamepadButtons.delete(7);

    const reloadDown = !!pad.buttons[2]?.pressed;
    if (reloadDown && !this.prevGamepadButtons.has(2)) res.reloadPressed = true;
    reloadDown ? this.prevGamepadButtons.add(2) : this.prevGamepadButtons.delete(2);

    // Original Ghillie Wars controller scheme: tap B/Circle to crouch, hold to go prone
    const bDown = !!pad.buttons[1]?.pressed;
    if (bDown) {
      this.prevGamepadCrouchHeld += dt;
      if (this.prevGamepadCrouchHeld > 0.38 && !this.prevGamepadButtons.has(99)) {
        res.proneHold = true;
        this.prevGamepadButtons.add(99);
      }
    } else if (this.prevGamepadCrouchHeld > 0) {
      if (this.prevGamepadCrouchHeld <= 0.38) res.crouchTap = true;
      this.prevGamepadCrouchHeld = 0;
      this.prevGamepadButtons.delete(99);
    }
    return res;
  }

  endFrame(): void {
    this.keysPressed.clear();
    this.mousePressed.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }
}
