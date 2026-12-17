import {
  FIELD_LIMITS,
  LEGACY_EFFECTIVE_TOP_TUBE_LIMITS,
  LEGACY_FORK_LENGTH_LIMITS,
  isWheelStandardId,
  solveStackReachFromLegacy,
  type AdvancedAssumptions,
  type FrameGeometry,
} from './geometry'
import { getRiderError, getTargetSaddleHeight, type SetupState } from './setup'
import { clamp, formatFitLength, formatRiderHeight, type UnitSystem } from './units'
import type { RiderInputs } from './fit'

export const SETUPS_STORAGE_KEY = 'bike-geometry-studio.setups.v2'
export const LEGACY_SETUPS_STORAGE_KEY = 'bike-geometry-studio.setups.v1'
export const LEGACY_COMPARE_STORAGE_KEY = 'bike-geometry-studio.compare.v1'
export const EDITOR_STATE_STORAGE_KEY = 'bike-geometry-studio.editor.v1'
export const MAX_SETUP_NAME_LENGTH = 60

export interface SavedSetup {
  geometry: FrameGeometry
  advanced: AdvancedAssumptions
  rider: RiderInputs
  saddleOverride: number | null
  saddleForeAftOverride: number | null
}

export interface SavedSetupRecord {
  id: string
  name: string
  setup: SavedSetup
}

export interface EditorMeta {
  activeId: string | null
  search: string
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

const FRAME_LIMITS: Record<keyof FrameGeometry, NumericLimit> = {
  seatTubeLength: FIELD_LIMITS.seatTubeLength,
  seatTubeAngle: FIELD_LIMITS.seatTubeAngle,
  headTubeLength: FIELD_LIMITS.headTubeLength,
  headTubeAngle: FIELD_LIMITS.headTubeAngle,
  frameStack: FIELD_LIMITS.frameStack,
  frameReach: FIELD_LIMITS.frameReach,
  bbDrop: FIELD_LIMITS.bbDrop,
  chainstayLength: FIELD_LIMITS.chainstayLength,
  wheelbase: FIELD_LIMITS.wheelbase,
  stemAngle: FIELD_LIMITS.stemAngle,
  stemLength: FIELD_LIMITS.stemLength,
  headsetSpacer: FIELD_LIMITS.headsetSpacer,
  crankLength: FIELD_LIMITS.crankLength,
}

type LegacyFrameGeometry = Omit<FrameGeometry, 'frameStack' | 'frameReach'> & {
  effectiveTopTube: number
}

const LEGACY_FRAME_KEYS: readonly (keyof LegacyFrameGeometry)[] = [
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

const LEGACY_FRAME_LIMITS: Record<keyof LegacyFrameGeometry, NumericLimit> = {
  seatTubeLength: FIELD_LIMITS.seatTubeLength,
  seatTubeAngle: FIELD_LIMITS.seatTubeAngle,
  headTubeLength: FIELD_LIMITS.headTubeLength,
  headTubeAngle: FIELD_LIMITS.headTubeAngle,
  effectiveTopTube: LEGACY_EFFECTIVE_TOP_TUBE_LIMITS,
  bbDrop: FIELD_LIMITS.bbDrop,
  chainstayLength: FIELD_LIMITS.chainstayLength,
  wheelbase: FIELD_LIMITS.wheelbase,
  stemAngle: FIELD_LIMITS.stemAngle,
  stemLength: FIELD_LIMITS.stemLength,
  headsetSpacer: FIELD_LIMITS.headsetSpacer,
  crankLength: FIELD_LIMITS.crankLength,
}

const ADVANCED_REQUIRED_KEYS = ['tireWidth', 'hoodForward', 'hoodRise'] as const
const ADVANCED_NUMERIC_KEYS = [
  'tireWidth',
  'headsetLowerStack',
  'hoodForward',
  'hoodRise',
] as const
type AdvancedNumericKey = (typeof ADVANCED_NUMERIC_KEYS)[number]

const ADVANCED_LIMITS: Record<AdvancedNumericKey, NumericLimit> = {
  tireWidth: FIELD_LIMITS.tireWidth,
  headsetLowerStack: FIELD_LIMITS.headsetLowerStack,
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

function parseGeometry(raw: Record<string, unknown>): FrameGeometry | LegacyFrameGeometry | null {
  if ('frameStack' in raw && 'frameReach' in raw) {
    const geometry = {} as FrameGeometry
    for (const key of FRAME_KEYS) {
      const value = raw[key]
      if (!inLimit(value, FRAME_LIMITS[key])) return null
      geometry[key] = value
    }
    return geometry
  }

  if ('effectiveTopTube' in raw) {
    const legacy = {} as LegacyFrameGeometry
    for (const key of LEGACY_FRAME_KEYS) {
      const value = raw[key]
      if (!inLimit(value, LEGACY_FRAME_LIMITS[key])) return null
      legacy[key] = value
    }
    return legacy
  }

  return null
}

export function parseSavedSetup(raw: unknown): SavedSetup | null {
  if (!isRecord(raw)) return null
  const geometryRaw = raw.geometry
  const advancedRaw = raw.advanced
  const riderRaw = raw.rider
  if (!isRecord(geometryRaw) || !isRecord(advancedRaw) || !isRecord(riderRaw)) {
    return null
  }

  const parsedGeometry = parseGeometry(geometryRaw)
  if (!parsedGeometry) return null
  const isLegacyGeometry = 'effectiveTopTube' in parsedGeometry

  const wheelStandardRaw = advancedRaw.wheelStandard
  if (typeof wheelStandardRaw !== 'string' || !isWheelStandardId(wheelStandardRaw)) {
    return null
  }
  const advanced = {
    wheelStandard: wheelStandardRaw,
    headsetLowerStack: 0,
  } as AdvancedAssumptions
  for (const key of ADVANCED_REQUIRED_KEYS) {
    const value = advancedRaw[key]
    if (!inLimit(value, ADVANCED_LIMITS[key])) return null
    advanced[key] = value
  }
  const lowerStackRaw = advancedRaw.headsetLowerStack
  if (lowerStackRaw !== null && lowerStackRaw !== undefined) {
    if (!inLimit(lowerStackRaw, ADVANCED_LIMITS.headsetLowerStack)) return null
    advanced.headsetLowerStack = lowerStackRaw
  }

  let geometry: FrameGeometry
  if (isLegacyGeometry) {
    const legacy = parsedGeometry as LegacyFrameGeometry
    const forkLengthRaw = advancedRaw.forkLength
    if (!inLimit(forkLengthRaw, LEGACY_FORK_LENGTH_LIMITS)) return null
    const stackReach = solveStackReachFromLegacy({
      seatTubeAngle: legacy.seatTubeAngle,
      headTubeLength: legacy.headTubeLength,
      headTubeAngle: legacy.headTubeAngle,
      effectiveTopTube: legacy.effectiveTopTube,
      bbDrop: legacy.bbDrop,
      chainstayLength: legacy.chainstayLength,
      wheelbase: legacy.wheelbase,
      forkLength: forkLengthRaw,
    })
    if (!stackReach) return null
    geometry = {
      seatTubeLength: legacy.seatTubeLength,
      seatTubeAngle: legacy.seatTubeAngle,
      headTubeLength: legacy.headTubeLength,
      headTubeAngle: legacy.headTubeAngle,
      frameStack: clamp(
        stackReach.frameStack,
        FIELD_LIMITS.frameStack.min,
        FIELD_LIMITS.frameStack.max,
      ),
      frameReach: clamp(
        stackReach.frameReach,
        FIELD_LIMITS.frameReach.min,
        FIELD_LIMITS.frameReach.max,
      ),
      bbDrop: legacy.bbDrop,
      chainstayLength: legacy.chainstayLength,
      wheelbase: legacy.wheelbase,
      stemAngle: legacy.stemAngle,
      stemLength: legacy.stemLength,
      headsetSpacer: legacy.headsetSpacer,
      crankLength: legacy.crankLength,
    }
  } else {
    geometry = parsedGeometry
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

function approxEqual(a: number, b: number, tolerance = 0.01): boolean {
  return Math.abs(a - b) <= tolerance
}

export function savedSetupMatchesState(saved: SavedSetup, state: SetupState): boolean {
  if (
    saved.advanced.wheelStandard !== state.advanced.wheelStandard ||
    saved.saddleOverride !== state.saddleOverride ||
    saved.saddleForeAftOverride !== state.saddleForeAftOverride
  ) {
    return false
  }
  for (const key of FRAME_KEYS) {
    if (!approxEqual(saved.geometry[key], state.geometry[key])) return false
  }
  for (const key of ADVANCED_NUMERIC_KEYS) {
    if (!approxEqual(saved.advanced[key], state.advanced[key])) return false
  }
  return (
    approxEqual(saved.rider.height, state.rider.height) &&
    approxEqual(saved.rider.inseam, state.rider.inseam)
  )
}

export function normalizeSetupName(name: string): string {
  return name.trim()
}

export function validateSetupName(
  rawName: string,
  records: readonly SavedSetupRecord[],
  excludeId?: string,
): string | null {
  const name = normalizeSetupName(rawName)
  if (name.length === 0) return 'Enter a setup name.'
  if (name.length > MAX_SETUP_NAME_LENGTH) {
    return `Use ${MAX_SETUP_NAME_LENGTH} characters or fewer.`
  }
  const key = name.toLocaleLowerCase()
  const duplicate = records.some(
    (record) => record.id !== excludeId && record.name.toLocaleLowerCase() === key,
  )
  if (duplicate) return 'A saved setup already uses this name.'
  return null
}

export function sortSavedSetups(
  records: readonly SavedSetupRecord[],
): SavedSetupRecord[] {
  return [...records].sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    return byName !== 0 ? byName : a.id.localeCompare(b.id)
  })
}

export function updateSavedSetupRecord(
  records: readonly SavedSetupRecord[],
  id: string,
  state: SetupState,
): SavedSetupRecord[] {
  return records.map((record) =>
    record.id === id ? { ...record, setup: toSavedSetup(state) } : record,
  )
}

export function createSetupId(existingIds: Iterable<string> = []): string {
  const taken = new Set(existingIds)
  let id = ''
  do {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      id = crypto.randomUUID()
    } else {
      id = `setup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    }
  } while (taken.has(id))
  return id
}

export function serializeSetups(records: readonly SavedSetupRecord[]): string | null {
  if (records.length === 0) return null
  return JSON.stringify({
    v: 2,
    setups: records.map((record) => ({
      id: record.id,
      name: record.name,
      setup: cloneSavedSetup(record.setup),
    })),
  })
}

export function parseSetups(
  raw: string | null,
  version: 1 | 2 = 2,
): SavedSetupRecord[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== version || !Array.isArray(parsed.setups)) return []
    const records: SavedSetupRecord[] = []
    const seenIds = new Set<string>()
    const seenNames = new Set<string>()
    for (const item of parsed.setups) {
      if (!isRecord(item)) continue
      const id = item.id
      const rawName = item.name
      if (typeof id !== 'string' || id.trim() === '' || seenIds.has(id)) continue
      if (typeof rawName !== 'string') continue
      const name = normalizeSetupName(rawName)
      if (name.length === 0 || name.length > MAX_SETUP_NAME_LENGTH) continue
      const nameKey = name.toLocaleLowerCase()
      if (seenNames.has(nameKey)) continue
      const setup = parseSavedSetup(item.setup)
      if (!setup) continue
      seenIds.add(id)
      seenNames.add(nameKey)
      records.push({ id, name, setup })
    }
    return records
  } catch {
    return []
  }
}

export function migrateLegacyCompareSlots(raw: string | null): SavedSetupRecord[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1) return []
    const records: SavedSetupRecord[] = []
    for (const side of ['A', 'B'] as const) {
      const setup = parseSavedSetup(parsed[side])
      if (!setup) continue
      records.push({
        id: createSetupId(records.map((record) => record.id)),
        name: `Setup ${side}`,
        setup,
      })
    }
    return records
  } catch {
    return []
  }
}

export function parseEditorMeta(raw: string | null): EditorMeta | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1) return null
    const activeId =
      typeof parsed.activeId === 'string' && parsed.activeId.length > 0
        ? parsed.activeId
        : null
    const search = typeof parsed.search === 'string' ? parsed.search : ''
    return { activeId, search }
  } catch {
    return null
  }
}

export function serializeEditorMeta(meta: EditorMeta): string {
  return JSON.stringify({
    v: 1,
    activeId: meta.activeId,
    search: meta.search,
  })
}

export function getSavedSetupSummary(saved: SavedSetup, units: UnitSystem): string {
  const targetSaddle = getTargetSaddleHeight(savedSetupToState(saved, units))
  return `${formatRiderHeight(saved.rider.height, units)} rider · ${formatFitLength(targetSaddle, units)} saddle · ${formatFitLength(saved.geometry.wheelbase, units)} wheelbase`
}
