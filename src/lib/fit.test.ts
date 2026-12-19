import { describe, expect, it } from 'vitest'
import {
  FIT_RANGES,
  POSTURE,
  angleAtDeg,
  buildBodyProportions,
  buildRiderModel,
  distance,
  pedalPosition,
  solveKopsForeAft,
  solveMaxSaddleHeight,
  solveTwoBone,
  type FitMetricId,
  type RiderModel,
} from './fit'
import { FIELD_LIMITS, PEDAL_STACK, solveGeometry } from './geometry'
import {
  getMaxSaddleHeight,
  getTargetSaddleHeight,
  toGeometryParams,
} from './setup'
import { FIXTURE_IDS, fixtureRider, fixtureState, type FixtureId } from './testFixtures'

function modelForFixture(id: FixtureId): RiderModel {
  const state = fixtureState(id)
  const rider = fixtureRider(id)
  const result = solveGeometry(toGeometryParams(state, rider))
  if (!result.ok) throw new Error(result.errors.join(' '))
  return buildRiderModel(result.geometry, rider)
}

function metric(model: RiderModel, id: FitMetricId) {
  const found = model.metrics.find((entry) => entry.id === id)
  if (!found) throw new Error(`Missing metric ${id}`)
  return found
}

describe('kinematics helpers', () => {
  it('computes included angles where 180 degrees is straight', () => {
    expect(angleAtDeg({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180, 6)
    expect(angleAtDeg({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90, 6)
    expect(angleAtDeg({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90, 6)
  })

  it('solves a two-bone chain on both bend sides and reports reach', () => {
    const ccw = solveTwoBone({ x: 0, y: 0 }, { x: 100, y: 0 }, 60, 60, 1)
    const cw = solveTwoBone({ x: 0, y: 0 }, { x: 100, y: 0 }, 60, 60, -1)
    expect(ccw.reachable).toBe(true)
    expect(ccw.joint.x).toBeCloseTo(50, 6)
    expect(ccw.joint.y).toBeCloseTo(Math.sqrt(60 ** 2 - 50 ** 2), 6)
    expect(cw.joint.x).toBeCloseTo(50, 6)
    expect(cw.joint.y).toBeCloseTo(-Math.sqrt(60 ** 2 - 50 ** 2), 6)

    const stretched = solveTwoBone({ x: 0, y: 0 }, { x: 200, y: 0 }, 60, 50, 1)
    expect(stretched.reachable).toBe(false)
    expect(stretched.joint.x).toBeCloseTo(60, 6)
    expect(stretched.joint.y).toBeCloseTo(0, 6)

    const tooClose = solveTwoBone({ x: 0, y: 0 }, { x: 2, y: 0 }, 60, 50, 1)
    expect(tooClose.reachable).toBe(false)
  })

  it('derives body proportions from height and inseam', () => {
    const body = buildBodyProportions({ height: 1750, inseam: 810 })
    expect(body.torso).toBeCloseTo(560, 6)
    expect(body.thigh).toBeCloseTo(429.3, 6)
    expect(body.shin).toBeCloseTo(421.2, 6)
    expect(body.upperArm).toBeCloseTo(297.5, 6)
    expect(body.forearm).toBeCloseTo(280, 6)
    expect(body.hipOffset.y).toBeCloseTo(80.5, 6)
    expect(body.hipOffset.x).toBeCloseTo(14, 6)
    expect(body.footLength).toBeCloseTo(259, 6)
    expect(body.heelBack).toBeCloseTo(62.16, 6)
    expect(body.metatarsalAhead).toBeCloseTo(108.78, 6)
    expect(body.toeAhead).toBeCloseTo(88.06, 6)
    expect(body.ankleHeight).toBeCloseTo(66.5, 6)
    // Riding pose: the metatarsal is on the pedal platform top.
    expect(body.ankleOffset.x).toBeCloseTo(-108.78, 6)
    expect(body.ankleOffset.y).toBeCloseTo(PEDAL_STACK + 66.5, 6)
    // Saddle-height reference: the heel is on the pedal platform top.
    expect(body.heelOnPedalAnkleOffset.x).toBeCloseTo(62.16, 6)
    expect(body.heelOnPedalAnkleOffset.y).toBeCloseTo(PEDAL_STACK + 66.5, 6)
    expect(body.heelOnPedalAnkleOffset.x - body.ankleOffset.x).toBeCloseTo(
      body.heelBack + body.metatarsalAhead,
      6,
    )
    expect(body.headRadius).toBeCloseTo(101.5, 6)
  })

  it('places the pedal spindle around the bottom bracket', () => {
    expect(pedalPosition(172.5, 0).x).toBeCloseTo(172.5, 6)
    expect(pedalPosition(172.5, 0).y).toBeCloseTo(0, 6)
    const bottom = pedalPosition(172.5, 270)
    expect(bottom.x).toBeCloseTo(0, 6)
    expect(bottom.y).toBeCloseTo(-172.5, 6)
  })
})

describe('fit model for the test fixtures', () => {
  it('keeps knee, hip, back, and elbow angles inside the common ranges', () => {
    for (const id of FIXTURE_IDS) {
      const model = modelForFixture(id)
      expect(model.flags.armsUnreachable).toBe(false)
      expect(model.flags.legsUnreachableAtBottom).toBe(false)
      expect(model.flags.legsUnreachableAtTop).toBe(false)
      for (const metricId of ['kneeBottom', 'hipTop', 'backAngle', 'elbowAngle'] as const) {
        const entry = metric(model, metricId)
        expect(entry.range).toEqual(FIT_RANGES[metricId])
        expect(entry.status).toBe('ok')
        expect(entry.hint).toBeUndefined()
      }
      expect(metric(model, 'backAngle').value).toBeGreaterThanOrEqual(30)
      expect(metric(model, 'backAngle').value).toBeLessThanOrEqual(POSTURE.maxBackAngle)
    }
  })

  it('shows saddle height from saddle top to BB center while the heel reference equals inseam', () => {
    for (const id of FIXTURE_IDS) {
      const model = modelForFixture(id)
      const saddleHeight = metric(model, 'saddleHeight')
      expect(saddleHeight.value).toBeCloseTo(
        Math.hypot(model.bike.saddleTop.x, model.bike.saddleTop.y),
        6,
      )
      expect(saddleHeight.unit).toBe('length')
      expect(saddleHeight.status).toBe('neutral')
      expect(saddleHeight.note).toBe('Saddle top to BB center')

      // The reference heel contact point at 6 o'clock is on the pedal platform.
      const heelContactReference = {
        x: 0,
        y: -model.bike.params.crankLength + PEDAL_STACK,
      }
      expect(distance(model.bike.saddleTop, heelContactReference)).toBeCloseTo(
        model.rider.inseam,
        6,
      )
    }
  })

  it('limits saddle height so the leg is straight but reachable at the bottom pedal', () => {
    for (const id of FIXTURE_IDS) {
      const state = fixtureState(id)
      const rider = fixtureRider(id)
      const auto = getTargetSaddleHeight(state, rider)
      const max = getMaxSaddleHeight(state, rider)
      expect(max).toBeGreaterThan(auto)
      expect(max).toBeLessThan(FIELD_LIMITS.saddleHeight.max)

      state.saddleOverride = max
      const result = solveGeometry(toGeometryParams(state, rider))
      if (!result.ok) throw new Error(result.errors.join(' '))
      const model = buildRiderModel(result.geometry, rider)
      expect(model.flags.legsUnreachableAtBottom).toBe(false)
      const knee = metric(model, 'kneeBottom')
      expect(knee.value).toBeGreaterThan(179)
      expect(knee.value).toBeLessThanOrEqual(180)

      const nextHeight = max + 1
      const params = {
        ...toGeometryParams(state, rider),
        saddleHeight: nextHeight,
        saddleForeAft: solveKopsForeAft(
          {
            ...toGeometryParams(state, rider),
            saddleHeight: nextHeight,
          },
          rider,
        ),
      }
      const beyond = solveGeometry(params)
      if (!beyond.ok) throw new Error(beyond.errors.join(' '))
      const beyondModel = buildRiderModel(beyond.geometry, rider)
      expect(beyondModel.flags.legsUnreachableAtBottom).toBe(true)
    }
  })

  it('clamps saddle overrides to the reachable maximum and respects fixed fore/aft', () => {
    const state = fixtureState('road')
    const rider = fixtureRider('road')
    const autoMax = getMaxSaddleHeight(state, rider)
    expect(autoMax).toBeCloseTo(696.86, 1)
    expect(
      solveMaxSaddleHeight(
        { seatTubeAngle: 73.5, crankLength: 172.5, saddleForeAft: null },
        rider,
      ),
    ).toBeCloseTo(autoMax, 6)

    state.saddleOverride = 1000
    expect(getTargetSaddleHeight(state, rider)).toBeCloseTo(autoMax, 6)
    expect(toGeometryParams(state, rider).saddleHeight).toBeCloseTo(autoMax, 6)

    state.saddleForeAftOverride = 12
    const fixedMax = getMaxSaddleHeight(state, rider)
    expect(fixedMax).toBeCloseTo(699.14, 1)
    expect(fixedMax).toBeLessThan(autoMax + 5)

    rider.inseam = 700
    expect(getMaxSaddleHeight(state, rider)).toBeLessThan(fixedMax)
  })

  it('matches road fixture bar drop and the upright endurance and gravel bars', () => {
    const road = modelForFixture('road')
    const endurance = modelForFixture('endurance')
    const gravel = modelForFixture('gravel')

    const roadDrop = metric(road, 'barDrop')
    expect(roadDrop.value).toBeCloseTo(28.9, 1)
    expect(roadDrop.status).toBe('ok')

    const enduranceDrop = metric(endurance, 'barDrop')
    expect(enduranceDrop.value).toBeCloseTo(-31.1, 1)
    expect(enduranceDrop.status).toBe('hint')
    expect(enduranceDrop.hint).toBe('Bars sit above saddle')

    const gravelDrop = metric(gravel, 'barDrop')
    expect(gravelDrop.value).toBeCloseTo(-27.8, 1)
    expect(gravelDrop.status).toBe('hint')
    expect(gravelDrop.hint).toBe('Bars sit above saddle')

    expect(metric(road, 'reach').value).toBeCloseTo(road.bike.hood.x - road.bike.saddleTop.x, 6)
    expect(metric(road, 'reach').status).toBe('neutral')
  })

  it('defaults saddle fore/aft to KOPS with the knee over the 3 o’clock pedal spindle', () => {
    for (const id of FIXTURE_IDS) {
      const state = fixtureState(id)
      const rider = fixtureRider(id)
      const model = modelForFixture(id)
      const pose = model.poseAt(0)
      expect(pose.near.pedal.x).toBeCloseTo(model.bike.params.crankLength, 6)
      expect(pose.near.pedal.y).toBeCloseTo(0, 6)
      expect(pose.near.knee.x).toBeCloseTo(pose.near.pedal.x, 6)
      const foreAft = metric(model, 'saddleForeAft')
      expect(foreAft.value).toBeCloseTo(model.bike.params.saddleForeAft, 6)
      expect(foreAft.value).toBeLessThan(0)
      expect(foreAft.unit).toBe('length')
      expect(foreAft.status).toBe('neutral')
      expect(foreAft.note).toBe('Positive forward of seat tube axis')
      expect(toGeometryParams(state, rider).saddleForeAft).toBeCloseTo(foreAft.value, 6)
    }
  })

  it('honors a manual saddle fore/aft override', () => {
    const state = fixtureState('road')
    const rider = fixtureRider('road')
    state.saddleForeAftOverride = 15
    const result = solveGeometry(toGeometryParams(state, rider))
    if (!result.ok) throw new Error(result.errors.join(' '))
    const model = buildRiderModel(result.geometry, rider)
    expect(metric(model, 'saddleForeAft').value).toBe(15)
    const pose = model.poseAt(0)
    expect(pose.near.knee.x).toBeGreaterThan(pose.near.pedal.x)
  })

  it('reports the expected solved angles for the road fixture', () => {
    const road = modelForFixture('road')
    expect(metric(road, 'kneeBottom').value).toBeCloseTo(140.6, 1)
    expect(metric(road, 'hipTop').value).toBeCloseTo(62.6, 1)
    expect(metric(road, 'hipTop').status).toBe('ok')
    expect(metric(road, 'elbowAngle').value).toBeCloseTo(154.9, 1)
    expect(metric(road, 'elbowAngle').status).toBe('ok')
    expect(metric(road, 'backAngle').value).toBeCloseTo(40.25, 2)
  })
})

describe('pedaling pose through a full crank turn', () => {
  it('keeps feet on the pedals, bones at fixed lengths, and motion continuous', () => {
    const model = modelForFixture('road')
    const hip = model.upper.hip
    const { thigh, shin, ankleOffset, metatarsalAhead, ankleHeight } = model.body
    let previousNear: { x: number; y: number } | null = null
    let previousFar: { x: number; y: number } | null = null
    let maxNearStep = 0
    let maxFarStep = 0

    for (let deg = 0; deg < 360; deg += 1) {
      const pose = model.poseAt(deg)
      for (const [leg, crankDeg] of [
        [pose.near, deg],
        [pose.far, deg + 180],
      ] as const) {
        expect(leg.reachable).toBe(true)
        const expectedPedal = pedalPosition(model.bike.params.crankLength, crankDeg)
        expect(distance(leg.pedal, expectedPedal)).toBeLessThan(1e-9)
        expect(leg.ankle.x - leg.pedal.x).toBeCloseTo(ankleOffset.x, 9)
        expect(leg.ankle.y - leg.pedal.y).toBeCloseTo(ankleOffset.y, 9)
        // The metatarsal (ball of the foot) sits right on top of the pedal.
        const metatarsalContact = {
          x: leg.ankle.x + metatarsalAhead,
          y: leg.ankle.y - ankleHeight,
        }
        expect(metatarsalContact.x).toBeCloseTo(leg.pedal.x, 6)
        expect(metatarsalContact.y).toBeCloseTo(leg.pedal.y + PEDAL_STACK, 6)
        // The heel sits behind the pedal, not on it.
        expect(leg.ankle.x - model.body.heelBack).toBeLessThan(leg.pedal.x)
        expect(distance(hip, leg.knee)).toBeCloseTo(thigh, 6)
        expect(distance(leg.knee, leg.ankle)).toBeCloseTo(shin, 6)
        expect(leg.kneeAngle).toBeGreaterThan(0)
        expect(leg.kneeAngle).toBeLessThan(180)
        expect(Number.isFinite(leg.knee.x) && Number.isFinite(leg.knee.y)).toBe(true)
      }

      if (previousNear) {
        maxNearStep = Math.max(maxNearStep, distance(previousNear, pose.near.knee))
      }
      if (previousFar) {
        maxFarStep = Math.max(maxFarStep, distance(previousFar, pose.far.knee))
      }
      previousNear = pose.near.knee
      previousFar = pose.far.knee
    }

    // A 1 degree crank step moves the knee by only a few millimetres. A jump
    // would mean the IK branch flipped.
    expect(maxNearStep).toBeLessThan(25)
    expect(maxFarStep).toBeLessThan(25)
  })

  it('closes the loop after 360 degrees', () => {
    const model = modelForFixture('endurance')
    const start = model.poseAt(0)
    const end = model.poseAt(360)
    expect(distance(start.near.knee, end.near.knee)).toBeLessThan(1e-6)
    expect(distance(start.far.knee, end.far.knee)).toBeLessThan(1e-6)
    expect(metric(model, 'kneeBottom').value).toBeGreaterThan(140)
    expect(metric(model, 'kneeBottom').value).toBeLessThan(150)
  })
})

describe('unreachable contact hints', () => {
  it('flags hoods that are out of reach', () => {
    const baseState = fixtureState('road')
    const rider = fixtureRider('road')
    const result = solveGeometry(toGeometryParams(baseState, rider))
    if (!result.ok) throw new Error(result.errors.join(' '))
    const farBike = {
      ...result.geometry,
      hood: { x: result.geometry.hood.x + 900, y: result.geometry.hood.y - 300 },
    }
    const model = buildRiderModel(farBike, rider)
    expect(model.flags.armsUnreachable).toBe(true)
    const elbow = metric(model, 'elbowAngle')
    expect(elbow.status).toBe('hint')
    expect(elbow.hint).toBe('Hoods are out of reach')
    expect(elbow.value).toBeCloseTo(180, 4)
  })

  it('flags legs that cannot reach the bottom pedal', () => {
    const baseState = fixtureState('road')
    const result = solveGeometry({
      ...toGeometryParams(baseState, fixtureRider('road')),
      saddleHeight: 900,
    })
    if (!result.ok) throw new Error(result.errors.join(' '))
    const model = buildRiderModel(result.geometry, { height: 1750, inseam: 700 })
    expect(model.flags.legsUnreachableAtBottom).toBe(true)
    expect(model.flags.legsUnreachableAtTop).toBe(false)
    const knee = metric(model, 'kneeBottom')
    expect(knee.status).toBe('hint')
    expect(knee.hint).toBe('Leg cannot reach the bottom pedal')
    expect(metric(model, 'saddleHeight').value).toBeCloseTo(
      Math.hypot(result.geometry.saddleTop.x, result.geometry.saddleTop.y),
      6,
    )
    expect(model.poseAt(270).near.reachable).toBe(false)
  })
})
