import { describe, expect, it } from 'vitest'
import {
  EDITOR_STATE_STORAGE_KEY,
  LEGACY_COMPARE_STORAGE_KEY,
  LEGACY_SETUPS_STORAGE_KEY,
  LEGACY_SETUPS_V2_STORAGE_KEY,
  MAX_SETUP_NAME_LENGTH,
  SETUPS_STORAGE_KEY,
  cloneSavedSetup,
  getSavedSetupSummary,
  migrateLegacyCompareSlots,
  migrateLegacyCompareSlotsData,
  normalizeSetupName,
  parseEditorMeta,
  parseSavedSetup,
  parseSetups,
  parseSetupsMigration,
  resolveSeedRider,
  savedSetupMatchesState,
  savedSetupToState,
  serializeEditorMeta,
  serializeSetups,
  sortSavedSetups,
  toSavedSetup,
  updateSavedSetupRecord,
  validateSetupName,
  type SavedSetup,
  type SavedSetupRecord,
} from './setups'
import { createDefaultState } from './setup'
import { fixtureRider, fixtureState } from './testFixtures'

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function record(id: string, name: string, setup = toSavedSetup(createDefaultState())): SavedSetupRecord {
  return { id, name, setup }
}

function legacySaved(id: 'road' | 'endurance' | 'gravel') {
  const current = toSavedSetup(fixtureState(id))
  const extras = {
    road: { effectiveTopTube: 555, forkLength: 370 },
    endurance: { effectiveTopTube: 550, forkLength: 370 },
    gravel: { effectiveTopTube: 565, forkLength: 395 },
  }[id]
  const geometry: Record<string, unknown> = { ...current.geometry }
  delete geometry.frameStack
  delete geometry.frameReach
  geometry.effectiveTopTube = extras.effectiveTopTube
  const advanced: Record<string, unknown> = { ...current.advanced, forkLength: extras.forkLength }
  delete advanced.headsetLowerStack
  return {
    geometry,
    advanced,
    rider: fixtureRider(id),
    saddleOverride: current.saddleOverride,
    saddleForeAftOverride: current.saddleForeAftOverride,
  }
}

describe('saved setup snapshots', () => {
  it('clones setup values instead of sharing the live state', () => {
    const state = createDefaultState()
    const saved = toSavedSetup(state)
    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.saddleOverride).toBeNull()
    expect(saved.saddleForeAftOverride).toBeNull()
    expect('rider' in saved).toBe(false)

    state.geometry.seatTubeLength = 620
    state.advanced.tireWidth = 45
    state.saddleOverride = 900
    state.saddleForeAftOverride = 18

    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.advanced.tireWidth).toBe(28)
    expect(saved.saddleOverride).toBeNull()
    expect(saved.saddleForeAftOverride).toBeNull()

    const restored = savedSetupToState(saved, 'imperial')
    expect(restored.units).toBe('imperial')
    expect(restored.geometry).toEqual(saved.geometry)
    expect(restored.saddleForeAftOverride).toBeNull()
    expect('rider' in restored).toBe(false)
    restored.geometry.seatTubeLength = 500
    restored.advanced.tireWidth = 30
    restored.saddleOverride = 750
    expect(saved.geometry.seatTubeLength).toBe(560)
    expect(saved.advanced.tireWidth).toBe(28)
    expect(saved.saddleOverride).toBeNull()
  })

  it('keeps saddle overrides in a saved setup', () => {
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

  it('updates an existing saved setup snapshot in place', () => {
    const records = [record('1', 'Road fit'), record('2', 'Gravel fit')]
    const state = createDefaultState()
    state.geometry.seatTubeLength = 580
    state.advanced.headsetLowerStack = 10

    const updated = updateSavedSetupRecord(records, '2', state)
    expect(updated[1].id).toBe('2')
    expect(updated[1].name).toBe('Gravel fit')
    expect(updated[1].setup.geometry.seatTubeLength).toBe(580)
    expect(updated[1].setup.advanced.headsetLowerStack).toBe(10)
    expect(records[1].setup.geometry.seatTubeLength).toBe(560)
    expect(records[1].setup.advanced.headsetLowerStack).toBe(0)
  })

  it('matches a saved setup to editor state while ignoring units', () => {
    const saved = toSavedSetup(createDefaultState())
    const state = savedSetupToState(saved, 'imperial')
    expect(savedSetupMatchesState(saved, state)).toBe(true)

    state.geometry.stemLength = 110
    expect(savedSetupMatchesState(saved, state)).toBe(false)

    const override = savedSetupToState(saved)
    override.saddleOverride = 830
    expect(savedSetupMatchesState(saved, override)).toBe(false)

    const wheel = savedSetupToState(saved)
    wheel.advanced.wheelStandard = '650b'
    expect(savedSetupMatchesState(saved, wheel)).toBe(false)
  })
})

describe('saved setup validation', () => {
  it('accepts every fixture setup and optional override', () => {
    for (const id of ['road', 'endurance', 'gravel'] as const) {
      const saved = toSavedSetup(fixtureState(id))
      expect(parseSavedSetup(jsonClone(saved))).toEqual(saved)
      expect(parseSavedSetup(jsonClone({ ...saved, saddleOverride: 900 }))?.saddleOverride).toBe(900)
      expect(parseSavedSetup(jsonClone({ ...saved, saddleForeAftOverride: 25 }))?.saddleForeAftOverride).toBe(25)
    }
  })

  it('rejects malformed or out-of-range saved data', () => {
    const saved = toSavedSetup(createDefaultState())
    expect(parseSavedSetup(null)).toBeNull()
    expect(parseSavedSetup('road')).toBeNull()
    expect(parseSavedSetup({})).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: null })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, seatTubeLength: 999 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, frameStack: 300 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, frameReach: 600 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, geometry: { ...saved.geometry, stemAngle: 'six' } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, wheelStandard: '29er' } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, tireWidth: 5 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, headsetLowerStack: -1 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, advanced: { ...saved.advanced, headsetLowerStack: 31 } })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleOverride: 200 })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleOverride: 'auto' })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleForeAftOverride: 200 })).toBeNull()
    expect(parseSavedSetup({ ...saved, saddleForeAftOverride: 'kops' })).toBeNull()

    const legacy = legacySaved('road')
    expect(parseSavedSetup({ ...legacy, geometry: { ...legacy.geometry, effectiveTopTube: 999 } })).toBeNull()
    expect(parseSavedSetup({ ...legacy, advanced: { ...legacy.advanced, forkLength: 100 } })).toBeNull()
  })

  it('migrates old effective top tube and fork length saved setups to stack and reach', () => {
    const expected = toSavedSetup(fixtureState('road'))
    const parsed = parseSavedSetup(legacySaved('road'))
    expect(parsed).not.toBeNull()
    expect(parsed?.geometry.frameStack).toBeCloseTo(expected.geometry.frameStack, 6)
    expect(parsed?.geometry.frameReach).toBeCloseTo(expected.geometry.frameReach, 6)
    expect('effectiveTopTube' in (parsed?.geometry ?? {})).toBe(false)
    expect('forkLength' in (parsed?.advanced ?? {})).toBe(false)
    expect(parsed?.advanced.headsetLowerStack).toBe(0)
  })

  it('ignores legacy rider fields inside saved setups', () => {
    const saved = toSavedSetup(createDefaultState())
    expect(parseSavedSetup({ ...saved, rider: { height: 1750, inseam: 1800 } })).toEqual(saved)
    expect('rider' in (parseSavedSetup({ ...saved, rider: { height: 1750, inseam: 810 } }) ?? {})).toBe(false)
  })

  it('defaults a missing headset lower stack to zero', () => {
    const saved = jsonClone(toSavedSetup(createDefaultState()))
    const raw = saved as unknown as { advanced: Record<string, unknown> }
    delete raw.advanced.headsetLowerStack
    expect(parseSavedSetup(saved)?.advanced.headsetLowerStack).toBe(0)
  })

  it('loads old saved setups without a fore/aft override as KOPS', () => {
    const legacy = jsonClone(toSavedSetup(createDefaultState())) as Partial<SavedSetup>
    delete legacy.saddleForeAftOverride
    const parsed = parseSavedSetup(legacy)
    expect(parsed).not.toBeNull()
    expect(parsed?.saddleForeAftOverride).toBeNull()
  })
})

describe('setup names and ordering', () => {
  it('trims names, enforces length, and rejects case-insensitive duplicates', () => {
    const records = [record('1', 'Road Fit'), record('2', 'Gravel')]
    expect(normalizeSetupName('  Criterium  ')).toBe('Criterium')
    expect(validateSetupName('', records)).toBe('Enter a setup name.')
    expect(validateSetupName('   ', records)).toBe('Enter a setup name.')
    expect(validateSetupName('x'.repeat(MAX_SETUP_NAME_LENGTH + 1), records)).toContain('60')
    expect(validateSetupName('road fit', records)).toBe('A saved setup already uses this name.')
    expect(validateSetupName('ROAD FIT', records)).toBe('A saved setup already uses this name.')
    expect(validateSetupName(' road fit ', records, '1')).toBeNull()
    expect(validateSetupName('Criterium', records)).toBeNull()
  })

  it('sorts saved setups alphabetically ignoring case', () => {
    const records = [
      record('1', 'gravel'),
      record('2', 'Endurance'),
      record('3', 'road'),
    ]
    expect(sortSavedSetups(records).map((entry) => entry.name)).toEqual([
      'Endurance',
      'gravel',
      'road',
    ])
  })
})

describe('saved setup storage', () => {
  it('uses versioned local storage keys', () => {
    expect(SETUPS_STORAGE_KEY).toBe('bike-geometry-studio.setups.v3')
    expect(LEGACY_SETUPS_V2_STORAGE_KEY).toBe('bike-geometry-studio.setups.v2')
    expect(LEGACY_SETUPS_STORAGE_KEY).toBe('bike-geometry-studio.setups.v1')
    expect(LEGACY_COMPARE_STORAGE_KEY).toBe('bike-geometry-studio.compare.v1')
    expect(EDITOR_STATE_STORAGE_KEY).toBe('bike-geometry-studio.editor.v1')
  })

  it('serializes and parses named setups', () => {
    expect(serializeSetups([])).toBeNull()
    const road = record('id-road', 'Road fit', toSavedSetup(fixtureState('road')))
    const gravelState = fixtureState('gravel', 'imperial')
    gravelState.saddleOverride = 860
    gravelState.saddleForeAftOverride = 22
    const gravel = record('id-gravel', 'Gravel fit', toSavedSetup(gravelState))
    const records = [road, gravel]

    const raw = serializeSetups(records)
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string) as {
      v: number
      setups: Array<{ id: string; setup: Record<string, unknown> }>
    }
    expect(parsed.v).toBe(3)
    expect(parsed.setups[0].id).toBe('id-road')
    expect('rider' in parsed.setups[0].setup).toBe(false)
    expect(raw).not.toContain('"rider"')
    expect(parseSetups(raw)).toEqual(records)
  })

  it('reads legacy setups.v1 data with old geometry fields', () => {
    const raw = JSON.stringify({
      v: 1,
      setups: [{ id: 'legacy-1', name: 'Old fit', setup: legacySaved('road') }],
    })
    const parsed = parseSetups(raw, 1)
    expect(parsed).toHaveLength(1)
    expect(parsed[0].id).toBe('legacy-1')
    expect(parsed[0].name).toBe('Old fit')
    expect('rider' in parsed[0].setup).toBe(false)
    expect(parsed[0].setup.geometry.frameStack).toBeCloseTo(
      fixtureState('road').geometry.frameStack,
      6,
    )
    expect(parsed[0].setup.geometry.frameReach).toBeCloseTo(
      fixtureState('road').geometry.frameReach,
      6,
    )
  })

  it('reads legacy v2 setups without rider and extracts valid riders for seeding', () => {
    const road = toSavedSetup(fixtureState('road'))
    const raw = JSON.stringify({
      v: 2,
      setups: [
        {
          id: 'road-id',
          name: 'Road fit',
          setup: { ...road, rider: { height: 1750, inseam: 810 } },
        },
        {
          id: 'bad-rider',
          name: 'Bad rider',
          setup: { ...road, rider: { height: 1750, inseam: 1800 } },
        },
      ],
    })
    const migration = parseSetupsMigration(raw, 2)
    expect(migration.records.map((entry) => entry.name)).toEqual(['Road fit', 'Bad rider'])
    expect('rider' in migration.records[0].setup).toBe(false)
    expect(migration.legacyRiders.get('road-id')).toEqual({ height: 1750, inseam: 810 })
    expect(migration.legacyRiders.has('bad-rider')).toBe(false)
    expect(parseSetups(raw, 2)).toEqual(migration.records)
  })

  it('drops corrupt or duplicate entries while keeping valid setups', () => {
    const road = record('id-road', 'Road fit')
    const raw = JSON.stringify({
      v: 3,
      setups: [
        road,
        { id: 'bad-setup', name: 'Broken', setup: { geometry: { bad: true } } },
        { id: 'dup-name', name: 'road fit', setup: road.setup },
        { id: 'id-road', name: 'Other Road', setup: road.setup },
        { id: '', name: 'No id', setup: road.setup },
        { id: 'blank', name: '   ', setup: road.setup },
      ],
    })
    expect(parseSetups(raw)).toEqual([road])
  })

  it('returns an empty list for missing, corrupt, or wrong-version data', () => {
    expect(parseSetups(null)).toEqual([])
    expect(parseSetups('not json')).toEqual([])
    expect(parseSetups('[]')).toEqual([])
    expect(parseSetups('{"v":1,"setups":[]}')).toEqual([])
    expect(parseSetups('{"v":2,"setups":[]}')).toEqual([])
    expect(parseSetups('{"v":3,"setups":[]}')).toEqual([])
  })

  it('migrates legacy compare A and B slots to named setups', () => {
    const road = toSavedSetup(fixtureState('road'))
    const gravel = toSavedSetup(fixtureState('gravel'))
    const legacy = JSON.stringify({
      v: 1,
      A: legacySaved('road'),
      B: legacySaved('gravel'),
    })
    const migrated = migrateLegacyCompareSlots(legacy)
    expect(migrated.map((entry) => entry.name)).toEqual(['Setup A', 'Setup B'])
    expect(migrated[0].setup.geometry.frameStack).toBeCloseTo(road.geometry.frameStack, 6)
    expect(migrated[0].setup.geometry.frameReach).toBeCloseTo(road.geometry.frameReach, 6)
    expect(migrated[1].setup.geometry.frameStack).toBeCloseTo(gravel.geometry.frameStack, 6)
    expect(migrated[1].setup.geometry.frameReach).toBeCloseTo(gravel.geometry.frameReach, 6)
    expect('rider' in migrated[0].setup).toBe(false)
    expect(new Set(migrated.map((entry) => entry.id)).size).toBe(2)

    const migration = migrateLegacyCompareSlotsData(legacy)
    expect(migration.legacyRiders.get(migration.records[0].id)).toEqual(fixtureRider('road'))
    expect(migration.legacyRiders.get(migration.records[1].id)).toEqual(fixtureRider('gravel'))

    const one = migrateLegacyCompareSlots(
      JSON.stringify({ v: 1, A: null, B: legacySaved('gravel') }),
    )
    expect(one.map((entry) => entry.name)).toEqual(['Setup B'])
    expect(migrateLegacyCompareSlots('not json')).toEqual([])
    expect(migrateLegacyCompareSlots(JSON.stringify({ v: 2, A: road, B: null }))).toEqual([])
  })

  it('handles corrupt legacy slots without losing the valid one', () => {
    const migrated = migrateLegacyCompareSlots(
      JSON.stringify({
        v: 1,
        A: legacySaved('road'),
        B: { ...toSavedSetup(fixtureState('gravel')), geometry: { bad: true } },
      }),
    )
    expect(migrated.map((entry) => entry.name)).toEqual(['Setup A'])
  })
})

describe('global rider seed migration', () => {
  it('seeds from the active setup rider, then first valid setup rider, then baseline', () => {
    const records = [record('1', 'First'), record('2', 'Second')]
    const legacyRiders = new Map([
      ['1', { height: 1700, inseam: 790 }],
      ['2', { height: 1800, inseam: 840 }],
    ])
    expect(resolveSeedRider('2', records, legacyRiders)).toEqual({ height: 1800, inseam: 840 })
    expect(resolveSeedRider('missing', records, legacyRiders)).toEqual({ height: 1700, inseam: 790 })
    expect(resolveSeedRider(null, records, legacyRiders)).toEqual({ height: 1700, inseam: 790 })
    expect(resolveSeedRider(null, records, new Map())).toEqual({ height: 1750, inseam: 810 })
  })

  it('skips setups without a valid legacy rider', () => {
    const records = [record('1', 'First'), record('2', 'Second')]
    const legacyRiders = new Map([['2', { height: 1800, inseam: 840 }]])
    expect(resolveSeedRider('1', records, legacyRiders)).toEqual({ height: 1800, inseam: 840 })
  })
})

describe('editor metadata and summaries', () => {
  it('round-trips active setup identity and the last URL search string', () => {
    expect(parseEditorMeta(null)).toBeNull()
    expect(parseEditorMeta('not json')).toBeNull()
    expect(parseEditorMeta('{"v":2,"activeId":"a","search":"?x=1"}')).toBeNull()
    const meta = { activeId: 'setup-1', search: '?seatTube=580' }
    expect(parseEditorMeta(serializeEditorMeta(meta))).toEqual(meta)
    expect(parseEditorMeta(serializeEditorMeta({ activeId: null, search: '' }))).toEqual({
      activeId: null,
      search: '',
    })
  })

  it('formats saved setup summaries in the active display units with the global rider', () => {
    const road = toSavedSetup(fixtureState('road'))
    const rider = fixtureRider('road')
    expect(getSavedSetupSummary(road, 'metric', rider)).toBe('690 mm saddle · 990 mm wheelbase')
    expect(getSavedSetupSummary(road, 'metric', { height: 1750, inseam: 700 })).not.toBe(
      '690 mm saddle · 990 mm wheelbase',
    )

    road.saddleOverride = 680
    expect(getSavedSetupSummary(road, 'imperial', rider)).toBe(
      '26.77 in saddle · 38.98 in wheelbase',
    )
  })
})
