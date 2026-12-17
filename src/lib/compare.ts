import {
  FIELD_LIMITS,
  isWheelStandardId,
  solveGeometry,
  type AdvancedAssumptions,
  type FrameGeometry,
  type GeometryResult,
} from './geometry'
import { buildRiderModel, type RiderInputs, type RiderModel } from './fit'
import {
  getActivePreset,
  getRiderError,
  getTargetSaddleHeight,
  toGeometryParams,
  type PresetId,
  type SetupState,
} from './setup'
import { formatFitLength, formatRiderHeight, type UnitSystem } from './units'

export const COMPARE_STORAGE_KEY = 'bike-geometry-studio.compare.v1'

export type CompareSlotId = 'A' | 'B'
export const COMPARE_SLOT_IDS: readonly CompareSlotId[] = ['A', 'B'] as const

export interface SavedSetup {
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  rider: RiderInputs
  saddleOverride: number | null
  saddleForeAftOverride: number | null
}

export type CompareSlots = Record<CompareSlotId, SavedSetup | null>

export interface CompareSide {
  id: CompareSlotId
  saved: SavedSetup
  state: SetupState
  title: string
  summary: string
  presetId: PresetId | null
  result: GeometryResult
  geometryError: boolean
  model: RiderModel | null
  errors: string[]
}

interface NumericLimit {
  min: number
  max: number
}

const FRAME_KEYS: readonly (keyof FrameGeometry)[] = [
  'seatTubeLength',
  'seatTubeAngle',
  'headTubeLength',
  'headTubeAngle',
  'effectiveTopTube',
  'bbDrop',
  'chainstayLength',
  'wheelbase',
  'stemAngle',
  'stemLength',
  'headsetSpacer',
  'crankLength',
]

const FRAME_LIMITS: Record<keyof FrameGeometry, NumericLimit> = {
  seatTubeLength: FIELD_LIMITS.seatTubeLength,
  seatTubeAngle: FIELD_LIMITS.seatTubeAngle,
  headTubeLength: FIELD_LIMITS.headTubeLength,
  headTubeAngle: FIELD_LIMITS.headTubeAngle,
  effectiveTopTube: FIELD_LIMITS.effectiveTopTube,
  bbDrop: FIELD_LIMITS.bbDrop,
  chainstayLength: FIELD_LIMITS.chainstayLength,
  wheelbase: FIELD_LIMITS.wheelbase,
  stemAngle: FIELD_LIMITS.stemAngle,
  stemLength: FIELD_LIMITS.stemLength,
  headsetSpacer: FIELD_LIMITS.headsetSpacer,
  crankLength: FIELD_LIMITS.crankLength,
}

const ADVANCED_NUMERIC_KEYS = ['tireWidth', 'forkLength', 'hoodForward', 'hoodRise'] as const
type AdvancedNumericKey = (typeof ADVANCED_NUMERIC_KEYS)[number]

const ADVANCED_LIMITS: Record<AdvancedNumericKey, NumericLimit> = {
  tireWidth: FIELD_LIMITS.tireWidth,
  forkLength: FIELD_LIMITS.forkLength,
  hoodForward: FIELD_LIMITS.hoodForward,
  hoodRise: FIELD_LIMITS.hoodRise,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function inLimit(value: unknown, limit: NumericLimit): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= limit.min - 1e-9 &&
    value <= limit.max + 1e-9
  )
}

export function createEmptySlots(): CompareSlots {
  return { A: null, B: null }
}

export function cloneSavedSetup(saved: SavedSetup): SavedSetup {
  return {
    geometry: { ...saved.geometry },
    advanced: { ...saved.advanced },
    rider: { ...saved.rider },
    saddleOverride: saved.saddleOverride,
    saddleForeAftOverride: saved.saddleForeAftOverride,
  }
}

export function toSavedSetup(state: SetupState): SavedSetup {
  return {
    geometry: { ...state.geometry },
    advanced: { ...state.advanced },
    rider: { ...state.rider },
    saddleOverride: state.saddleOverride,
    saddleForeAftOverride: state.saddleForeAftOverride,
  }
}

export function savedSetupToState(saved: SavedSetup, units: UnitSystem = 'metric'): SetupState {
  return {
    geometry: { ...saved.geometry },
    advanced: { ...saved.advanced },
    rider: { ...saved.rider },
    saddleOverride: saved.saddleOverride,
    saddleForeAftOverride: saved.saddleForeAftOverride ?? null,
    units,
  }
}

export function parseSavedSetup(raw: unknown): SavedSetup | null {
  if (!isRecord(raw)) return null
  const geometryRaw = raw.geometry
  const advancedRaw = raw.advanced
  const riderRaw = raw.rider
  if (!isRecord(geometryRaw) || !isRecord(advancedRaw) || !isRecord(riderRaw)) {
    return null
  }

  const geometry = {} as FrameGeometry
  for (const key of FRAME_KEYS) {
    const value = geometryRaw[key]
    if (!inLimit(value, FRAME_LIMITS[key])) return null
    geometry[key] = value
  }

  const wheelStandardRaw = advancedRaw.wheelStandard
  if (typeof wheelStandardRaw !== 'string' || !isWheelStandardId(wheelStandardRaw)) {
    return null
  }
  const advanced = { wheelStandard: wheelStandardRaw } as AdvancedAssumptions
  for (const key of ADVANCED_NUMERIC_KEYS) {
    const value = advancedRaw[key]
    if (!inLimit(value, ADVANCED_LIMITS[key])) return null
    advanced[key] = value
  }

  const height = riderRaw.height
  const inseam = riderRaw.inseam
  if (!inLimit(height, FIELD_LIMITS.riderHeight) || !inLimit(inseam, FIELD_LIMITS.riderInseam)) {
    return null
  }
  const rider: RiderInputs = { height, inseam }
  if (getRiderError(rider) !== null) return null

  const saddleRaw = raw.saddleOverride
  let saddleOverride: number | null = null
  if (saddleRaw !== null && saddleRaw !== undefined) {
    if (!inLimit(saddleRaw, FIELD_LIMITS.saddleHeight)) return null
    saddleOverride = saddleRaw
  }

  const saddleForeAftRaw = raw.saddleForeAftOverride
  let saddleForeAftOverride: number | null = null
  if (saddleForeAftRaw !== null && saddleForeAftRaw !== undefined) {
    if (!inLimit(saddleForeAftRaw, FIELD_LIMITS.saddleForeAft)) return null
    saddleForeAftOverride = saddleForeAftRaw
  }

  return { geometry, advanced, rider, saddleOverride, saddleForeAftOverride }
}

export function serializeCompareSlots(slots: CompareSlots): string | null {
  if (slots.A === null && slots.B === null) return null
  return JSON.stringify({
    v: 1,
    A: slots.A ? cloneSavedSetup(slots.A) : null,
    B: slots.B ? cloneSavedSetup(slots.B) : null,
  })
}

export function parseCompareSlots(raw: string | null): CompareSlots {
  if (!raw) return createEmptySlots()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1) return createEmptySlots()
    return {
      A: parseSavedSetup(parsed.A),
      B: parseSavedSetup(parsed.B),
    }
  } catch {
    return createEmptySlots()
  }
}

export function getSavedSlotTitle(saved: SavedSetup): string {
  const preset = getActivePreset(savedSetupToState(saved, 'metric'))
  return preset?.name ?? 'Custom setup'
}

export function getSavedSlotSummary(saved: SavedSetup, units: UnitSystem): string {
  const targetSaddle = getTargetSaddleHeight(savedSetupToState(saved, units))
  return `${formatRiderHeight(saved.rider.height, units)} rider · ${formatFitLength(targetSaddle, units)} saddle · ${formatFitLength(saved.geometry.wheelbase, units)} wheelbase`
}

export function buildCompareSide(
  id: CompareSlotId,
  saved: SavedSetup,
  units: UnitSystem,
): CompareSide {
  const state = savedSetupToState(saved, units)
  const preset = getActivePreset(state)
  const riderError = getRiderError(state.rider)
  const result = solveGeometry(toGeometryParams(state))
  const errors = [
    ...(result.ok ? [] : result.errors),
    ...(riderError ? [riderError] : []),
  ]
  const model = result.ok && riderError === null ? buildRiderModel(result.geometry, state.rider) : null

  return {
    id,
    saved,
    state,
    title: preset?.name ?? 'Custom setup',
    summary: getSavedSlotSummary(saved, units),
    presetId: preset?.id ?? null,
    result,
    geometryError: !result.ok,
    model,
    errors,
  }
}
