// ================================================================
//  CANVAS RENDERER
//  Draws the EngineResult to a 2D canvas.
//  All colours and styles are constants here — not in the engine.
//  Zero hardcoded geometry values.
// ================================================================
import { useEffect, useRef } from 'react'
import type { EngineResult, ZoneType } from '../types'

interface Props {
  result:  EngineResult
  width:   number
  height:  number
}

// ── Zone fill colours ─────────────────────────────────────────
const ZONE_FILL: Record<ZoneType, string> = {
  common:      'rgba(255, 107,  53, 0.25)',
  meeting:     'rgba(  0, 188, 212, 0.20)',
  workstation: 'rgba( 76, 175,  80, 0.12)',
  corridor:    'rgba(255, 235,  59, 0.55)',
  core:        'rgba(120, 144, 156, 0.30)',
  outside:     'transparent',
}

const ZONE_LABEL: Record<ZoneType, string> = {
  common:      'COMMON',
  meeting:     'MEETING',
  workstation: 'WORKSTATION',
  corridor:    'CORRIDOR',
  core:        'CORE',
  outside:     '',
}

const CANVAS_BG    = '#0a0f1e'
const FLOOR_FILL   = '#0d1b2a'
const FLOOR_STROKE = '#00d4ff'
const CORE_HATCH   = 'rgba(120,144,156,0.15)'
const CORE_STROKE  = '#607d8b'
const CORR_STROKE  = 'rgba(255,235,59,0.9)'
const WS_FILL      = 'rgba(76,175,80,0.55)'
const WS_STROKE    = 'rgba(76,175,80,0.75)'
const COL_FILL     = 'rgba(239,83,80,0.80)'
const COL_STROKE   = 'rgba(239,83,80,0.40)'
const DOOR_FILL    = 'rgba(255,183,77,0.80)'
const ENTRY_FILL   = 'rgba(255,107,53,0.90)'
const DIM_TEXT     = '#546e7a'
const LABEL_TEXT   = 'rgba(255,255,255,0.55)'

const MARGIN = 56

export function FloorCanvas({ result, width, height }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || width <= 0 || height <= 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const { floor, coreRegion, corridors, workstations, zoneCells, entryPoint } = result
    const { boundary, bbox: fb, columns, doors } = floor
    const coreBB = coreRegion.bbox

    // ── Scale to fit canvas ──────────────────────────────────
    const dw    = width  - MARGIN * 2
    const dh    = height - MARGIN * 2
    const scale = Math.min(dw / fb.W, dh / fb.H)
    const ox    = MARGIN + (dw - fb.W * scale) / 2
    const oy    = MARGIN + (dh - fb.H * scale) / 2

    const tx = (x: number) => ox + (x - fb.minX) * scale
    const ty = (y: number) => oy + (y - fb.minY) * scale

    // ── Clear ────────────────────────────────────────────────
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = CANVAS_BG
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // ── Floor fill ───────────────────────────────────────────
    ctx.beginPath()
    boundary.forEach((p, i) =>
      i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))
    )
    ctx.closePath()
    ctx.fillStyle = FLOOR_FILL
    ctx.fill()

    // ── Zone cells ───────────────────────────────────────────
    for (const cell of zoneCells) {
      const fill = ZONE_FILL[cell.zone]
      if (!fill || fill === 'transparent') continue
      ctx.fillStyle = fill
      ctx.fillRect(tx(cell.x), ty(cell.y), cell.size * scale + 0.5, cell.size * scale + 0.5)
    }

    // ── Zone labels (centroid of each zone group) ─────────────
    const zoneCentroids = new Map<ZoneType, { sumX: number; sumY: number; n: number }>()
    for (const cell of zoneCells) {
      if (cell.zone === 'outside' || cell.zone === 'corridor') continue
      const cx = cell.x + cell.size / 2
      const cy = cell.y + cell.size / 2
      const cur = zoneCentroids.get(cell.zone) || { sumX: 0, sumY: 0, n: 0 }
      zoneCentroids.set(cell.zone, { sumX: cur.sumX + cx, sumY: cur.sumY + cy, n: cur.n + 1 })
    }
    ctx.font = `bold ${Math.max(9, Math.min(14, scale * 0.8))}px monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [zone, c] of zoneCentroids) {
      if (!c.n) continue
      const lx = tx(c.sumX / c.n)
      const ly = ty(c.sumY / c.n)
      ctx.fillStyle = LABEL_TEXT
      ctx.fillText(ZONE_LABEL[zone], lx, ly)
    }

    // ── Corridors ────────────────────────────────────────────
    for (const corr of corridors) {
      const cx = tx(corr.x), cy = ty(corr.y)
      const cw = corr.w * scale, ch = corr.h * scale
      ctx.fillStyle = ZONE_FILL.corridor
      ctx.fillRect(cx, cy, cw, ch)
      ctx.strokeStyle = CORR_STROKE
      ctx.lineWidth = 1.5
      ctx.strokeRect(cx, cy, cw, ch)
      // Label
      if (cw > 80 || ch > 80) {
        ctx.save()
        ctx.translate(cx + cw / 2, cy + ch / 2)
        if (corr.axis === 'V') ctx.rotate(-Math.PI / 2)
        ctx.fillStyle = 'rgba(255,235,59,0.9)'
        ctx.font = `bold ${Math.max(8, Math.min(11, Math.min(cw, ch) * 0.2))}px monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`CORRIDOR  ${(corr.w > corr.h ? corr.w : corr.h).toFixed(1)}m`, 0, 0)
        ctx.restore()
      }
    }

    // ── Core hatching ────────────────────────────────────────
    const cx0 = tx(coreBB.minX), cy0 = ty(coreBB.minY)
    const cw0 = coreBB.W * scale, ch0 = coreBB.H * scale
    ctx.fillStyle = 'rgba(120,144,156,0.28)'
    ctx.fillRect(cx0, cy0, cw0, ch0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(cx0, cy0, cw0, ch0)
    ctx.clip()
    ctx.strokeStyle = CORE_HATCH
    ctx.lineWidth = 0.8
    const hatchGap = Math.max(5, scale * 0.6)
    for (let d = -ch0; d < cw0 + ch0; d += hatchGap) {
      ctx.beginPath(); ctx.moveTo(cx0 + d, cy0); ctx.lineTo(cx0 + d + ch0, cy0 + ch0); ctx.stroke()
    }
    ctx.restore()
    ctx.strokeStyle = CORE_STROKE
    ctx.lineWidth = 2
    ctx.strokeRect(cx0, cy0, cw0, ch0)

    // Core label
    ctx.fillStyle = CORE_STROKE
    ctx.font = `bold ${Math.max(9, Math.min(13, cw0 * 0.06))}px monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('SERVICE CORE', cx0 + cw0 / 2, cy0 + ch0 / 2)

    // ── Named spaces (Lift, AHU, etc.) ────────────────────────
    for (const space of floor.spaces) {
      if (!space.label || space.profile.length < 3) continue
      const { bbox: sb } = space
      const sx = tx(sb.minX), sy = ty(sb.minY)
      const sw = sb.W * scale, sh = sb.H * scale
      ctx.fillStyle = 'rgba(0,188,212,0.20)'
      ctx.fillRect(sx, sy, sw, sh)
      ctx.strokeStyle = 'rgba(0,188,212,0.55)'
      ctx.lineWidth = 1
      ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1)
      if (sw > 24 && sh > 12) {
        ctx.fillStyle = 'rgba(0,188,212,0.90)'
        ctx.font = `${Math.max(7, Math.min(10, sw * 0.18))}px monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(space.label.toUpperCase(), sx + sw / 2, sy + sh / 2)
      }
    }

    // ── Workstations ─────────────────────────────────────────
    for (const ws of workstations) {
      ctx.fillStyle = WS_FILL
      ctx.strokeStyle = WS_STROKE
      ctx.lineWidth = 0.5
      const wx = tx(ws.x) + 0.5, wy = ty(ws.y) + 0.5
      const ww = ws.w * scale - 1, wh = ws.h * scale - 1
      ctx.fillRect(wx, wy, ww, wh)
      ctx.strokeRect(wx, wy, ww, wh)
    }

    // ── Columns ───────────────────────────────────────────────
    for (const col of columns) {
      const colPx = tx(col.cx)
      const colPy = ty(col.cy)
      const colW  = Math.max(3, col.w * scale)
      const colH  = Math.max(3, col.h * scale)
      ctx.fillStyle   = COL_FILL
      ctx.strokeStyle = COL_STROKE
      ctx.lineWidth   = 1
      ctx.fillRect(colPx - colW / 2, colPy - colH / 2, colW, colH)
      ctx.strokeRect(colPx - colW / 2, colPy - colH / 2, colW, colH)
      // Cross-hair
      ctx.strokeStyle = 'rgba(239,83,80,0.30)'
      ctx.lineWidth   = 0.5
      ctx.beginPath()
      ctx.moveTo(colPx - 6, colPy); ctx.lineTo(colPx + 6, colPy)
      ctx.moveTo(colPx, colPy - 6); ctx.lineTo(colPx, colPy + 6)
      ctx.stroke()
    }

    // ── Doors ────────────────────────────────────────────────
    for (const door of doors) {
      const dpx = tx(door.cx), dpy = ty(door.cy)
      ctx.fillStyle = DOOR_FILL
      ctx.beginPath()
      ctx.arc(dpx, dpy, Math.max(3, scale * 0.04), 0, Math.PI * 2)
      ctx.fill()
    }

    // ── Entry point ───────────────────────────────────────────
    if (entryPoint) {
      const epx = tx(entryPoint.x), epy = ty(entryPoint.y)
      ctx.fillStyle = ENTRY_FILL
      ctx.beginPath()
      ctx.arc(epx, epy, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = 'white'
      ctx.font = 'bold 9px monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillText('ENTRY', epx, epy - 10)
    }

    // ── Floor outline (drawn on top) ─────────────────────────
    ctx.beginPath()
    boundary.forEach((p, i) =>
      i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))
    )
    ctx.closePath()
    ctx.strokeStyle = FLOOR_STROKE
    ctx.lineWidth   = 2.5
    ctx.stroke()

    // ── Dimension labels ─────────────────────────────────────
    ctx.fillStyle  = DIM_TEXT
    ctx.font       = '10px monospace'
    ctx.textAlign  = 'center'

    const dimY = ty(fb.maxY) + 18
    ctx.beginPath()
    ctx.moveTo(tx(fb.minX), dimY); ctx.lineTo(tx(fb.maxX), dimY)
    ctx.strokeStyle = 'rgba(84,110,122,0.4)'; ctx.lineWidth = 1; ctx.stroke()
    ctx.textBaseline = 'top'
    ctx.fillText(`${fb.W.toFixed(1)} m`, tx(fb.minX + fb.W / 2), dimY + 3)

    ctx.save()
    ctx.translate(tx(fb.maxX) + 22, ty(fb.minY + fb.H / 2))
    ctx.rotate(Math.PI / 2)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(`${fb.H.toFixed(1)} m`, 0, 0)
    ctx.restore()

  }, [result, width, height])

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{ display: 'block' }}
    />
  )
}
