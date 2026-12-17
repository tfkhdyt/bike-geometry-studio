import { describe, expect, it } from 'vitest'
import {
  DEG,
  DRAWING_VIEW,
  FIELD_LIMITS,
  PEDAL_STACK,
  RAD,
  WHEEL_STANDARDS,
  getWheelStandard,
  isWheelStandardId,
  solveGeometry,
  type GeometryParams,
} from './geometry'
import { buildRiderModel } from './fit'
import { PRESETS, getPreset, presetToState, toGeometryParams } from './setup'

function paramsForPreset(id: 'road' | 'endurance' | 'gravel'): GeometryParams {
  return toGeometryParams(presetToState(getPreset(id)))
}

function solvedParams(overrides: Partial<GeometryParams> = {}): GeometryParams {
  return { ...paramsForPreset('road'), ...overrides }
}

describe('wheel standards and limits', () => {
  it('knows the accepted wheel standards', () => {
    expect(WHEEL_STANDARDS.map((wheel) => wheel.id)).toEqual(['700c', '650b', '26'])
    expect(getWheelStandard('700c').beadSeatDiameter).toBe(622)
    expect(getWheelStandard('650b').beadSeatDiameter).toBe(584)
    expect(getWheelStandard('26').beadSeatDiameter).toBe(559)
    expect(isWheelStandardId('650b')).toBe(true)
    expect(isWheelStandardId('27.5')).toBe(false)
  })

  it('keeps the accepted slider limits', () => {
    expect(FIELD_LIMITS.seatTubeLength).toEqual({ min: 350, max: 700, step: 5 })
    expect(FIELD_LIMITS.crankLength).toEqual({ min: 150, max: 200, step: 2.5 })
    expect(FIELD_LIMITS.riderHeight).toEqual({ min: 1400, max: 2200, step: 10 })
    expect(FIELD_LIMITS.riderInseam).toEqual({ min: 600, max: 1100, step: 10 })
    expect(FIELD_LIMITS.saddleHeight).toEqual({ min: 500, max: 1000, step: 5 })
    expect(FIELD_LIMITS.saddleForeAft).toEqual({ min: -80, max: 80, step: 1 })
  })
})

describe('solveGeometry for the accepted presets', () => {
  it('solves the road race preset with a 700 x 28 wheel', () => {
    const result = solveGeometry(paramsForPreset('road'))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const g = result.geometry
    expect(g.wheelRadius).toBe(339)
    expect(g.groundY).toBe(70 - 339)
    expect(g.forkOffset).toBeCloseTo(45.09, 1)
    expect(g.stack).toBeCloseTo(554.1, 1)
    expect(g.reach).toBeCloseTo(390.87, 1)
    expect(g.seatTubeToSaddle).toBeCloseTo(647.85, 1)
    expect(g.seatpostExposed).toBeCloseTo(87.85, 1)
    expect(g.warnings).toEqual([])
  })

  it('solves the endurance and gravel presets', () => {
    const results = PRESETS.map((preset) => solveGeometry(toGeometryParams(presetToState(preset))))
    for (const result of results) {
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.geometry.forkOffset).toBeGreaterThanOrEqual(40)
        expect(result.geometry.forkOffset).toBeLessThanOrEqual(60)
        expect(result.geometry.warnings).toEqual([])
      }
    }

    const endurance = results[1]
    const gravel = results[2]
    if (endurance.ok) {
      expect(endurance.geometry.forkOffset).toBeCloseTo(52.0, 1)
      expect(endurance.geometry.stack).toBeCloseTo(574.37, 1)
    }
    if (gravel.ok) {
      expect(gravel.geometry.forkOffset).toBeCloseTo(43.79, 1)
      expect(gravel.geometry.wheelRadius).toBe(351)
      expect(gravel.geometry.stack).toBeCloseTo(601.91, 1)
    }
  })

  it('rebuilds every frame constraint from the solved coordinates', () => {
    for (const preset of PRESETS) {
      const params = toGeometryParams(presetToState(preset))
      const result = solveGeometry(params)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      const g = result.geometry
      const theta = params.headTubeAngle * DEG
      const phi = params.seatTubeAngle * DEG

      // Effective top tube = reach + stack / tan(STA).
      expect(g.reach + g.stack / Math.tan(phi)).toBeCloseTo(params.effectiveTopTube, 6)

      // Wheelbase, chainstay, and BB drop close in the rear triangle.
      expect(g.frontAxle.x - g.rearAxle.x).toBeCloseTo(params.wheelbase, 6)
      expect(Math.hypot(g.rearAxle.x, g.rearAxle.y)).toBeCloseTo(params.chainstayLength, 6)
      expect(g.rearAxle.y).toBeCloseTo(params.bbDrop, 6)

      // Head tube angle and length.
      const headVector = {
        x: g.headTubeTop.x - g.headTubeBottom.x,
        y: g.headTubeTop.y - g.headTubeBottom.y,
      }
      expect(Math.hypot(headVector.x, headVector.y)).toBeCloseTo(params.headTubeLength, 6)
      expect(g.headTubeBottom.x - g.headTubeTop.x).toBeGreaterThan(0)
      // The down-forward steering axis drops below horizontal by the head tube angle.
      expect(
        -Math.atan2(g.headTubeBottom.y - g.headTubeTop.y, g.headTubeBottom.x - g.headTubeTop.x) * RAD,
      ).toBeCloseTo(params.headTubeAngle, 6)

      // Fork: axle-to-crown along the steering axis, plus perpendicular offset.
      const forkAxisLength = Math.hypot(
        g.forkAxisEnd.x - g.headTubeBottom.x,
        g.forkAxisEnd.y - g.headTubeBottom.y,
      )
      expect(forkAxisLength).toBeCloseTo(params.forkLength, 6)
      expect(Math.hypot(g.frontAxle.x - g.forkAxisEnd.x, g.frontAxle.y - g.forkAxisEnd.y)).toBeCloseTo(
        g.forkOffset,
        6,
      )
      expect(g.forkOffsetDirection.x).toBeCloseTo(Math.sin(theta), 9)
      expect(g.forkOffsetDirection.y).toBeCloseTo(Math.cos(theta), 9)

      // Seat tube and saddle-top to heel-on-pedal distance. At 6 o'clock the
      // heel rests on the pedal platform, which sits PEDAL_STACK above the spindle.
      expect(g.seatTubeTop.x).toBeCloseTo(-params.seatTubeLength * Math.cos(phi), 6)
      expect(g.seatTubeTop.y).toBeCloseTo(params.seatTubeLength * Math.sin(phi), 6)
      const heelOnPedalReference = {
        x: 0,
        y: -params.crankLength + PEDAL_STACK,
      }
      expect(g.saddleTop.x).toBeCloseTo(
        -g.seatTubeToSaddle * Math.cos(phi) + params.saddleForeAft,
        6,
      )
      expect(g.saddleTop.y).toBeCloseTo(g.seatTubeToSaddle * Math.sin(phi), 6)
      const saddleToHeel = Math.hypot(
        g.saddleTop.x - heelOnPedalReference.x,
        g.saddleTop.y - heelOnPedalReference.y,
      )
      expect(saddleToHeel).toBeCloseTo(params.saddleHeight, 6)

      // Stem and hood position.
      expect(Math.hypot(g.barClamp.x - g.stemClamp.x, g.barClamp.y - g.stemClamp.y)).toBeCloseTo(
        params.stemLength,
        6,
      )
      expect(g.stemEffectiveAngle).toBeCloseTo(90 - params.headTubeAngle + params.stemAngle, 9)
      expect(g.hood.x - g.barClamp.x).toBeCloseTo(params.hoodForward, 6)
      expect(g.hood.y - g.barClamp.y).toBeCloseTo(params.hoodRise, 6)
    }
  })

  it('keeps the saddle-to-heel-on-pedal distance equal to a saddle override', () => {
    const result = solveGeometry(solvedParams({ saddleHeight: 860 }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const g = result.geometry
    expect(Math.hypot(g.saddleTop.x, g.saddleTop.y + 172.5 - PEDAL_STACK)).toBeCloseTo(860, 6)
    expect(g.seatpostExposed).toBeGreaterThan(87)
  })

  it('shifts the saddle fore and aft while keeping the saddle-height constraint', () => {
    const forward = solveGeometry(solvedParams({ saddleForeAft: 20 }))
    const neutral = solveGeometry(solvedParams({ saddleForeAft: 0 }))
    const rearward = solveGeometry(solvedParams({ saddleForeAft: -20 }))
    expect(forward.ok && neutral.ok && rearward.ok).toBe(true)
    if (!forward.ok || !neutral.ok || !rearward.ok) return

    const phi = paramsForPreset('road').seatTubeAngle * DEG
    expect(forward.geometry.saddleTop.x).toBeGreaterThan(neutral.geometry.saddleTop.x)
    expect(neutral.geometry.saddleTop.x).toBeGreaterThan(rearward.geometry.saddleTop.x)
    for (const [result, foreAft] of [
      [forward, 20],
      [neutral, 0],
      [rearward, -20],
    ] as const) {
      expect(result.geometry.saddleTop.x).toBeCloseTo(
        -result.geometry.seatTubeToSaddle * Math.cos(phi) + foreAft,
        6,
      )
      expect(
        Math.hypot(result.geometry.saddleTop.x, result.geometry.saddleTop.y + 172.5 - PEDAL_STACK),
      ).toBeCloseTo(810, 6)
    }
  })

  it('does not depend on tire width for stack or reach', () => {
    const road = solveGeometry(paramsForPreset('road'))
    const fat = solveGeometry(solvedParams({ tireWidth: 45 }))
    expect(road.ok && fat.ok).toBe(true)
    if (!road.ok || !fat.ok) return
    expect(fat.geometry.stack).toBeCloseTo(road.geometry.stack, 6)
    expect(fat.geometry.reach).toBeCloseTo(road.geometry.reach, 6)
    expect(fat.geometry.wheelRadius - road.geometry.wheelRadius).toBeCloseTo(17, 6)
    expect(fat.geometry.groundY - road.geometry.groundY).toBeCloseTo(-17, 6)
  })
})

describe('fixed drawing frame', () => {
  it('defines one constant viewBox for every illustration', () => {
    expect(DRAWING_VIEW).toEqual({
      minX: -940,
      maxX: 1300,
      minY: -455,
      maxY: 1945,
      width: 2240,
      height: 2400,
      viewBox: '-940 -1945 2240 2400',
    })
  })

  it('contains every preset bike, rider, and callout area', () => {
    for (const preset of PRESETS) {
      const state = presetToState(preset)
      const result = solveGeometry(toGeometryParams(state))
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      const g = result.geometry
      const model = buildRiderModel(g, state.rider)
      const headTop = model.upper.headCenter.y + model.upper.headRadius * 1.16 + 36
      expect(g.rearAxle.x - g.wheelRadius - 34).toBeGreaterThan(DRAWING_VIEW.minX)
      expect(g.frontAxle.x + g.wheelRadius + 34).toBeLessThan(DRAWING_VIEW.maxX)
      expect(headTop).toBeLessThan(DRAWING_VIEW.maxY)
      expect(g.groundY - 114).toBeGreaterThan(DRAWING_VIEW.minY)
    }
  })
})

describe('solveGeometry warnings and errors', () => {
  it('warns when the solved fork offset is outside 40-60 mm but still draws', () => {
    const result = solveGeometry(solvedParams({ effectiveTopTube: 565.5 }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.geometry.forkOffset).toBeLessThan(40)
    expect(result.geometry.forkOffset).toBeGreaterThan(30)
    expect(result.geometry.warnings).toHaveLength(1)
    expect(result.geometry.warnings[0]).toContain('outside the common 40-60 mm range')
  })

  it('rejects impossible geometry instead of returning partial coordinates', () => {
    // Some values sit outside the sliders, but the solver still guards them.
    const tooShortChainstay = solveGeometry(solvedParams({ chainstayLength: 80, bbDrop: 90 }))
    expect(tooShortChainstay.ok).toBe(false)
    if (!tooShortChainstay.ok) {
      expect(tooShortChainstay.errors.join(' ')).toContain('Chainstay length must be greater than BB drop')
    }

    const shortWheelbase = solveGeometry(solvedParams({ wheelbase: 540, chainstayLength: 410, bbDrop: 70 }))
    expect(shortWheelbase.ok).toBe(false)
    if (!shortWheelbase.ok) {
      expect(shortWheelbase.errors.join(' ')).toContain('Wheelbase is too short')
    }

    const wildTopTube = solveGeometry(solvedParams({ effectiveTopTube: 700, wheelbase: 850 }))
    expect(wildTopTube.ok).toBe(false)
    if (!wildTopTube.ok) {
      expect(wildTopTube.errors.join(' ')).toContain('outside the drawable range')
    }

    const lowSaddle = solveGeometry(solvedParams({ saddleHeight: 30 }))
    expect(lowSaddle.ok).toBe(false)
    if (!lowSaddle.ok) {
      expect(lowSaddle.errors.join(' ')).toContain('Saddle height is too low')
    }

    const saddleInsideFrame = solveGeometry(solvedParams({ saddleHeight: 600 }))
    expect(saddleInsideFrame.ok).toBe(false)
    if (!saddleInsideFrame.ok) {
      expect(saddleInsideFrame.errors.join(' ')).toContain('below the seat tube top')
    }

    const notFinite = solveGeometry(solvedParams({ wheelbase: Number.NaN }))
    expect(notFinite.ok).toBe(false)
    if (!notFinite.ok) {
      expect(notFinite.errors.join(' ')).toContain('must be a number')
    }

    const badAngle = solveGeometry(solvedParams({ headTubeAngle: 95 }))
    expect(badAngle.ok).toBe(false)
    if (!badAngle.ok) {
      expect(badAngle.errors.join(' ')).toContain('between 0° and 90°')
    }
  })

  it('rejects a wheel and BB drop combination that puts the BB below the ground', () => {
    const result = solveGeometry(
      solvedParams({ wheelStandard: '26', tireWidth: 10, bbDrop: 300 }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.join(' ')).toContain('BB drop is larger than the wheel radius')
    }
  })
})
