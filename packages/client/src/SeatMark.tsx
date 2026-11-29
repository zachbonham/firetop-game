import { seatColor, seatShape, type SeatShape } from "./describe.js";

/**
 * SVG path data for a seat's token shape, centred on (x, y) and about 18 units across.
 * Seats differ by shape as well as colour, so nobody has to tell them apart by colour alone.
 */
export function seatShapePath(shape: SeatShape, x: number, y: number): string {
  switch (shape) {
    case "shield": return `M${x - 8} ${y - 8}H${x + 8}V${y}Q${x + 8} ${y + 7} ${x} ${y + 10}Q${x - 8} ${y + 7} ${x - 8} ${y}Z`;
    case "circle": return `M${x - 8.5} ${y}a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0Z`;
    case "diamond": return `M${x} ${y - 10}L${x + 10} ${y}L${x} ${y + 10}L${x - 10} ${y}Z`;
    case "triangle": return `M${x} ${y - 10}L${x + 10} ${y + 8}L${x - 10} ${y + 8}Z`;
  }
}

/** Where the initial sits inside the shape (a triangle's centre is low). */
export function seatTextDy(shape: SeatShape): number {
  return shape === "triangle" ? 5 : 3;
}

/** A small seat marker (shape in the seat's colour) for lists and the top bar. Decorative: the name is next to it. */
export function SeatMark({ seat, size = 14 }: { seat: number; size?: number }) {
  return (
    <svg className="seat-mark" width={size} height={size} viewBox="-11 -11 22 22" aria-hidden="true">
      <path d={seatShapePath(seatShape(seat), 0, 0)} fill={seatColor(seat)} stroke="#111" strokeWidth={1.5} />
    </svg>
  );
}
