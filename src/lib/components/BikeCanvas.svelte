<script lang="ts">
  import {
    DEG,
    DRAWING_VIEW,
    PEDAL_STACK,
    SHOE_STACK,
    STEM_CLAMP_STACK,
    groundAnchorSvgShift,
    type BikeGeometry,
    type Vec2,
  } from '../geometry'
  import type { BodyProportions, LegState, RiderModel } from '../fit'
  import {
    clamp,
    formatAngleCompact,
    formatCalloutLength,
    type UnitSystem,
  } from '../units'

  interface Props {
    geometry: BikeGeometry
    model: RiderModel
    crankAngle: number
    showCallouts: boolean
    units: UnitSystem
    anchorGround?: boolean
  }

  let {
    geometry: g,
    model,
    crankAngle,
    showCallouts,
    units,
    anchorGround = false,
  }: Props = $props()

  const FAR_SHIFT = -14
  const SPOKE_COUNT = 20
  const GEAR_RATIO = 50 / 17
  const RING_RADIUS = 96
  const TEETH_RADIUS = 102
  const COG_RADIUS = 35

  interface Spoke {
    i: number
    a: Vec2
    b: Vec2
  }

  interface WheelShape {
    center: Vec2
    tireStroke: number
    tireRadius: number
    rimRadius: number
    spokes: Spoke[]
    valve: { a: Vec2; b: Vec2 }
  }

  interface Callouts {
    wheelbase: {
      line: [Vec2, Vec2]
      extA: [Vec2, Vec2]
      extB: [Vec2, Vec2]
      tickA: [Vec2, Vec2]
      tickB: [Vec2, Vec2]
      label: string
      labelPos: Vec2
    }
    fork: {
      line: [Vec2, Vec2]
      extA: [Vec2, Vec2]
      extB: [Vec2, Vec2]
      tickA: [Vec2, Vec2]
      tickB: [Vec2, Vec2]
      label: string
      labelPos: Vec2
    }
    offset: {
      line: [Vec2, Vec2]
      label: string
      labelPos: Vec2
    }
    hta: {
      ray: [Vec2, Vec2]
      arcPath: string
      label: string
      labelPos: Vec2
    }
    sta: {
      ray: [Vec2, Vec2]
      arcPath: string
      label: string
      labelPos: Vec2
    }
  }

  const round = (value: number, decimals = 2): number => {
    const factor = 10 ** decimals
    return Math.round((value + Number.EPSILON) * factor) / factor
  }

  const add = (p: Vec2, dx: number, dy: number): Vec2 => ({ x: p.x + dx, y: p.y + dy })
  const shift = (p: Vec2, dx: number): Vec2 => ({ x: p.x + dx, y: p.y })
  const xy = (p: Vec2): string => `${round(p.x)} ${round(-p.y)}`
  const polar = (center: Vec2, radius: number, angleDeg: number): Vec2 => ({
    x: center.x + radius * Math.cos(angleDeg * DEG),
    y: center.y + radius * Math.sin(angleDeg * DEG),
  })

  function polyline(points: Vec2[]): string {
    return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${xy(point)}`).join(' ')
  }

  function arcPolyline(
    center: Vec2,
    radius: number,
    startDeg: number,
    endDeg: number,
    steps = 20,
  ): string {
    const points: Vec2[] = []
    for (let i = 0; i <= steps; i += 1) {
      points.push(polar(center, radius, startDeg + ((endDeg - startDeg) * i) / steps))
    }
    return polyline(points)
  }

  const CAP_CURVE = 0.5522847498
  const LIGHT_DIRECTION: Vec2 = { x: -0.42, y: 0.91 }

  interface TubeSample {
    point: Vec2
    width: number
  }

  function unitTangent(a: Vec2, b: Vec2): Vec2 {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const length = Math.hypot(dx, dy)
    if (length < 1e-6) return { x: 1, y: 0 }
    return { x: dx / length, y: dy / length }
  }

  function normalFromTangent(tangent: Vec2): Vec2 {
    return { x: -tangent.y, y: tangent.x }
  }

  function capPath(
    center: Vec2,
    direction: Vec2,
    normal: Vec2,
    radius: number,
    side: number,
  ): string {
    const start = add(center, normal.x * radius * side, normal.y * radius * side)
    const middle = add(center, direction.x * radius, direction.y * radius)
    const end = add(center, -normal.x * radius * side, -normal.y * radius * side)
    const c1 = add(start, direction.x * radius * CAP_CURVE, direction.y * radius * CAP_CURVE)
    const c2a = add(middle, normal.x * radius * CAP_CURVE * side, normal.y * radius * CAP_CURVE * side)
    const c2b = add(middle, -normal.x * radius * CAP_CURVE * side, -normal.y * radius * CAP_CURVE * side)
    const c3 = add(end, direction.x * radius * CAP_CURVE, direction.y * radius * CAP_CURVE)
    return `C ${xy(c1)} ${xy(c2a)} ${xy(middle)} C ${xy(c2b)} ${xy(c3)} ${xy(end)}`
  }

  function tubePath(
    a: Vec2,
    b: Vec2,
    widthA: number,
    widthB: number,
    roundA = false,
    roundB = false,
  ): string {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length < 1e-6) return ''
    const tangent = unitTangent(a, b)
    const normal = normalFromTangent(tangent)
    const aPlus = add(a, normal.x * (widthA / 2), normal.y * (widthA / 2))
    const bPlus = add(b, normal.x * (widthB / 2), normal.y * (widthB / 2))
    const aMinus = add(a, -normal.x * (widthA / 2), -normal.y * (widthA / 2))
    const bMinus = add(b, -normal.x * (widthB / 2), -normal.y * (widthB / 2))

    let d = `M ${xy(aPlus)} L ${xy(bPlus)}`
    if (roundB) {
      d += ` ${capPath(b, tangent, normal, widthB / 2, 1)}`
    } else {
      d += ` L ${xy(bMinus)}`
    }
    d += ` L ${xy(aMinus)}`
    if (roundA) {
      const reverse = { x: -tangent.x, y: -tangent.y }
      d += ` ${capPath(a, reverse, normal, widthA / 2, -1)}`
    }
    return `${d} Z`
  }

  function sampleLine(
    a: Vec2,
    b: Vec2,
    steps: number,
    widthAt: (t: number) => number,
  ): TubeSample[] {
    const samples: TubeSample[] = []
    for (let i = 0; i <= steps; i += 1) {
      const t = steps === 0 ? 0 : i / steps
      samples.push({
        point: {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        },
        width: widthAt(t),
      })
    }
    return samples
  }

  function sampleCubic(
    p0: Vec2,
    p1: Vec2,
    p2: Vec2,
    p3: Vec2,
    steps: number,
    widthAt: (t: number) => number,
  ): TubeSample[] {
    const samples: TubeSample[] = []
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      const mt = 1 - t
      const a = mt * mt * mt
      const b = 3 * mt * mt * t
      const c = 3 * mt * t * t
      const d = t * t * t
      samples.push({
        point: {
          x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
          y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
        },
        width: widthAt(t),
      })
    }
    return samples
  }

  function sampleTangents(samples: TubeSample[]): Vec2[] {
    return samples.map((_, index) => {
      const previous = samples[Math.max(0, index - 1)].point
      const next = samples[Math.min(samples.length - 1, index + 1)].point
      if (Math.hypot(next.x - previous.x, next.y - previous.y) < 1e-6) {
        return unitTangent(samples[0].point, samples[samples.length - 1].point)
      }
      return unitTangent(previous, next)
    })
  }

  function ribbonPath(samples: TubeSample[], roundStart = false, roundEnd = false): string {
    if (samples.length < 2) return ''
    const tangents = sampleTangents(samples)
    const normals = tangents.map(normalFromTangent)
    const plus = samples.map((sample, index) =>
      add(
        sample.point,
        normals[index].x * (sample.width / 2),
        normals[index].y * (sample.width / 2),
      ),
    )
    const minus = samples.map((sample, index) =>
      add(
        sample.point,
        -normals[index].x * (sample.width / 2),
        -normals[index].y * (sample.width / 2),
      ),
    )

    const last = samples.length - 1
    let d = `M ${xy(plus[0])}`
    for (let i = 1; i <= last; i += 1) {
      d += ` L ${xy(plus[i])}`
    }
    if (roundEnd) {
      d += ` ${capPath(samples[last].point, tangents[last], normals[last], samples[last].width / 2, 1)}`
    } else {
      d += ` L ${xy(minus[last])}`
    }
    for (let i = last - 1; i >= 0; i -= 1) {
      d += ` L ${xy(minus[i])}`
    }
    if (roundStart) {
      const reverse = { x: -tangents[0].x, y: -tangents[0].y }
      d += ` ${capPath(samples[0].point, reverse, normals[0], samples[0].width / 2, -1)}`
    }
    return `${d} Z`
  }

  function tubeHighlightPath(
    a: Vec2,
    b: Vec2,
    widthA: number,
    widthB: number,
    trimStart = 0.1,
    trimEnd = 0.1,
    offsetFactor = 0.22,
  ): string {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    if (length < 1e-6) return ''
    const startT = trimStart
    const endT = 1 - trimEnd
    const start: Vec2 = {
      x: a.x + (b.x - a.x) * startT,
      y: a.y + (b.y - a.y) * startT,
    }
    const end: Vec2 = {
      x: a.x + (b.x - a.x) * endT,
      y: a.y + (b.y - a.y) * endT,
    }
    const startWidth = widthA + (widthB - widthA) * startT
    const endWidth = widthA + (widthB - widthA) * endT
    const tangent = unitTangent(a, b)
    const normal = normalFromTangent(tangent)
    const side =
      normal.x * LIGHT_DIRECTION.x + normal.y * LIGHT_DIRECTION.y >= 0 ? 1 : -1
    const startPoint = add(
      start,
      normal.x * side * startWidth * offsetFactor,
      normal.y * side * startWidth * offsetFactor,
    )
    const endPoint = add(
      end,
      normal.x * side * endWidth * offsetFactor,
      normal.y * side * endWidth * offsetFactor,
    )
    return `M ${xy(startPoint)} L ${xy(endPoint)}`
  }

  function ribbonHighlightPath(
    samples: TubeSample[],
    trimStart = 0.08,
    trimEnd = 0.08,
    offsetFactor = 0.22,
  ): string {
    if (samples.length < 2) return ''
    const first = Math.max(0, Math.floor(samples.length * trimStart))
    const last = Math.min(
      samples.length - 1,
      Math.max(first + 1, Math.ceil(samples.length * (1 - trimEnd)) - 1),
    )
    const tangents = sampleTangents(samples)
    const points: Vec2[] = []
    for (let i = first; i <= last; i += 1) {
      const normal = normalFromTangent(tangents[i])
      const side =
        normal.x * LIGHT_DIRECTION.x + normal.y * LIGHT_DIRECTION.y >= 0 ? 1 : -1
      points.push(
        add(
          samples[i].point,
          normal.x * side * samples[i].width * offsetFactor,
          normal.y * side * samples[i].width * offsetFactor,
        ),
      )
    }
    return polyline(points)
  }

  function makeWheel(center: Vec2, geometry: BikeGeometry, wheelRotation: number): WheelShape {
    const tireStroke = clamp(geometry.params.tireWidth * 0.85 + 2, 16, 40)
    const tireRadius = geometry.wheelRadius - tireStroke / 2
    const rimRadius = geometry.wheelRadius - tireStroke - 7
    const rot = ((wheelRotation % 360) + 360) % 360
    const spokes: Spoke[] = []
    for (let i = 0; i < SPOKE_COUNT; i += 1) {
      const angle = (rot + (i * 360) / SPOKE_COUNT) * DEG
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      spokes.push({
        i,
        a: add(center, 24 * cos, 24 * sin),
        b: add(center, (rimRadius - 3.5) * cos, (rimRadius - 3.5) * sin),
      })
    }
    const valveAngle = (rot + 37) * DEG
    const valveCos = Math.cos(valveAngle)
    const valveSin = Math.sin(valveAngle)
    return {
      center,
      tireStroke,
      tireRadius,
      rimRadius,
      spokes,
      valve: {
        a: add(center, (rimRadius - 4) * valveCos, (rimRadius - 4) * valveSin),
        b: add(center, (rimRadius - 25) * valveCos, (rimRadius - 25) * valveSin),
      },
    }
  }

  function smoothClosedPath(points: Vec2[]): string {
    if (points.length < 3) return ''
    const midpoint = (a: Vec2, b: Vec2): Vec2 => ({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    })
    const start = midpoint(points[points.length - 1], points[0])
    const segments = [`M ${xy(start)}`]
    for (let i = 0; i < points.length; i += 1) {
      const control = points[i]
      const next = points[(i + 1) % points.length]
      segments.push(`Q ${xy(control)} ${xy(midpoint(control, next))}`)
    }
    return `${segments.join(' ')} Z`
  }

  /**
   * Cycling shoe silhouette in a horizontal sole pose. The sole point at
   * +metatarsalAhead from the ankle sits on the pedal platform top, so the
   * ball of the foot (metatarsal) is directly over the pedal spindle rather
   * than the heel.
   */
  function shoeOutline(ankle: Vec2, body: BodyProportions): string {
    const { heelBack, metatarsalAhead, toeAhead, ankleHeight } = body
    const soleDrop = ankleHeight + SHOE_STACK
    const p = (dx: number, dy: number): Vec2 => ({ x: ankle.x + dx, y: ankle.y + dy })
    return smoothClosedPath([
      p(-heelBack, -soleDrop), // heel on the sole
      p(metatarsalAhead, -soleDrop), // metatarsal on the sole, at the pedal top
      p(metatarsalAhead + toeAhead * 0.93, -soleDrop * 0.96),
      p(metatarsalAhead + toeAhead, -soleDrop * 0.78),
      p(metatarsalAhead + toeAhead * 0.6, -soleDrop * 0.54),
      p(metatarsalAhead * 0.52, -soleDrop * 0.44),
      p(metatarsalAhead * 0.18, -soleDrop * 0.22),
      p(-ankleHeight * 0.22, ankleHeight * 0.1),
      p(-heelBack * 0.55, ankleHeight * 0.26),
      p(-heelBack * 0.98, -soleDrop * 0.18),
    ])
  }

  function shoeSolePath(ankle: Vec2, body: BodyProportions): string {
    const { heelBack, metatarsalAhead, toeAhead, ankleHeight } = body
    const soleDrop = ankleHeight + SHOE_STACK
    const inset = soleDrop * 0.09
    const start: Vec2 = {
      x: ankle.x - heelBack * 0.86,
      y: ankle.y - soleDrop + inset,
    }
    const end: Vec2 = {
      x: ankle.x + metatarsalAhead + toeAhead * 0.86,
      y: ankle.y - soleDrop + inset,
    }
    return `M ${xy(start)} L ${xy(end)}`
  }

  const pose = $derived(model.poseAt(crankAngle))
  const wheelRotation = $derived(crankAngle * GEAR_RATIO)

  // Fixed world frame: the scale must never refit when the setup, rider,
  // callouts, or comparison side changes.
  const view = DRAWING_VIEW
  const groundShift = $derived(anchorGround ? groundAnchorSvgShift(g.groundY) : 0)

  const wheels = $derived([
    makeWheel(g.rearAxle, g, wheelRotation),
    makeWheel(g.frontAxle, g, wheelRotation),
  ])

  const groundHatches = $derived.by(() => {
    const start = g.rearAxle.x - g.wheelRadius
    const end = g.frontAxle.x + g.wheelRadius
    const hatches: Array<[Vec2, Vec2]> = []
    for (let x = start; x <= end + 1; x += 74) {
      hatches.push([
        { x, y: g.groundY },
        { x: x - 18, y: g.groundY - 14 },
      ])
    }
    return hatches
  })

  const torsoShape = $derived.by(() => {
    const hip = model.upper.hip
    const shoulder = model.upper.shoulder
    const dx = shoulder.x - hip.x
    const dy = shoulder.y - hip.y
    const length = Math.hypot(dx, dy) || 1
    const ux = dx / length
    const uy = dy / length
    const px = -uy
    const py = ux
    const bandCenter: Vec2 = {
      x: hip.x + ux * length * 0.2,
      y: hip.y + uy * length * 0.2,
    }
    const half = model.body.torsoWidth * 0.51
    return {
      bandA: { x: bandCenter.x + px * half, y: bandCenter.y + py * half },
      bandB: { x: bandCenter.x - px * half, y: bandCenter.y - py * half },
      bandWidth: model.body.torsoWidth * 0.33,
    }
  })

  const bikeDetails = $derived.by(() => {
    const B = g.barClamp
    const f = g.params.hoodForward
    const hoodRise = g.params.hoodRise
    const hood = g.hood
    const topBend: Vec2 = {
      x: B.x + Math.max(14, f * 0.48),
      y: Math.max(B.y - 2, B.y + hoodRise - 10),
    }
    const hoodGap = hood.x - topBend.x
    const dropEndX = Math.max(B.x + 6, hood.x - 42)
    const dropEndRelX = dropEndX - topBend.x
    const bend = (dx: number, dy: number): Vec2 => add(topBend, dx, dy)
    const dropEnd = bend(dropEndRelX, -112)
    const barP1 = bend(hoodGap + 2, -38)
    const barP2 = bend(hoodGap - 3, -82)
    const barSamples = [
      ...sampleLine(B, topBend, 2, (t) => 17 - t),
      ...sampleCubic(
        topBend,
        bend(hoodGap * 0.35, 1),
        bend(hoodGap + 4, -10),
        barP1,
        10,
        (t) => 16 - 0.5 * t,
      ).slice(1),
      ...sampleCubic(
        barP1,
        bend(hoodGap + 4, -58),
        bend(hoodGap, -74),
        barP2,
        10,
        (t) => 15.5 - 0.5 * t,
      ).slice(1),
      ...sampleCubic(
        barP2,
        bend(hoodGap - 3, -100),
        bend(dropEndRelX + 22, -118),
        dropEnd,
        14,
        (t) => 15 - 1.5 * t,
      ).slice(1),
    ]
    const dropPath = ribbonPath(barSamples, false, true)
    const dropHighlightPath = ribbonHighlightPath(barSamples, 0.07, 0.08, 0.22)

    const hoodA = add(topBend, 4, 2)
    const hoodB = add(hood, 12, 1)
    const hoodSamples = sampleCubic(
      hoodA,
      bend(hoodGap * 0.45, 3),
      add(hood, -4, 7),
      hoodB,
      12,
      (t) => 20 + 6 * Math.sin(Math.PI * t),
    )
    const hoodPath = ribbonPath(hoodSamples, true, true)
    const hoodHighlightPath = ribbonHighlightPath(hoodSamples, 0.12, 0.12, 0.2)
    const leverPath = [
      `M ${xy(add(hood, 10, -6))}`,
      `C ${xy(add(hood, 34, -24))} ${xy(add(hood, 36, -58))} ${xy(add(hood, 22, -80))}`,
      `Q ${xy(add(hood, 20, -88))} ${xy(add(hood, 14, -92))}`,
    ].join(' ')

    const topTubeSeat = add(
      g.seatTubeTop,
      -g.seatTubeDirection.x * 18,
      -g.seatTubeDirection.y * 18,
    )
    const chainstayPath = tubePath(g.bb, g.rearAxle, 17, 10, false, true)
    const seatstayPath = tubePath(g.seatStayJunction, g.rearAxle, 12, 8, false, true)
    const downTubePath = tubePath(g.bb, g.headTubeBottom, 27, 30)
    const topTubePath = tubePath(topTubeSeat, g.topTubeHead, 21, 25)
    const seatTubePath = tubePath(g.bb, g.seatTubeTop, 27, 22)
    const seatCollarPath = tubePath(
      add(g.seatTubeTop, -g.seatTubeDirection.x * 12, -g.seatTubeDirection.y * 12),
      g.seatTubeTop,
      25,
      25,
    )
    const headTubePath = tubePath(g.headTubeBottom, g.headTubeTop, 32, 32)
    const lowerHeadsetPath = tubePath(g.headTubeBottom, g.forkCrown, 28, 26)
    const seatpostPath = tubePath(g.seatTubeTop, g.seatpostClamp, 14, 13, false, true)
    const stemClampHalfWidth = 13
    const stemHalfWidth = 12
    const steererFront = {
      x: g.forkUpDirection.y,
      y: -g.forkUpDirection.x,
    }
    const stemNormal = normalFromTangent(g.stemDirection)
    const steererAlongStemNormal =
      g.forkUpDirection.x * stemNormal.x + g.forkUpDirection.y * stemNormal.y
    const frontAlongStemNormal =
      steererFront.x * stemNormal.x + steererFront.y * stemNormal.y
    // Trim the collar top to the stem top edge so a zero spacer stack reads as
    // the stem sitting on the head tube instead of a collar nub above it.
    const stemClampTopOffset = Math.min(
      30,
      Math.max(
        4,
        (stemHalfWidth - stemClampHalfWidth * frontAlongStemNormal) /
          steererAlongStemNormal,
      ),
    )
    const stemClampTop = add(
      g.stemClamp,
      g.forkUpDirection.x * stemClampTopOffset,
      g.forkUpDirection.y * stemClampTopOffset,
    )
    const stemClampBottom = add(
      g.stemClamp,
      -g.forkUpDirection.x * STEM_CLAMP_STACK,
      -g.forkUpDirection.y * STEM_CLAMP_STACK,
    )
    const stemCollarPath = tubePath(
      stemClampBottom,
      stemClampTop,
      stemClampHalfWidth * 2,
      stemClampHalfWidth * 2,
    )
    const stemPath = tubePath(g.stemClamp, g.barClamp, 24, 20, false, true)

    const chainstayHighlightPath = tubeHighlightPath(g.bb, g.rearAxle, 17, 10, 0.12, 0.05, 0.2)
    const seatstayHighlightPath = tubeHighlightPath(
      g.seatStayJunction,
      g.rearAxle,
      12,
      8,
      0.1,
      0.05,
      0.18,
    )
    const downTubeHighlightPath = tubeHighlightPath(
      g.bb,
      g.headTubeBottom,
      27,
      30,
      0.09,
      0.05,
      0.22,
    )
    const topTubeHighlightPath = tubeHighlightPath(
      topTubeSeat,
      g.topTubeHead,
      21,
      25,
      0.09,
      0.05,
      0.22,
    )
    const seatTubeHighlightPath = tubeHighlightPath(
      g.bb,
      g.seatTubeTop,
      27,
      22,
      0.07,
      0.13,
      0.22,
    )
    const headTubeHighlightPath = tubeHighlightPath(
      g.headTubeBottom,
      g.headTubeTop,
      32,
      32,
      0.11,
      0.11,
      0.23,
    )
    const seatpostHighlightPath = tubeHighlightPath(
      g.seatTubeTop,
      g.seatpostClamp,
      14,
      13,
      0.12,
      0.15,
      0.22,
    )
    const stemHighlightPath = tubeHighlightPath(
      g.stemClamp,
      g.barClamp,
      24,
      20,
      0.25,
      0.12,
      0.22,
    )
    const stemCollarHighlightPath = tubeHighlightPath(
      stemClampBottom,
      stemClampTop,
      26,
      26,
      0.18,
      0.12,
      0.24,
    )

    const fd = g.forkDownDirection
    const fn = g.forkOffsetDirection
    const f0 = g.forkCrown
    const f1 = add(f0, fd.x * g.forkLength * 0.48, fd.y * g.forkLength * 0.48)
    const f2 = add(
      g.forkAxisEnd,
      fn.x * g.forkOffset * 0.6,
      fn.y * g.forkOffset * 0.6,
    )
    const forkSamples = sampleCubic(
      f0,
      f1,
      f2,
      g.frontAxle,
      24,
      (t) => 20 - 9.5 * t,
    )
    const forkPath = ribbonPath(forkSamples, true, true)
    const forkHighlightPath = ribbonHighlightPath(forkSamples, 0.08, 0.13, 0.2)

    const S = g.saddleTop
    const sp = (dx: number, dy: number): Vec2 => add(S, dx, dy)
    // Side profile of a road saddle: a deep, rounded tail, a sculpted waist
    // over the rails, and a long, slim nose. The top surface touches the
    // saddle-height datum along the sit zone.
    const saddlePath = [
      `M ${xy(sp(-132, -4))}`,
      `C ${xy(sp(-141, -10))} ${xy(sp(-143, -23))} ${xy(sp(-133, -32))}`,
      `C ${xy(sp(-124, -41))} ${xy(sp(-104, -44))} ${xy(sp(-82, -43))}`,
      `C ${xy(sp(-62, -42))} ${xy(sp(-46, -36))} ${xy(sp(-33, -27))}`,
      `C ${xy(sp(-24, -21))} ${xy(sp(-8, -15))} ${xy(sp(10, -15))}`,
      `C ${xy(sp(28, -15))} ${xy(sp(40, -20))} ${xy(sp(56, -23.5))}`,
      `C ${xy(sp(78, -27.5))} ${xy(sp(104, -28.5))} ${xy(sp(122, -28.5))}`,
      `C ${xy(sp(133, -28.5))} ${xy(sp(141, -25))} ${xy(sp(143, -18.5))}`,
      `C ${xy(sp(144.5, -13))} ${xy(sp(139, -9.5))} ${xy(sp(128, -8.5))}`,
      `C ${xy(sp(102, -5.5))} ${xy(sp(76, -3))} ${xy(sp(48, -2))}`,
      `C ${xy(sp(20, -1))} ${xy(sp(-10, 0))} ${xy(sp(-34, 0))}`,
      `C ${xy(sp(-62, 0))} ${xy(sp(-92, -1))} ${xy(sp(-112, 0))}`,
      `C ${xy(sp(-123, -0.5))} ${xy(sp(-129, -2))} ${xy(sp(-132, -4))}`,
      'Z',
    ].join(' ')
    const saddleHighlightPath = [
      `M ${xy(sp(-110, -5.5))}`,
      `C ${xy(sp(-68, -2.8))} ${xy(sp(-14, -2))} ${xy(sp(38, -3.4))}`,
      `C ${xy(sp(76, -4.8))} ${xy(sp(108, -7.5))} ${xy(sp(128, -12.5))}`,
    ].join(' ')
    const saddleSeamPath = [
      `M ${xy(sp(-119, -33))}`,
      `C ${xy(sp(-96, -39))} ${xy(sp(-69, -38))} ${xy(sp(-51, -30.5))}`,
      `C ${xy(sp(-39, -24.5))} ${xy(sp(-20, -17.5))} ${xy(sp(4, -16.5))}`,
      `C ${xy(sp(22, -15.8))} ${xy(sp(37, -19.5))} ${xy(sp(55, -22.5))}`,
      `C ${xy(sp(79, -26))} ${xy(sp(104, -26.7))} ${xy(sp(123, -26))}`,
    ].join(' ')
    // Rails sweep under the shell from the tail to the nose. The clamp wraps
    // the rails at the seatpost head.
    const saddleRailPath = [
      `M ${xy(sp(-90, -38))}`,
      `C ${xy(sp(-64, -37.5))} ${xy(sp(-28, -25.5))} ${xy(sp(4, -25))}`,
      `C ${xy(sp(30, -24.5))} ${xy(sp(64, -25.8))} ${xy(sp(104, -24.8))}`,
    ].join(' ')
    const clamp = g.seatpostClamp
    const saddleClampPath = tubePath(
      add(clamp, -21, 0),
      add(clamp, 21, 0),
      17,
      17,
      true,
      true,
    )
    const saddleClampHighlightPath = `M ${xy(add(clamp, -18, 4.3))} L ${xy(add(clamp, 18, 4.3))}`
    const saddleBolts = [-7, 7].map((dx) => add(clamp, dx, -1))

    const spacerTicks: Array<[Vec2, Vec2]> = []
    const maxTick = Math.floor(g.params.headsetSpacer / 10)
    for (let i = 1; i <= maxTick; i += 1) {
      const s = i * 10
      if (s > g.params.headsetSpacer - 2) break
      const center = add(g.headTubeTop, g.forkUpDirection.x * s, g.forkUpDirection.y * s)
      spacerTicks.push([
        add(center, -fn.x * 12, -fn.y * 12),
        add(center, fn.x * 12, fn.y * 12),
      ])
    }

    const spiderArms: string[] = []
    for (let i = 0; i < 5; i += 1) {
      const angle = (crankAngle + i * 72) * DEG
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      spiderArms.push(
        tubePath(
          add(g.bb, 16 * cos, 16 * sin),
          add(g.bb, 82 * cos, 82 * sin),
          8,
          4,
          true,
          true,
        ),
      )
    }

    const hc = model.upper.headCenter
    const hr = model.upper.headRadius
    const baseY = -hc.y - hr * 0.08
    const startX = hc.x - hr * 1.03
    const endX = hc.x + hr * 1.03
    const capR = hr * 1.1
    const helmetPath = `M ${round(startX)} ${round(baseY)} A ${round(capR)} ${round(capR)} 0 0 1 ${round(endX)} ${round(baseY)} Z`
    const visorPath = `M ${round(hc.x + hr * 0.52)} ${round(baseY + hr * 0.03)} L ${round(hc.x + hr * 1.4)} ${round(baseY + hr * 0.03)}`
    const visorWidth = hr * 0.14

    return {
      dropPath,
      dropHighlightPath,
      hoodPath,
      hoodHighlightPath,
      leverPath,
      chainstayPath,
      seatstayPath,
      downTubePath,
      topTubePath,
      seatTubePath,
      seatCollarPath,
      headTubePath,
      lowerHeadsetPath,
      seatpostPath,
      stemCollarPath,
      stemPath,
      chainstayHighlightPath,
      seatstayHighlightPath,
      downTubeHighlightPath,
      topTubeHighlightPath,
      seatTubeHighlightPath,
      headTubeHighlightPath,
      seatpostHighlightPath,
      stemHighlightPath,
      stemCollarHighlightPath,
      forkPath,
      forkHighlightPath,
      saddlePath,
      saddleHighlightPath,
      saddleSeamPath,
      saddleRailPath,
      saddleClampPath,
      saddleClampHighlightPath,
      saddleBolts,
      spacerTicks,
      spiderArms,
      helmetPath,
      visorPath,
      visorWidth,
    }
  })

  const callouts = $derived.by((): Callouts | null => {
    if (!showCallouts) return null

    // Wheelbase dimension below the wheels.
    const dimY = g.groundY - 56
    const wheelbase = {
      line: [
        { x: g.rearAxle.x, y: dimY },
        { x: g.frontAxle.x, y: dimY },
      ] as [Vec2, Vec2],
      extA: [
        { x: g.rearAxle.x, y: g.groundY - 18 },
        { x: g.rearAxle.x, y: dimY - 12 },
      ] as [Vec2, Vec2],
      extB: [
        { x: g.frontAxle.x, y: g.groundY - 18 },
        { x: g.frontAxle.x, y: dimY - 12 },
      ] as [Vec2, Vec2],
      tickA: [
        { x: g.rearAxle.x - 7, y: dimY - 10 },
        { x: g.rearAxle.x + 7, y: dimY + 10 },
      ] as [Vec2, Vec2],
      tickB: [
        { x: g.frontAxle.x - 7, y: dimY - 10 },
        { x: g.frontAxle.x + 7, y: dimY + 10 },
      ] as [Vec2, Vec2],
      label: `WHEELBASE ${formatCalloutLength(g.params.wheelbase, units)}`,
      labelPos: { x: (g.rearAxle.x + g.frontAxle.x) / 2, y: dimY - 30 },
    }

    // Fork length, parallel to the steering axis.
    const n = g.forkOffsetDirection
    const back = -58
    const forkStart = add(g.forkCrown, n.x * back, n.y * back)
    const forkEnd = add(g.forkAxisEnd, n.x * back, n.y * back)
    const fork = {
      line: [forkStart, forkEnd] as [Vec2, Vec2],
      extA: [
        g.forkCrown,
        add(g.forkCrown, n.x * (back - 9), n.y * (back - 9)),
      ] as [Vec2, Vec2],
      extB: [
        g.forkAxisEnd,
        add(g.forkAxisEnd, n.x * (back - 9), n.y * (back - 9)),
      ] as [Vec2, Vec2],
      tickA: [add(forkStart, -n.x * 10, -n.y * 10), add(forkStart, n.x * 10, n.y * 10)] as [Vec2, Vec2],
      tickB: [add(forkEnd, -n.x * 10, -n.y * 10), add(forkEnd, n.x * 10, n.y * 10)] as [Vec2, Vec2],
      label: `FORK ${formatCalloutLength(g.forkLength, units)}`,
      // Place labels in the open upper half of the front wheel, clear of the fork blade.
      labelPos: { x: g.frontAxle.x + 54, y: g.frontAxle.y + 208 },
    }

    // Fork offset between the steering axis projection and the front axle.
    const offset = {
      line: [g.forkAxisEnd, g.frontAxle] as [Vec2, Vec2],
      label: `OFFSET ${formatCalloutLength(g.forkOffset, units, 1)}`,
      labelPos: { x: g.frontAxle.x + 10, y: g.frontAxle.y + 94 },
    }

    // Head tube angle: between the forward horizontal and the down-forward steering axis.
    const htaAngle = g.headAngle
    const hta = {
      ray: [
        { x: g.headTubeBottom.x, y: g.headTubeBottom.y },
        { x: g.headTubeBottom.x + 126, y: g.headTubeBottom.y },
      ] as [Vec2, Vec2],
      arcPath: arcPolyline(g.headTubeBottom, 78, -htaAngle, 0),
      label: `HTA ${formatAngleCompact(htaAngle)}`,
      labelPos: polar(g.headTubeBottom, 118, -htaAngle * 0.5),
    }

    // Seat tube angle: between the backward horizontal and the seat tube axis.
    const staAngle = g.seatAngle
    const sta = {
      ray: [
        { x: g.bb.x, y: g.bb.y },
        { x: g.bb.x - 134, y: g.bb.y },
      ] as [Vec2, Vec2],
      arcPath: arcPolyline(g.bb, 92, 180 - staAngle, 180),
      label: `STA ${formatAngleCompact(staAngle)}`,
      labelPos: polar(g.bb, 118, 180 - staAngle * 0.5),
    }

    return { wheelbase, fork, offset, hta, sta }
  })

  const drawingLabel = $derived(
    `Side elevation of a bike with an animated rider. Wheelbase ${Math.round(g.params.wheelbase)} millimeters, fork offset ${round(g.forkOffset, 1)} millimeters, saddle height ${Math.round(Math.hypot(g.saddleTop.x - g.bb.x, g.saddleTop.y - g.bb.y))} millimeters.`,
  )
</script>

{#snippet seg(a: Vec2, b: Vec2, cls: string)}
  <line class={cls} x1={round(a.x)} y1={round(-a.y)} x2={round(b.x)} y2={round(-b.y)} />
{/snippet}

{#snippet wheelShape(wheel: WheelShape)}
  <g class="wheel">
    {#each wheel.spokes as spoke (spoke.i)}
      {@render seg(spoke.a, spoke.b, 'wheel-spoke')}
    {/each}
    <circle
      class="wheel-tire"
      cx={round(wheel.center.x)}
      cy={round(-wheel.center.y)}
      r={round(wheel.tireRadius)}
      stroke-width={round(wheel.tireStroke)}
    />
    <circle
      class="wheel-rim"
      cx={round(wheel.center.x)}
      cy={round(-wheel.center.y)}
      r={round(wheel.rimRadius)}
    />
    <circle
      class="wheel-hub"
      cx={round(wheel.center.x)}
      cy={round(-wheel.center.y)}
      r="23"
    />
    <circle
      class="wheel-hub-core"
      cx={round(wheel.center.x)}
      cy={round(-wheel.center.y)}
      r="7"
    />
    {@render seg(wheel.valve.a, wheel.valve.b, 'wheel-valve')}
  </g>
{/snippet}

{#snippet crank(pedalPoint: Vec2, isFar: boolean)}
  <g class={isFar ? 'tone-far' : 'tone-ink'}>
    <path
      class="crank-arm"
      d={tubePath(g.bb, pedalPoint, isFar ? 13 : 16, isFar ? 9 : 11, true, true)}
    />
    <path
      class="crank-arm-highlight"
      d={tubeHighlightPath(
        g.bb,
        pedalPoint,
        isFar ? 13 : 16,
        isFar ? 9 : 11,
        0.1,
        0.16,
        0.2,
      )}
    />
    <rect
      class="pedal-body"
      x={round(pedalPoint.x - 46)}
      y={round(-(pedalPoint.y + PEDAL_STACK))}
      width="92"
      height="16"
      rx="6"
    />
  </g>
{/snippet}

{#snippet arm(shoulderPoint: Vec2, elbowPoint: Vec2, handPoint: Vec2, body: BodyProportions, isFar: boolean)}
  <g class={isFar ? 'tone-far' : 'tone-ink'}>
    <line
      class="limb"
      x1={round(shoulderPoint.x)}
      y1={round(-shoulderPoint.y)}
      x2={round(elbowPoint.x)}
      y2={round(-elbowPoint.y)}
      stroke-width={round(body.upperArmWidth)}
    />
    <line
      class="limb"
      x1={round(elbowPoint.x)}
      y1={round(-elbowPoint.y)}
      x2={round(handPoint.x)}
      y2={round(-handPoint.y)}
      stroke-width={round(body.forearmWidth)}
    />
    <circle
      class="hand-dot"
      cx={round(handPoint.x)}
      cy={round(-handPoint.y)}
      r={round(body.handRadius)}
    />
  </g>
{/snippet}

{#snippet leg(legState: LegState, hipPoint: Vec2, body: BodyProportions, isFar: boolean)}
  <g class={isFar ? 'tone-far' : 'tone-ink'}>
    <line
      class="limb"
      x1={round(hipPoint.x)}
      y1={round(-hipPoint.y)}
      x2={round(legState.knee.x)}
      y2={round(-legState.knee.y)}
      stroke-width={round(body.thighWidth)}
    />
    <line
      class="limb"
      x1={round(legState.knee.x)}
      y1={round(-legState.knee.y)}
      x2={round(legState.ankle.x)}
      y2={round(-legState.ankle.y)}
      stroke-width={round(body.shinWidth)}
    />
    <path class="shoe-shape" d={shoeOutline(legState.ankle, body)} />
    <path
      class="shoe-sole"
      d={shoeSolePath(legState.ankle, body)}
      stroke-width={round((body.ankleHeight + SHOE_STACK) * 0.09)}
    />
  </g>
{/snippet}

<svg
  class="bike-svg"
  viewBox={view.viewBox}
  preserveAspectRatio="xMidYMid meet"
  role="img"
  aria-label={drawingLabel}
>
  <g transform={anchorGround ? `translate(0 ${round(groundShift)})` : undefined}>
  <!-- Ground line and drafting hatches -->
  {@render seg(
    { x: view.minX + 12, y: g.groundY },
    { x: view.maxX - 12, y: g.groundY },
    'ground-line',
  )}
  {#each groundHatches as hatch, index (index)}
    {@render seg(hatch[0], hatch[1], 'ground-hatch')}
  {/each}

  <!-- Far side drivetrain and leg -->
  {@render crank(pose.far.pedal, true)}
  {@render leg(pose.far, model.upper.hip, model.body, true)}

  <!-- Wheels -->
  {#each wheels as wheel, index (index)}
    {@render wheelShape(wheel)}
  {/each}

  <!-- Frame and fork -->
  <path class="frame-stay" d={bikeDetails.chainstayPath} />
  <path class="frame-stay-thin" d={bikeDetails.seatstayPath} />
  <path class="frame-tube" d={bikeDetails.downTubePath} />
  <path class="frame-tube" d={bikeDetails.topTubePath} />
  <path class="frame-tube" d={bikeDetails.seatTubePath} />
  <path class="frame-seat-collar" d={bikeDetails.seatCollarPath} />
  <path class="frame-head-tube" d={bikeDetails.headTubePath} />
  {#if g.params.headsetLowerStack > 0}
    <path class="frame-headset-lower" d={bikeDetails.lowerHeadsetPath} />
  {/if}
  <path class="frame-fork" d={bikeDetails.forkPath} />
  <path class="frame-highlight frame-highlight-thin" d={bikeDetails.chainstayHighlightPath} />
  <path class="frame-highlight frame-highlight-thin" d={bikeDetails.seatstayHighlightPath} />
  <path class="frame-highlight" d={bikeDetails.downTubeHighlightPath} />
  <path class="frame-highlight" d={bikeDetails.topTubeHighlightPath} />
  <path class="frame-highlight" d={bikeDetails.seatTubeHighlightPath} />
  <path class="frame-highlight" d={bikeDetails.headTubeHighlightPath} />
  <path class="frame-highlight" d={bikeDetails.forkHighlightPath} />
  <circle class="bb-shell" cx={round(g.bb.x)} cy={round(-g.bb.y)} r="27" />

  <!-- Seatpost and saddle -->
  <path class="frame-seatpost" d={bikeDetails.seatpostPath} />
  <path class="frame-highlight" d={bikeDetails.seatpostHighlightPath} />
  <path class="saddle-rail" d={bikeDetails.saddleRailPath} />
  <path class="saddle-clamp" d={bikeDetails.saddleClampPath} />
  <path class="saddle-clamp-highlight" d={bikeDetails.saddleClampHighlightPath} />
  {#each bikeDetails.saddleBolts as bolt, index (index)}
    <circle
      class="saddle-bolt"
      cx={round(bolt.x)}
      cy={round(-bolt.y)}
      r="2.5"
    />
  {/each}
  <path class="saddle-shape" d={bikeDetails.saddlePath} />
  <path class="saddle-highlight" d={bikeDetails.saddleHighlightPath} />
  <path class="saddle-seam" d={bikeDetails.saddleSeamPath} />

  <!-- Spacers, stem, and drop bar -->
  {#if g.params.headsetSpacer > 0}
    {@render seg(g.headTubeTop, g.stemClamp, 'frame-spacers')}
  {/if}
  {#each bikeDetails.spacerTicks as tick, index (index)}
    {@render seg(tick[0], tick[1], 'frame-spacer-tick')}
  {/each}
  <path class="frame-stem" d={bikeDetails.stemPath} />
  <path class="frame-highlight frame-highlight-stem" d={bikeDetails.stemHighlightPath} />
  <path class="frame-stem-collar" d={bikeDetails.stemCollarPath} />
  <path class="frame-highlight" d={bikeDetails.stemCollarHighlightPath} />
  <path class="bar-curve" d={bikeDetails.dropPath} />
  <path class="bar-highlight" d={bikeDetails.dropHighlightPath} />
  <path class="bar-hood" d={bikeDetails.hoodPath} />
  <path class="bar-highlight" d={bikeDetails.hoodHighlightPath} />
  <path class="bar-lever" d={bikeDetails.leverPath} />
  <circle
    class="bar-clamp"
    cx={round(g.barClamp.x)}
    cy={round(-g.barClamp.y)}
    r="16"
  />


  <!-- Chain, chainring, and spider -->
  {@render seg({ x: g.bb.x, y: g.bb.y + RING_RADIUS }, { x: g.rearAxle.x, y: g.rearAxle.y + COG_RADIUS }, 'chain-line')}
  {@render seg({ x: g.bb.x, y: g.bb.y - RING_RADIUS }, { x: g.rearAxle.x, y: g.rearAxle.y - COG_RADIUS }, 'chain-line')}
  <circle class="chainring-teeth" cx={round(g.bb.x)} cy={round(-g.bb.y)} r={TEETH_RADIUS} />
  <circle class="chainring" cx={round(g.bb.x)} cy={round(-g.bb.y)} r={RING_RADIUS} />
  <circle class="chainring-inner" cx={round(g.bb.x)} cy={round(-g.bb.y)} r="79" />
  {#each bikeDetails.spiderArms as spider, index (index)}
    <path class="chainring-spider" d={spider} />
  {/each}

  <!-- Far arm -->
  {@render arm(
    shift(model.upper.shoulder, FAR_SHIFT),
    shift(model.upper.elbow, FAR_SHIFT),
    shift(model.upper.hand, FAR_SHIFT),
    model.body,
    true,
  )}

  <!-- Rider torso, neck, head, and helmet -->
  <line
    class="rider-torso"
    x1={round(model.upper.hip.x)}
    y1={round(-model.upper.hip.y)}
    x2={round(model.upper.shoulder.x)}
    y2={round(-model.upper.shoulder.y)}
    stroke-width={round(model.body.torsoWidth)}
  />
  <line
    class="rider-shorts-band"
    x1={round(torsoShape.bandA.x)}
    y1={round(-torsoShape.bandA.y)}
    x2={round(torsoShape.bandB.x)}
    y2={round(-torsoShape.bandB.y)}
    stroke-width={round(torsoShape.bandWidth)}
  />
  <line
    class="rider-neck"
    x1={round(model.upper.shoulder.x)}
    y1={round(-model.upper.shoulder.y)}
    x2={round(model.upper.headCenter.x)}
    y2={round(-model.upper.headCenter.y)}
    stroke-width={round(model.body.torsoWidth * 0.34)}
  />
  <circle
    class="rider-head"
    cx={round(model.upper.headCenter.x)}
    cy={round(-model.upper.headCenter.y)}
    r={round(model.upper.headRadius)}
  />
  <path class="rider-helmet" d={bikeDetails.helmetPath} />
  <path
    class="rider-helmet-visor"
    d={bikeDetails.visorPath}
    stroke-width={round(bikeDetails.visorWidth)}
  />

  <!-- Near arm, crank, and leg -->
  {@render arm(model.upper.shoulder, model.upper.elbow, model.upper.hand, model.body, false)}
  {@render crank(pose.near.pedal, false)}
  {@render leg(pose.near, model.upper.hip, model.body, false)}

  <!-- Dimension callouts -->
  {#if callouts}
    <g class="callouts">
      {@render seg(callouts.wheelbase.extA[0], callouts.wheelbase.extA[1], 'dim-ext')}
      {@render seg(callouts.wheelbase.extB[0], callouts.wheelbase.extB[1], 'dim-ext')}
      {@render seg(callouts.wheelbase.line[0], callouts.wheelbase.line[1], 'dim-line')}
      {@render seg(callouts.wheelbase.tickA[0], callouts.wheelbase.tickA[1], 'dim-tick')}
      {@render seg(callouts.wheelbase.tickB[0], callouts.wheelbase.tickB[1], 'dim-tick')}

      {@render seg(callouts.fork.extA[0], callouts.fork.extA[1], 'dim-ext')}
      {@render seg(callouts.fork.extB[0], callouts.fork.extB[1], 'dim-ext')}
      {@render seg(callouts.fork.line[0], callouts.fork.line[1], 'dim-line')}
      {@render seg(callouts.fork.tickA[0], callouts.fork.tickA[1], 'dim-tick')}
      {@render seg(callouts.fork.tickB[0], callouts.fork.tickB[1], 'dim-tick')}

      {@render seg(callouts.offset.line[0], callouts.offset.line[1], 'offset-line')}

      {@render seg(callouts.hta.ray[0], callouts.hta.ray[1], 'dim-ray')}
      <path class="angle-arc" d={callouts.hta.arcPath} />
      {@render seg(callouts.sta.ray[0], callouts.sta.ray[1], 'dim-ray')}
      <path class="angle-arc" d={callouts.sta.arcPath} />

      <text
        class="callout-text"
        x={round(callouts.wheelbase.labelPos.x)}
        y={round(-callouts.wheelbase.labelPos.y)}
        text-anchor="middle">{callouts.wheelbase.label}</text
      >
      <text
        class="callout-text"
        x={round(callouts.fork.labelPos.x)}
        y={round(-callouts.fork.labelPos.y)}
        text-anchor="start">{callouts.fork.label}</text
      >
      <text
        class="callout-text"
        x={round(callouts.offset.labelPos.x)}
        y={round(-callouts.offset.labelPos.y)}
        text-anchor="start">{callouts.offset.label}</text
      >
      <text
        class="callout-text"
        x={round(callouts.hta.labelPos.x)}
        y={round(-callouts.hta.labelPos.y)}
        text-anchor="start">{callouts.hta.label}</text
      >
      <text
        class="callout-text"
        x={round(callouts.sta.labelPos.x)}
        y={round(-callouts.sta.labelPos.y)}
        text-anchor="end">{callouts.sta.label}</text
      >
    </g>
  {/if}
  </g>
</svg>
