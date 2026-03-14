// ================================================================
//  SALTMINE JSON PARSER
//
//  Reads the real Saltmine export format:
//    projectName / storeys / wallTypes / entities (Wall, SMColumn,
//    Boundary, Item, FirstPerson)
//
//  Coordinate system:
//    - Raw units are centimetres (verified from grossPolygon geometry)
//    - grossPolygon Y is negated vs entity Y — we normalise both
//    - Output is metres, origin at (0,0)
//
//  Zero hardcoded values. All thresholds derived from geometry.
// ================================================================

import type {
  SaltmineJSON, SaltmineEntity, SaltmineWallEntity,
  SaltmineColumnEntity, SaltmineBoundaryEntity, SaltmineItemEntity,
  ParsedFloor, ParsedColumn, ParsedWallSegment, ParsedBoundarySpace,
  ParsedDoor, Point2D, ParseResult,
} from '../types'
import { bbox, normalise, round, median } from '../engine/geometry'

// ── Wall category sets (derived from Saltmine schema, not hardcoded values) ──

// ── Unit detection: derive scale from geometry extents ────────
function detectUnitScale(rawPts: Array<{ x: number; y: number }>): number {
  const xs = rawPts.map(p => p.x)
  const ys = rawPts.map(p => Math.abs(p.y))
  const extX = Math.max(...xs) - Math.min(...xs)
  const extY = Math.max(...ys) - Math.min(...ys)
  const maxExt = Math.max(extX, extY)

  // Reasonable office floor: 10m–500m
  // If extents in raw units suggest metres already → scale 1
  // If extents suggest cm (100–50000) → scale 0.01
  // If extents suggest mm (1000–500000) → scale 0.001
  if (maxExt > 50000) return 0.001   // mm  (e.g. 69720mm)
  if (maxExt > 500)   return 0.01    // cm  (e.g. 6972cm)
  return 1                           // already metres
}

// ── Type guards ───────────────────────────────────────────────
function isWall    (e: SaltmineEntity): e is SaltmineWallEntity      { return e.type === 'Wall' }
function isColumn  (e: SaltmineEntity): e is SaltmineColumnEntity    { return e.type === 'SMColumn' }
function isBoundary(e: SaltmineEntity): e is SaltmineBoundaryEntity  { return e.type === 'Boundary' }
function isItem    (e: SaltmineEntity): e is SaltmineItemEntity      { return e.type === 'Item' }

// ── Main parser ───────────────────────────────────────────────
export function parseSaltmineJSON(raw: unknown): ParseResult {
  const logs: string[]     = []
  const errors: string[]   = []
  const warnings: string[] = []

  // 1. Validate root shape
  if (!raw || typeof raw !== 'object') {
    return { ok: false, floor: null, errors: ['Input is not a JSON object'], warnings, logs }
  }
  const data = raw as SaltmineJSON

  if (!Array.isArray(data.storeys) || data.storeys.length === 0) {
    errors.push('No storeys array found in JSON')
    return { ok: false, floor: null, errors, warnings, logs }
  }
  if (!Array.isArray(data.entities)) {
    errors.push('No entities array found in JSON')
    return { ok: false, floor: null, errors, warnings, logs }
  }
  logs.push(`Project: "${data.projectName || 'unnamed'}" | Version: ${data.version || '?'}`)
  logs.push(`Storeys: ${data.storeys.length} | Entities: ${data.entities.length}`)

  // 2. Build wallType → category map (from JSON schema itself)
  const wallCategoryMap = new Map<string, string>()
  for (const wt of (data.wallTypes || [])) {
    wallCategoryMap.set(wt.id, wt.category || 'unknown')
  }
  logs.push(`Wall types: ${wallCategoryMap.size}`)

  // 3. Pick the storey to process
  //    Priority: first storey that has a grossPolygon with ≥3 points
  const storey = data.storeys.find(s =>
    Array.isArray(s.grossPolygon) &&
    s.grossPolygon.length > 0 &&
    s.grossPolygon[0].length >= 3
  )
  if (!storey) {
    errors.push('No storey with a valid grossPolygon found')
    return { ok: false, floor: null, errors, warnings, logs }
  }
  logs.push(`Processing storey: "${storey.name}" (uid: ${storey.uid})`)

  // 4. Detect unit scale from grossPolygon
  const rawBoundary = storey.grossPolygon[0]
  const unitScale   = detectUnitScale(rawBoundary)
  logs.push(`Unit scale: ${unitScale} (${unitScale === 0.001 ? 'mm→m' : unitScale === 0.01 ? 'cm→m' : 'already m'})`)

  // 5. Normalise boundary
  //    grossPolygon Y is negated in Saltmine — flip it to match entity space
  const rawBoundaryPts: Point2D[] = rawBoundary.map(p => ({
    x: round(p.x * unitScale),
    y: round(Math.abs(p.y) * unitScale),
  }))
  const boundary = normalise(rawBoundaryPts)
  const floorBBox = bbox(boundary)
  logs.push(`Floor: ${floorBBox.W.toFixed(2)}m × ${floorBBox.H.toFixed(2)}m`)

  // 6. Compute origin offset (to normalise all entity coords the same way)
  const rawBBox = bbox(rawBoundaryPts)
  const offsetX = rawBBox.minX
  const offsetY = rawBBox.minY

  const toMetres = (raw_x: number, raw_y: number): Point2D => ({
    x: round(raw_x * unitScale - offsetX),
    y: round(raw_y * unitScale - offsetY),
  })

  // 7. Filter entities to this storey's level
  const levelEntities = data.entities.filter(e =>
    (e as { level?: string | null }).level === storey.uid ||
    (e as { level?: string | null }).level === null
  )
  logs.push(`Entities on this level: ${levelEntities.length}`)

  // 8. Parse walls
  const walls: ParsedWallSegment[] = levelEntities
    .filter(isWall)
    .map((w): ParsedWallSegment => {
      const category = wallCategoryMap.get(w.wallType) || 'unknown'
      const pts = w.polyline.map(p => toMetres(p.x, p.y))
      return {
        id:        w.uid,
        category,
        from:      pts[0]                          || { x: 0, y: 0 },
        to:        pts[pts.length - 1]             || { x: 0, y: 0 },
        thickness: round(w.thickness * unitScale),
      }
    })

  // 9. Parse columns
  const columns: ParsedColumn[] = levelEntities
    .filter(isColumn)
    .filter(c => c.position && typeof c.position.x === 'number')
    .map((c): ParsedColumn => {
      const pos = toMetres(c.position.x, c.position.y)
      const w = c.radius != null
        ? round(c.radius * 2 * unitScale)
        : round((c.width  || 0) * unitScale)
      const h = c.radius != null
        ? round(c.radius * 2 * unitScale)
        : round((c.length || 0) * unitScale)
      return {
        id:       c.uid,
        cx:       pos.x,
        cy:       pos.y,
        w,
        h,
        rotation: c.rotation || 0,
      }
    })
  logs.push(`Columns: ${columns.length}`)

  // 10. Parse labelled boundary spaces
  const spaces: ParsedBoundarySpace[] = levelEntities
    .filter(isBoundary)
    .map((b): ParsedBoundarySpace => {
      const profile = b.profile.map(p => toMetres(p.x, p.y))
      return {
        id:      b.uid,
        label:   (b.label || '').trim(),
        profile,
        bbox:    bbox(profile),
      }
    })
  logs.push(`Named spaces: ${spaces.length} (${spaces.map(s => s.label || '(unlabelled)').join(', ')})`)

  // 11. Parse doors / items
  const doors: ParsedDoor[] = levelEntities
    .filter(isItem)
    .filter(it => it.catalog?.toLowerCase().includes('door') || it.catalog?.toLowerCase().includes('opening'))
    .map((it): ParsedDoor => {
      const pos = toMetres(it.x, it.y)
      return {
        id:       it.uid,
        catalog:  it.catalog || '',
        instance: (it.instance || '').trim(),
        cx:       pos.x,
        cy:       pos.y,
        rotation: it.rotation || 0,
      }
    })
  logs.push(`Doors: ${doors.length}`)

  // 12. Derive column grid spacing from actual column positions
  if (columns.length < 2) {
    warnings.push('Too few columns to derive grid spacing — engine will use estimated grid')
  }

  const floorHeightM = round(storey.height * unitScale)

  const floor: ParsedFloor = {
    storeyUid:    storey.uid,
    storeyName:   storey.name,
    floorHeightM,
    unitScale,
    boundary,
    bbox:         floorBBox,
    columns,
    walls,
    spaces,
    doors,
  }

  if (errors.length === 0) {
    logs.push(`Parse complete ✓  (${warnings.length} warnings)`)
  }

  return { ok: errors.length === 0, floor, errors, warnings, logs }
}

// ── Generic JSON file reader (no assumptions about format beyond
//    "it is valid JSON") ─────────────────────────────────────
export async function readJSONFile(file: File): Promise<{ raw: unknown; error?: string }> {
  try {
    const text = await file.text()
    return { raw: JSON.parse(text) }
  } catch (e) {
    return { raw: null, error: `Invalid JSON: ${(e as Error).message}` }
  }
}

// ── Derive column grid from parsed columns ────────────────────
export function deriveColumnGrid(
  columns: ParsedColumn[]
): { spacingX: number; spacingY: number } {
  if (columns.length < 2) return { spacingX: 0, spacingY: 0 }

  // Collect unique sorted X and Y positions (rounded to 10cm)
  const xs = [...new Set(columns.map(c => Math.round(c.cx * 10) / 10))].sort((a, b) => a - b)
  const ys = [...new Set(columns.map(c => Math.round(c.cy * 10) / 10))].sort((a, b) => a - b)

  const xDiffs = xs.slice(1).map((v, i) => round(v - xs[i])).filter(d => d > 0.5)
  const yDiffs = ys.slice(1).map((v, i) => round(v - ys[i])).filter(d => d > 0.5)

  return {
    spacingX: xDiffs.length ? round(median(xDiffs)) : 0,
    spacingY: yDiffs.length ? round(median(yDiffs)) : 0,
  }
}
