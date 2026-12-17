<script lang="ts">
  import BikeCanvas from './BikeCanvas.svelte'
  import Icon from './Icon.svelte'
  import PlaybackToolbar from './PlaybackToolbar.svelte'
  import {
    buildCompareSide,
    type CompareSide,
    type CompareSlotId,
    type SavedSetup,
  } from '../compare'
  import { getWheelStandard } from '../geometry'
  import type { FitMetricId } from '../fit'
  import {
    MM_PER_CM,
    MM_PER_INCH,
    formatFitAngle,
    formatFitLength,
    formatNumber,
    roundTo,
    type UnitSystem,
  } from '../units'

  interface Props {
    slots: Record<CompareSlotId, SavedSetup>
    units: UnitSystem
    crankAngle: number
    crankDisplay: number
    playing: boolean
    cadence: number
    showCallouts: boolean
    onTogglePlay: () => void
    onCadenceChange: (value: number) => void
    onCrankChange: (value: number) => void
    onToggleCallouts: () => void
    onBack: () => void
    onEdit: (id: CompareSlotId) => void
  }

  let {
    slots,
    units,
    crankAngle,
    crankDisplay,
    playing,
    cadence,
    showCallouts,
    onTogglePlay,
    onCadenceChange,
    onCrankChange,
    onToggleCallouts,
    onBack,
    onEdit,
  }: Props = $props()

  type RowKind = 'length' | 'angle' | 'rider'

  interface CompareRow {
    key: string
    label: string
    a: string
    b: string
    delta: string
    changed: boolean
  }

  const sideA = $derived(buildCompareSide('A', slots.A, units))
  const sideB = $derived(buildCompareSide('B', slots.B, units))
  const sides = $derived([sideA, sideB] as const)

  function formatLengthValue(mm: number): string {
    if (units === 'imperial') return `${formatNumber(mm / MM_PER_INCH, 2)} in`
    return `${formatNumber(mm, 1)} mm`
  }

  function formatAngleValue(deg: number): string {
    return `${formatNumber(deg, 1)}°`
  }

  function formatRiderValue(mm: number): string {
    if (units === 'imperial') return `${formatNumber(mm / MM_PER_INCH, 1)} in`
    return `${formatNumber(mm / MM_PER_CM, 1)} cm`
  }

  function signedNumber(value: number, decimals: number): string {
    const rounded = roundTo(value, decimals)
    if (rounded === 0) return '0'
    return `${rounded > 0 ? '+' : '-'}${formatNumber(Math.abs(rounded), decimals)}`
  }

  function deltaLength(mm: number): string {
    if (units === 'imperial') return `${signedNumber(mm / MM_PER_INCH, 2)} in`
    return `${signedNumber(mm, 1)} mm`
  }

  function deltaAngle(deg: number): string {
    return `${signedNumber(deg, 1)}°`
  }

  function deltaRider(mm: number): string {
    if (units === 'imperial') return `${signedNumber(mm / MM_PER_INCH, 1)} in`
    return `${signedNumber(mm / MM_PER_CM, 1)} cm`
  }

  function makeRow(
    kind: RowKind,
    key: string,
    label: string,
    a: number | null,
    b: number | null,
    outcome = false,
  ): CompareRow {
    if (a === null || b === null) {
      return { key, label, a: 'n/a', b: 'n/a', delta: 'n/a', changed: false }
    }

    const changed = Math.abs(b - a) > 1e-6
    let aText: string
    let bText: string
    let deltaText: string

    if (kind === 'length') {
      const format = outcome
        ? (value: number) => formatFitLength(value, units)
        : formatLengthValue
      aText = format(a)
      bText = format(b)
      deltaText = deltaLength(b - a)
    } else if (kind === 'angle') {
      const format = outcome ? formatFitAngle : formatAngleValue
      aText = format(a)
      bText = format(b)
      deltaText = deltaAngle(b - a)
    } else {
      aText = formatRiderValue(a)
      bText = formatRiderValue(b)
      deltaText = deltaRider(b - a)
    }

    return {
      key,
      label,
      a: aText,
      b: bText,
      delta: changed ? deltaText : 'same',
      changed,
    }
  }

  const inputRows = $derived.by((): CompareRow[] => {
    const a = sideA.saved
    const b = sideB.saved
    return [
      makeRow('length', 'seatTubeLength', 'Seat tube length', a.geometry.seatTubeLength, b.geometry.seatTubeLength),
      makeRow('angle', 'seatTubeAngle', 'Seat tube angle', a.geometry.seatTubeAngle, b.geometry.seatTubeAngle),
      makeRow('length', 'headTubeLength', 'Head tube length', a.geometry.headTubeLength, b.geometry.headTubeLength),
      makeRow('angle', 'headTubeAngle', 'Head tube angle', a.geometry.headTubeAngle, b.geometry.headTubeAngle),
      makeRow('length', 'effectiveTopTube', 'Effective top tube', a.geometry.effectiveTopTube, b.geometry.effectiveTopTube),
      makeRow('length', 'bbDrop', 'BB drop', a.geometry.bbDrop, b.geometry.bbDrop),
      makeRow('length', 'chainstayLength', 'Chainstay length', a.geometry.chainstayLength, b.geometry.chainstayLength),
      makeRow('length', 'wheelbase', 'Wheelbase', a.geometry.wheelbase, b.geometry.wheelbase),
      makeRow('angle', 'stemAngle', 'Stem angle', a.geometry.stemAngle, b.geometry.stemAngle),
      makeRow('length', 'stemLength', 'Stem length', a.geometry.stemLength, b.geometry.stemLength),
      makeRow('length', 'headsetSpacer', 'Headset spacer', a.geometry.headsetSpacer, b.geometry.headsetSpacer),
      makeRow('length', 'crankLength', 'Crank length', a.geometry.crankLength, b.geometry.crankLength),
      makeRow('rider', 'riderHeight', 'Rider height', a.rider.height, b.rider.height),
      makeRow('rider', 'riderInseam', 'Inseam length', a.rider.inseam, b.rider.inseam),
    ]
  })

  const assumptionRows = $derived.by((): CompareRow[] => {
    const a = sideA.saved.advanced
    const b = sideB.saved.advanced
    const wheelA = getWheelStandard(a.wheelStandard).label
    const wheelB = getWheelStandard(b.wheelStandard).label
    const wheelChanged = a.wheelStandard !== b.wheelStandard
    return [
      {
        key: 'wheelStandard',
        label: 'Wheel standard',
        a: wheelA,
        b: wheelB,
        delta: wheelChanged ? 'changed' : 'same',
        changed: wheelChanged,
      },
      makeRow('length', 'tireWidth', 'Tire width', a.tireWidth, b.tireWidth),
      makeRow('length', 'forkLength', 'Fork length', a.forkLength, b.forkLength),
      makeRow('length', 'hoodForward', 'Hood forward offset', a.hoodForward, b.hoodForward),
      makeRow('length', 'hoodRise', 'Hood rise', a.hoodRise, b.hoodRise),
    ]
  })

  const outcomeRows = $derived.by((): CompareRow[] => {
    const metricA = (id: FitMetricId) =>
      sideA.model?.metrics.find((metric) => metric.id === id)?.value ?? null
    const metricB = (id: FitMetricId) =>
      sideB.model?.metrics.find((metric) => metric.id === id)?.value ?? null
    const bikeA = sideA.model?.bike ?? null
    const bikeB = sideB.model?.bike ?? null

    return [
      makeRow('length', 'forkOffset', 'Fork offset', bikeA?.forkOffset ?? null, bikeB?.forkOffset ?? null, true),
      makeRow('length', 'wheelRadius', 'Wheel radius', bikeA?.wheelRadius ?? null, bikeB?.wheelRadius ?? null, true),
      makeRow('length', 'stack', 'Stack', bikeA?.stack ?? null, bikeB?.stack ?? null, true),
      makeRow('length', 'reach', 'Reach', bikeA?.reach ?? null, bikeB?.reach ?? null, true),
      makeRow('length', 'barDrop', 'Bar drop', metricA('barDrop'), metricB('barDrop'), true),
      makeRow('length', 'saddleReach', 'Saddle-to-hood reach', metricA('reach'), metricB('reach'), true),
      makeRow('angle', 'kneeBottom', 'Knee at bottom', metricA('kneeBottom'), metricB('kneeBottom'), true),
      makeRow('angle', 'hipTop', 'Hip at top', metricA('hipTop'), metricB('hipTop'), true),
      makeRow('angle', 'backAngle', 'Back angle', metricA('backAngle'), metricB('backAngle'), true),
      makeRow('angle', 'elbowAngle', 'Elbow angle', metricA('elbowAngle'), metricB('elbowAngle'), true),
      makeRow('length', 'saddleHeight', 'Saddle height', metricA('saddleHeight'), metricB('saddleHeight'), true),
      makeRow('length', 'saddleForeAft', 'Saddle fore/aft', metricA('saddleForeAft'), metricB('saddleForeAft'), true),
    ]
  })

  function changedLabel(rows: CompareRow[]): string {
    const count = rows.filter((row) => row.changed).length
    return count === 0 ? 'No changes' : `${count} changed`
  }

  function sideCanvasLabel(side: CompareSide): string {
    return `Setup ${side.id}`
  }
</script>

{#snippet comparisonTable(title: string, rows: CompareRow[], headingId: string)}
  <div class="compare-table-card">
    <div class="compare-table-head">
      <h3 id={headingId}>{title}</h3>
      <span>{changedLabel(rows)}</span>
    </div>
    <div class="compare-table-wrap">
      <table class="compare-table" aria-labelledby={headingId}>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col"><span class="slot-badge slot-badge-sm slot-badge-a">A</span></th>
            <th scope="col"><span class="slot-badge slot-badge-sm slot-badge-b">B</span></th>
            <th scope="col">B - A</th>
          </tr>
        </thead>
        <tbody>
          {#each rows as row (row.key)}
            <tr class:is-changed={row.changed}>
              <th scope="row">{row.label}</th>
              <td>{row.a}</td>
              <td>{row.b}</td>
              <td class="delta-cell" class:is-same={!row.changed}>{row.delta}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/snippet}

<section class="compare-view" aria-labelledby="compare-heading">
  <div class="compare-view-head">
    <div>
      <p class="eyebrow">A/B comparison</p>
      <h1 class="compare-view-title" id="compare-heading">Setup A vs Setup B</h1>
      <p class="compare-view-sub">
        Both drawings share the same crank angle. Tables use {units === 'metric' ? 'metric' : 'imperial'}
        display units; delta is B minus A.
      </p>
    </div>
    <div class="compare-view-actions">
      <button
        type="button"
        class="toggle-btn"
        class:active={showCallouts}
        aria-pressed={showCallouts}
        onclick={onToggleCallouts}
      >
        <Icon name="ruler" size={16} />
        <span>Dimensions</span>
      </button>
      <button type="button" class="btn btn-dark" onclick={onBack}>
        <Icon name="arrowLeft" size={16} />
        <span>Back to editor</span>
      </button>
    </div>
  </div>

  <div class="compare-drawings">
    {#each sides as side (side.id)}
      <article class="compare-side" aria-labelledby={`compare-${side.id}-title`}>
        <header class="compare-side-head">
          <span class={`slot-badge slot-badge-${side.id.toLowerCase()}`}>{side.id}</span>
          <div class="compare-side-title">
            <h2 id={`compare-${side.id}-title`}>{side.title}</h2>
            <p>{side.summary}</p>
          </div>
          <button
            type="button"
            class="slot-btn"
            aria-label={`Edit setup ${side.id}`}
            onclick={() => onEdit(side.id)}
          >
            Edit {side.id}
          </button>
        </header>
        <div class="canvas-area compare-canvas">
          <div class="sheet-marks" aria-hidden="true">
            <span>Setup {side.id} / side elevation</span>
            <span>{units === 'metric' ? 'Units / mm' : 'Units / in'}</span>
          </div>
          {#if side.model}
            <BikeCanvas
              geometry={side.model.bike}
              model={side.model}
              {crankAngle}
              {showCallouts}
              {units}
            />
          {:else}
            <div class="canvas-error" role="alert">
              <div class="error-icon"><Icon name="warning" size={24} /></div>
              <div class="error-copy">
                <h2>{sideCanvasLabel(side)} cannot be drawn</h2>
                {#each side.errors as message, index (index)}
                  <p>{message}</p>
                {/each}
                <p class="error-hint">Edit this setup and save it again once the inputs are valid.</p>
              </div>
            </div>
          {/if}
        </div>
      </article>
    {/each}
  </div>

  <div class="compare-playback">
    <PlaybackToolbar
      {playing}
      {cadence}
      {crankDisplay}
      {onTogglePlay}
      {onCadenceChange}
      {onCrankChange}
    />
  </div>

  <div class="compare-tables">
    <div class="compare-table-column">
      {@render comparisonTable('Frame & rider inputs', inputRows, 'compare-inputs-title')}
    </div>
    <div class="compare-table-column">
      {@render comparisonTable('Assumptions', assumptionRows, 'compare-assumptions-title')}
      {@render comparisonTable('Solved geometry & fit', outcomeRows, 'compare-outcomes-title')}
    </div>
  </div>
</section>
