import { describe, expect, it } from 'vitest'
import {
  canonicalToDisplay,
  displayToCanonical,
  formatAngleCompact,
  formatCalloutLength,
  formatFeetInches,
  formatFitAngle,
  formatFitLength,
  formatFitLengthRange,
  formatInputNumber,
  formatNumber,
  formatRiderHeight,
  formatRiderInseam,
  getDisplaySpec,
} from './units'

describe('number formatting', () => {
  it('formats with at most the requested decimals', () => {
    expect(formatNumber(560, 0)).toBe('560')
    expect(formatNumber(73.5, 1)).toBe('73.5')
    expect(formatNumber(73.0, 1)).toBe('73')
    expect(formatNumber(22.0472, 2)).toBe('22.05')
    expect(formatNumber(0, 2)).toBe('0')
    expect(formatNumber(-35.8, 1)).toBe('-35.8')
  })
})

describe('input display specs', () => {
  it('shows metric bike values in millimetres', () => {
    const spec = getDisplaySpec('bike', 5, 'metric')
    expect(spec).toEqual({
      factor: 1,
      suffix: 'mm',
      decimals: 0,
      numberStep: 5,
      sliderStep: 5,
    })
    expect(formatInputNumber(560, spec)).toBe('560')
    expect(formatInputNumber(172.5, getDisplaySpec('bike', 2.5, 'metric'))).toBe('172.5')
  })

  it('shows imperial bike values in inches', () => {
    const spec = getDisplaySpec('bike', 5, 'imperial')
    expect(spec.factor).toBe(25.4)
    expect(spec.suffix).toBe('in')
    expect(spec.decimals).toBe(2)
    expect(spec.numberStep).toBe(0.25)
    expect(spec.sliderStep).toBeCloseTo(5 / 25.4, 9)
    expect(formatInputNumber(560, spec)).toBe('22.05')
    expect(canonicalToDisplay(560, spec)).toBeCloseTo(22.0472, 4)
    expect(displayToCanonical(22.05, spec)).toBeCloseTo(560.07, 6)
  })

  it('shows rider values in centimetres or decimal inches', () => {
    const metric = getDisplaySpec('rider', 10, 'metric')
    expect(metric.suffix).toBe('cm')
    expect(metric.factor).toBe(10)
    expect(metric.decimals).toBe(1)
    expect(metric.numberStep).toBe(1)
    expect(formatInputNumber(1750, metric)).toBe('175')
    expect(formatInputNumber(805, metric)).toBe('80.5')

    const imperial = getDisplaySpec('rider', 10, 'imperial')
    expect(imperial.suffix).toBe('in')
    expect(imperial.factor).toBe(25.4)
    expect(imperial.numberStep).toBe(0.25)
    expect(formatInputNumber(1750, imperial)).toBe('68.9')
    expect(formatInputNumber(810, imperial)).toBe('31.9')
  })

  it('keeps angles unchanged in both unit systems', () => {
    const half = getDisplaySpec('angle', 0.5, 'imperial')
    expect(half).toEqual({
      factor: 1,
      suffix: '°',
      decimals: 1,
      numberStep: 0.5,
      sliderStep: 0.5,
    })
    expect(formatInputNumber(73.5, half)).toBe('73.5')
    expect(formatInputNumber(73, half)).toBe('73')
    const whole = getDisplaySpec('angle', 1, 'metric')
    expect(formatInputNumber(-6, whole)).toBe('-6')
  })
})

describe('fit card and callout formatting', () => {
  it('formats fit lengths in both unit systems', () => {
    expect(formatFitLength(24.3, 'metric')).toBe('24 mm')
    expect(formatFitLength(-35.8, 'metric')).toBe('-36 mm')
    expect(formatFitLength(24.3, 'imperial')).toBe('0.96 in')
    expect(formatFitLengthRange([0, 100], 'metric')).toBe('0-100 mm')
    expect(formatFitLengthRange([0, 100], 'imperial')).toBe('0.0-3.9 in')
  })

  it('formats fit angles and callouts', () => {
    expect(formatFitAngle(143.64)).toBe('143.6°')
    expect(formatCalloutLength(45.087, 'metric')).toBe('45 mm')
    expect(formatCalloutLength(45.087, 'metric', 1)).toBe('45.1 mm')
    expect(formatCalloutLength(25.4, 'imperial')).toBe('1.0 in')
    expect(formatAngleCompact(73.5)).toBe('73.5°')
    expect(formatAngleCompact(73)).toBe('73°')
  })

  it('formats feet and inches with rollover', () => {
    expect(formatFeetInches(1750)).toBe('5 ft 8.9 in')
    expect(formatFeetInches(1828.8)).toBe('6 ft 0 in')
    expect(formatFeetInches(1524)).toBe('5 ft 0 in')
    expect(formatRiderHeight(1750, 'metric')).toBe('175 cm')
    expect(formatRiderHeight(1750, 'imperial')).toBe('5 ft 8.9 in')
    expect(formatRiderInseam(810, 'metric')).toBe('81 cm')
    expect(formatRiderInseam(810, 'imperial')).toBe('31.9 in')
  })
})
