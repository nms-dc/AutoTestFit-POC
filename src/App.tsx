import { useState, useCallback, useRef, useEffect } from 'react'
import type { EngineResult, EngineConfig } from './types'
import { parseSaltmineJSON, readJSONFile } from './parser/saltmineParser'
import { runEngine } from './engine/engine'
import { DEFAULT_CONFIG } from './engine/defaultConfig'
import { FloorCanvas } from './renderer/FloorCanvas'

type AppState = 'idle' | 'parsed' | 'result' | 'error'

export default function App() {
  const [state, setState]       = useState<AppState>('idle')
  const [result, setResult]     = useState<EngineResult | null>(null)
  const [projectName, setPN]    = useState('')
  const [config, setConfig]     = useState<EngineConfig>({ ...DEFAULT_CONFIG })
  const [logs, setLogs]         = useState<string[]>([])
  const [warnings, setWarn]     = useState<string[]>([])
  const [errors, setErrors]     = useState<string[]>([])
  const [fileName, setFN]       = useState('')
  const [drag, setDrag]         = useState(false)
  const [canvasSize, setCS]     = useState({ w: 900, h: 600 })
  const [parsedFloor, setPF]    = useState<ReturnType<typeof parseSaltmineJSON>['floor']>(null)
  const canvasWrap              = useRef<HTMLDivElement>(null)
  const fileRef                 = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const obs = new ResizeObserver(entries => {
      for (const e of entries) setCS({ w: e.contentRect.width, h: e.contentRect.height })
    })
    if (canvasWrap.current) obs.observe(canvasWrap.current)
    return () => obs.disconnect()
  }, [])

  const processFile = useCallback(async (file: File) => {
    setFN(file.name)
    setLogs(['Reading file…']); setErrors([]); setWarn([])
    setState('idle'); setResult(null)

    if (!file.name.toLowerCase().endsWith('.json')) {
      setErrors(['Only .json files supported in this POC'])
      setState('error'); return
    }

    const { raw, error } = await readJSONFile(file)
    if (error || !raw) {
      setErrors([error || 'Failed to read file']); setState('error'); return
    }

    const pr = parseSaltmineJSON(raw)
    setLogs(pr.logs); setWarn(pr.warnings); setErrors(pr.errors)

    if (!pr.ok || !pr.floor) {
      setState('error'); return
    }
    const pn = (raw as Record<string, unknown>).projectName as string || ''
    setPN(pn)
    setPF(pr.floor)
    setState('parsed')
  }, [])

  const generate = useCallback(() => {
    if (!parsedFloor) return
    const r = runEngine(parsedFloor, config)
    r.analysis.projectName = projectName
    setResult(r)
    setState('result')
  }, [parsedFloor, config, projectName])

  const reset = () => {
    setState('idle'); setResult(null); setPF(null)
    setLogs([]); setWarn([]); setErrors([]); setFN('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const cfg = <K extends keyof EngineConfig>(key: K, val: number) =>
    setConfig(c => ({ ...c, [key]: val }))

  const a = result?.analysis

  return (
    <div className="app">
      {/* ── HEADER ── */}
      <header className="hdr">
        <div className="hdr-left">
          <span className="logo-mark">⬡</span>
          <div>
            <div className="logo-main">AUTO<span>TESTFIT</span></div>
            <div className="logo-sub">AR-1 MRDS · POC v1</div>
          </div>
        </div>

      </header>

      <div className="layout">
        {/* ── LEFT PANEL ── */}
        <aside className="panel">

          {/* Upload */}
          <section className="sec">
            <div className="sec-head">INPUT</div>
            <div
              className={`dropzone ${drag ? 'drag' : ''} ${state === 'parsed' || state === 'result' ? 'ok' : ''} ${state === 'error' ? 'err' : ''}`}
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) processFile(f) }}
              onClick={() => fileRef.current?.click()}
            >
              <input ref={fileRef} type="file" accept=".json" style={{ display: 'none' }}
                onChange={e => { const f = e.target.files?.[0]; if (f) processFile(f) }} />
              {state === 'idle' && <>
                <div className="dz-icon">⬆</div>
                <div className="dz-title">Drop Saltmine JSON</div>
                <div className="dz-sub">or click to browse · .json only</div>
              </>}
              {(state === 'parsed' || state === 'result') && <>
                <div className="dz-icon ok">✓</div>
                <div className="dz-title ok">{fileName}</div>
                <div className="dz-sub">{parsedFloor?.storeyName} · {parsedFloor?.columns.length} cols · {parsedFloor?.spaces.length} spaces</div>
              </>}
              {state === 'error' && <>
                <div className="dz-icon err">✕</div>
                <div className="dz-title err">Parse Failed</div>
                <div className="dz-sub">{errors[0]?.slice(0, 60)}</div>
              </>}
            </div>

            {(state === 'parsed' || state === 'result') && parsedFloor && (
              <div className="info-grid">
                <div className="info-row"><span>FLOOR</span><span>{parsedFloor.storeyName}</span></div>
                <div className="info-row"><span>SIZE</span><span>{parsedFloor.bbox.W.toFixed(1)}m × {parsedFloor.bbox.H.toFixed(1)}m</span></div>
                <div className="info-row"><span>COLUMNS</span><span>{parsedFloor.columns.length}</span></div>
                <div className="info-row"><span>SPACES</span><span>{parsedFloor.spaces.filter(s => s.label).length} labelled</span></div>
                <div className="info-row"><span>DOORS</span><span>{parsedFloor.doors.length}</span></div>
                <div className="info-row"><span>UNITS</span><span>÷{(1/parsedFloor.unitScale).toFixed(0)} → m</span></div>
              </div>
            )}
          </section>

          {/* Config */}
          <section className="sec">
            <div className="sec-head">ENGINE CONFIG</div>
            <div className="cfg-grid">
              <CfgRow label="Corridor Width (m)"         value={config.corridorWidthM}             min={0.9} max={3.0} step={0.1} onChange={v => cfg('corridorWidthM', v)} />
              <CfgRow label="Double Corridor Depth (m)"  value={config.doubleCorridorDepthThreshM} min={10}  max={50}  step={1}   onChange={v => cfg('doubleCorridorDepthThreshM', v)} />
              <CfgRow label="Entry Zone Depth (m)"       value={config.entryZoneDepthM}            min={2}   max={15}  step={0.5} onChange={v => cfg('entryZoneDepthM', v)} />
              <CfgRow label="Meeting Band Width (m)"     value={config.meetingBandWidthM}          min={1}   max={10}  step={0.5} onChange={v => cfg('meetingBandWidthM', v)} />
              <CfgRow label="Workstation Width (m)"      value={config.wsWidthM}                   min={1.2} max={2.4} step={0.1} onChange={v => cfg('wsWidthM', v)} />
              <CfgRow label="Workstation Depth (m)"      value={config.wsDepthM}                   min={0.6} max={1.2} step={0.1} onChange={v => cfg('wsDepthM', v)} />
              <CfgRow label="Facade Clearance (m)"       value={config.wsFacadeClearanceM}         min={0.0} max={1.0} step={0.05} onChange={v => cfg('wsFacadeClearanceM', v)} />
              <CfgRow label="Corridor Clearance (m)"     value={config.wsCorridorClearanceM}       min={0.0} max={0.5} step={0.05} onChange={v => cfg('wsCorridorClearanceM', v)} />
            </div>
          </section>

          {/* Actions */}
          <section className="sec">
            <button
              className="btn-generate"
              disabled={state !== 'parsed' && state !== 'result'}
              onClick={generate}
            >
              ⚡ GENERATE TESTFIT
            </button>
            <button className="btn-reset" onClick={reset}>↺ RESET</button>
          </section>

          {/* Analysis */}
          {a && (
            <section className="sec">
              <div className="sec-head">ANALYSIS</div>
              {a.projectName && <div className="project-label">{a.projectName}</div>}
              <div className="stat-grid">
                {[
                  { label: 'TOTAL', value: a.totalAreaM2.toFixed(0),    unit: 'm²'  },
                  { label: 'NET',   value: a.netUsableM2.toFixed(0),    unit: 'm²'  },
                  { label: 'EFF.',  value: a.efficiencyPct.toFixed(1),  unit: '%'   },
                  { label: 'SEATS', value: a.wsCount,                   unit: 'ws'  },
                  { label: 'DEPTH', value: a.buildingDepthM.toFixed(1), unit: 'm'   },
                  { label: 'COLS',  value: a.columnCount,               unit: 'pts' },
                  { label: 'CORR.', value: a.needsDoubleCorridor ? 'DBL' : 'SGL', unit: '' },
                  { label: 'GRID X',value: result.columnGrid.spacingX.toFixed(1), unit: 'm' },
                ].map(s => (
                  <div key={s.label} className="stat-card">
                    <div className="stat-label">{s.label}</div>
                    <div className="stat-value">{s.value}<span className="stat-unit"> {s.unit}</span></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Legend */}
          <section className="sec">
            <div className="sec-head">LEGEND</div>
            <div className="legend">
              {[
                { c: 'rgba(255,107,53,0.55)',   l: 'COMMON / ENTRY ZONE' },
                { c: 'rgba(0,188,212,0.45)',     l: 'MEETING / CONNECT ZONE' },
                { c: 'rgba(76,175,80,0.45)',     l: 'WORKSTATION ZONE' },
                { c: 'rgba(255,235,59,0.75)',    l: 'CORRIDOR' },
                { c: 'rgba(120,144,156,0.55)',   l: 'SERVICE CORE' },
                { c: 'rgba(0,188,212,0.30)',     l: 'LABELLED SPACES (Lift/AHU…)' },
                { c: 'rgba(76,175,80,0.65)',     l: 'WORKSTATIONS' },
                { c: 'rgba(239,83,80,0.80)',     l: 'STRUCTURAL COLUMNS' },
                { c: 'rgba(255,183,77,0.80)',    l: 'DOORS' },
              ].map(l => (
                <div key={l.l} className="leg-row">
                  <div className="leg-dot" style={{ background: l.c }} />
                  <span>{l.l}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Logs */}
          {logs.length > 0 && (
            <section className="sec">
              <div className="sec-head">LOG</div>
              <div className="log-box">
                {warnings.map((w, i) => <div key={`w${i}`} className="log-line warn">⚠ {w}</div>)}
                {logs.map((l, i) => <div key={`l${i}`} className="log-line">{l}</div>)}
              </div>
            </section>
          )}
        </aside>

        {/* ── CANVAS ── */}
        <main className="canvas-area" ref={canvasWrap}>
          {!result ? (
            <div className="empty">
              <div className="empty-hex">⬡</div>
              <div className="empty-text">
                {state === 'parsed'
                  ? '✓ FLOOR PARSED\nADJUST CONFIG THEN\nCLICK GENERATE'
                  : 'DROP YOUR SALTMINE JSON\nTO BEGIN'}
              </div>
            </div>
          ) : (
            <FloorCanvas result={result} width={canvasSize.w} height={canvasSize.h} />
          )}
          {result && (
            <div className="canvas-footer">
              {result.floor.storeyName} · {result.floor.bbox.W.toFixed(1)}m × {result.floor.bbox.H.toFixed(1)}m · {result.analysis.wsCount} workstations · {result.corridors.length} corridor(s) · grid {result.columnGrid.spacingX.toFixed(1)}×{result.columnGrid.spacingY.toFixed(1)}m
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

// ── Config row component ──────────────────────────────────────
function CfgRow({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number
  onChange: (v: number) => void
}) {
  return (
    <div className="cfg-row">
      <label className="cfg-label">{label}</label>
      <input
        type="number"
        className="cfg-input"
        value={value}
        min={min} max={max} step={step}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
      />
    </div>
  )
}
