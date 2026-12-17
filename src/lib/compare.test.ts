import { describe, expect, it } from 'vitest'
import {
  buildCompareSide,
  cloneSavedSetup,
  COMPARE_STORAGE_KEY,
  createEmptySlots,
  getSavedSlotSummary,
  getSavedSlotTitle,
  parseCompareSlots,
  parseSavedSetup,
  savedSetupToState,
  serializeCompareSlots,
  toSavedSetup,
  type CompareSlots,
  type SavedSetup,
} from './compare'
import { createDefaultState, getPreset, presetToState } from './setup'

function savedForPreset(id: 'road' | 'endurance' | 'gravel'): SavedSetup {
  return toSavedSetup(presetToState(getPreset(id)))
}

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

describe('saved setup snapshots', () => {
  it('clones setup values instead of sharing the live state', () => {
    const state = createDefaultState()
    const saved = toSavedSetup(state)
    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.saddleOverride).toBeNull()
    expect(saved.saddleForeAftOverride).toBeNull()

    state.geometry.seatTubeLength = 620
    state.advanced.tireWidth = 45
    state.rider.height = 1900
    state.saddleOverride = 900
    state.saddleForeAftOverride = 18

    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.advanced.tireWidth).toBe(28)
    expect(saved.rider.height).toBe(1750)
    expect(saved.saddleOverride).toBeNull()
    expect(saved.saddleForeAftOverride).toBeNull()

    const restored = savedSetupToState(saved, 'imperial')
    expect(restored.units).toBe('imperial')
    expect(restored.geometry).toEqual(saved.geometry)
    expect(restored.saddleForeAftOverride).toBeNull()
    restored.geometry.seatTubeLength = 500
    restored.advanced.tireWidth = 30
    restored.rider.height = 1600
    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.advanced.tireWidth).toBe(28)
    expect(saved.rider.height).toBe(1750)
  })

  it('keeps the saddle override in a saved setup', () => {
    const state = createDefaultState()
    state.saddleOverride = 845.5
    state.saddleForeAftOverride = -14.5
    const saved = toSavedSetup(state)
    expect(saved.saddleOverride).toBe(845.5)
    expect(saved.saddleForeAftOverride).toBe(-14.5)
    expect(cloneSavedSetup(saved)).toEqual(saved)
    expect(savedSetupToState(saved).saddleOverride).toBe(845.5)
    expect(savedSetupToState(saved).saddleForeAftOverride).toBe(-14.5)
  })
})

describe('saved setup validation', () => {
  it('accepts every accepted preset and optional override', () => {
    for (const id of ['road', 'endurance', 'gravel'] as const) {
      const saved = savedForPreset(id)
      expect(parseSavedSetup(jsonClone(saved))).toEqual(saved)
      expect(parseSavedSetup(jsonClone({ ...saved, saddleOverride: 900 }))?.saddleOverride).toBe(900)
      expect(parseSavedSetup(jsonClone({ ...saved, saddleForeAftOverride: 25 }))?.saddleForeAftOverride).toBe(25)
    }
  })

  it('rejects malformed or out-of-range saved data', () => {
    const saved = savedForPreset('road')
    expect(parseSavedSetup(null)).toBeNull()
    expect(parseSavedSetup('road')).toBeNull()
    expect(parseSavedSetup({})).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: null })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, seatTubeLength: 999 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, stemAngle: 'six' } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, wheelStandard: '29er' } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, tireWidth: 5 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, rider: { height: 1750, inseam: 1800 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleOverride: 200 })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleOverride: 'auto' })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleForeAftOverride: 200 })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleForeAftOverride: 'kops' })).toBeNull()
  })
})

describe('compare slot serialization', () => {
  it('uses the versioned local storage key and clears when both slots are empty', () => {
    expect(COMPARE_STORAGE_KEY).toBe('bike-geometry-studio.compare.v1')
    expect(createEmptySlots()).toEqual({ A: null, B: null })
    expect(serializeCompareSlots(createEmptySlots())).toBeNull()
  })

  it('round-trips both slots through JSON', () => {
    const road = savedForPreset('road')
    const gravelState = presetToState(getPreset('gravel'), 'imperial')
    gravelState.saddleOverride = 860
    gravelState.saddleForeAftOverride = 22
    const gravel = toSavedSetup(gravelState)
    const slots: CompareSlots = { A: road, B: gravel }

    const raw = serializeCompareSlots(slots)
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string) as { v: number; A: SavedSetup; B: SavedSetup }
    expect(parsed.v).toBe(1)
    expect(parseCompareSlots(raw)).toEqual(slots)
  })

  it('loads old saved setups without a fore/aft override as KOPS', () => {
    const legacy = jsonClone(savedForPreset('road')) as Partial<SavedSetup>
    delete legacy.saddleForeAftOverride
    const parsed = parseSavedSetup(legacy)
    expect(parsed).not.toBeNull()
    expect(parsed?.saddleForeAftOverride).toBeNull()
  })

  it('handles a single saved slot and optional override', () => {
    const endurance = savedForPreset('endurance')
    endurance.saddleOverride = 815
    const slots: CompareSlots = { A: null, B: endurance }
    expect(parseCompareSlots(serializeCompareSlots(slots))).toEqual(slots)
  })

  it('returns empty slots for missing, corrupt, or wrong-version data', () => {
    expect(parseCompareSlots(null)).toEqual({ A: null, B: null })
    expect(parseCompareSlots('not json')).toEqual({ A: null, B: null })
    expect(parseCompareSlots('[]')).toEqual({ A: null, B: null })
    expect(parseCompareSlots('{"v":2,"A":null,"B":null}')).toEqual({ A: null, B: null })
  })

  it('keeps a valid slot when the other slot is corrupt', () => {
    const road = savedForPreset('road')
    const raw = JSON.stringify({
      v: 1,
      A: road,
      B: { ...savedForPreset('gravel'), geometry: { bad: true } },
    })
    expect(parseCompareSlots(raw)).toEqual({ A: road, B: null })
  })
})

describe('saved slot labels and summaries', () => {
  it('names slots after a matching preset or Custom setup', () => {
    expect(getSavedSlotTitle(savedForPreset('road'))).toBe('Road race')
    expect(getSavedSlotTitle(savedForPreset('gravel'))).toBe('Gravel')

    const custom = savedForPreset('endurance')
    custom.geometry.stemLength = 110
    expect(getSavedSlotTitle(custom)).toBe('Custom setup')

    const overridden = savedForPreset('road')
    overridden.saddleOverride = 820
    expect(getSavedSlotTitle(overridden)).toBe('Custom setup')

    const foreAftOverridden = savedForPreset('road')
    foreAftOverridden.saddleForeAftOverride = 12
    expect(getSavedSlotTitle(foreAftOverridden)).toBe('Custom setup')
  })

  it('formats slot summaries in the active display units', () => {
    const road = savedForPreset('road')
    expect(getSavedSlotSummary(road, 'metric')).toBe('175 cm rider · 810 mm saddle · 990 mm wheelbase')

    road.saddleOverride = 845.5
    expect(getSavedSlotSummary(road, 'imperial')).toBe(
      '5 ft 8.9 in rider · 33.29 in saddle · 38.98 in wheelbase',
    )
  })
})

describe('compare sides', () => {
  it('builds drawable models and titles for both saved presets', () => {
    const road = buildCompareSide('A', savedForPreset('road'), 'metric')
    const gravel = buildCompareSide('B', savedForPreset('gravel'), 'imperial')

    expect(road.id).toBe('A')
    expect(road.title).toBe('Road race')
    expect(road.presetId).toBe('road')
    expect(road.errors).toEqual([])
    expect(road.geometryError).toBe(false)
    expect(road.model).not.toBeNull()
    expect(road.result.ok).toBe(true)
    expect(road.model?.bike.forkOffset).toBeCloseTo(45.09, 1)
    expect(road.model?.metrics.find((metric) => metric.id === 'barDrop')?.value).toBeCloseTo(28.9, 1)
    expect(road.model?.metrics.find((metric) => metric.id === 'saddleForeAft')?.value).toBeCloseTo(-28.35, 1)

    expect(gravel.id).toBe('B')
    expect(gravel.title).toBe('Gravel')
    expect(gravel.state.units).toBe('imperial')
    expect(gravel.errors).toEqual([])
    expect(gravel.model).not.toBeNull()
    expect(gravel.model?.bike.wheelRadius).toBe(351)
    expect(gravel.summary).toContain('5 ft 10.1 in rider')
  })

  it('reports geometry errors per side without losing the other side', () => {
    const impossible = savedForPreset('road')
    impossible.geometry.effectiveTopTube = 700
    impossible.geometry.wheelbase = 990

    const bad = buildCompareSide('B', impossible, 'metric')
    const good = buildCompareSide('A', savedForPreset('endurance'), 'metric')

    expect(bad.geometryError).toBe(true)
    expect(bad.model).toBeNull()
    expect(bad.errors.join(' ')).toContain('outside the drawable range')
    expect(good.model).not.toBeNull()
    expect(good.errors).toEqual([])
  })

  it('uses the override saddle height in the model and summary', () => {
    const road = savedForPreset('road')
    road.saddleOverride = 840
    road.saddleForeAftOverride = 12
    const side = buildCompareSide('A', road, 'metric')
    expect(side.title).toBe('Custom setup')
    expect(side.model?.metrics.find((metric) => metric.id === 'saddleHeight')?.value).toBeCloseTo(840, 6)
    expect(side.model?.metrics.find((metric) => metric.id === 'saddleForeAft')?.value).toBe(12)
    expect(side.summary).toContain('840 mm saddle')
  })
})
