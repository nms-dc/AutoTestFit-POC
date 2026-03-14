
// ── Raw Saltmine JSON shape ──────────────────────────────────
export interface SaltmlneRawPoint   { x: number; y: number }
export interface SaltmineRawPolygon { x: number; y: number }[]

export interface SaltmineStorey {
  uid:          string
  name:         string
  height:       number          // centimetres
  elevation:    number
  grossPolygon: Array<Array<{ x: number; y: number }>>
}

export interface SaltmineWallType {
  id:        string
  name:      string
  category:  string             // 'core' | 'external-glazing' | 'internal' | ...
  thickness: number
}

export interface SaltmineWallEntity {
  type:         'Wall'
  uid:          string
  level:        string
  wallType:     string          // references SaltmineWallType.id
  wallTypeName: string
  polyline:     Array<{ x: number; y: number }>
  thickness:    number
}

export interface SaltmineColumnEntity {
  type:       'SMColumn'
  uid:        string
  level:      string
  columnType: string
  position:   { x: number; y: number }
  length:     number
  width:      number
  height:     number
  rotation:   number
  radius:     number | null
}

export interface SaltmineBoundaryEntity {
  type:     'Boundary'
  uid:      string
  level:    string
  label:    string
  position: { x: number; y: number }
  profile:  Array<{ x: number; y: number }>
  height:   number
}

export interface SaltmineItemEntity {
  type:      'Item'
  uid:       string
  level:     string
  x:         number
  y:         number
  z:         number
  width:     number
  length:    number
  height:    number
  rotation:  number
  catalog:   string
  category:  string
  instance:  string
}

export type SaltmineEntity =
  | SaltmineWallEntity
  | SaltmineColumnEntity
  | SaltmineBoundaryEntity
  | SaltmineItemEntity
  | { type: 'FirstPerson'; uid: string; level: string | null; [key: string]: unknown }

export interface SaltmineJSON {
  projectName: string
  version:     string
  storeys:     SaltmineStorey[]
  spaces:      unknown[]
  wallTypes:   SaltmineWallType[]
  entities:    SaltmineEntity[]
  materials:   unknown[]
}

// ── Normalised geometry (metres, origin = 0,0) ──────────────
export interface Point2D  { x: number; y: number }
export interface Rect2D   { x: number; y: number; w: number; h: number }
export interface BBox     { minX: number; minY: number; maxX: number; maxY: number; W: number; H: number }

// ── Parsed floor data ────────────────────────────────────────
export interface ParsedColumn {
  id:       string
  cx:       number   // metres, centre
  cy:       number
  w:        number   // metres
  h:        number
  rotation: number
}

export interface ParsedBoundarySpace {
  id:     string
  label:  string
  profile: Point2D[]   // metres
  bbox:   BBox
}

export interface ParsedWallSegment {
  id:       string
  category: string     // 'core' | 'external-glazing' | 'internal' | ...
  from:     Point2D    // metres
  to:       Point2D
  thickness: number    // metres
}

export interface ParsedDoor {
  id:       string
  catalog:  string
  instance: string
  cx:       number   // metres
  cy:       number
  rotation: number
}

export interface ParsedFloor {
  storeyUid:    string
  storeyName:   string
  floorHeightM: number
  unitScale:    number           // raw→metres conversion factor
  boundary:     Point2D[]        // metres, normalised to 0,0
  bbox:         BBox             // metres
  columns:      ParsedColumn[]
  walls:        ParsedWallSegment[]
  spaces:       ParsedBoundarySpace[]
  doors:        ParsedDoor[]
}

// ── Engine config — all values come from user/defaults, never hardcoded ──
export interface EngineConfig {
  corridorWidthM:            number   // primary corridor width metres
  doubleCorridorDepthThreshM: number  // depth above which double corridor triggers
  entryZoneDepthM:           number   // depth of common/unplugged zone from entry edge
  meetingBandWidthM:         number   // connect zone width around core
  wsWidthM:                  number   // workstation width metres
  wsDepthM:                  number   // workstation depth metres
  wsFacadeClearanceM:        number   // minimum gap from facade
  wsCorridorClearanceM:      number   // minimum gap from corridor
  wsCoreClearanceM:          number   // minimum gap from core
}

// ── Engine output ────────────────────────────────────────────
export type ZoneType = 'common' | 'meeting' | 'workstation' | 'corridor' | 'core' | 'outside'

export interface ZoneCell {
  x:    number   // metres
  y:    number
  size: number   // cell size metres
  zone: ZoneType
}

export interface CorridorStrip {
  id:        string
  x:         number   // metres
  y:         number
  w:         number
  h:         number
  isPrimary: boolean
  axis:      'H' | 'V'
}

export interface WorkstationRect {
  id: number
  x:  number   // metres
  y:  number
  w:  number
  h:  number
}

export interface CoreRegion {
  bbox:    BBox
  walls:   ParsedWallSegment[]
  spaces:  ParsedBoundarySpace[]
}

export interface EngineResult {
  floor:          ParsedFloor
  config:         EngineConfig
  coreRegion:     CoreRegion
  corridors:      CorridorStrip[]
  zoneCells:      ZoneCell[]
  workstations:   WorkstationRect[]
  entryPoint:     Point2D | null
  columnGrid:     { spacingX: number; spacingY: number }
  analysis: {
    totalAreaM2:     number
    coreAreaM2:      number
    corridorAreaM2:  number
    netUsableM2:     number
    efficiencyPct:   number
    buildingDepthM:  number
    buildingWidthM:  number
    wsCount:         number
    columnCount:     number
    floorName:       string
    projectName:     string
    needsDoubleCorridor: boolean
  }
}

// ── Parse result wrapper ─────────────────────────────────────
export interface ParseResult {
  ok:       boolean
  floor:    ParsedFloor | null
  errors:   string[]
  warnings: string[]
  logs:     string[]
}
