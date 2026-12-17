import {
  DEG,
  FIELD_LIMITS,
  PEDAL_STACK,
  RAD,
  type BikeGeometry,
  type GeometryParams,
  type Vec2,
} from './geometry'
import { clamp } from './units'

export interface RiderInputs {
  /** Millimetres. */
  height: number
  /** Millimetres. */
  inseam: number
}

export const FIT_RANGES = {
  barDrop: [0, 100],
  kneeBottom: [140, 150],
  hipTop: [45, 80],
  backAngle: [30, 55],
  elbowAngle: [140, 170],
} as const satisfies Record<string, readonly [number, number]>

export type FitMetricId =
  | 'barDrop'
  | 'reach'
  | 'kneeBottom'
  | 'hipTop'
  | 'backAngle'
  | 'elbowAngle'
  | 'saddleHeight'
  | 'saddleForeAft'

export type FitStatus = 'neutral' | 'ok' | 'hint'

export interface FitMetric {
  id: FitMetricId
  label: string
  value: number
  unit: 'length' | 'angle'
  range?: readonly [number, number]
  note?: string
  status: FitStatus
  hint?: string
}

export interface BodyProportions {
  height: number
  inseam: number
  torso: number
  thigh: number
  shin: number
  upperArm: number
  forearm: number
  hipOffset: Vec2
  /** Ankle position relative to the pedal spindle while riding, with the metatarsal on the pedal. */
  ankleOffset: Vec2
  /** Ankle position relative to the pedal spindle when the heel rests on the pedal (saddle-height reference). */
  heelOnPedalAnkleOffset: Vec2
  footLength: number
  heelBack: number
  metatarsalAhead: number
  toeAhead: number
  ankleHeight: number
  torsoWidth: number
  thighWidth: number
  shinWidth: number
  upperArmWidth: number
  forearmWidth: number
  handRadius: number
  headRadius: number
  headOffset: Vec2
}

export interface UpperBody {
  hip: Vec2
  shoulder: Vec2
  elbow: Vec2
  hand: Vec2
  torsoAngle: number
  elbowAngle: number
  armReachable: boolean
  headCenter: Vec2
  headRadius: number
}

export interface LegState {
  pedal: Vec2
  ankle: Vec2
  knee: Vec2
  kneeAngle: number
  reachable: boolean
}

export interface RiderPose {
  near: LegState
  far: LegState
}

export interface RiderModel {
  bike: BikeGeometry
  rider: RiderInputs
  body: BodyProportions
  upper: UpperBody
  metrics: FitMetric[]
  flags: {
    armsUnreachable: boolean
    legsUnreachableAtBottom: boolean
    legsUnreachableAtTop: boolean
  }
  poseAt(crankDeg: number): RiderPose
}

export const POSTURE = {
  preferredBackAngle: 42,
  preferredElbowAngle: 155,
  backSigma: 16,
  elbowSigma: 10,
  minBackAngle: 5,
  maxBackAngle: 85,
} as const

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function angleAtDeg(a: Vec2, vertex: Vec2, b: Vec2): number {
  const v1x = a.x - vertex.x
  const v1y = a.y - vertex.y
  const v2x = b.x - vertex.x
  const v2y = b.y - vertex.y
  const lengths = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)
  if (lengths < 1e-9) return 0
  const cos = clamp((v1x * v2x + v1y * v2y) / lengths, -1, 1)
  return Math.acos(cos) * RAD
}

function includedAngleFromSides(a: number, b: number, c: number): number {
  if (a <= 0 || b <= 0) return 0
  const cos = clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1)
  return Math.acos(cos) * RAD
}

export interface TwoBoneResult {
  joint: Vec2
  reachable: boolean
}

/**
 * Planar two-bone IK. The joint is placed on the side chosen by bend:
 * +1 bends counter-clockwise from root -> target, -1 bends clockwise.
 * If the target is out of reach, the joint sits on the root-target line and
 * `reachable` is false so callers can flag the contact as stretched.
 */
export function solveTwoBone(
  root: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bend: 1 | -1,
): TwoBoneResult {
  const dx = target.x - root.x
  const dy = target.y - root.y
  const raw = Math.hypot(dx, dy)
  const maxReach = l1 + l2
  const minReach = Math.abs(l1 - l2)
  const clamped = clamp(raw, Math.max(minReach, 1e-6), maxReach)
  const ux = raw > 1e-9 ? dx / raw : 1
  const uy = raw > 1e-9 ? dy / raw : 0
  const along = (l1 * l1 - l2 * l2 + clamped * clamped) / (2 * clamped)
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  return {
    joint: {
      x: root.x + ux * along + -uy * height * bend,
      y: root.y + uy * along + ux * height * bend,
    },
    reachable: raw >= minReach - 1e-6 && raw <= maxReach + 1e-6 && raw > 1e-6,
  }
}

export function buildBodyProportions(rider: RiderInputs): BodyProportions {
  const { height, inseam } = rider

  // Foot proportions are measured along a horizontal sole. The heel rests on
  // the pedal for the saddle-height reference; while riding, the metatarsal
  // (ball of the foot) sits on top of the pedal instead.
  const footLength = 0.148 * height
  const heelBack = 0.24 * footLength
  const metatarsalAhead = 0.42 * footLength
  const toeAhead = footLength - heelBack - metatarsalAhead
  const ankleHeight = 0.038 * height
  const ankleAboveSpindle = PEDAL_STACK + ankleHeight

  return {
    height,
    inseam,
    torso: 0.32 * height,
    thigh: 0.53 * inseam,
    shin: 0.52 * inseam,
    upperArm: 0.17 * height,
    forearm: 0.16 * height,
    hipOffset: { x: 0.008 * height, y: 0.046 * height },
    ankleOffset: { x: -metatarsalAhead, y: ankleAboveSpindle },
    heelOnPedalAnkleOffset: { x: heelBack, y: ankleAboveSpindle },
    footLength,
    heelBack,
    metatarsalAhead,
    toeAhead,
    ankleHeight,
    torsoWidth: 0.112 * height,
    thighWidth: 0.06 * height,
    shinWidth: 0.045 * height,
    upperArmWidth: 0.036 * height,
    forearmWidth: 0.031 * height,
    handRadius: 0.018 * height,
    headRadius: 0.058 * height,
    headOffset: { x: 0.022 * height, y: 0.103 * height },
  }
}

function solveUpperBody(hip: Vec2, hood: Vec2, body: BodyProportions): UpperBody {
  let bestFeasible: { shoulder: Vec2; cost: number } | null = null
  let closest: { shoulder: Vec2; gap: number } | null = null

  const minReach = Math.abs(body.upperArm - body.forearm) + 1
  const maxReach = body.upperArm + body.forearm - 1

  for (
    let deg = POSTURE.minBackAngle;
    deg <= POSTURE.maxBackAngle + 1e-9;
    deg += 0.25
  ) {
    const beta = deg * DEG
    const shoulder: Vec2 = {
      x: hip.x + body.torso * Math.cos(beta),
      y: hip.y + body.torso * Math.sin(beta),
    }
    const d = distance(shoulder, hood)
    const gap = d > maxReach ? d - maxReach : d < minReach ? minReach - d : 0

    if (gap === 0) {
      const elbowAngle = includedAngleFromSides(body.upperArm, body.forearm, d)
      const cost =
        ((deg - POSTURE.preferredBackAngle) / POSTURE.backSigma) ** 2 +
        ((elbowAngle - POSTURE.preferredElbowAngle) / POSTURE.elbowSigma) ** 2
      if (!bestFeasible || cost < bestFeasible.cost) {
        bestFeasible = { shoulder, cost }
      }
    } else if (!closest || gap < closest.gap) {
      closest = { shoulder, gap }
    }
  }

  const shoulder =
    bestFeasible?.shoulder ??
    closest?.shoulder ?? {
      x: hip.x + body.torso * Math.cos(POSTURE.preferredBackAngle * DEG),
      y: hip.y + body.torso * Math.sin(POSTURE.preferredBackAngle * DEG),
    }

  const ik = solveTwoBone(shoulder, hood, body.upperArm, body.forearm, -1)
  const elbowAngle = angleAtDeg(shoulder, ik.joint, hood)
  const torsoAngle = Math.atan2(shoulder.y - hip.y, shoulder.x - hip.x) * RAD

  return {
    hip,
    shoulder,
    elbow: ik.joint,
    hand: hood,
    torsoAngle,
    elbowAngle,
    armReachable: bestFeasible !== null && ik.reachable,
    headCenter: {
      x: shoulder.x + body.headOffset.x,
      y: shoulder.y + body.headOffset.y,
    },
    headRadius: body.headRadius,
  }
}

export function pedalPosition(crankLength: number, crankDeg: number): Vec2 {
  const rad = crankDeg * DEG
  return { x: crankLength * Math.cos(rad), y: crankLength * Math.sin(rad) }
}

/** Saddle top position for a target BB saddle height and fore/aft offset. */
function saddleTopAt(
  seatTubeAngle: number,
  saddleForeAft: number,
  saddleHeight: number,
): Vec2 | null {
  const phi = seatTubeAngle * DEG
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const radicand = saddleHeight ** 2 - (saddleForeAft * sinPhi) ** 2
  if (radicand <= 0) return null
  const seatTubeToSaddle = saddleForeAft * cosPhi + Math.sqrt(radicand)
  if (seatTubeToSaddle <= 0) return null
  return {
    x: -seatTubeToSaddle * cosPhi + saddleForeAft,
    y: seatTubeToSaddle * sinPhi,
  }
}

/** Saddle top position for a heel-on-6-o'clock-pedal target distance. */
function saddleTopFromHeelTarget(
  seatTubeAngle: number,
  crankLength: number,
  saddleForeAft: number,
  heelTarget: number,
): Vec2 | null {
  const phi = seatTubeAngle * DEG
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const referenceDrop = Math.max(0, crankLength - PEDAL_STACK)
  const radicand =
    heelTarget ** 2 - (referenceDrop * cosPhi + saddleForeAft * sinPhi) ** 2
  if (radicand <= 0) return null
  const seatTubeToSaddle =
    saddleForeAft * cosPhi - referenceDrop * sinPhi + Math.sqrt(radicand)
  if (seatTubeToSaddle <= 0) return null
  return {
    x: -seatTubeToSaddle * cosPhi + saddleForeAft,
    y: seatTubeToSaddle * sinPhi,
  }
}

function solveKopsForeAftWith(
  crankLength: number,
  saddleTopFor: (foreAft: number) => Vec2 | null,
  body: BodyProportions,
): number {
  const pedal = pedalPosition(crankLength, 0)
  const ankle: Vec2 = {
    x: pedal.x + body.ankleOffset.x,
    y: pedal.y + body.ankleOffset.y,
  }

  const kneeError = (foreAft: number): number | null => {
    const saddleTop = saddleTopFor(foreAft)
    if (!saddleTop) return null
    const hip: Vec2 = {
      x: saddleTop.x + body.hipOffset.x,
      y: saddleTop.y + body.hipOffset.y,
    }
    const ik = solveTwoBone(hip, ankle, body.thigh, body.shin, 1)
    return ik.joint.x - pedal.x
  }

  const { min, max } = FIELD_LIMITS.saddleForeAft
  const errorAtMin = kneeError(min)
  const errorAtMax = kneeError(max)
  if (errorAtMin === null || errorAtMax === null) return 0
  if (errorAtMin >= 0) return min
  if (errorAtMax <= 0) return max

  let lo: number = min
  let hi: number = max
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2
    const error = kneeError(mid)
    if (error === null) return mid
    if (error > 0) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

function solveKopsForeAftAt(
  seatTubeAngle: number,
  crankLength: number,
  saddleHeight: number,
  rider: RiderInputs,
  body = buildBodyProportions(rider),
): number {
  return solveKopsForeAftWith(
    crankLength,
    (foreAft) => saddleTopAt(seatTubeAngle, foreAft, saddleHeight),
    body,
  )
}

/**
 * Solve the saddle fore/aft offset that puts the knee over the pedal spindle
 * with the forward crank horizontal (3 o'clock, crankDeg 0) and the metatarsal
 * on the pedal. The saddle height is the BB center to saddle top distance.
 * Positive fore/aft is forward of the seat tube axis.
 */
export function solveKopsForeAft(
  params: Omit<GeometryParams, 'saddleForeAft'>,
  rider: RiderInputs,
): number {
  const inputs = [
    params.seatTubeAngle,
    params.crankLength,
    params.saddleHeight,
    rider.height,
    rider.inseam,
  ]
  if (!inputs.every((value) => Number.isFinite(value))) return 0
  if (params.seatTubeAngle <= 0 || params.seatTubeAngle >= 90) return 0

  return solveKopsForeAftAt(
    params.seatTubeAngle,
    params.crankLength,
    params.saddleHeight,
    rider,
  )
}

export interface SaddleHeightParams {
  seatTubeAngle: number
  crankLength: number
  /** Fixed fore/aft offset. Omit or set null to follow KOPS. */
  saddleForeAft?: number | null
}

/**
 * Default BB-center saddle height for a rider whose inseam equals the distance
 * from saddle top to the heel resting on the 6 o'clock pedal. When fore/aft
 * follows KOPS, the solver accounts for the KOPS offset at the default height.
 */
export function solveSaddleHeightFromInseam(
  params: SaddleHeightParams,
  rider: RiderInputs,
): number {
  const inputs = [
    params.seatTubeAngle,
    params.crankLength,
    rider.height,
    rider.inseam,
  ]
  const fixedForeAft = params.saddleForeAft ?? null
  if (!inputs.every((value) => Number.isFinite(value))) {
    return FIELD_LIMITS.saddleHeight.min
  }
  if (
    params.seatTubeAngle <= 0 ||
    params.seatTubeAngle >= 90 ||
    params.crankLength <= 0 ||
    rider.height <= 0 ||
    rider.inseam <= 0 ||
    (fixedForeAft !== null && !Number.isFinite(fixedForeAft))
  ) {
    return FIELD_LIMITS.saddleHeight.min
  }

  const body = buildBodyProportions(rider)
  const foreAft =
    fixedForeAft ??
    solveKopsForeAftWith(
      params.crankLength,
      (offset) =>
        saddleTopFromHeelTarget(
          params.seatTubeAngle,
          params.crankLength,
          offset,
          rider.inseam,
        ),
      body,
    )
  const saddleTop = saddleTopFromHeelTarget(
    params.seatTubeAngle,
    params.crankLength,
    foreAft,
    rider.inseam,
  )
  if (!saddleTop) return FIELD_LIMITS.saddleHeight.min
  return Math.hypot(saddleTop.x, saddleTop.y)
}

/**
 * Highest BB-center saddle height where the riding leg can still reach the
 * bottom pedal at 6 o'clock. At the returned height the knee is straight
 * (180 degrees). When fore/aft follows KOPS, the solver accounts for the KOPS
 * offset at each candidate height.
 */
export function solveMaxSaddleHeight(
  params: SaddleHeightParams,
  rider: RiderInputs,
): number {
  const inputs = [
    params.seatTubeAngle,
    params.crankLength,
    rider.height,
    rider.inseam,
  ]
  const fixedForeAft = params.saddleForeAft ?? null
  if (!inputs.every((value) => Number.isFinite(value))) {
    return FIELD_LIMITS.saddleHeight.max
  }
  if (
    params.seatTubeAngle <= 0 ||
    params.seatTubeAngle >= 90 ||
    params.crankLength <= 0 ||
    rider.height <= 0 ||
    rider.inseam <= 0 ||
    (fixedForeAft !== null && !Number.isFinite(fixedForeAft))
  ) {
    return FIELD_LIMITS.saddleHeight.max
  }

  const body = buildBodyProportions(rider)
  const legReach = body.thigh + body.shin
  if (!(legReach > 0)) return FIELD_LIMITS.saddleHeight.max

  const bottomPedal = pedalPosition(params.crankLength, 270)
  const bottomAnkle: Vec2 = {
    x: bottomPedal.x + body.ankleOffset.x,
    y: bottomPedal.y + body.ankleOffset.y,
  }

  const reachableAt = (saddleHeight: number): boolean => {
    const foreAft =
      fixedForeAft ??
      solveKopsForeAftAt(
        params.seatTubeAngle,
        params.crankLength,
        saddleHeight,
        rider,
        body,
      )
    if (!Number.isFinite(foreAft)) return false
    const saddleTop = saddleTopAt(params.seatTubeAngle, foreAft, saddleHeight)
    if (!saddleTop) return false
    const hip: Vec2 = {
      x: saddleTop.x + body.hipOffset.x,
      y: saddleTop.y + body.hipOffset.y,
    }
    return distance(hip, bottomAnkle) <= legReach + 1e-9
  }

  let lo = Math.min(FIELD_LIMITS.saddleHeight.min, rider.inseam)
  let hi = Math.max(
    FIELD_LIMITS.saddleHeight.max * 2,
    rider.inseam * 2,
    legReach * 2,
  )

  if (!reachableAt(lo)) {
    let found: number | null = null
    for (let height = lo; height <= hi; height += 10) {
      if (reachableAt(height)) {
        found = height
        break
      }
    }
    if (found === null) return FIELD_LIMITS.saddleHeight.min
    lo = found
  }

  while (reachableAt(hi) && hi < 1_000_000) hi *= 2
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2
    if (reachableAt(mid)) lo = mid
    else hi = mid
  }

  return Math.floor(lo * 100) / 100
}

function legAt(
  hip: Vec2,
  crankLength: number,
  crankDeg: number,
  body: BodyProportions,
): LegState {
  const pedal = pedalPosition(crankLength, crankDeg)
  const ankle: Vec2 = {
    x: pedal.x + body.ankleOffset.x,
    y: pedal.y + body.ankleOffset.y,
  }
  const ik = solveTwoBone(hip, ankle, body.thigh, body.shin, 1)
  return {
    pedal,
    ankle,
    knee: ik.joint,
    kneeAngle: angleAtDeg(hip, ik.joint, ankle),
    reachable: ik.reachable,
  }
}

function rangedMetric(
  base: Omit<FitMetric, 'status' | 'hint'>,
  range: readonly [number, number],
  lowHint: string,
  highHint: string,
  overrideHint?: string,
): FitMetric {
  const [min, max] = range
  const value = base.value
  if (overrideHint !== undefined) {
    return { ...base, range, status: 'hint', hint: overrideHint }
  }
  if (value < min) {
    return { ...base, range, status: 'hint', hint: lowHint }
  }
  if (value > max) {
    return { ...base, range, status: 'hint', hint: highHint }
  }
  return { ...base, range, status: 'ok' }
}

export function buildRiderModel(bike: BikeGeometry, rider: RiderInputs): RiderModel {
  const body = buildBodyProportions(rider)
  const hip: Vec2 = {
    x: bike.saddleTop.x + body.hipOffset.x,
    y: bike.saddleTop.y + body.hipOffset.y,
  }
  const upper = solveUpperBody(hip, bike.hood, body)
  const crankLength = bike.params.crankLength

  const bottomLeg = legAt(hip, crankLength, 270, body)
  const topLeg = legAt(hip, crankLength, 90, body)

  const hipTopAngle = angleAtDeg(upper.shoulder, hip, topLeg.knee)
  const saddleHeight = distance(bike.saddleTop, bike.bb)

  const metrics: FitMetric[] = [
    rangedMetric(
      {
        id: 'barDrop',
        label: 'Bar drop',
        value: bike.saddleTop.y - bike.barClamp.y,
        unit: 'length',
      },
      FIT_RANGES.barDrop,
      'Bars sit above saddle',
      'Deeper than common range',
    ),
    {
      id: 'reach',
      label: 'Saddle-to-hood reach',
      value: bike.hood.x - bike.saddleTop.x,
      unit: 'length',
      note: 'Horizontal, saddle top to hoods',
      status: 'neutral',
    },
    rangedMetric(
      {
        id: 'kneeBottom',
        label: 'Knee at bottom',
        value: bottomLeg.kneeAngle,
        unit: 'angle',
      },
      FIT_RANGES.kneeBottom,
      'More bent than common range',
      'Straighter than common range',
      bottomLeg.reachable ? undefined : 'Leg cannot reach the bottom pedal',
    ),
    rangedMetric(
      {
        id: 'hipTop',
        label: 'Hip at top',
        value: hipTopAngle,
        unit: 'angle',
      },
      FIT_RANGES.hipTop,
      'Tighter than common range',
      'More open than common range',
      topLeg.reachable ? undefined : 'Leg cannot reach the top pedal',
    ),
    rangedMetric(
      {
        id: 'backAngle',
        label: 'Back angle',
        value: upper.torsoAngle,
        unit: 'angle',
      },
      FIT_RANGES.backAngle,
      'Lower than common range',
      'More upright than common range',
    ),
    rangedMetric(
      {
        id: 'elbowAngle',
        label: 'Elbow angle',
        value: upper.elbowAngle,
        unit: 'angle',
      },
      FIT_RANGES.elbowAngle,
      'More bent than common range',
      'Straighter than common range',
      upper.armReachable ? undefined : 'Hoods are out of reach',
    ),
    {
      id: 'saddleHeight',
      label: 'Saddle height',
      value: saddleHeight,
      unit: 'length',
      note: 'Saddle top to BB center',
      status: 'neutral',
    },
    {
      id: 'saddleForeAft',
      label: 'Saddle fore/aft',
      value: bike.params.saddleForeAft,
      unit: 'length',
      note: 'Positive forward of seat tube axis',
      status: 'neutral',
    },
  ]

  return {
    bike,
    rider,
    body,
    upper,
    metrics,
    flags: {
      armsUnreachable: !upper.armReachable,
      legsUnreachableAtBottom: !bottomLeg.reachable,
      legsUnreachableAtTop: !topLeg.reachable,
    },
    poseAt(crankDeg: number): RiderPose {
      return {
        near: legAt(hip, crankLength, crankDeg, body),
        far: legAt(hip, crankLength, crankDeg + 180, body),
      }
    },
  }
}
