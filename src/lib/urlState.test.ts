import { describe, expect, it } from 'vitest'
import {
  applyPreset,
  createDefaultState,
  getActivePresetId,
  getPreset,
  isDefaultSetup,
  PRESETS,
  presetToState,
  type SetupState,
} from './setup'
import {
  buildShareUrl,
  decodeSetupFromSearch,
  encodeSetupForUrl,
  encodeSetupToSearch,
} from './urlState'

function stateWith(overrides: Partial<SetupState>): SetupState {
  return { ...createDefaultState(), ...overrides }
}

describe('setup state and presets', () => {
  it('starts from the accepted road race preset', () => {
    const state = createDefaultState()
    expect(getActivePresetId(state)).toBe('road')
    expect(state.units).toBe('metric')
    expect(state.saddleOverride).toBeNull()
    expect(state.saddleForeAftOverride).toBeNull()
    expect(state.geometry).toEqual({
      seatTubeLength: 560,
      seatTubeAngle: 73.5,
      headTubeLength: 150,
      headTubeAngle: 73,
      effectiveTopTube: 555,
      bbDrop: 70,
      chainstayLength: 410,
      wheelbase: 990,
      stemAngle: -6,
      stemLength: 100,
      headsetSpacer: 20,
      crankLength: 172.5,
    })
    expect(state.rider).toEqual({ height: 1750, inseam: 810 })
    expect(state.advanced).toEqual({
      wheelStandard: '700c',
      tireWidth: 28,
      forkLength: 370,
      hoodForward: 70,
      hoodRise: 10,
    })
  })

  it('contains the three accepted presets with their own riders and assumptions', () => {
    expect(PRESETS.map((preset) => preset.id)).toEqual(['road', 'endurance', 'gravel'])
    expect(PRESETS.map((preset) => preset.name)).toEqual(['Road race', 'Endurance', 'Gravel'])
    expect(getPreset('endurance').rider).toEqual({ height: 1720, inseam: 800 })
    expect(getPreset('gravel').rider).toEqual({ height: 1780, inseam: 830 })
    expect(getPreset('gravel').advanced.tireWidth).toBe(40)
    expect(getPreset('gravel').advanced.forkLength).toBe(395)
    expect(getPreset('gravel').geometry.stemLength).toBe(90)
  })

  it('detects edits and applies presets without leaking old values', () => {
    const state = createDefaultState()
    state.geometry.seatTubeLength = 580
    state.saddleOverride = 850
    expect(getActivePresetId(state)).toBeNull()

    state.units = 'imperial'
    const gravel = applyPreset(state, getPreset('gravel'))
    expect(getActivePresetId(gravel)).toBe('gravel')
    expect(gravel.units).toBe('imperial')
    expect(gravel.saddleOverride).toBeNull()
    expect(gravel.saddleForeAftOverride).toBeNull()
    expect(gravel.geometry).toEqual(getPreset('gravel').geometry)

    // Mutating the returned state must not touch the preset table.
    gravel.geometry.seatTubeLength = 600
    expect(getPreset('gravel').geometry.seatTubeLength).toBe(550)
    expect(presetToState(getPreset('road')).saddleOverride).toBeNull()
    expect(presetToState(getPreset('road')).saddleForeAftOverride).toBeNull()
  })

  it('treats the default as road race + metric + auto saddle', () => {
    expect(isDefaultSetup(createDefaultState())).toBe(true)
    expect(isDefaultSetup(stateWith({ units: 'imperial' }))).toBe(false)
    expect(isDefaultSetup(stateWith({ saddleOverride: 810 }))).toBe(false)
    expect(isDefaultSetup(stateWith({ saddleForeAftOverride: 12 }))).toBe(false)
    const custom = createDefaultState()
    custom.geometry.stemLength = 110
    expect(isDefaultSetup(custom)).toBe(false)
  })
})

describe('URL state', () => {
  it('encodes every input and assumption, plus optional override and units', () => {
    const state = createDefaultState()
    const params = new URLSearchParams(encodeSetupToSearch(state))
    expect(params.get('seatTube')).toBe('560')
    expect(params.get('seatAngle')).toBe('73.5')
    expect(params.get('headTube')).toBe('150')
    expect(params.get('headAngle')).toBe('73')
    expect(params.get('topTube')).toBe('555')
    expect(params.get('bbDrop')).toBe('70')
    expect(params.get('chainstay')).toBe('410')
    expect(params.get('wheelbase')).toBe('990')
    expect(params.get('stemAngle')).toBe('-6')
    expect(params.get('stemLength')).toBe('100')
    expect(params.get('spacer')).toBe('20')
    expect(params.get('crank')).toBe('172.5')
    expect(params.get('height')).toBe('1750')
    expect(params.get('inseam')).toBe('810')
    expect(params.get('wheel')).toBe('700c')
    expect(params.get('tire')).toBe('28')
    expect(params.get('fork')).toBe('370')
    expect(params.get('hoodForward')).toBe('70')
    expect(params.get('hoodRise')).toBe('10')
    expect(params.get('saddleHeight')).toBeNull()
    expect(params.get('saddleForeAft')).toBeNull()
    expect(params.get('units')).toBeNull()
    expect(params.has('saddleHeight')).toBe(false)
    expect(params.has('saddleForeAft')).toBe(false)
    expect(params.has('units')).toBe(false)
  })

  it('keeps the exact default setup on a clean URL', () => {
    expect(encodeSetupForUrl(createDefaultState())).toBe('')
    const custom = createDefaultState()
    custom.geometry.seatTubeLength = 570
    expect(encodeSetupForUrl(custom)).toContain('seatTube=570')
    expect(encodeSetupForUrl(createDefaultState())).toBe('')
  })

  it('round-trips every preset, units, and a saddle override', () => {
    for (const preset of PRESETS) {
      for (const units of ['metric', 'imperial'] as const) {
        const state = presetToState(preset, units)
        state.saddleOverride = 845.5
        state.saddleForeAftOverride = -12.5
        const decoded = decodeSetupFromSearch(`?${encodeSetupToSearch(state)}`)
        expect(decoded).toEqual(state)
        expect(getActivePresetId(decoded)).toBeNull()
      }
    }
  })

  it('does not treat a manual override equal to inseam as a preset match', () => {
    const state = createDefaultState()
    state.saddleOverride = 810
    const decoded = decodeSetupFromSearch(encodeSetupToSearch(state))
    expect(decoded.saddleOverride).toBe(810)
    expect(decoded.saddleForeAftOverride).toBeNull()
    expect(getActivePresetId(decoded)).toBeNull()
    expect(decoded.units).toBe('metric')
  })

  it('round-trips a manual fore/aft override and keeps KOPS as the default', () => {
    const state = createDefaultState()
    state.saddleForeAftOverride = -18
    const decoded = decodeSetupFromSearch(`?${encodeSetupToSearch(state)}`)
    expect(decoded.saddleForeAftOverride).toBe(-18)
    expect(getActivePresetId(decoded)).toBeNull()
  })

  it('ignores invalid URL values and falls back to safe defaults', () => {
    const decoded = decodeSetupFromSearch(
      '?seatTube=9999&seatAngle=abc&headTube=&headAngle=95&topTube=520&wheelbase=1100&wheel=foo&tire=0&fork=999&hoodForward=-4&units=stone&saddleHeight=50&saddleForeAft=999&height=2500',
    )
    expect(decoded.geometry.seatTubeLength).toBe(560)
    expect(decoded.geometry.seatTubeAngle).toBe(73.5)
    expect(decoded.geometry.headTubeLength).toBe(150)
    expect(decoded.geometry.headTubeAngle).toBe(73)
    expect(decoded.geometry.effectiveTopTube).toBe(520)
    expect(decoded.geometry.wheelbase).toBe(1100)
    expect(decoded.advanced.wheelStandard).toBe('700c')
    expect(decoded.advanced.tireWidth).toBe(28)
    expect(decoded.advanced.forkLength).toBe(370)
    expect(decoded.advanced.hoodForward).toBe(70)
    expect(decoded.units).toBe('metric')
    expect(decoded.saddleOverride).toBeNull()
    expect(decoded.saddleForeAftOverride).toBeNull()
    expect(decoded.rider.height).toBe(1750)
  })

  it('ignores a saddle override above the leg-straight limit', () => {
    const decoded = decodeSetupFromSearch('?saddleHeight=1000')
    expect(decoded.saddleOverride).toBeNull()
  })

  it('keeps valid rider fields when the other rider field is out of range', () => {
    const decoded = decodeSetupFromSearch('?seatTube=580&height=1600&inseam=1660&units=imperial')
    expect(decoded.geometry.seatTubeLength).toBe(580)
    expect(decoded.rider).toEqual({ height: 1600, inseam: 810 })
    expect(decoded.units).toBe('imperial')
  })

  it('decodes partial queries on top of the road race defaults', () => {
    const decoded = decodeSetupFromSearch('?seatTube=580&units=imperial')
    expect(decoded.geometry.seatTubeLength).toBe(580)
    expect(decoded.geometry.headTubeLength).toBe(150)
    expect(decoded.units).toBe('imperial')
    expect(decoded.saddleOverride).toBeNull()
    expect(decoded.saddleForeAftOverride).toBeNull()
    expect(getActivePresetId(decoded)).toBeNull()
  })

  it('builds share URLs with and without a query', () => {
    const base = 'https://example.test/bike/'
    expect(buildShareUrl(createDefaultState(), base)).toBe(base)
    const custom = stateWith({ units: 'imperial' })
    expect(buildShareUrl(custom, base)).toBe(`${base}?${encodeSetupToSearch(custom)}`)
  })
})
