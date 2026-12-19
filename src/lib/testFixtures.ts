import type { RiderInputs } from './fit'
import { createDefaultState, type SetupState } from './setup'
import type { UnitSystem } from './units'

export type FixtureId = 'road' | 'endurance' | 'gravel'

export const FIXTURE_IDS: readonly FixtureId[] = ['road', 'endurance', 'gravel']

export function fixtureRider(id: FixtureId): RiderInputs {
  if (id === 'endurance') return { height: 1720, inseam: 800 }
  if (id === 'gravel') return { height: 1780, inseam: 830 }
  return { height: 1750, inseam: 810 }
}

export function fixtureState(id: FixtureId, units: UnitSystem = 'metric'): SetupState {
  const state = createDefaultState(units)
  if (id === 'road') {
    state.geometry.frameStack = 554.096195663762
    state.geometry.frameReach = 390.8692293372443
  } else if (id === 'endurance') {
    state.geometry = {
      seatTubeLength: 540,
      seatTubeAngle: 73.5,
      headTubeLength: 170,
      headTubeAngle: 72.5,
      frameStack: 574.3718264360608,
      frameReach: 379.863313883621,
      bbDrop: 75,
      chainstayLength: 415,
      wheelbase: 1000,
      stemAngle: 6,
      stemLength: 100,
      headsetSpacer: 30,
      crankLength: 172.5,
    }
    state.advanced = {
      wheelStandard: '700c',
      tireWidth: 28,
      headsetLowerStack: 0,
      hoodForward: 70,
      hoodRise: 10,
    }
  } else if (id === 'gravel') {
    state.geometry = {
      seatTubeLength: 550,
      seatTubeAngle: 73.5,
      headTubeLength: 170,
      headTubeAngle: 71.5,
      frameStack: 601.9091679770398,
      frameReach: 386.70638170380306,
      bbDrop: 80,
      chainstayLength: 430,
      wheelbase: 1030,
      stemAngle: 6,
      stemLength: 90,
      headsetSpacer: 30,
      crankLength: 172.5,
    }
    state.advanced = {
      wheelStandard: '700c',
      tireWidth: 40,
      headsetLowerStack: 0,
      hoodForward: 70,
      hoodRise: 10,
    }
  }
  return state
}
