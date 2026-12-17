import { formatNumber } from './units'

export const DEG = Math.PI / 180
export const RAD = 180 / Math.PI

export interface Vec2 {
  x: number
  y: number
}

export interface FrameGeometry {
  seatTubeLength: number
  seatTubeAngle: number
  headTubeLength: number
  headTubeAngle: number
  effectiveTopTube: number
  bbDrop: number
  chainstayLength: number
  wheelbase: number
  stemAngle: number
  stemLength: number
  headsetSpacer: number
  crankLength: number
}

export const WHEEL_STANDARDS = [
  { id: '700c', label: '700c / 29 in', shortLabel: '700c', beadSeatDiameter: 622 },
  { id: '650b', label: '650b / 27.5 in', shortLabel: '650b', beadSeatDiameter: 584 },
  { id: '26', label: '26 in', shortLabel: '26 in', beadSeatDiameter: 559 },
] as const

export type WheelStandardId = (typeof WHEEL_STANDARDS)[number]['id']

export interface WheelStandard {
  id: WheelStandardId
  label: string
  shortLabel: string
  beadSeatDiameter: number
}

export function isWheelStandardId(value: string | null | undefined): value is WheelStandardId {
  return value === '700c' || value === '650b' || value === '26'
}

export function getWheelStandard(id: WheelStandardId): WheelStandard {
  return WHEEL_STANDARDS.find((standard) => standard.id === id) ?? WHEEL_STANDARDS[0]
}

export interface AdvancedAssumptions {
  wheelStandard: WheelStandardId
  tireWidth: number
  forkLength: number
  hoodForward: number
  hoodRise: number
}

export type GeometryParams = FrameGeometry & AdvancedAssumptions & {
  saddleHeight: number
  /** Horizontal saddle offset from the seat tube axis. Positive is forward. */
  saddleForeAft: number
}

export type AdvancedNumericField = 'tireWidth' | 'forkLength' | 'hoodForward' | 'hoodRise'

export const FIELD_LIMITS = {
  seatTubeLength: { min: 350, max: 700, step: 5 },
  seatTubeAngle: { min: 65, max: 80, step: 0.5 },
  headTubeLength: { min: 80, max: 250, step: 5 },
  headTubeAngle: { min: 62, max: 78, step: 0.5 },
  effectiveTopTube: { min: 450, max: 700, step: 5 },
  bbDrop: { min: 40, max: 100, step: 1 },
  chainstayLength: { min: 380, max: 520, step: 5 },
  wheelbase: { min: 850, max: 1250, step: 5 },
  stemAngle: { min: -30, max: 30, step: 1 },
  stemLength: { min: 50, max: 150, step: 5 },
  headsetSpacer: { min: 0, max: 80, step: 5 },
  crankLength: { min: 150, max: 200, step: 2.5 },
  riderHeight: { min: 1400, max: 2200, step: 10 },
  riderInseam: { min: 600, max: 1100, step: 10 },
  tireWidth: { min: 20, max: 60, step: 1 },
  forkLength: { min: 330, max: 480, step: 5 },
  hoodForward: { min: 40, max: 110, step: 1 },
  hoodRise: { min: 0, max: 40, step: 1 },
  saddleHeight: { min: 500, max: 1000, step: 5 },
  saddleForeAft: { min: -80, max: 80, step: 1 },
} as const satisfies Record<string, { min: number; max: number; step: number }>

export const FORK_OFFSET_COMMON_MIN = 40
export const FORK_OFFSET_COMMON_MAX = 60
export const FORK_OFFSET_DRAWABLE_MIN = -25
export const FORK_OFFSET_DRAWABLE_MAX = 125

/** Height of the pedal platform top above the pedal spindle. */
export const PEDAL_STACK = 12

/**
 * Fixed drawing frame in side-view coordinates (millimetres relative to the BB).
 * Every BikeCanvas uses this viewBox, so setup, rider, callouts, and comparison
 * changes never rescale the illustration. The frame covers the full input range,
 * including callouts below the ground line.
 */
export const DRAWING_VIEW = {
  minX: -940,
  maxX: 1300,
  minY: -455,
  maxY: 1945,
  width: 2240,
  height: 2400,
  viewBox: '-940 -1945 2240 2400',
} as const

export interface BikeGeometry {
  params: GeometryParams
  wheelRadius: number
  beadSeatDiameter: number
  bb: Vec2
  rearAxle: Vec2
  frontAxle: Vec2
  frontCenter: number
  chainstayHorizontal: number
  bbHeight: number
  groundY: number
  headAngle: number
  seatAngle: number
  headTubeBottom: Vec2
  headTubeTop: Vec2
  topTubeHead: Vec2
  seatTubeTop: Vec2
  seatTubeDirection: Vec2
  seatStayJunction: Vec2
  forkAxisEnd: Vec2
  forkDownDirection: Vec2
  forkOffsetDirection: Vec2
  forkUpDirection: Vec2
  forkLength: number
  forkOffset: number
  stemClamp: Vec2
  stemDirection: Vec2
  stemEffectiveAngle: number
  barClamp: Vec2
  hood: Vec2
  saddleTop: Vec2
  seatTubeToSaddle: number
  seatpostClamp: Vec2
  seatpostExposed: number
  stack: number
  reach: number
  warnings: string[]
}

export type GeometryResult =
  | { ok: true; geometry: BikeGeometry }
  | { ok: false; errors: string[] }

function round1(value: number): string {
  return formatNumber(value, 1)
}

export function solveGeometry(params: GeometryParams): GeometryResult {
  const numericValues: Array<[string, number]> = [
    ['Seat tube length', params.seatTubeLength],
    ['Seat tube angle', params.seatTubeAngle],
    ['Head tube length', params.headTubeLength],
    ['Head tube angle', params.headTubeAngle],
    ['Effective top tube', params.effectiveTopTube],
    ['BB drop', params.bbDrop],
    ['Chainstay length', params.chainstayLength],
    ['Wheelbase', params.wheelbase],
    ['Stem angle', params.stemAngle],
    ['Stem length', params.stemLength],
    ['Headset spacer', params.headsetSpacer],
    ['Crank length', params.crankLength],
    ['Tire width', params.tireWidth],
    ['Fork length', params.forkLength],
    ['Hood forward offset', params.hoodForward],
    ['Hood rise', params.hoodRise],
    ['Saddle height', params.saddleHeight],
    ['Saddle fore/aft', params.saddleForeAft],
  ]

  const invalidNumber = numericValues.find(([, value]) => !Number.isFinite(value))
  if (invalidNumber) {
    return { ok: false, errors: [`${invalidNumber[0]} must be a number.`] }
  }

  if (params.seatTubeAngle <= 0 || params.seatTubeAngle >= 90) {
    return { ok: false, errors: ['Seat tube angle must be between 0° and 90°.'] }
  }
  if (params.headTubeAngle <= 0 || params.headTubeAngle >= 90) {
    return { ok: false, errors: ['Head tube angle must be between 0° and 90°.'] }
  }

  if (
    params.seatTubeLength <= 0 ||
    params.headTubeLength <= 0 ||
    params.effectiveTopTube <= 0 ||
    params.chainstayLength <= 0 ||
    params.wheelbase <= 0 ||
    params.crankLength <= 0 ||
    params.forkLength <= 0 ||
    params.stemLength <= 0
  ) {
    return { ok: false, errors: ['Frame lengths must be greater than zero.'] }
  }

  if (
    params.bbDrop < 0 ||
    params.headsetSpacer < 0 ||
    params.tireWidth < 0 ||
    params.hoodForward < 0 ||
    params.hoodRise < 0 ||
    params.saddleHeight <= 0
  ) {
    return { ok: false, errors: ['BB drop, spacers, tire width, hood offsets, and saddle height cannot be negative.'] }
  }

  const theta = params.headTubeAngle * DEG
  const phi = params.seatTubeAngle * DEG
  const cosTheta = Math.cos(theta)
  const sinTheta = Math.sin(theta)
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const cotPhi = cosPhi / sinPhi

  const wheel = getWheelStandard(params.wheelStandard)
  const beadSeatDiameter = wheel.beadSeatDiameter
  const wheelRadius = beadSeatDiameter / 2 + params.tireWidth
  const bbHeight = wheelRadius - params.bbDrop

  if (bbHeight <= 0) {
    return {
      ok: false,
      errors: ['BB drop is larger than the wheel radius. Lower the BB drop or use a larger wheel and tire.'],
    }
  }

  if (params.chainstayLength <= params.bbDrop) {
    return {
      ok: false,
      errors: ['Chainstay length must be greater than BB drop. Adjust the chainstay or BB drop.'],
    }
  }

  const chainstayHorizontal = Math.sqrt(
    params.chainstayLength ** 2 - params.bbDrop ** 2,
  )
  const frontCenter = params.wheelbase - chainstayHorizontal

  if (frontCenter <= 150) {
    return {
      ok: false,
      errors: ['Wheelbase is too short for this chainstay and BB drop. Increase wheelbase or shorten the chainstay.'],
    }
  }

  // Steering axis geometry. d points down the steering axis, n points forward and
  // slightly up, perpendicular to the steering axis. The front axle sits o along n
  // from the steering axis.
  const down: Vec2 = { x: cosTheta, y: -sinTheta }
  const up: Vec2 = { x: -cosTheta, y: sinTheta }
  const n: Vec2 = { x: sinTheta, y: cosTheta }
  const bb: Vec2 = { x: 0, y: 0 }
  const rearAxle: Vec2 = { x: -chainstayHorizontal, y: params.bbDrop }
  const frontAxle: Vec2 = { x: frontCenter, y: params.bbDrop }
  const groundY = params.bbDrop - wheelRadius

  const totalHeadAxis = params.forkLength + params.headTubeLength

  // Effective top tube is measured horizontally from the head tube top to the
  // seat tube axis extended to the same height:
  // ETT = reach + stack / tan(STA).
  const offsetDenominator = sinTheta + cosTheta * cotPhi
  if (offsetDenominator <= 0.05) {
    return {
      ok: false,
      errors: ['These head and seat tube angles cannot close the front triangle. Adjust the angles.'],
    }
  }

  const constantTerm =
    frontCenter -
    totalHeadAxis * cosTheta +
    (params.bbDrop + totalHeadAxis * sinTheta) * cotPhi
  const forkOffset = (constantTerm - params.effectiveTopTube) / offsetDenominator

  if (!Number.isFinite(forkOffset)) {
    return { ok: false, errors: ['The fork offset could not be solved from these values.'] }
  }

  if (forkOffset < FORK_OFFSET_DRAWABLE_MIN || forkOffset > FORK_OFFSET_DRAWABLE_MAX) {
    return {
      ok: false,
      errors: [
        `Fork offset solves to ${round1(forkOffset)} mm, outside the drawable range of ${FORK_OFFSET_DRAWABLE_MIN} to ${FORK_OFFSET_DRAWABLE_MAX} mm. Adjust effective top tube, wheelbase, chainstay, fork length, or BB drop.`,
      ],
    }
  }

  const stack = params.bbDrop + totalHeadAxis * sinTheta - forkOffset * cosTheta
  const reach = frontCenter - totalHeadAxis * cosTheta - forkOffset * sinTheta

  if (stack <= 150) {
    return {
      ok: false,
      errors: ['The solved head tube top sits too low to draw. Check fork length, head tube length, and BB drop.'],
    }
  }
  if (reach <= 50) {
    return {
      ok: false,
      errors: ['The solved head tube top sits behind the bottom bracket. Check effective top tube, wheelbase, and chainstay.'],
    }
  }

  const headTubeBottom: Vec2 = {
    x: frontCenter - params.forkLength * cosTheta - forkOffset * sinTheta,
    y: params.bbDrop + params.forkLength * sinTheta - forkOffset * cosTheta,
  }
  const headTubeTop: Vec2 = {
    x: headTubeBottom.x + params.headTubeLength * up.x,
    y: headTubeBottom.y + params.headTubeLength * up.y,
  }
  const topTubeHead: Vec2 = {
    x: headTubeTop.x + down.x * params.headTubeLength * 0.07,
    y: headTubeTop.y + down.y * params.headTubeLength * 0.07,
  }
  const forkAxisEnd: Vec2 = {
    x: headTubeBottom.x + params.forkLength * down.x,
    y: headTubeBottom.y + params.forkLength * down.y,
  }

  const stemClamp: Vec2 = {
    x: headTubeTop.x + params.headsetSpacer * up.x,
    y: headTubeTop.y + params.headsetSpacer * up.y,
  }

  // Stem angle is rise from a line square to the steerer. Positive values point up.
  const stemEffectiveAngle = 90 - params.headTubeAngle + params.stemAngle
  const stemEffectiveRad = stemEffectiveAngle * DEG
  const stemDirection: Vec2 = {
    x: Math.cos(stemEffectiveRad),
    y: Math.sin(stemEffectiveRad),
  }
  const barClamp: Vec2 = {
    x: stemClamp.x + params.stemLength * stemDirection.x,
    y: stemClamp.y + params.stemLength * stemDirection.y,
  }
  const hood: Vec2 = {
    x: barClamp.x + params.hoodForward,
    y: barClamp.y + params.hoodRise,
  }

  const seatTubeDirection: Vec2 = { x: -cosPhi, y: sinPhi }
  const seatTubeTop: Vec2 = {
    x: params.seatTubeLength * seatTubeDirection.x,
    y: params.seatTubeLength * seatTubeDirection.y,
  }
  const seatStayJunction: Vec2 = {
    x: Math.max(params.seatTubeLength * 0.55, params.seatTubeLength - 35) * seatTubeDirection.x,
    y: Math.max(params.seatTubeLength * 0.55, params.seatTubeLength - 35) * seatTubeDirection.y,
  }

  // Saddle top sits horizontally offset by saddleForeAft from the seat tube
  // axis. Positive fore/aft is forward. Its straight-line distance to the heel
  // resting on top of the 6 o'clock pedal equals the saddle height target
  // (inseam by default). That heel contact point is PEDAL_STACK above the pedal
  // spindle. With S(s) = (-s cos STA + foreAft, s sin STA) and
  // P_heel = (0, -(crank - PEDAL_STACK)):
  //   |S(s) - P_heel|^2 = s^2 + 2 s (C sin(STA) - foreAft cos(STA))
  //                       + foreAft^2 + C^2 = target^2,
  // where C = crank - PEDAL_STACK. Solving the quadratic for s gives:
  //   s = foreAft cos(STA) - C sin(STA)
  //       + sqrt(target^2 - (C cos(STA) + foreAft sin(STA))^2).
  const saddleReferenceDrop = Math.max(0, params.crankLength - PEDAL_STACK)
  const saddleRadicand =
    params.saddleHeight ** 2 -
    (saddleReferenceDrop * cosPhi + params.saddleForeAft * sinPhi) ** 2
  if (saddleRadicand <= 0) {
    return {
      ok: false,
      errors: ['Saddle height is too low for this seat tube angle, crank length, and fore/aft offset. Raise the saddle height, reduce the fore/aft offset, or reduce the crank length.'],
    }
  }

  const seatTubeToSaddle =
    params.saddleForeAft * cosPhi -
    saddleReferenceDrop * sinPhi +
    Math.sqrt(saddleRadicand)

  if (seatTubeToSaddle <= 0) {
    return {
      ok: false,
      errors: ['Saddle height is too low for this fore/aft offset to place the saddle on the seat tube. Raise the saddle height or reduce the fore/aft offset.'],
    }
  }

  if (seatTubeToSaddle < params.seatTubeLength - 0.01) {
    return {
      ok: false,
      errors: ['Saddle height and fore/aft put the saddle below the seat tube top. Shorten the seat tube, raise the saddle height, or use a longer inseam.'],
    }
  }

  const saddleTop: Vec2 = {
    x: -seatTubeToSaddle * cosPhi + params.saddleForeAft,
    y: seatTubeToSaddle * sinPhi,
  }
  const seatpostExposed = Math.max(0, seatTubeToSaddle - params.seatTubeLength)
  const clampDistance = Math.max(
    params.seatTubeLength,
    Math.min(seatTubeToSaddle, seatTubeToSaddle - 28),
  )
  const seatpostClamp: Vec2 = {
    x: clampDistance * seatTubeDirection.x,
    y: clampDistance * seatTubeDirection.y,
  }

  const warnings: string[] = []
  if (forkOffset < FORK_OFFSET_COMMON_MIN || forkOffset > FORK_OFFSET_COMMON_MAX) {
    warnings.push(
      `Fork offset solves to ${round1(forkOffset)} mm, outside the common ${FORK_OFFSET_COMMON_MIN}-${FORK_OFFSET_COMMON_MAX} mm range.`,
    )
  }

  return {
    ok: true,
    geometry: {
      params,
      wheelRadius,
      beadSeatDiameter,
      bb,
      rearAxle,
      frontAxle,
      frontCenter,
      chainstayHorizontal,
      bbHeight,
      groundY,
      headAngle: params.headTubeAngle,
      seatAngle: params.seatTubeAngle,
      headTubeBottom,
      headTubeTop,
      topTubeHead,
      seatTubeTop,
      seatTubeDirection,
      seatStayJunction,
      forkAxisEnd,
      forkDownDirection: down,
      forkOffsetDirection: n,
      forkUpDirection: up,
      forkLength: params.forkLength,
      forkOffset,
      stemClamp,
      stemDirection,
      stemEffectiveAngle,
      barClamp,
      hood,
      saddleTop,
      seatTubeToSaddle,
      seatpostClamp,
      seatpostExposed,
      stack,
      reach,
      warnings,
    },
  }
}
