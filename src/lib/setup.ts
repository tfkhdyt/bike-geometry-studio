import { FIELD_LIMITS, type AdvancedAssumptions, type FrameGeometry, type GeometryParams } from './geometry'
import {
  solveKopsForeAft,
  solveMaxSaddleHeight,
  solveSaddleHeightFromInseam,
  type RiderInputs,
} from './fit'
import type { UnitSystem } from './units'

export const RIDER_STORAGE_KEY = 'bike-geometry-studio.rider.v1'

export interface SetupState {
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  /** Millimetres from bottom bracket center to saddle top. Null uses the inseam default. */
  saddleOverride: number | null
  /** Millimetres forward of the seat tube axis. Null means KOPS. */
  saddleForeAftOverride: number | null
  units: UnitSystem
}

export const BASELINE_GEOMETRY: Readonly<FrameGeometry> = {
  seatTubeLength: 560,
  seatTubeAngle: 73.5,
  headTubeLength: 150,
  headTubeAngle: 73,
  frameStack: 554.1,
  frameReach: 390.9,
  bbDrop: 70,
  chainstayLength: 410,
  wheelbase: 990,
  stemAngle: -6,
  stemLength: 100,
  headsetSpacer: 20,
  crankLength: 172.5,
}

export const BASELINE_ADVANCED: Readonly<AdvancedAssumptions> = {
  wheelStandard: '700c',
  tireWidth: 28,
  headsetLowerStack: 0,
  hoodForward: 70,
  hoodRise: 10,
}

export const BASELINE_RIDER: Readonly<RiderInputs> = {
  height: 1750,
  inseam: 810,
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

export function createDefaultState(units: UnitSystem = 'metric'): SetupState {
  return {
    geometry: cloneGeometry(BASELINE_GEOMETRY),
    advanced: cloneAdvanced(BASELINE_ADVANCED),
    saddleOverride: null,
    saddleForeAftOverride: null,
    units,
  }
}

/** Highest allowed saddle height where the leg stays reachable at the bottom pedal. */
export function getMaxSaddleHeight(state: SetupState, rider: RiderInputs): number {
  const max = solveMaxSaddleHeight(
    {
      seatTubeAngle: state.geometry.seatTubeAngle,
      crankLength: state.geometry.crankLength,
      saddleForeAft: state.saddleForeAftOverride,
    },
    rider,
  )
  return Math.min(
    FIELD_LIMITS.saddleHeight.max,
    Math.max(FIELD_LIMITS.saddleHeight.min, max),
  )
}

export function getTargetSaddleHeight(state: SetupState, rider: RiderInputs): number {
  const max = getMaxSaddleHeight(state, rider)
  if (state.saddleOverride !== null) {
    return Math.min(state.saddleOverride, max)
  }
  const auto = solveSaddleHeightFromInseam(
    {
      seatTubeAngle: state.geometry.seatTubeAngle,
      crankLength: state.geometry.crankLength,
      saddleForeAft: state.saddleForeAftOverride,
    },
    rider,
  )
  return Math.min(auto, max)
}

export function getEffectiveSaddleForeAft(state: SetupState, rider: RiderInputs): number {
  if (state.saddleForeAftOverride !== null) return state.saddleForeAftOverride
  return solveKopsForeAft(
    {
      ...state.geometry,
      ...state.advanced,
      saddleHeight: getTargetSaddleHeight(state, rider),
    },
    rider,
  )
}

export function toGeometryParams(state: SetupState, rider: RiderInputs): GeometryParams {
  return {
    ...state.geometry,
    ...state.advanced,
    saddleHeight: getTargetSaddleHeight(state, rider),
    saddleForeAft: getEffectiveSaddleForeAft(state, rider),
  }
}

function approxEqual(a: number, b: number, tolerance = 0.05): boolean {
  return Math.abs(a - b) <= tolerance
}

export function geometryMatches(a: FrameGeometry, b: Readonly<FrameGeometry>): boolean {
  const keys = Object.keys(a) as Array<keyof FrameGeometry>
  return keys.every((key) => approxEqual(a[key], b[key]))
}

export function advancedMatches(
  a: AdvancedAssumptions,
  b: Readonly<AdvancedAssumptions>,
): boolean {
  return (
    a.wheelStandard === b.wheelStandard &&
    approxEqual(a.tireWidth, b.tireWidth) &&
    approxEqual(a.headsetLowerStack, b.headsetLowerStack) &&
    approxEqual(a.hoodForward, b.hoodForward) &&
    approxEqual(a.hoodRise, b.hoodRise)
  )
}

export function riderMatches(a: RiderInputs, b: Readonly<RiderInputs>): boolean {
  return approxEqual(a.height, b.height) && approxEqual(a.inseam, b.inseam)
}

export function hasModifiedSetupValues(state: SetupState): boolean {
  return (
    state.saddleOverride !== null ||
    state.saddleForeAftOverride !== null ||
    !geometryMatches(state.geometry, BASELINE_GEOMETRY) ||
    !advancedMatches(state.advanced, BASELINE_ADVANCED)
  )
}

export function isDefaultSetup(state: SetupState): boolean {
  return state.units === 'metric' && !hasModifiedSetupValues(state)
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

export function isValidRider(rider: RiderInputs): boolean {
  if (getRiderError(rider) !== null) return false
  return (
    rider.height >= FIELD_LIMITS.riderHeight.min - 1e-9 &&
    rider.height <= FIELD_LIMITS.riderHeight.max + 1e-9 &&
    rider.inseam >= FIELD_LIMITS.riderInseam.min - 1e-9 &&
    rider.inseam <= FIELD_LIMITS.riderInseam.max + 1e-9
  )
}

export function parseStoredRider(raw: string | null): RiderInputs | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    if (record.v !== 1) return null
    const height = record.height
    const inseam = record.inseam
    if (typeof height !== 'number' || typeof inseam !== 'number') return null
    const rider: RiderInputs = { height, inseam }
    return isValidRider(rider) ? rider : null
  } catch {
    return null
  }
}

/** Returns null when the rider is invalid so callers keep the last valid stored values. */
export function serializeStoredRider(rider: RiderInputs): string | null {
  if (!isValidRider(rider)) return null
  return JSON.stringify({ v: 1, height: rider.height, inseam: rider.inseam })
}
