import { describe, expect, it } from 'vitest'
import {
  createDefaultState,
  hasModifiedSetupValues,
  isDefaultSetup,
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

describe('setup state', () => {
  it('starts from the baseline custom setup', () => {
    const state = createDefaultState()
    expect(state.units).toBe('metric')
    expect(state.saddleOverride).toBeNull()
    expect(state.saddleForeAftOverride).toBeNull()
    expect(state.geometry).toEqual({
      seatTubeLength: 560,
      seatTubeAngle: 73.5,
      headTubeLength: 150,
      headTubeAngle: 73,
      frameStack: 554.1,
      frameReach: 390.9,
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
      headsetLowerStack: 0,
      hoodForward: 70,
      hoodRise: 10,
    })
  })

  it('returns independent copies of the baseline setup', () => {
    const first = createDefaultState()
    first.geometry.seatTubeLength = 620
    first.rider.inseam = 850
    first.advanced.tireWidth = 40
    const second = createDefaultState()
    expect(second.geometry.seatTubeLength).toBe(560)
    expect(second.rider.inseam).toBe(810)
    expect(second.advanced.tireWidth).toBe(28)
  })

  it('treats the baseline custom setup as the clean URL setup', () => {
    expect(isDefaultSetup(createDefaultState())).toBe(true)
    expect(isDefaultSetup(stateWith({ units: 'imperial' }))).toBe(false)
    expect(isDefaultSetup(stateWith({ saddleOverride: 810 }))).toBe(false)
    expect(isDefaultSetup(stateWith({ saddleForeAftOverride: 12 }))).toBe(false)

    const custom = createDefaultState()
    custom.geometry.stemLength = 110
    expect(isDefaultSetup(custom)).toBe(false)

    const differentRider = createDefaultState()
    differentRider.rider.height = 1800
    expect(isDefaultSetup(differentRider)).toBe(false)

    const differentWheel = createDefaultState()
    differentWheel.advanced.wheelStandard = '650b'
    expect(isDefaultSetup(differentWheel)).toBe(false)
  })

  it('treats display units as a preference, not a setup value change', () => {
    expect(hasModifiedSetupValues(stateWith({ units: 'imperial' }))).toBe(false)
    expect(hasModifiedSetupValues(stateWith({ saddleOverride: 810 }))).toBe(true)

    const custom = createDefaultState()
    custom.geometry.stemLength = 110
    expect(hasModifiedSetupValues(custom)).toBe(true)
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
    expect(params.get('stack')).toBe('554.1')
    expect(params.get('reach')).toBe('390.9')
    expect(params.get('topTube')).toBeNull()
    expect(params.get('fork')).toBeNull()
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
    expect(params.get('lowerStack')).toBe('0')
    expect(params.get('hoodForward')).toBe('70')
    expect(params.get('hoodRise')).toBe('10')
    expect(params.get('saddleHeight')).toBeNull()
    expect(params.get('saddleForeAft')).toBeNull()
    expect(params.get('units')).toBeNull()
    expect(params.has('saddleHeight')).toBe(false)
    expect(params.has('saddleForeAft')).toBe(false)
    expect(params.has('units')).toBe(false)
  })

  it('keeps the exact baseline setup on a clean URL', () => {
    expect(encodeSetupForUrl(createDefaultState())).toBe('')
    const custom = createDefaultState()
    custom.geometry.seatTubeLength = 570
    expect(encodeSetupForUrl(custom)).toContain('seatTube=570')
    expect(encodeSetupForUrl(createDefaultState())).toBe('')
  })

  it('round-trips custom geometry, assumptions, rider, units, and overrides', () => {
    for (const units of ['metric', 'imperial'] as const) {
      const state = createDefaultState(units)
      state.geometry.seatTubeLength = 540
      state.geometry.seatTubeAngle = 72.5
      state.geometry.headTubeLength = 170
      state.geometry.headTubeAngle = 71.5
      state.geometry.frameStack = 600
      state.geometry.frameReach = 390
      state.geometry.bbDrop = 80
      state.geometry.chainstayLength = 430
      state.geometry.wheelbase = 1030
      state.geometry.stemAngle = 6
      state.geometry.stemLength = 90
      state.geometry.headsetSpacer = 30
      state.geometry.crankLength = 170
      state.advanced = {
        wheelStandard: '650b',
        tireWidth: 40,
        headsetLowerStack: 10,
        hoodForward: 65,
        hoodRise: 15,
      }
      state.rider = { height: 1780, inseam: 830 }
      state.saddleOverride = 680
      state.saddleForeAftOverride = -12.5
      const decoded = decodeSetupFromSearch(`?${encodeSetupToSearch(state)}`)
      expect(decoded).toEqual(state)
    }
  })

  it('keeps a manual BB saddle override below the reachable cap', () => {
    const state = createDefaultState()
    state.saddleOverride = 650
    const decoded = decodeSetupFromSearch(encodeSetupToSearch(state))
    expect(decoded.saddleOverride).toBe(650)
    expect(decoded.saddleForeAftOverride).toBeNull()
    expect(decoded.units).toBe('metric')
  })

  it('round-trips a manual fore/aft override and keeps KOPS as the default', () => {
    const state = createDefaultState()
    state.saddleForeAftOverride = -18
    const decoded = decodeSetupFromSearch(`?${encodeSetupToSearch(state)}`)
    expect(decoded.saddleForeAftOverride).toBe(-18)
    expect(decoded.saddleOverride).toBeNull()
  })

  it('migrates legacy topTube and fork query params to stack and reach', () => {
    const legacy =
      '?seatTube=560&seatAngle=73.5&headTube=150&headAngle=73&topTube=555&bbDrop=70&chainstay=410&wheelbase=990&stemAngle=-6&stemLength=100&spacer=20&crank=172.5&height=1750&inseam=810&wheel=700c&tire=28&fork=370&hoodForward=70&hoodRise=10'
    const decoded = decodeSetupFromSearch(legacy)
    expect(decoded.geometry.frameStack).toBeCloseTo(554.096, 2)
    expect(decoded.geometry.frameReach).toBeCloseTo(390.869, 2)
    expect(decoded.advanced).toEqual({
      wheelStandard: '700c',
      tireWidth: 28,
      headsetLowerStack: 0,
      hoodForward: 70,
      hoodRise: 10,
    })
  })

  it('prefers explicit stack and reach params over legacy params', () => {
    const decoded = decodeSetupFromSearch('?stack=600&reach=400&topTube=555&fork=370')
    expect(decoded.geometry.frameStack).toBe(600)
    expect(decoded.geometry.frameReach).toBe(400)
  })

  it('ignores invalid URL values and falls back to safe defaults', () => {
    const decoded = decodeSetupFromSearch(
      '?seatTube=9999&seatAngle=abc&headTube=&headAngle=95&stack=9999&reach=abc&wheelbase=1100&wheel=foo&tire=0&lowerStack=-4&fork=999&hoodForward=-4&units=stone&saddleHeight=50&saddleForeAft=999&height=2500',
    )
    expect(decoded.geometry.seatTubeLength).toBe(560)
    expect(decoded.geometry.seatTubeAngle).toBe(73.5)
    expect(decoded.geometry.headTubeLength).toBe(150)
    expect(decoded.geometry.headTubeAngle).toBe(73)
    expect(decoded.geometry.frameStack).toBe(554.1)
    expect(decoded.geometry.frameReach).toBe(390.9)
    expect(decoded.geometry.wheelbase).toBe(1100)
    expect(decoded.advanced.wheelStandard).toBe('700c')
    expect(decoded.advanced.tireWidth).toBe(28)
    expect(decoded.advanced.headsetLowerStack).toBe(0)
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

  it('checks the saddle cap after an invalid rider field falls back', () => {
    const decoded = decodeSetupFromSearch(
      '?height=2500&inseam=810&saddleHeight=1000',
    )
    expect(decoded.rider).toEqual({ height: 1750, inseam: 810 })
    expect(decoded.saddleOverride).toBeNull()
  })

  it('keeps valid rider fields when the other rider field is out of range', () => {
    const decoded = decodeSetupFromSearch('?seatTube=580&height=1600&inseam=1660&units=imperial')
    expect(decoded.geometry.seatTubeLength).toBe(580)
    expect(decoded.rider).toEqual({ height: 1600, inseam: 810 })
    expect(decoded.units).toBe('imperial')
  })

  it('decodes partial queries on top of the baseline setup', () => {
    const decoded = decodeSetupFromSearch('?seatTube=580&units=imperial')
    expect(decoded.geometry.seatTubeLength).toBe(580)
    expect(decoded.geometry.headTubeLength).toBe(150)
    expect(decoded.units).toBe('imperial')
    expect(decoded.saddleOverride).toBeNull()
    expect(decoded.saddleForeAftOverride).toBeNull()
  })

  it('builds share URLs with and without a query', () => {
    const base = 'https://example.test/bike/'
    expect(buildShareUrl(createDefaultState(), base)).toBe(base)
    const custom = stateWith({ units: 'imperial' })
    expect(buildShareUrl(custom, base)).toBe(`${base}?${encodeSetupToSearch(custom)}`)
  })
})
