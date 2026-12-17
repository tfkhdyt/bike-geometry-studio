import { DEG, PEDAL_STACK, RAD, type BikeGeometry, type Vec2 } from './geometry'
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
  // Saddle height is measured to the heel resting on the 6 o'clock pedal.
  const saddleReference: Vec2 = { x: 0, y: -crankLength + PEDAL_STACK }
  const saddleHeight = distance(bike.saddleTop, saddleReference)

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
      note: 'Saddle top to heel on 6 o’clock pedal',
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
