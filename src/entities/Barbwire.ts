// === BARBWIRE OBSTACLE (ЗАМЕРЗЛИЙ КОЛЮЧИЙ ДРІТ) ===
// Entanglements placed in No Man's Land that do not block snowballs,
// but slow moving units down by 50% when passing through.

export class Barbwire {
  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly width: number = 22,
    public readonly height: number = 65
  ) {}

  public containsUnit(ux: number, uy: number, uradius: number): boolean {
    const closestX = Math.max(this.x, Math.min(ux, this.x + this.width));
    const closestY = Math.max(this.y, Math.min(uy, this.y + this.height));
    const dx = ux - closestX;
    const dy = uy - closestY;
    return dx * dx + dy * dy < uradius * uradius;
  }
}
