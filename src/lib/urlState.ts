import {
  FIELD_LIMITS,
  LEGACY_EFFECTIVE_TOP_TUBE_LIMITS,
  LEGACY_FORK_LENGTH_LIMITS,
  isWheelStandardId,
  solveStackReachFromLegacy,
  type AdvancedNumericField,
  type FrameGeometry,
} from './geometry'
import {
  createDefaultState,
  getMaxSaddleHeight,
  getRiderError,
  isDefaultSetup,
  type SetupState,
} from './setup'
import { clamp, formatNumber, roundTo } from './units'

interface NumericLimit {
  min: number
  max: number
}

interface GeometryParam {
  key: string
  field: keyof FrameGeometry
  limit: NumericLimit
}

const GEOMETRY_PARAMS: readonly GeometryParam[] = [
  { key: 'seatTube', field: 'seatTubeLength', limit: FIELD_LIMITS.seatTubeLength },
  { key: 'seatAngle', field: 'seatTubeAngle', limit: FIELD_LIMITS.seatTubeAngle },
  { key: 'headTube', field: 'headTubeLength', limit: FIELD_LIMITS.headTubeLength },
  { key: 'headAngle', field: 'headTubeAngle', limit: FIELD_LIMITS.headTubeAngle },
  { key: 'stack', field: 'frameStack', limit: FIELD_LIMITS.frameStack },
  { key: 'reach', field: 'frameReach', limit: FIELD_LIMITS.frameReach },
  { key: 'bbDrop', field: 'bbDrop', limit: FIELD_LIMITS.bbDrop },
  { key: 'chainstay', field: 'chainstayLength', limit: FIELD_LIMITS.chainstayLength },
  { key: 'wheelbase', field: 'wheelbase', limit: FIELD_LIMITS.wheelbase },
  { key: 'stemAngle', field: 'stemAngle', limit: FIELD_LIMITS.stemAngle },
  { key: 'stemLength', field: 'stemLength', limit: FIELD_LIMITS.stemLength },
  { key: 'spacer', field: 'headsetSpacer', limit: FIELD_LIMITS.headsetSpacer },
  { key: 'crank', field: 'crankLength', limit: FIELD_LIMITS.crankLength },
]

const ADVANCED_PARAMS: readonly {
  key: string
  field: AdvancedNumericField
  limit: NumericLimit
}[] = [
  { key: 'tire', field: 'tireWidth', limit: FIELD_LIMITS.tireWidth },
  { key: 'lowerStack', field: 'headsetLowerStack', limit: FIELD_LIMITS.headsetLowerStack },
  { key: 'hoodForward', field: 'hoodForward', limit: FIELD_LIMITS.hoodForward },
  { key: 'hoodRise', field: 'hoodRise', limit: FIELD_LIMITS.hoodRise },
]

function numberParam(value: number): string {
  return formatNumber(roundTo(value, 2), 2)
}

function parseLimitedNumber(
  params: URLSearchParams,
  key: string,
  limit: NumericLimit,
): number | null {
  const raw = params.get(key)
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value)) return null
  if (value < limit.min - 1e-9 || value > limit.max + 1e-9) return null
  return value
}

export function encodeSetupToSearch(state: SetupState): string {
  const params = new URLSearchParams()

  for (const { key, field } of GEOMETRY_PARAMS) {
    params.set(key, numberParam(state.geometry[field]))
  }
  params.set('height', numberParam(state.rider.height))
  params.set('inseam', numberParam(state.rider.inseam))

  params.set('wheel', state.advanced.wheelStandard)
  for (const { key, field } of ADVANCED_PARAMS) {
    params.set(key, numberParam(state.advanced[field]))
  }

  if (state.saddleOverride !== null) {
    params.set('saddleHeight', numberParam(state.saddleOverride))
  }
  if (state.saddleForeAftOverride !== null) {
    params.set('saddleForeAft', numberParam(state.saddleForeAftOverride))
  }
  if (state.units === 'imperial') {
    params.set('units', 'imperial')
  }

  return params.toString()
}

/** Clean URL for the exact default setup, full query otherwise. */
export function encodeSetupForUrl(state: SetupState): string {
  return isDefaultSetup(state) ? '' : encodeSetupToSearch(state)
}

export function decodeSetupFromSearch(search: string): SetupState {
  const state = createDefaultState()
  const params = new URLSearchParams(search)

  let parsedStack: number | null = null
  let parsedReach: number | null = null
  for (const { key, field, limit } of GEOMETRY_PARAMS) {
    const value = parseLimitedNumber(params, key, limit)
    if (value !== null) {
      state.geometry[field] = value
      if (field === 'frameStack') parsedStack = value
      if (field === 'frameReach') parsedReach = value
    }
  }

  if (parsedStack === null || parsedReach === null) {
    const legacyTopTube = parseLimitedNumber(params, 'topTube', LEGACY_EFFECTIVE_TOP_TUBE_LIMITS)
    const legacyForkLength = parseLimitedNumber(params, 'fork', LEGACY_FORK_LENGTH_LIMITS)
    if (legacyTopTube !== null && legacyForkLength !== null) {
      const stackReach = solveStackReachFromLegacy({
        seatTubeAngle: state.geometry.seatTubeAngle,
        headTubeLength: state.geometry.headTubeLength,
        headTubeAngle: state.geometry.headTubeAngle,
        effectiveTopTube: legacyTopTube,
        bbDrop: state.geometry.bbDrop,
        chainstayLength: state.geometry.chainstayLength,
        wheelbase: state.geometry.wheelbase,
        forkLength: legacyForkLength,
      })
      if (stackReach) {
        if (parsedStack === null) {
          state.geometry.frameStack = clamp(
            stackReach.frameStack,
            FIELD_LIMITS.frameStack.min,
            FIELD_LIMITS.frameStack.max,
          )
        }
        if (parsedReach === null) {
          state.geometry.frameReach = clamp(
            stackReach.frameReach,
            FIELD_LIMITS.frameReach.min,
            FIELD_LIMITS.frameReach.max,
          )
        }
      }
    }
  }

  const height = parseLimitedNumber(params, 'height', FIELD_LIMITS.riderHeight)
  if (height !== null) state.rider.height = height
  const inseam = parseLimitedNumber(params, 'inseam', FIELD_LIMITS.riderInseam)
  if (inseam !== null) state.rider.inseam = inseam

  const wheel = params.get('wheel')
  if (isWheelStandardId(wheel)) state.advanced.wheelStandard = wheel

  for (const { key, field, limit } of ADVANCED_PARAMS) {
    const value = parseLimitedNumber(params, key, limit)
    if (value !== null) state.advanced[field] = value
  }

  const saddleForeAft = parseLimitedNumber(
    params,
    'saddleForeAft',
    FIELD_LIMITS.saddleForeAft,
  )
  if (saddleForeAft !== null) state.saddleForeAftOverride = saddleForeAft

  const saddleHeight = parseLimitedNumber(params, 'saddleHeight', FIELD_LIMITS.saddleHeight)
  if (saddleHeight !== null) {
    const maxSaddleHeight = getMaxSaddleHeight(state)
    if (saddleHeight <= maxSaddleHeight + 0.01) {
      state.saddleOverride = Math.min(saddleHeight, maxSaddleHeight)
    }
  }

  if (params.get('units') === 'imperial') {
    state.units = 'imperial'
  }

  // Invalid combinations fall back to the default rider so the page always loads
  // in a state the input fields can represent.
  if (getRiderError(state.rider) !== null) {
    const defaults = createDefaultState()
    state.rider = { ...defaults.rider }
  }

  return state
}

export function buildShareUrl(state: SetupState, originAndPath: string): string {
  const search = encodeSetupForUrl(state)
  return search ? `${originAndPath}?${search}` : originAndPath
}
