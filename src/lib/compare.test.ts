import { describe, expect, it } from 'vitest'
import {
  buildCompareSide,
  buildDifferenceAnchors,
  buildSwitchFrame,
  type CompareSide,
} from './compare'
import { toSavedSetup, type SavedSetupRecord } from './setups'
import { fixtureRider, fixtureState } from './testFixtures'

function recordFor(
  id: string,
  name: string,
  fixture: 'road' | 'endurance' | 'gravel',
): SavedSetupRecord {
  return { id, name, setup: toSavedSetup(fixtureState(fixture)) }
}

const GLOBAL_RIDER = fixtureRider('road')

describe('compare sides', () => {
  it('builds drawable models, names, and summaries with current units', () => {
    const road = buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER)
    const gravel = buildCompareSide('B', recordFor('gravel-id', 'Gravel fit', 'gravel'), 'imperial', GLOBAL_RIDER)

    expect(road.id).toBe('A')
    expect(road.setupId).toBe('road-id')
    expect(road.name).toBe('Road fit')
    expect(road.errors).toEqual([])
    expect(road.geometryError).toBe(false)
    expect(road.model).not.toBeNull()
    expect(road.result.ok).toBe(true)
    expect(road.model?.rider).toEqual(GLOBAL_RIDER)
    expect(road.model?.bike.forkLength).toBeCloseTo(370, 6)
    expect(road.model?.bike.forkOffset).toBeCloseTo(45.09, 1)
    expect(road.model?.bike.effectiveTopTube).toBeCloseTo(555, 6)
    expect(road.model?.metrics.find((metric) => metric.id === 'barDrop')?.value).toBeCloseTo(50.8, 1)
    expect(road.model?.metrics.find((metric) => metric.id === 'saddleForeAft')?.value).toBeCloseTo(-9.39, 1)
    expect(road.summary).toBe('1.42 stack/reach · 554 mm stack · 391 mm reach')

    expect(gravel.id).toBe('B')
    expect(gravel.name).toBe('Gravel fit')
    expect(gravel.state.units).toBe('imperial')
    expect(gravel.errors).toEqual([])
    expect(gravel.model).not.toBeNull()
    expect(gravel.model?.rider).toEqual(GLOBAL_RIDER)
    expect(gravel.model?.bike.wheelRadius).toBe(351)
    expect(gravel.summary).toBe(
      '1.56 stack/reach · 23.70 in stack · 15.22 in reach',
    )
  })

  it('reports geometry errors per side without losing the other side', () => {
    const impossible = recordFor('bad-id', 'Impossible', 'road')
    impossible.setup.geometry.frameReach = 500

    const bad = buildCompareSide('B', impossible, 'metric', GLOBAL_RIDER)
    const good = buildCompareSide('A', recordFor('good-id', 'Endurance fit', 'endurance'), 'metric', GLOBAL_RIDER)

    expect(bad.geometryError).toBe(true)
    expect(bad.model).toBeNull()
    expect(bad.errors.join(' ')).toContain('outside the drawable range')
    expect(good.model).not.toBeNull()
    expect(good.errors).toEqual([])
  })

  it('uses the override saddle height in the model and keeps it out of the summary', () => {
    const road = recordFor('override-id', 'Custom fit', 'road')
    road.setup.saddleOverride = 680
    road.setup.saddleForeAftOverride = 12
    const side = buildCompareSide('A', road, 'metric', GLOBAL_RIDER)
    expect(side.name).toBe('Custom fit')
    expect(side.model?.bike.params.saddleHeight).toBeCloseTo(680, 6)
    expect(side.model?.metrics.find((metric) => metric.id === 'saddleHeight')?.value).toBeCloseTo(
      Math.hypot(side.model!.bike.saddleTop.x, side.model!.bike.saddleTop.y),
      6,
    )
    expect(side.model?.metrics.find((metric) => metric.id === 'saddleForeAft')?.value).toBe(12)
    expect(side.summary).toBe('1.42 stack/reach · 554 mm stack · 391 mm reach')
  })
})

describe('switch preview frames', () => {
  function validSides(): [CompareSide, CompareSide] {
    const gravel = recordFor('gravel-id', 'Gravel fit', 'gravel')
    gravel.setup.advanced.wheelStandard = '650b'
    return [
      buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER),
      buildCompareSide('B', gravel, 'metric', GLOBAL_RIDER),
    ]
  }

  it('returns the target frames at both ends of the morph', () => {
    const [sideA, sideB] = validSides()
    const start = buildSwitchFrame(sideA, sideB, 0)
    const end = buildSwitchFrame(sideA, sideB, 1)

    expect(start?.geometry.wheelRadius).toBeCloseTo(339, 6)
    expect(start?.model.rider).toEqual(GLOBAL_RIDER)
    expect(end?.geometry.wheelRadius).toBeCloseTo(584 / 2 + 40, 6)
    expect(end?.model.rider).toEqual(GLOBAL_RIDER)
  })

  it('interpolates bike geometry, wheel diameter, and saddle values with the global rider fixed', () => {
    const [sideA, sideB] = validSides()
    const frame = buildSwitchFrame(sideA, sideB, 0.5)
    expect(frame).not.toBeNull()
    if (!frame) return

    expect(frame.model.rider).toEqual(GLOBAL_RIDER)
    expect(frame.geometry.beadSeatDiameter).toBeCloseTo((622 + 584) / 2, 6)
    expect(frame.geometry.wheelRadius).toBeCloseTo(
      (622 + 584) / 4 + (28 + 40) / 2,
      6,
    )
    expect(frame.geometry.params.saddleHeight).toBeCloseTo(
      (sideA.model!.bike.params.saddleHeight + sideB.model!.bike.params.saddleHeight) / 2,
      6,
    )
    expect(frame.geometry.params.saddleForeAft).toBeCloseTo(
      (sideA.model!.bike.params.saddleForeAft + sideB.model!.bike.params.saddleForeAft) / 2,
      6,
    )
  })

  it('returns null when either side cannot be solved', () => {
    const bad = recordFor('bad-id', 'Impossible', 'road')
    bad.setup.geometry.frameReach = 500
    const sideA = buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER)
    const sideB = buildCompareSide('B', bad, 'metric', GLOBAL_RIDER)
    expect(buildSwitchFrame(sideA, sideB, 0.5)).toBeNull()
  })
})

describe('switch preview difference anchors', () => {
  it('reports a 25 mm reach change at the head tube and hood', () => {
    const longer = recordFor('longer-id', 'Longer reach', 'road')
    longer.setup.geometry.frameReach += 25
    const sideA = buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER)
    const sideB = buildCompareSide('B', longer, 'metric', GLOBAL_RIDER)

    const anchors = buildDifferenceAnchors(sideA, sideB)
    expect(anchors.map((anchor) => anchor.id)).toEqual(['headTube', 'hood'])
    for (const anchor of anchors) {
      expect(anchor.dx).toBeCloseTo(25, 6)
      expect(anchor.dy).toBeCloseTo(0, 6)
      expect(anchor.distance).toBeCloseTo(25, 6)
    }

    const headTube = anchors[0]
    expect(headTube.a.y).toBeCloseTo(
      sideA.model!.bike.headTubeTop.y - sideA.model!.bike.groundY,
      6,
    )
    expect(headTube.b.y).toBeCloseTo(
      sideB.model!.bike.headTubeTop.y - sideB.model!.bike.groundY,
      6,
    )
  })

  it('measures movement from the shared ground line when the wheel radius changes', () => {
    const wider = recordFor('wider-id', 'Wider tires', 'road')
    wider.setup.advanced.tireWidth += 25
    const sideA = buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER)
    const sideB = buildCompareSide('B', wider, 'metric', GLOBAL_RIDER)

    const anchors = buildDifferenceAnchors(sideA, sideB)
    expect(anchors.length).toBeGreaterThan(0)
    for (const anchor of anchors) {
      expect(anchor.dx).toBeCloseTo(0, 6)
      expect(anchor.dy).toBeCloseTo(25, 6)
      expect(anchor.distance).toBeCloseTo(25, 6)
    }
  })

  it('returns no anchors when either side cannot be solved', () => {
    const bad = recordFor('bad-id', 'Impossible', 'road')
    bad.setup.geometry.frameReach = 500
    const sideA = buildCompareSide('A', recordFor('road-id', 'Road fit', 'road'), 'metric', GLOBAL_RIDER)
    const sideB = buildCompareSide('B', bad, 'metric', GLOBAL_RIDER)
    expect(buildDifferenceAnchors(sideA, sideB)).toEqual([])
  })
})
