// === INPUT CONTROLLER ===
// Direct WASD / Arrow movement, Tab unit cycling,
// Space/Shift hold for Ice/Sled Shield, C (Snow Wall), X (Slippery Ice), E (Snowman Disguise),
// Q (Heavy Ice Boulder), F (Medic Thermos), LMB single/triple-click shotgun spray,
// and RMB hold-to-charge Parabolic Mortar Throw (with contextmenu prevention).

import { GuestInputKeys, MatchPhase, Vector2D } from '../types';
import { Unit } from '../entities/Unit';

export class InputHandler {
  private canvas: HTMLCanvasElement;
  public mousePos: Vector2D = { x: 640, y: 360 };
  public selectedUnit: Unit | null = null;
  public allowedTeam: 'player' | 'enemy' = 'player';
  public matchPhase: MatchPhase = 'placement';

  // Keyboard state
  public pressedKeys: Set<string> = new Set();

  // Mouse states
  public isChargingRMB: boolean = false;
  public placementDragUnit: Unit | null = null;
  private quickThrowCooldown: number = 0;
  private lmbClickTimestamps: number[] = [];

  // Callbacks
  public onCanvasDown?: (pos: Vector2D, button: number) => boolean;
  public onSelectUnit?: (unit: Unit) => void;
  public onCycleUnit?: () => void;
  public onPlaceUnit?: (unit: Unit, x: number, y: number) => void;
  public onQuickThrow?: (unit: Unit, targetPos: Vector2D) => void;
  public onBurstThrow?: (unit: Unit, targetPos: Vector2D) => void;
  public onStartCharge?: (unit: Unit, aimPos: Vector2D) => void;
  public onUpdateCharge?: (unit: Unit, aimPos: Vector2D, dt: number) => void;
  public onReleaseThrow?: (unit: Unit) => void;

  // Tactical Ability Callbacks
  public onBuildWall?: () => void;
  public onIcePatch?: () => void;
  public onToggleDisguise?: () => void;
  public onIceBoulder?: () => void;
  public onMedicThermos?: (targetPos?: Vector2D) => void;

  // Unit hit-test callback provided by Game
  public getUnitAtPos?: (pos: Vector2D) => Unit | null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  private toCanvasCoords(clientX: number, clientY: number): Vector2D {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  private isTypingInField(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private bindEvents(): void {
    const c = this.canvas;

    // Prevent browser context menu on right-click inside canvas
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    c.addEventListener('mousedown', (e) => {
      if (e.button === 2) e.preventDefault();
      this.handleMouseDown(e.clientX, e.clientY, e.button);
    });

    window.addEventListener('mousemove', (e) => this.handleMouseMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', (e) => this.handleMouseUp(e.button));

    // Keyboard controls: WASD, Arrows, Tab cycle, Space/Shift shield, C/X/E/Q/F abilities
    window.addEventListener('keydown', (e) => {
      if (this.isTypingInField(e.target)) return;

      const code = e.code;
      if (
        code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
        code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight'
      ) {
        e.preventDefault();
        this.pressedKeys.add(code);
        return;
      }

      // Spacebar / Shift: Hold to raise Ice/Sled Shield
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        this.pressedKeys.add(code);
        return;
      }

      if (code === 'Tab') {
        e.preventDefault();
        if (!e.repeat) this.onCycleUnit?.();
        return;
      }

      if (e.repeat || this.matchPhase !== 'combat') return;

      if (code === 'KeyC') {
        e.preventDefault();
        this.onBuildWall?.();
      } else if (code === 'KeyX') {
        e.preventDefault();
        this.onIcePatch?.();
      } else if (code === 'KeyE') {
        e.preventDefault();
        this.onToggleDisguise?.();
      } else if (code === 'KeyQ') {
        e.preventDefault();
        this.onIceBoulder?.();
      } else if (code === 'KeyF') {
        e.preventDefault();
        this.onMedicThermos?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.pressedKeys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.pressedKeys.clear();
      this.placementDragUnit = null;
      if (this.isChargingRMB && this.selectedUnit) {
        this.isChargingRMB = false;
        this.onReleaseThrow?.(this.selectedUnit);
      }
    });

    // Basic touch support
    c.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.touches[0];
      this.handleMouseDown(t.clientX, t.clientY, 0);
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      if (!this.placementDragUnit) return;
      const t = e.touches[0];
      this.handleMouseMove(t.clientX, t.clientY);
    }, { passive: false });

    window.addEventListener('touchend', () => {
      this.handleMouseUp(0);
    });
  }

  public isShieldHeld(): boolean {
    return (
      this.pressedKeys.has('Space') ||
      this.pressedKeys.has('ShiftLeft') ||
      this.pressedKeys.has('ShiftRight')
    );
  }

  public getKeyState(): GuestInputKeys {
    return {
      up: this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp'),
      down: this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown'),
      left: this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft'),
      right: this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')
    };
  }

  public getMoveVector(): Vector2D {
    const k = this.getKeyState();
    let dx = 0;
    let dy = 0;
    if (k.left) dx -= 1;
    if (k.right) dx += 1;
    if (k.up) dy -= 1;
    if (k.down) dy += 1;

    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }
    return { x: dx, y: dy };
  }

  public handleMouseDown(clientX: number, clientY: number, button: number): void {
    const pos = this.toCanvasCoords(clientX, clientY);
    this.mousePos = pos;

    // 1. Placement Phase: click/drag reposition inside valid perimeter ONLY
    if (this.matchPhase === 'placement') {
      if (button === 0) {
        const clicked = this.getUnitAtPos?.(pos) || null;
        if (clicked && clicked.team === this.allowedTeam && clicked.isAlive) {
          this.onSelectUnit?.(clicked);
          this.placementDragUnit = clicked;
        } else if (this.selectedUnit && this.selectedUnit.isAlive) {
          this.onPlaceUnit?.(this.selectedUnit, pos.x, pos.y);
        }
      }
      return;
    }

    // 2. Active Combat Phase — Custom intercept (Cannon / Machine Gun)
    if (this.onCanvasDown && this.onCanvasDown(pos, button)) {
      return;
    }

    // 3. Right Mouse Button (ПКМ): Hold to charge Parabolic Mortar Throw! (Disabled during Arm Injury)
    if (button === 2) {
      if (this.selectedUnit && this.selectedUnit.canThrow && !this.selectedUnit.isShielding) {
        this.isChargingRMB = true;
        this.onStartCharge?.(this.selectedUnit, pos);
      }
      return;
    }

    // 4. Left Mouse Button (ЛКМ):
    //    - Click wounded/injured ally while controlling Medic -> throw Medic Hot Thermos!
    //    - Click another healthy ally -> switch controlled unit
    //    - Rapid triple-click -> Shotgun burst spray of 3 slush balls!
    //    - Single click -> Quick flat 15 HP snowball (Disabled during Arm Injury)
    if (button === 0) {
      const clicked = this.getUnitAtPos?.(pos) || null;
      if (clicked && clicked.team === this.allowedTeam && clicked.isAlive && clicked !== this.selectedUnit) {
        if (
          (this.selectedUnit?.role === 'medic' && (clicked.hp < clicked.maxHp || clicked.hasLegInjury || clicked.hasArmInjury)) ||
          clicked.isCrawling
        ) {
          this.onMedicThermos?.({ x: clicked.x, y: clicked.y });
          return;
        }
        this.onSelectUnit?.(clicked);
        return;
      }

      if (this.selectedUnit && this.selectedUnit.canThrow) {
        const now = performance.now();
        this.lmbClickTimestamps = this.lmbClickTimestamps.filter((t) => now - t <= 650);
        this.lmbClickTimestamps.push(now);

        if (this.lmbClickTimestamps.length >= 3) {
          // Triple rapid-click -> comedic shotgun spread of 3 small slush balls!
          this.lmbClickTimestamps = [];
          this.quickThrowCooldown = 0.52;
          this.onBurstThrow?.(this.selectedUnit, pos);
          return;
        }

        if (this.quickThrowCooldown <= 0) {
          this.quickThrowCooldown = 0.22;
          this.onQuickThrow?.(this.selectedUnit, pos);
        }
      }
    }
  }

  public handleMouseMove(clientX: number, clientY: number): void {
    const pos = this.toCanvasCoords(clientX, clientY);
    this.mousePos = pos;

    if (this.matchPhase === 'placement' && this.placementDragUnit) {
      this.onPlaceUnit?.(this.placementDragUnit, pos.x, pos.y);
      return;
    }

    if (this.matchPhase === 'combat' && this.isChargingRMB && this.selectedUnit) {
      this.onUpdateCharge?.(this.selectedUnit, pos, 0);
    }
  }

  public handleMouseUp(button: number): void {
    if (button === 0) {
      this.placementDragUnit = null;
    }

    if (button === 2 && this.isChargingRMB) {
      this.isChargingRMB = false;
      if (this.matchPhase === 'combat' && this.selectedUnit) {
        this.onReleaseThrow?.(this.selectedUnit);
      }
    }
  }

  public cancelPlacementDrag(): void {
    this.placementDragUnit = null;
  }

  public update(dt: number): void {
    if (this.quickThrowCooldown > 0) {
      this.quickThrowCooldown = Math.max(0, this.quickThrowCooldown - dt);
    }

    if (this.matchPhase !== 'combat') {
      this.isChargingRMB = false;
      return;
    }

    if (this.isChargingRMB && this.selectedUnit) {
      if (!this.selectedUnit.canThrow || this.selectedUnit.isShielding) {
        this.isChargingRMB = false;
        return;
      }
      this.onUpdateCharge?.(this.selectedUnit, this.mousePos, dt);
    }
  }

  public isPointOverUnit(p: Vector2D, u: Unit): boolean {
    const dx = p.x - u.x;
    const dy = p.y - u.y;
    return dx * dx + dy * dy < (u.radius + 12) * (u.radius + 12);
  }
}
