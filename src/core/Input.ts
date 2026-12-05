// === INPUT CONTROLLER ===
// Supports drag-and-drop unit movement and hold-to-charge aiming & throwing

import { Vector2D } from '../types';
import { Unit } from '../entities/Unit';

export interface DragState {
  unit: Unit;
  startPos: Vector2D;
  currentPos: Vector2D;
  isAiming: boolean;
  holdTime: number;
}

export class InputHandler {
  private canvas: HTMLCanvasElement;
  public mousePos: Vector2D = { x: 0, y: 0 };
  public isDown: boolean = false;
  public downButton: number = 0;
  public selectedUnit: Unit | null = null;
  public dragState: DragState | null = null;
  public allowedTeam: 'player' | 'enemy' = 'player';

  // Callbacks
  public onCanvasDown?: (pos: Vector2D, button: number) => boolean;
  public onMoveUnit?: (unit: Unit, targetX: number, targetY: number) => void;
  public onStartCharge?: (unit: Unit, aimPos: Vector2D) => void;
  public onUpdateCharge?: (unit: Unit, aimPos: Vector2D) => void;
  public onReleaseThrow?: (unit: Unit) => void;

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

  private bindEvents(): void {
    const c = this.canvas;

    c.addEventListener('mousedown', (e) => this.handleDown(e.clientX, e.clientY, e.button));
    window.addEventListener('mousemove', (e) => this.handleMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', (e) => this.handleUp(e.button));
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch support for tablets/mobile
    c.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.touches[0];
      this.handleDown(t.clientX, t.clientY, 0);
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      if (!this.isDown) return;
      const t = e.touches[0];
      this.handleMove(t.clientX, t.clientY);
    }, { passive: false });

    window.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.handleUp(0);
    }, { passive: false });
  }

  public handleDown(clientX: number, clientY: number, button: number): void {
    const pos = this.toCanvasCoords(clientX, clientY);
    this.mousePos = pos;
    this.isDown = true;
    this.downButton = button;

    // Custom intercept (e.g. Cannon targeting or cannon selection)
    if (this.onCanvasDown && this.onCanvasDown(pos, button)) {
      return;
    }

    // Right-click: If a unit is selected, aim and charge throw immediately!
    if (button === 2) {
      if (this.selectedUnit && this.selectedUnit.canAct) {
        this.dragState = {
          unit: this.selectedUnit,
          startPos: { x: this.selectedUnit.x, y: this.selectedUnit.y },
          currentPos: pos,
          isAiming: true,
          holdTime: 0
        };
        this.onStartCharge?.(this.selectedUnit, pos);
      }
      return;
    }

    // Left-click:
    // If user clicked directly on a unit, start drag/hold state
    if (this.selectedUnit && this.isPointOverUnit(pos, this.selectedUnit)) {
      this.dragState = {
        unit: this.selectedUnit,
        startPos: { x: this.selectedUnit.x, y: this.selectedUnit.y },
        currentPos: pos,
        isAiming: false,
        holdTime: 0
      };
    }
  }

  public handleMove(clientX: number, clientY: number): void {
    const pos = this.toCanvasCoords(clientX, clientY);
    this.mousePos = pos;

    if (this.isDown && this.dragState) {
      this.dragState.currentPos = pos;

      if (this.dragState.isAiming) {
        this.onUpdateCharge?.(this.dragState.unit, pos);
      } else {
        // Drag-and-drop unit movement preview
        const dist = Math.hypot(pos.x - this.dragState.startPos.x, pos.y - this.dragState.startPos.y);
        // If dragged more than 18px and aiming wasn't forced, move unit with drag
        if (dist > 18 && this.dragState.unit.canAct) {
          this.dragState.unit.setPosition(pos.x, pos.y);
        }
      }
    }
  }

  public handleUp(_button: number): void {
    if (!this.isDown) return;
    this.isDown = false;

    if (this.dragState) {
      if (this.dragState.isAiming) {
        // Release snowball throw!
        this.onReleaseThrow?.(this.dragState.unit);
      } else {
        // Drop unit at destination
        const dest = this.dragState.currentPos;
        this.onMoveUnit?.(this.dragState.unit, dest.x, dest.y);
      }
      this.dragState = null;
    }
  }

  public update(dt: number, getUnitAt: (pos: Vector2D) => Unit | null): void {
    if (!this.isDown) return;

    if (this.dragState) {
      this.dragState.holdTime += dt;

      // If user holds in place without moving far for > 0.22s, transition into Aim & Charge Throw mode!
      if (!this.dragState.isAiming && this.dragState.holdTime > 0.22) {
        const dist = Math.hypot(this.mousePos.x - this.dragState.startPos.x, this.mousePos.y - this.dragState.startPos.y);
        if (dist < 35) {
          // Switch to aiming!
          this.dragState.isAiming = true;
          this.onStartCharge?.(this.dragState.unit, this.mousePos);
        }
      }

      if (this.dragState.isAiming) {
        this.onUpdateCharge?.(this.dragState.unit, this.mousePos);
      }
    } else if (this.isDown && !this.dragState) {
      // Pick unit on touch down
      const clicked = getUnitAt(this.mousePos);
      if (clicked && clicked.team === this.allowedTeam && clicked.canAct) {
        this.selectedUnit = clicked;
        this.dragState = {
          unit: clicked,
          startPos: { x: clicked.x, y: clicked.y },
          currentPos: this.mousePos,
          isAiming: false,
          holdTime: 0
        };
      } else if (!clicked) {
        // Clicked ground: if unit selected, command move
        if (this.selectedUnit && this.selectedUnit.canAct) {
          this.onMoveUnit?.(this.selectedUnit, this.mousePos.x, this.mousePos.y);
        }
      }
    }
  }

  public isPointOverUnit(p: Vector2D, u: Unit): boolean {
    const dx = p.x - u.x;
    const dy = p.y - u.y;
    return dx * dx + dy * dy < (u.radius + 12) * (u.radius + 12);
  }
}
