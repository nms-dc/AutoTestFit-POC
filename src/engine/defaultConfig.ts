// ================================================================
//  DEFAULT ENGINE CONFIG
//  These are the DEFAULT values shown in the UI.
//  Every value is overridable by the user.
//  The engine itself never references this file — it only uses
//  whatever EngineConfig object is passed to runEngine().
// ================================================================
import type { EngineConfig } from '../types'

export const DEFAULT_CONFIG: EngineConfig = {
  corridorWidthM:              1.5,
  doubleCorridorDepthThreshM:  25.0,
  entryZoneDepthM:             6.0,
  meetingBandWidthM:           4.0,
  wsWidthM:                    1.6,
  wsDepthM:                    0.8,
  wsFacadeClearanceM:          0.1,
  wsCorridorClearanceM:        0.15,
  wsCoreClearanceM:            0.2,
}
