export type UnitSystem = 'metric' | 'imperial'

export type NumericInputKind = 'bike' | 'rider' | 'angle'

export const MM_PER_INCH = 25.4
export const MM_PER_CM = 10
export const INCHES_PER_FOOT = 12

export interface DisplaySpec {
  /** Canonical units per displayed unit. */
  factor: number
  suffix: string
  /** Decimals used when showing a value in an input. */
  decimals: number
  /** Step for number field arrow keys. */
  numberStep: number
  /** Step for range sliders in display units. */
  sliderStep: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

/** Format a number with at most maxDecimals, trimming trailing zeros. */
export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0'
  const rounded = roundTo(value, maxDecimals)
  if (rounded === 0) return '0'
  const fixed = rounded.toFixed(maxDecimals)
  return maxDecimals > 0 ? fixed.replace(/\.?0+$/, '') : fixed
}

export function getDisplaySpec(
  kind: NumericInputKind,
  stepCanonical: number,
  units: UnitSystem,
): DisplaySpec {
  if (kind === 'angle') {
    return {
      factor: 1,
      suffix: '°',
      decimals: stepCanonical < 1 ? 1 : 0,
      numberStep: stepCanonical,
      sliderStep: stepCanonical,
    }
  }

  if (kind === 'rider') {
    if (units === 'imperial') {
      return {
        factor: MM_PER_INCH,
        suffix: 'in',
        decimals: 1,
        numberStep: 0.25,
        sliderStep: stepCanonical / MM_PER_INCH,
      }
    }
    return {
      factor: MM_PER_CM,
      suffix: 'cm',
      decimals: 1,
      numberStep: stepCanonical / MM_PER_CM,
      sliderStep: stepCanonical / MM_PER_CM,
    }
  }

  // Bike lengths: millimetres in metric, inches in imperial.
  if (units === 'imperial') {
    return {
      factor: MM_PER_INCH,
      suffix: 'in',
      decimals: 2,
      numberStep: 0.25,
      sliderStep: stepCanonical / MM_PER_INCH,
    }
  }
  return {
    factor: 1,
    suffix: 'mm',
    decimals: stepCanonical % 1 === 0 ? 0 : 1,
    numberStep: stepCanonical,
    sliderStep: stepCanonical,
  }
}

export function canonicalToDisplay(value: number, spec: DisplaySpec): number {
  return value / spec.factor
}

export function displayToCanonical(value: number, spec: DisplaySpec): number {
  return value * spec.factor
}

export function formatInputNumber(value: number, spec: DisplaySpec): string {
  return formatNumber(canonicalToDisplay(value, spec), spec.decimals)
}

/** Fit card length value. Metric uses whole millimetres, imperial uses 2 decimals. */
export function formatFitLength(mm: number, units: UnitSystem): string {
  if (units === 'imperial') {
    return `${(mm / MM_PER_INCH).toFixed(2)} in`
  }
  const rounded = Math.round(mm)
  return `${rounded === 0 ? 0 : rounded} mm`
}

export function formatFitLengthRange(range: readonly [number, number], units: UnitSystem): string {
  if (units === 'imperial') {
    const low = (range[0] / MM_PER_INCH).toFixed(1)
    const high = (range[1] / MM_PER_INCH).toFixed(1)
    return `${low}-${high} in`
  }
  return `${range[0]}-${range[1]} mm`
}

export function formatFitAngle(deg: number): string {
  return `${roundTo(deg, 1).toFixed(1)}°`
}

/** Callout labels stay compact inside the drawing. */
export function formatCalloutLength(mm: number, units: UnitSystem, decimals = 0): string {
  if (units === 'imperial') {
    return `${(mm / MM_PER_INCH).toFixed(Math.max(1, decimals + 1))} in`
  }
  return `${roundTo(mm, decimals).toFixed(decimals)} mm`
}

export function formatAngleCompact(deg: number): string {
  return `${formatNumber(deg, 1)}°`
}

/** Example: 1750 mm -> "5 ft 8.9 in". */
export function formatFeetInches(mm: number): string {
  const totalInches = mm / MM_PER_INCH
  let feet = Math.floor(totalInches / INCHES_PER_FOOT)
  let inches = roundTo(totalInches - feet * INCHES_PER_FOOT, 1)
  if (inches >= INCHES_PER_FOOT) {
    feet += 1
    inches = 0
  }
  return `${feet} ft ${formatNumber(inches, 1)} in`
}

/** Rider summary under the stage heading. */
export function formatRiderHeight(mm: number, units: UnitSystem): string {
  if (units === 'imperial') return formatFeetInches(mm)
  return `${formatNumber(mm / MM_PER_CM, 1)} cm`
}

export function formatRiderInseam(mm: number, units: UnitSystem): string {
  if (units === 'imperial') return `${(mm / MM_PER_INCH).toFixed(1)} in`
  return `${formatNumber(mm / MM_PER_CM, 1)} cm`
}
