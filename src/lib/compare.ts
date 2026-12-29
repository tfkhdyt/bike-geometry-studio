import {
  solveGeometry,
  type AdvancedAssumptions,
  type BikeGeometry,
  type FrameGeometry,
  type GeometryParams,
  type GeometryResult,
  type Vec2,
} from './geometry'
import { buildRiderModel, type RiderInputs, type RiderModel } from './fit'
import { getRiderError, toGeometryParams, type SetupState } from './setup'
import { savedSetupToState, type SavedSetup, type SavedSetupRecord } from './setups'
import { formatFitLength, formatNumber, type UnitSystem } from './units'

export type CompareSideId = 'A' | 'B'
export const COMPARE_SIDE_IDS: readonly CompareSideId[] = ['A', 'B'] as const

export interface CompareSide {
  id: CompareSideId
  setupId: string
  name: string
  saved: SavedSetup
  state: SetupState
  rider: RiderInputs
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

/** Switch preview difference arrows are drawn at this size multiplier. */
export const DIFFERENCE_MAGNIFICATION = 4

/** Only anchors that move at least this many millimetres get a difference marker. */
export const DIFFERENCE_MIN_MM = 0.5

export type DifferenceAnchorId =
  | 'headTube'
  | 'hood'
  | 'seatTube'
  | 'saddle'
  | 'bb'
  | 'frontAxle'
  | 'rearAxle'

export interface DifferenceAnchor {
  id: DifferenceAnchorId
  label: string
  /** Setup A point with y measured from the ground line. */
  a: Vec2
  /** Setup B point with y measured from the ground line. */
  b: Vec2
  /** Signed B minus A in millimetres. */
  dx: number
  dy: number
  /** Straight-line distance between the two points in millimetres. */
  distance: number
}

interface DifferenceAnchorSpec {
  id: DifferenceAnchorId
  label: string
  point: (bike: BikeGeometry) => Vec2
}

const DIFFERENCE_ANCHOR_SPECS: readonly DifferenceAnchorSpec[] = [
  { id: 'headTube', label: 'Head tube', point: (bike) => bike.headTubeTop },
  { id: 'hood', label: 'Hood', point: (bike) => bike.hood },
  { id: 'seatTube', label: 'Seat tube', point: (bike) => bike.seatTubeTop },
  { id: 'saddle', label: 'Saddle', point: (bike) => bike.saddleTop },
  { id: 'bb', label: 'BB', point: (bike) => bike.bb },
  { id: 'frontAxle', label: 'Front axle', point: (bike) => bike.frontAxle },
  { id: 'rearAxle', label: 'Rear axle', point: (bike) => bike.rearAxle },
]

function groundRelative(point: Vec2, bike: BikeGeometry): Vec2 {
  return { x: point.x, y: point.y - bike.groundY }
}

/**
 * Returns the tracked bike points that move between two drawable compare
 * sides. Points use ground-relative coordinates so the result matches the
 * shared ground anchor in comparison drawings.
 */
export function buildDifferenceAnchors(
  sideA: CompareSide,
  sideB: CompareSide,
): DifferenceAnchor[] {
  if (!sideA.model || !sideB.model) return []
  const bikeA = sideA.model.bike
  const bikeB = sideB.model.bike

  const anchors: DifferenceAnchor[] = []
  for (const spec of DIFFERENCE_ANCHOR_SPECS) {
    const a = groundRelative(spec.point(bikeA), bikeA)
    const b = groundRelative(spec.point(bikeB), bikeB)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const distance = Math.hypot(dx, dy)
    if (distance < DIFFERENCE_MIN_MM) continue
    anchors.push({ id: spec.id, label: spec.label, a, b, dx, dy, distance })
  }
  return anchors
}

export function buildCompareSide(
  id: CompareSideId,
  record: SavedSetupRecord,
  units: UnitSystem,
  rider: RiderInputs,
): CompareSide {
  const state = savedSetupToState(record.setup, units)
  const riderError = getRiderError(rider)
  const result = solveGeometry(toGeometryParams(state, rider))
  const errors = [
    ...(result.ok ? [] : result.errors),
    ...(riderError ? [riderError] : []),
  ]
  const model =
    result.ok && riderError === null ? buildRiderModel(result.geometry, rider) : null

  return {
    id,
    setupId: record.id,
    name: record.name,
    saved: record.setup,
    state,
    rider,
    summary: [
      `${formatNumber(record.setup.geometry.frameStack / record.setup.geometry.frameReach, 2)} stack/reach`,
      `${formatFitLength(record.setup.geometry.frameStack, units)} stack`,
      `${formatFitLength(record.setup.geometry.frameReach, units)} reach`,
    ].join(' · '),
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
 * Numeric setup inputs, resolved saddle position, and wheel diameter all
 * interpolate together against the single global rider. Returns null when the
 * intermediate combination cannot be solved.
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

  const model = buildRiderModel(result.geometry, sideA.rider)
  return { geometry: result.geometry, model }
}
