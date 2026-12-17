import {
  solveGeometry,
  type AdvancedAssumptions,
  type BikeGeometry,
  type FrameGeometry,
  type GeometryParams,
  type GeometryResult,
} from './geometry'
import { buildRiderModel, type RiderInputs, type RiderModel } from './fit'
import { getRiderError, toGeometryParams, type SetupState } from './setup'
import {
  getSavedSetupSummary,
  savedSetupToState,
  type SavedSetup,
  type SavedSetupRecord,
} from './setups'
import type { UnitSystem } from './units'

export type CompareSideId = 'A' | 'B'
export const COMPARE_SIDE_IDS: readonly CompareSideId[] = ['A', 'B'] as const

export interface CompareSide {
  id: CompareSideId
  setupId: string
  name: string
  saved: SavedSetup
  state: SetupState
  summary: string
  result: GeometryResult
  geometryError: boolean
  model: RiderModel | null
  errors: string[]
}

export interface SwitchFrame {
  geometry: BikeGeometry
  model: RiderModel
}

export function buildCompareSide(
  id: CompareSideId,
  record: SavedSetupRecord,
  units: UnitSystem,
): CompareSide {
  const state = savedSetupToState(record.setup, units)
  const riderError = getRiderError(state.rider)
  const result = solveGeometry(toGeometryParams(state))
  const errors = [
    ...(result.ok ? [] : result.errors),
    ...(riderError ? [riderError] : []),
  ]
  const model =
    result.ok && riderError === null ? buildRiderModel(result.geometry, state.rider) : null

  return {
    id,
    setupId: record.id,
    name: record.name,
    saved: record.setup,
    state,
    summary: getSavedSetupSummary(record.setup, units),
    result,
    geometryError: !result.ok,
    model,
    errors,
  }
}

const FRAME_KEYS: readonly (keyof FrameGeometry)[] = [
  'seatTubeLength',
  'seatTubeAngle',
  'headTubeLength',
  'headTubeAngle',
  'frameStack',
  'frameReach',
  'bbDrop',
  'chainstayLength',
  'wheelbase',
  'stemAngle',
  'stemLength',
  'headsetSpacer',
  'crankLength',
]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * Builds one interpolated drawing frame between two valid compare sides.
 * Numeric setup inputs, rider height/inseam, resolved saddle position, and
 * wheel diameter all interpolate together. Returns null when the intermediate
 * combination cannot be solved.
 */
export function buildSwitchFrame(
  sideA: CompareSide,
  sideB: CompareSide,
  t: number,
): SwitchFrame | null {
  if (!sideA.model || !sideB.model) return null
  if (t <= 0) return { geometry: sideA.model.bike, model: sideA.model }
  if (t >= 1) return { geometry: sideB.model.bike, model: sideB.model }

  const stateA = sideA.state
  const stateB = sideB.state

  const geometry = {} as FrameGeometry
  for (const key of FRAME_KEYS) {
    geometry[key] = lerp(stateA.geometry[key], stateB.geometry[key], t)
  }

  const advancedNumeric = {
    tireWidth: lerp(stateA.advanced.tireWidth, stateB.advanced.tireWidth, t),
    headsetLowerStack: lerp(
      stateA.advanced.headsetLowerStack,
      stateB.advanced.headsetLowerStack,
      t,
    ),
    hoodForward: lerp(stateA.advanced.hoodForward, stateB.advanced.hoodForward, t),
    hoodRise: lerp(stateA.advanced.hoodRise, stateB.advanced.hoodRise, t),
  }

  const rider: RiderInputs = {
    height: lerp(stateA.rider.height, stateB.rider.height, t),
    inseam: lerp(stateA.rider.inseam, stateB.rider.inseam, t),
  }
  if (getRiderError(rider) !== null) return null

  const bikeA = sideA.model.bike
  const bikeB = sideB.model.bike
  const wheelStandard =
    t < 0.5 ? stateA.advanced.wheelStandard : stateB.advanced.wheelStandard
  const advanced: AdvancedAssumptions = {
    wheelStandard,
    ...advancedNumeric,
  }
  const params: GeometryParams = {
    ...geometry,
    ...advanced,
    saddleHeight: lerp(bikeA.params.saddleHeight, bikeB.params.saddleHeight, t),
    saddleForeAft: lerp(bikeA.params.saddleForeAft, bikeB.params.saddleForeAft, t),
  }

  const beadSeatDiameter = lerp(bikeA.beadSeatDiameter, bikeB.beadSeatDiameter, t)
  const result = solveGeometry(params, { beadSeatDiameter })
  if (!result.ok) return null

  const model = buildRiderModel(result.geometry, rider)
  return { geometry: result.geometry, model }
}
