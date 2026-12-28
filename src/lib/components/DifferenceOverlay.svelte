<script lang="ts">
  import { DRAWING_VIEW, GROUND_ANCHOR_Y, type Vec2 } from '../geometry'
  import {
    DIFFERENCE_MAGNIFICATION,
    buildDifferenceAnchors,
    type CompareSide,
    type DifferenceAnchor,
    type DifferenceAnchorId,
  } from '../compare'
  import { clamp, formatCalloutLength, type UnitSystem } from '../units'

  interface Props {
    sideA: CompareSide
    sideB: CompareSide
    units: UnitSystem
  }

  let { sideA, sideB, units }: Props = $props()

  interface Pill {
    x: number
    y: number
    width: number
    height: number
  }

  interface DifferenceMarker {
    anchor: DifferenceAnchor
    value: string
    start: Vec2
    end: Vec2
    line: string
    head: string
    pill: Pill
  }

  const MAX_ARROW_LENGTH = 360
  const ARROW_HEAD_LENGTH = 30
  const ARROW_HEAD_HALF_WIDTH = 18
  const PILL_HEIGHT = 80
  const BELOW_ANCHORS: ReadonlySet<DifferenceAnchorId> = new Set([
    'headTube',
    'bb',
    'frontAxle',
    'rearAxle',
  ])

  const round = (value: number, decimals = 2): number => {
    const factor = 10 ** decimals
    return Math.round((value + Number.EPSILON) * factor) / factor
  }

  /**
   * Convert a ground-relative setup point to the shared ground-anchored SVG
   * frame. World y points up, SVG y points down.
   */
  function toSvg(point: Vec2): Vec2 {
    return { x: point.x, y: -point.y - GROUND_ANCHOR_Y }
  }

  const markers = $derived.by((): DifferenceMarker[] => {
    const anchors = buildDifferenceAnchors(sideA, sideB)
    return anchors.map((anchor) => {
      const start = toSvg(anchor.a)
      const end = toSvg(anchor.b)
      const screenDx = end.x - start.x
      const screenDy = end.y - start.y
      const ux = screenDx / anchor.distance
      const uy = screenDy / anchor.distance
      const arrowLength = Math.min(anchor.distance * DIFFERENCE_MAGNIFICATION, MAX_ARROW_LENGTH)
      const tip: Vec2 = {
        x: start.x + ux * arrowLength,
        y: start.y + uy * arrowLength,
      }
      const base: Vec2 = {
        x: tip.x - ux * ARROW_HEAD_LENGTH,
        y: tip.y - uy * ARROW_HEAD_LENGTH,
      }
      const wingA: Vec2 = {
        x: base.x - uy * ARROW_HEAD_HALF_WIDTH,
        y: base.y + ux * ARROW_HEAD_HALF_WIDTH,
      }
      const wingB: Vec2 = {
        x: base.x + uy * ARROW_HEAD_HALF_WIDTH,
        y: base.y - ux * ARROW_HEAD_HALF_WIDTH,
      }

      const value = formatCalloutLength(anchor.distance, units, 1)
      const name = anchor.label.toUpperCase()
      const width = Math.max(name.length * 15.5, value.length * 19.5) + 42
      const placeBelow = BELOW_ANCHORS.has(anchor.id)
      const pill: Pill = {
        x: clamp(
          tip.x + (placeBelow ? 18 : 24),
          DRAWING_VIEW.minX + 18,
          DRAWING_VIEW.maxX - width - 18,
        ),
        y: clamp(
          placeBelow ? tip.y + 18 : tip.y - PILL_HEIGHT - 20,
          DRAWING_VIEW.minY + 28,
          DRAWING_VIEW.maxY - PILL_HEIGHT - 28,
        ),
        width,
        height: PILL_HEIGHT,
      }

      return {
        anchor,
        value,
        start,
        end,
        line: `M ${round(start.x)} ${round(start.y)} L ${round(base.x)} ${round(base.y)}`,
        head: `M ${round(tip.x)} ${round(tip.y)} L ${round(wingA.x)} ${round(wingA.y)} L ${round(wingB.x)} ${round(wingB.y)} Z`,
        pill,
      }
    })
  })

  const overlayLabel = $derived(
    markers.length === 0
      ? `No tracked point moved between ${sideA.name} and ${sideB.name}.`
      : `Ground-anchored differences from ${sideA.name} to ${sideB.name}: ${markers
          .map((marker) => `${marker.anchor.label} ${marker.value}`)
          .join(', ')}. Arrows are magnified ${DIFFERENCE_MAGNIFICATION} times; labels show true distances.`,
  )
</script>

<svg
  class="bike-svg difference-overlay"
  viewBox={DRAWING_VIEW.viewBox}
  preserveAspectRatio="xMidYMid meet"
  role="img"
  aria-label={overlayLabel}
>
  {#each markers as marker (marker.anchor.id)}
    <g class="difference-marker">
      <circle
        class="difference-anchor-start"
        cx={round(marker.start.x)}
        cy={round(marker.start.y)}
        r="12"
      />
      <circle
        class="difference-anchor-end"
        cx={round(marker.end.x)}
        cy={round(marker.end.y)}
        r="9"
      />
      <path class="difference-arrow-halo" d={marker.line} />
      <path class="difference-arrow" d={marker.line} />
      <path class="difference-arrow-head" d={marker.head} />
      <g
        class="difference-label"
        transform={`translate(${round(marker.pill.x)} ${round(marker.pill.y)})`}
      >
        <rect
          class="difference-label-bg"
          width={round(marker.pill.width)}
          height={marker.pill.height}
          rx="14"
        />
        <rect class="difference-label-stripe" width="8" height={marker.pill.height} rx="4" />
        <text class="difference-label-name" x="24" y="29">
          {marker.anchor.label.toUpperCase()}
        </text>
        <text class="difference-label-value" x="24" y="65">
          {marker.value}
        </text>
      </g>
    </g>
  {/each}
</svg>
