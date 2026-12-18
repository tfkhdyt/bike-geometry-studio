import { FIELD_LIMITS, type AdvancedAssumptions, type FrameGeometry, type GeometryParams } from './geometry'
import {
  solveKopsForeAft,
  solveMaxSaddleHeight,
  solveSaddleHeightFromInseam,
  type RiderInputs,
} from './fit'
import type { UnitSystem } from './units'

export interface SetupState {
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  rider: RiderInputs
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
    rider: cloneRider(BASELINE_RIDER),
    saddleOverride: null,
    saddleForeAftOverride: null,
    units,
  }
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
  const max = getMaxSaddleHeight(state)
  if (state.saddleOverride !== null) {
    return Math.min(state.saddleOverride, max)
  }
  const auto = solveSaddleHeightFromInseam(
    {
      seatTubeAngle: state.geometry.seatTubeAngle,
      crankLength: state.geometry.crankLength,
      saddleForeAft: state.saddleForeAftOverride,
    },
    state.rider,
  )
  return Math.min(auto, max)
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
    !advancedMatches(state.advanced, BASELINE_ADVANCED) ||
    !riderMatches(state.rider, BASELINE_RIDER)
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
