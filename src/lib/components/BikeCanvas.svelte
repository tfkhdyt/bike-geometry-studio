<script lang="ts">
  import {
    DEG,
    DRAWING_VIEW,
    PEDAL_STACK,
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
  const shiftLeg = (legState: LegState, dx: number): LegState => ({
    ...legState,
    pedal: shift(legState.pedal, dx),
    ankle: shift(legState.ankle, dx),
    knee: shift(legState.knee, dx),
  })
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
    const p = (dx: number, dy: number): Vec2 => ({ x: ankle.x + dx, y: ankle.y + dy })
    return smoothClosedPath([
      p(-heelBack, -ankleHeight), // heel on the sole
      p(metatarsalAhead, -ankleHeight), // metatarsal on the sole, at the pedal top
      p(metatarsalAhead + toeAhead * 0.93, -ankleHeight * 0.96),
      p(metatarsalAhead + toeAhead, -ankleHeight * 0.78),
      p(metatarsalAhead + toeAhead * 0.6, -ankleHeight * 0.54),
      p(metatarsalAhead * 0.52, -ankleHeight * 0.44),
      p(metatarsalAhead * 0.18, -ankleHeight * 0.22),
      p(-ankleHeight * 0.22, ankleHeight * 0.1),
      p(-heelBack * 0.55, ankleHeight * 0.26),
      p(-heelBack * 0.98, -ankleHeight * 0.18),
    ])
  }

  function shoeSolePath(ankle: Vec2, body: BodyProportions): string {
    const { heelBack, metatarsalAhead, toeAhead, ankleHeight } = body
    const inset = ankleHeight * 0.11
    const start: Vec2 = {
      x: ankle.x - heelBack * 0.86,
      y: ankle.y - ankleHeight + inset,
    }
    const end: Vec2 = {
      x: ankle.x + metatarsalAhead + toeAhead * 0.86,
      y: ankle.y - ankleHeight + inset,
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
    const dropPath = [
      `M ${xy(B)}`,
      `L ${xy(topBend)}`,
      `C ${xy(bend(hoodGap * 0.35, 1))} ${xy(bend(hoodGap + 4, -10))} ${xy(bend(hoodGap + 2, -38))}`,
      `C ${xy(bend(hoodGap + 4, -58))} ${xy(bend(hoodGap, -74))} ${xy(bend(hoodGap - 3, -82))}`,
      `C ${xy(bend(hoodGap - 3, -100))} ${xy(bend(dropEndRelX + 22, -118))} ${xy(dropEnd)}`,
    ].join(' ')
    const hoodA = add(topBend, 4, 2)
    const hoodB = add(hood, 12, 1)
    const hoodPath = [
      `M ${xy(hoodA)}`,
      `C ${xy(bend(hoodGap * 0.45, 3))} ${xy(add(hood, -4, 7))} ${xy(hoodB)}`,
    ].join(' ')
    const leverPath = [
      `M ${xy(add(hood, 10, -6))}`,
      `C ${xy(add(hood, 34, -24))} ${xy(add(hood, 36, -58))} ${xy(add(hood, 22, -80))}`,
      `Q ${xy(add(hood, 20, -88))} ${xy(add(hood, 14, -92))}`,
    ].join(' ')

    const fd = g.forkDownDirection
    const fn = g.forkOffsetDirection
    const f0 = g.forkCrown
    const f1 = add(f0, fd.x * g.forkLength * 0.48, fd.y * g.forkLength * 0.48)
    const f2 = add(
      g.forkAxisEnd,
      fn.x * g.forkOffset * 0.6,
      fn.y * g.forkOffset * 0.6,
    )
    const forkPath = `M ${xy(f0)} C ${xy(f1)} ${xy(f2)} ${xy(g.frontAxle)}`

    const S = g.saddleTop
    const sp = (dx: number, dy: number): Vec2 => add(S, dx, dy)
    const saddlePath = [
      `M ${xy(sp(-150, -22))}`,
      `C ${xy(sp(-156, -15))} ${xy(sp(-149, -7))} ${xy(sp(-134, -2))}`,
      `C ${xy(sp(-112, 0))} ${xy(sp(-80, 0))} ${xy(sp(-48, 0))}`,
      `C ${xy(sp(4, 0))} ${xy(sp(62, -1))} ${xy(sp(104, -4))}`,
      `C ${xy(sp(128, -6))} ${xy(sp(146, -11))} ${xy(sp(154, -20))}`,
      `C ${xy(sp(159, -27))} ${xy(sp(153, -34))} ${xy(sp(140, -35))}`,
      `C ${xy(sp(120, -36))} ${xy(sp(96, -36))} ${xy(sp(74, -34))}`,
      `C ${xy(sp(60, -32))} ${xy(sp(48, -28))} ${xy(sp(30, -28))}`,
      `C ${xy(sp(10, -28))} ${xy(sp(-4, -32))} ${xy(sp(-20, -35))}`,
      `C ${xy(sp(-44, -36))} ${xy(sp(-70, -36))} ${xy(sp(-92, -36))}`,
      `C ${xy(sp(-120, -37))} ${xy(sp(-141, -32))} ${xy(sp(-150, -22))}`,
      'Z',
    ].join(' ')
    const saddleHighlightPath = [
      `M ${xy(sp(-126, -8))}`,
      `C ${xy(sp(-94, -5))} ${xy(sp(48, -6))} ${xy(sp(94, -9))}`,
      `C ${xy(sp(118, -10))} ${xy(sp(136, -14))} ${xy(sp(147, -21))}`,
    ].join(' ')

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

    const spiderArms: Array<[Vec2, Vec2]> = []
    for (let i = 0; i < 5; i += 1) {
      const angle = (crankAngle + i * 72) * DEG
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      spiderArms.push([
        add(g.bb, 18 * cos, 18 * sin),
        add(g.bb, 80 * cos, 80 * sin),
      ])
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
      hoodPath,
      leverPath,
      forkPath,
      saddlePath,
      saddleHighlightPath,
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
    <line
      class="limb"
      x1={round(g.bb.x)}
      y1={round(-g.bb.y)}
      x2={round(pedalPoint.x)}
      y2={round(-pedalPoint.y)}
      stroke-width={isFar ? 12 : 15}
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
      stroke-width={round(body.ankleHeight * 0.11)}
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
  {@render crank(shift(pose.far.pedal, FAR_SHIFT), true)}
  {@render leg(shiftLeg(pose.far, FAR_SHIFT), shift(model.upper.hip, FAR_SHIFT), model.body, true)}

  <!-- Wheels -->
  {#each wheels as wheel, index (index)}
    {@render wheelShape(wheel)}
  {/each}

  <!-- Frame and fork -->
  {@render seg(g.bb, g.rearAxle, 'frame-stay')}
  {@render seg(g.seatStayJunction, g.rearAxle, 'frame-stay-thin')}
  {@render seg(g.bb, g.seatTubeTop, 'frame-tube')}
  {@render seg(g.bb, g.headTubeBottom, 'frame-tube frame-tube-strong')}
  {@render seg(g.seatTubeTop, g.topTubeHead, 'frame-tube frame-top-tube')}
  {@render seg(g.headTubeBottom, g.headTubeTop, 'frame-head-tube')}
  {#if g.params.headsetLowerStack > 0}
    {@render seg(g.headTubeBottom, g.forkCrown, 'frame-headset-lower')}
  {/if}
  <path class="frame-fork" d={bikeDetails.forkPath} />
  <circle class="bb-shell" cx={round(g.bb.x)} cy={round(-g.bb.y)} r="27" />

  <!-- Seatpost and saddle -->
  {@render seg(g.seatTubeTop, g.seatpostClamp, 'frame-seatpost')}
  <circle
    class="saddle-clamp"
    cx={round(g.seatpostClamp.x)}
    cy={round(-g.seatpostClamp.y)}
    r="9"
  />
  <path class="saddle-shape" d={bikeDetails.saddlePath} />
  <path class="saddle-highlight" d={bikeDetails.saddleHighlightPath} />

  <!-- Spacers, stem, and drop bar -->
  {#if g.params.headsetSpacer > 0}
    {@render seg(g.headTubeTop, g.stemClamp, 'frame-spacers')}
  {/if}
  {#each bikeDetails.spacerTicks as tick, index (index)}
    {@render seg(tick[0], tick[1], 'frame-spacer-tick')}
  {/each}
  {@render seg(g.stemClamp, g.barClamp, 'frame-stem')}
  <path class="bar-curve" d={bikeDetails.dropPath} />
  <path class="bar-hood" d={bikeDetails.hoodPath} />
  <path class="bar-lever" d={bikeDetails.leverPath} />
  <circle
    class="clamp-dot"
    cx={round(g.stemClamp.x)}
    cy={round(-g.stemClamp.y)}
    r="17"
  />
  <circle
    class="clamp-dot"
    cx={round(g.barClamp.x)}
    cy={round(-g.barClamp.y)}
    r="17"
  />

  <!-- Chain, chainring, and spider -->
  {@render seg({ x: g.bb.x, y: g.bb.y + RING_RADIUS }, { x: g.rearAxle.x, y: g.rearAxle.y + COG_RADIUS }, 'chain-line')}
  {@render seg({ x: g.bb.x, y: g.bb.y - RING_RADIUS }, { x: g.rearAxle.x, y: g.rearAxle.y - COG_RADIUS }, 'chain-line')}
  <circle class="chainring-teeth" cx={round(g.bb.x)} cy={round(-g.bb.y)} r={TEETH_RADIUS} />
  <circle class="chainring" cx={round(g.bb.x)} cy={round(-g.bb.y)} r={RING_RADIUS} />
  <circle class="chainring-inner" cx={round(g.bb.x)} cy={round(-g.bb.y)} r="79" />
  {#each bikeDetails.spiderArms as spider, index (index)}
    {@render seg(spider[0], spider[1], 'chainring-spider')}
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
