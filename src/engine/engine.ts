import type {
  ParsedFloor, EngineConfig, EngineResult, CoreRegion,
  CorridorStrip, ZoneCell, ZoneType, WorkstationRect, Point2D,
} from '../types'
import { bbox, polyArea, pointInPoly, rectInPoly, rectsOverlap, round } from './geometry'
import { deriveColumnGrid } from '../parser/saltmineParser'

// ── 1. Core region ────────────────────────────────────────────
function extractCoreRegion(floor: ParsedFloor): CoreRegion {
  const coreWalls = floor.walls.filter(w => w.category === 'core')
  const coreSpaces = floor.spaces.filter(s =>
    ['lift', 'stair', 'ahu', 'mech', 'shaft', 'riser', 'toilet', 'wc', 'service', 'corridor']
      .some(kw => s.label.toLowerCase().includes(kw))
  )
  const corePoints: Point2D[] = coreWalls.flatMap(w => [w.from, w.to])
  if (corePoints.length === 0) {
    const spacePoints = coreSpaces.flatMap(s => s.profile)
    const b = spacePoints.length > 0 ? bbox(spacePoints) : bbox(floor.boundary)
    return { bbox: b, walls: coreWalls, spaces: coreSpaces }
  }
  return { bbox: bbox(corePoints), walls: coreWalls, spaces: coreSpaces }
}

// ── 2. Building depth ─────────────────────────────────────────
function calcBuildingDepth(coreBBox: ReturnType<typeof bbox>, floorBBox: ReturnType<typeof bbox>) {
  const left   = round(coreBBox.minX - floorBBox.minX)
  const right  = round(floorBBox.maxX - coreBBox.maxX)
  const top    = round(floorBBox.maxY - coreBBox.maxY)
  const bottom = round(coreBBox.minY - floorBBox.minY)
  return { left, right, top, bottom, min: Math.min(left, right, top, bottom) }
}

// ── 3. Entry point ────────────────────────────────────────────
function detectEntryPoint(floor: ParsedFloor): Point2D | null {
  const lobby = floor.spaces.find(s => s.label.toLowerCase().includes('lift lobby'))
  if (lobby) return { x: round((lobby.bbox.minX + lobby.bbox.maxX) / 2), y: round((lobby.bbox.minY + lobby.bbox.maxY) / 2) }
  const entry = floor.spaces.find(s => ['lobby','entry','reception','entrance'].some(kw => s.label.toLowerCase().includes(kw)))
  if (entry) return { x: round((entry.bbox.minX + entry.bbox.maxX) / 2), y: round((entry.bbox.minY + entry.bbox.maxY) / 2) }
  const door = floor.doors.find(d => d.catalog.toLowerCase().includes('swing'))
  if (door) return { x: door.cx, y: door.cy }
  return null
}

// ── 4. Corridors ──────────────────────────────────────────────
function placeCorridors(
  coreBBox: ReturnType<typeof bbox>,
  floorBBox: ReturnType<typeof bbox>,
  depth: ReturnType<typeof calcBuildingDepth>,
  config: EngineConfig
): CorridorStrip[] {
  const corridors: CorridorStrip[] = []
  const cw     = config.corridorWidthM
  const margin = cw * 0.2
  const coreIsWide = coreBBox.W >= coreBBox.H

  if (coreIsWide) {
    if (depth.top > cw + margin)
      corridors.push({ id: 'corridor-top',    x: floorBBox.minX, y: round(coreBBox.maxY + margin), w: floorBBox.W, h: cw, isPrimary: true, axis: 'H' })
    if (depth.bottom > cw + margin)
      corridors.push({ id: 'corridor-bottom', x: floorBBox.minX, y: round(coreBBox.minY - margin - cw), w: floorBBox.W, h: cw, isPrimary: true, axis: 'H' })
  } else {
    if (depth.right > cw + margin)
      corridors.push({ id: 'corridor-right', x: round(coreBBox.maxX + margin), y: floorBBox.minY, w: cw, h: floorBBox.H, isPrimary: true, axis: 'V' })
    if (depth.left > cw + margin)
      corridors.push({ id: 'corridor-left',  x: round(coreBBox.minX - margin - cw), y: floorBBox.minY, w: cw, h: floorBBox.H, isPrimary: true, axis: 'V' })
  }
  return corridors
}

// ── 5. Classify a single point ────────────────────────────────
function classifyPoint(
  px: number, py: number,
  boundary: Point2D[],
  coreBBox: ReturnType<typeof bbox>,
  corridors: CorridorStrip[],
  entryPoint: Point2D | null,
  config: EngineConfig
): ZoneType {
  if (!pointInPoly(px, py, boundary)) return 'outside'
  if (px >= coreBBox.minX && px <= coreBBox.maxX && py >= coreBBox.minY && py <= coreBBox.maxY) return 'core'
  for (const c of corridors)
    if (rectsOverlap(px - 0.01, py - 0.01, 0.02, 0.02, c.x, c.y, c.w, c.h)) return 'corridor'
  const entryY = entryPoint?.y ?? coreBBox.minY
  if (Math.abs(py - entryY) < config.entryZoneDepthM) return 'common'
  const dCoreX = Math.max(0, Math.max(coreBBox.minX - px, px - coreBBox.maxX))
  const dCoreY = Math.max(0, Math.max(coreBBox.minY - py, py - coreBBox.maxY))
  if (dCoreX < config.meetingBandWidthM && dCoreY < config.meetingBandWidthM) return 'meeting'
  return 'workstation'
}

// ── 6. Zone cells ─────────────────────────────────────────────
function buildZoneCells(
  boundary: Point2D[],
  floorBBox: ReturnType<typeof bbox>,
  coreBBox: ReturnType<typeof bbox>,
  corridors: CorridorStrip[],
  entryPoint: Point2D | null,
  config: EngineConfig,
  cellSize: number
): ZoneCell[] {
  const cells: ZoneCell[] = []
  for (let x = floorBBox.minX; x < floorBBox.maxX; x += cellSize) {
    for (let y = floorBBox.minY; y < floorBBox.maxY; y += cellSize) {
      const cx = x + cellSize / 2, cy = y + cellSize / 2
      if (!pointInPoly(cx, cy, boundary)) continue
      const zone = classifyPoint(cx, cy, boundary, coreBBox, corridors, entryPoint, config)
      if (zone === 'outside') continue
      cells.push({ x: round(x), y: round(y), size: cellSize, zone })
    }
  }
  return cells
}

// ── 7. Workstations ───────────────────────────────────────────
function placeWorkstations(
  boundary: Point2D[],
  floorBBox: ReturnType<typeof bbox>,
  coreBBox: ReturnType<typeof bbox>,
  corridors: CorridorStrip[],
  zoneCells: ZoneCell[],
  config: EngineConfig,
  gridX: number,
  gridY: number
): WorkstationRect[] {
  const wss: WorkstationRect[] = []
  const { wsWidthM: ww, wsDepthM: wd, wsFacadeClearanceM: fc, wsCorridorClearanceM: cc, wsCoreClearanceM: kc } = config
  let id = 0
  const startX = floorBBox.minX + fc, endX = floorBBox.maxX - fc - ww
  const startY = floorBBox.minY + fc, endY = floorBBox.maxY - fc - wd
  const stepX  = gridX > 0 ? gridX : ww + 0.05
  const stepY  = gridY > 0 ? gridY : wd + 0.05

  for (let gx = startX; gx < endX; gx += stepX) {
    for (let gy = startY; gy < endY; gy += stepY) {
      let wx = gx
      while (wx + ww <= gx + stepX - 0.02 && wx + ww <= endX) {
        let wy = gy
        while (wy + wd <= gy + stepY - 0.02 && wy + wd <= endY) {
          const cx = wx + ww / 2, cy = wy + wd / 2
          if (!rectInPoly(wx, wy, ww, wd, boundary))                                                                           { wy += wd + 0.05; continue }
          if (!zoneCells.some(c => c.zone === 'workstation' && cx >= c.x && cx < c.x + c.size && cy >= c.y && cy < c.y + c.size)) { wy += wd + 0.05; continue }
          if (rectsOverlap(wx, wy, ww, wd, coreBBox.minX - kc, coreBBox.minY - kc, coreBBox.W + kc * 2, coreBBox.H + kc * 2)) { wy += wd + 0.05; continue }
          if (corridors.some(c => rectsOverlap(wx, wy, ww, wd, c.x - cc, c.y - cc, c.w + cc * 2, c.h + cc * 2)))              { wy += wd + 0.05; continue }
          wss.push({ id: id++, x: round(wx), y: round(wy), w: ww, h: wd })
          wy += wd + 0.05
        }
        wx += ww + 0.05
      }
    }
  }
  return wss
}

// ── Main ──────────────────────────────────────────────────────
export function runEngine(floor: ParsedFloor, config: EngineConfig): EngineResult {
  const fb          = floor.bbox
  const coreRegion  = extractCoreRegion(floor)
  const coreBBox    = coreRegion.bbox
  const depth       = calcBuildingDepth(coreBBox, fb)
  const needsDouble = depth.min > config.doubleCorridorDepthThreshM
  const entryPoint  = detectEntryPoint(floor)
  const columnGrid  = deriveColumnGrid(floor.columns)
  const gridX       = columnGrid.spacingX > 0 ? columnGrid.spacingX : round(fb.W / 5)
  const gridY       = columnGrid.spacingY > 0 ? columnGrid.spacingY : round(fb.H / 5)
  const corridors   = placeCorridors(coreBBox, fb, depth, config)
  const cellSize    = 0.5
  const zoneCells   = buildZoneCells(floor.boundary, fb, coreBBox, corridors, entryPoint, config, cellSize)
  const workstations = placeWorkstations(floor.boundary, fb, coreBBox, corridors, zoneCells, config, gridX, gridY)

  const totalAreaM2    = round(polyArea(floor.boundary))
  const coreAreaM2     = round(coreBBox.W * coreBBox.H)
  const corridorAreaM2 = round(corridors.reduce((s, c) => s + c.w * c.h, 0))
  const netUsableM2    = round(totalAreaM2 - coreAreaM2 - corridorAreaM2)
  const efficiencyPct  = round(totalAreaM2 > 0 ? (netUsableM2 / totalAreaM2) * 100 : 0, 1)

  return {
    floor, config, coreRegion, corridors, zoneCells, workstations, entryPoint,
    columnGrid: { spacingX: gridX, spacingY: gridY },
    analysis: {
      totalAreaM2, coreAreaM2, corridorAreaM2, netUsableM2, efficiencyPct,
      buildingDepthM:      round(depth.min),
      buildingWidthM:      round(fb.W),
      wsCount:             workstations.length,
      columnCount:         floor.columns.length,
      floorName:           floor.storeyName,
      projectName:         '',
      needsDoubleCorridor: needsDouble,
    },
  }
}
