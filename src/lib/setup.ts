import { FIELD_LIMITS, type AdvancedAssumptions, type FrameGeometry, type GeometryParams } from './geometry'
import { solveKopsForeAft, solveMaxSaddleHeight, type RiderInputs } from './fit'
import type { UnitSystem } from './units'

export type PresetId = 'road' | 'endurance' | 'gravel'

export interface SetupState {
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  rider: RiderInputs
  /** Millimetres from saddle top to the heel resting on the 6 o'clock pedal. Null means follow inseam. */
  saddleOverride: number | null
  /** Millimetres forward of the seat tube axis. Null means KOPS. */
  saddleForeAftOverride: number | null
  units: UnitSystem
}

export interface PresetDefinition {
  id: PresetId
  name: string
  summary: string
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  rider: RiderInputs
}

export const PRESETS: readonly PresetDefinition[] = [
  {
    id: 'road',
    name: 'Road race',
    summary: 'Steep angles, low cockpit',
    geometry: {
      seatTubeLength: 560,
      seatTubeAngle: 73.5,
      headTubeLength: 150,
      headTubeAngle: 73,
      effectiveTopTube: 555,
      bbDrop: 70,
      chainstayLength: 410,
      wheelbase: 990,
      stemAngle: -6,
      stemLength: 100,
      headsetSpacer: 20,
      crankLength: 172.5,
    },
    advanced: {
      wheelStandard: '700c',
      tireWidth: 28,
      forkLength: 370,
      hoodForward: 70,
      hoodRise: 10,
    },
    rider: { height: 1750, inseam: 810 },
  },
  {
    id: 'endurance',
    name: 'Endurance',
    summary: 'Taller front end, calmer handling',
    geometry: {
      seatTubeLength: 540,
      seatTubeAngle: 73.5,
      headTubeLength: 170,
      headTubeAngle: 72.5,
      effectiveTopTube: 550,
      bbDrop: 75,
      chainstayLength: 415,
      wheelbase: 1000,
      stemAngle: 6,
      stemLength: 100,
      headsetSpacer: 30,
      crankLength: 172.5,
    },
    advanced: {
      wheelStandard: '700c',
      tireWidth: 28,
      forkLength: 370,
      hoodForward: 70,
      hoodRise: 10,
    },
    rider: { height: 1720, inseam: 800 },
  },
  {
    id: 'gravel',
    name: 'Gravel',
    summary: 'Slack front, bigger tires, stable stance',
    geometry: {
      seatTubeLength: 550,
      seatTubeAngle: 73.5,
      headTubeLength: 170,
      headTubeAngle: 71.5,
      effectiveTopTube: 565,
      bbDrop: 80,
      chainstayLength: 430,
      wheelbase: 1030,
      stemAngle: 6,
      stemLength: 90,
      headsetSpacer: 30,
      crankLength: 172.5,
    },
    advanced: {
      wheelStandard: '700c',
      tireWidth: 40,
      forkLength: 395,
      hoodForward: 70,
      hoodRise: 10,
    },
    rider: { height: 1780, inseam: 830 },
  },
] as const

export const DEFAULT_PRESET_ID: PresetId = 'road'

export function getPreset(id: PresetId): PresetDefinition {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS[0]
}

export function cloneGeometry(geometry: FrameGeometry): FrameGeometry {
  return { ...geometry }
}

export function cloneAdvanced(advanced: AdvancedAssumptions): AdvancedAssumptions {
  return { ...advanced }
}

export function cloneRider(rider: RiderInputs): RiderInputs {
  return { ...rider }
}

export function presetToState(preset: PresetDefinition, units: UnitSystem = 'metric'): SetupState {
  return {
    geometry: cloneGeometry(preset.geometry),
    advanced: cloneAdvanced(preset.advanced),
    rider: cloneRider(preset.rider),
    saddleOverride: null,
    saddleForeAftOverride: null,
    units,
  }
}

export function createDefaultState(): SetupState {
  return presetToState(getPreset(DEFAULT_PRESET_ID), 'metric')
}

export function applyPreset(state: SetupState, preset: PresetDefinition): SetupState {
  return presetToState(preset, state.units)
}

/** Highest allowed saddle height where the leg stays reachable at the bottom pedal. */
export function getMaxSaddleHeight(state: SetupState): number {
  const max = solveMaxSaddleHeight(
    {
      seatTubeAngle: state.geometry.seatTubeAngle,
      crankLength: state.geometry.crankLength,
      saddleForeAft: state.saddleForeAftOverride,
    },
    state.rider,
  )
  return Math.min(
    FIELD_LIMITS.saddleHeight.max,
    Math.max(FIELD_LIMITS.saddleHeight.min, max),
  )
}

export function getTargetSaddleHeight(state: SetupState): number {
  const target = state.saddleOverride ?? state.rider.inseam
  return Math.min(target, getMaxSaddleHeight(state))
}

export function getEffectiveSaddleForeAft(state: SetupState): number {
  if (state.saddleForeAftOverride !== null) return state.saddleForeAftOverride
  return solveKopsForeAft(
    {
      ...state.geometry,
      ...state.advanced,
      saddleHeight: getTargetSaddleHeight(state),
    },
    state.rider,
  )
}

export function toGeometryParams(state: SetupState): GeometryParams {
  return {
    ...state.geometry,
    ...state.advanced,
    saddleHeight: getTargetSaddleHeight(state),
    saddleForeAft: getEffectiveSaddleForeAft(state),
  }
}

function approxEqual(a: number, b: number, tolerance = 0.05): boolean {
  return Math.abs(a - b) <= tolerance
}

function geometryMatches(a: FrameGeometry, b: FrameGeometry): boolean {
  const keys = Object.keys(a) as Array<keyof FrameGeometry>
  return keys.every((key) => approxEqual(a[key], b[key]))
}

function advancedMatches(a: AdvancedAssumptions, b: AdvancedAssumptions): boolean {
  return (
    a.wheelStandard === b.wheelStandard &&
    approxEqual(a.tireWidth, b.tireWidth) &&
    approxEqual(a.forkLength, b.forkLength) &&
    approxEqual(a.hoodForward, b.hoodForward) &&
    approxEqual(a.hoodRise, b.hoodRise)
  )
}

function riderMatches(a: RiderInputs, b: RiderInputs): boolean {
  return approxEqual(a.height, b.height) && approxEqual(a.inseam, b.inseam)
}

export function getActivePresetId(state: SetupState): PresetId | null {
  if (state.saddleOverride !== null || state.saddleForeAftOverride !== null) return null
  const match = PRESETS.find(
    (preset) =>
      geometryMatches(state.geometry, preset.geometry) &&
      advancedMatches(state.advanced, preset.advanced) &&
      riderMatches(state.rider, preset.rider),
  )
  return match ? match.id : null
}

export function getActivePreset(state: SetupState): PresetDefinition | null {
  const id = getActivePresetId(state)
  return id ? getPreset(id) : null
}

export function isDefaultSetup(state: SetupState): boolean {
  return state.units === 'metric' && getActivePresetId(state) === DEFAULT_PRESET_ID
}

export function getRiderError(rider: RiderInputs): string | null {
  if (!Number.isFinite(rider.height) || !Number.isFinite(rider.inseam)) {
    return 'Rider height and inseam must be numbers.'
  }
  if (rider.inseam >= rider.height) {
    return 'Inseam must be less than rider height.'
  }
  return null
}
