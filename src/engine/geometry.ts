// ================================================================
//  GEOMETRY UTILITIES 
// ================================================================
import type { Point2D, BBox } from '../types'

export function bbox(pts: Point2D[]): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY, W: maxX - minX, H: maxY - minY }
}

/** Translate all points so min corner = (0,0) */
export function normalise(pts: Point2D[]): Point2D[] {
  const b = bbox(pts)
  return pts.map(p => ({ x: round(p.x - b.minX), y: round(p.y - b.minY) }))
}

/** Ray-cast point-in-polygon */
export function pointInPoly(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const { x: xi, y: yi } = poly[i]; const { x: xj, y: yj } = poly[j]
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi)
      inside = !inside
  }
  return inside
}

/** All 4 corners + centre inside polygon */
export function rectInPoly(rx: number, ry: number, rw: number, rh: number, poly: Point2D[]): boolean {
  const m = 0.02
  return [
    [rx + m,      ry + m      ],
    [rx + rw - m, ry + m      ],
    [rx + rw - m, ry + rh - m ],
    [rx + m,      ry + rh - m ],
    [rx + rw / 2, ry + rh / 2 ],
  ].every(([x, y]) => pointInPoly(x, y, poly))
}

/** AABB overlap test */
export function rectsOverlap(
  ax: number, ay: number, aw: number, ah: number,
  bx: number, by: number, bw: number, bh: number,
  margin = 0
): boolean {
  return ax < bx + bw + margin && ax + aw + margin > bx &&
         ay < by + bh + margin && ay + ah + margin > by
}

/** Polygon area via shoelace */
export function polyArea(pts: Point2D[]): number {
  let s = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
    s += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y)
  return Math.abs(s / 2)
}

export function round(v: number, digits = 4): number {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function dist(a: Point2D, b: Point2D): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}

/** Median of a number array */
export function median(arr: number[]): number {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Snap to nearest multiple of step */
export function snap(v: number, step: number): number {
  return Math.round(v / step) * step
}
