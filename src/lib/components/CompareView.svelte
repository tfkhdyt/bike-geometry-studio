<script lang="ts">
  import { onDestroy } from 'svelte'
  import BikeCanvas from './BikeCanvas.svelte'
  import DifferenceOverlay from './DifferenceOverlay.svelte'
  import Icon from './Icon.svelte'
  import PlaybackToolbar from './PlaybackToolbar.svelte'
  import {
    DIFFERENCE_MAGNIFICATION,
    buildCompareSide,
    buildSwitchFrame,
    type CompareSide,
    type CompareSideId,
    type SwitchFrame,
  } from '../compare'
  import type { SavedSetupRecord } from '../setups'
  import { getWheelStandard } from '../geometry'
  import type { FitMetricId, RiderInputs } from '../fit'
  import {
    MM_PER_INCH,
    formatFitAngle,
    formatFitLength,
    formatNumber,
    roundTo,
    type UnitSystem,
  } from '../units'

  interface Props {
    setups: Record<CompareSideId, SavedSetupRecord>
    units: UnitSystem
    rider: RiderInputs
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
    onEdit: (id: CompareSideId) => void
  }

  let {
    setups,
    units,
    rider,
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

  type RowKind = 'length' | 'angle'
  type PreviewMode = 'side-by-side' | 'switch'

  interface CompareRow {
    key: string
    label: string
    a: string
    b: string
    delta: string
    changed: boolean
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const sideA = $derived(buildCompareSide('A', setups.A, units, rider))
  const sideB = $derived(buildCompareSide('B', setups.B, units, rider))
  const sides = $derived([sideA, sideB] as const)
  const switchPreviewAvailable = $derived(sideA.model !== null && sideB.model !== null)

  let previewMode = $state<PreviewMode>('side-by-side')
  let switchSideId = $state<CompareSideId>('A')
  let morphPreview = $state.raw<SwitchFrame | null>(null)
  let emphasizeDifferences = $state(true)
  let switchSequence = $state(0)
  let switchT = 0
  let morphFrame: number | undefined

  const activeSide = $derived(switchSideId === 'A' ? sideA : sideB)
  const otherSide = $derived(switchSideId === 'A' ? sideB : sideA)

  function frameForSide(side: CompareSide): SwitchFrame | null {
    return side.model ? { geometry: side.model.bike, model: side.model } : null
  }

  const switchFrame = $derived(morphPreview ?? frameForSide(activeSide))
  const ghostFrame = $derived(frameForSide(otherSide))

  function cancelMorph(): void {
    if (morphFrame !== undefined) {
      cancelAnimationFrame(morphFrame)
      morphFrame = undefined
    }
  }

  function easeInOutCubic(value: number): number {
    return value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2
  }

  function selectPreviewMode(mode: PreviewMode): void {
    if (mode === previewMode) return
    if (mode === 'switch' && !switchPreviewAvailable) return
    cancelMorph()
    previewMode = mode
    if (mode === 'switch') {
      switchSideId = 'A'
      switchT = 0
      morphPreview = null
    }
  }

  function animateMorph(fromT: number, toT: number): void {
    cancelMorph()
    if (prefersReducedMotion || fromT === toT) {
      switchT = toT
      morphPreview = null
      return
    }

    const duration = 600 * Math.abs(toT - fromT)
    const started = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - started) / duration))
      switchT = fromT + (toT - fromT) * easeInOutCubic(progress)
      const frame = buildSwitchFrame(sideA, sideB, switchT)
      if (frame) morphPreview = frame

      if (progress < 1) {
        morphFrame = requestAnimationFrame(step)
      } else {
        switchT = toT
        morphPreview = null
        morphFrame = undefined
      }
    }
    morphFrame = requestAnimationFrame(step)
  }

  function toggleSwitch(): void {
    if (!switchPreviewAvailable) return
    const nextId: CompareSideId = switchSideId === 'A' ? 'B' : 'A'
    switchSideId = nextId
    switchSequence += 1
    animateMorph(switchT, nextId === 'B' ? 1 : 0)
  }

  onDestroy(cancelMorph)

  function formatLengthValue(mm: number): string {
    if (units === 'imperial') return `${formatNumber(mm / MM_PER_INCH, 2)} in`
    return `${formatNumber(mm, 1)} mm`
  }

  function formatAngleValue(deg: number): string {
    return `${formatNumber(deg, 1)}°`
  }

  function signedNumber(value: number, decimals: number): string {
    const rounded = roundTo(value, decimals)
    if (rounded === 0) return '0'
    return `${rounded > 0 ? '+' : '-'}${formatNumber(Math.abs(rounded), decimals)}`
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

    let aText: string
    let bText: string
    let deltaDecimals: number
    let deltaSuffix: string
    let factor: number

    if (kind === 'length') {
      const format = outcome
        ? (value: number) => formatFitLength(value, units)
        : formatLengthValue
      aText = format(a)
      bText = format(b)
      if (outcome) {
        deltaDecimals = units === 'imperial' ? 2 : 0
        deltaSuffix = units === 'imperial' ? ' in' : ' mm'
        factor = units === 'imperial' ? MM_PER_INCH : 1
      } else {
        deltaDecimals = units === 'imperial' ? 2 : 1
        deltaSuffix = units === 'imperial' ? ' in' : ' mm'
        factor = units === 'imperial' ? MM_PER_INCH : 1
      }
    } else {
      const format = outcome ? formatFitAngle : formatAngleValue
      aText = format(a)
      bText = format(b)
      deltaDecimals = 1
      deltaSuffix = '°'
      factor = 1
    }

    const aDisplay = roundTo(a / factor, deltaDecimals)
    const bDisplay = roundTo(b / factor, deltaDecimals)
    const deltaDisplay = roundTo(bDisplay - aDisplay, deltaDecimals)
    const changed = aDisplay !== bDisplay

    return {
      key,
      label,
      a: aText,
      b: bText,
      delta: changed ? `${signedNumber(deltaDisplay, deltaDecimals)}${deltaSuffix}` : 'same',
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
      makeRow('length', 'frameStack', 'Frame stack', a.geometry.frameStack, b.geometry.frameStack),
      makeRow('length', 'frameReach', 'Frame reach', a.geometry.frameReach, b.geometry.frameReach),
      makeRow('length', 'bbDrop', 'BB drop', a.geometry.bbDrop, b.geometry.bbDrop),
      makeRow('length', 'chainstayLength', 'Chainstay length', a.geometry.chainstayLength, b.geometry.chainstayLength),
      makeRow('length', 'wheelbase', 'Wheelbase', a.geometry.wheelbase, b.geometry.wheelbase),
      makeRow('angle', 'stemAngle', 'Stem angle', a.geometry.stemAngle, b.geometry.stemAngle),
      makeRow('length', 'stemLength', 'Stem length', a.geometry.stemLength, b.geometry.stemLength),
      makeRow('length', 'headsetSpacer', 'Headset spacer', a.geometry.headsetSpacer, b.geometry.headsetSpacer),
      makeRow('length', 'crankLength', 'Crank length', a.geometry.crankLength, b.geometry.crankLength),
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
      makeRow('length', 'headsetLowerStack', 'Headset lower stack', a.headsetLowerStack, b.headsetLowerStack),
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
      makeRow('length', 'forkLength', 'Fork length (axle to crown)', bikeA?.forkLength ?? null, bikeB?.forkLength ?? null, true),
      makeRow('length', 'forkOffset', 'Fork offset', bikeA?.forkOffset ?? null, bikeB?.forkOffset ?? null, true),
      makeRow('length', 'wheelRadius', 'Wheel radius', bikeA?.wheelRadius ?? null, bikeB?.wheelRadius ?? null, true),
      makeRow('length', 'effectiveTopTube', 'Effective top tube', bikeA?.effectiveTopTube ?? null, bikeB?.effectiveTopTube ?? null, true),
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
            <th scope="col">
              <span class="compare-table-side">
                <span class="side-badge side-badge-sm">A</span>
                <span class="compare-table-side-name">{sideA.name}</span>
              </span>
            </th>
            <th scope="col">
              <span class="compare-table-side">
                <span class="side-badge side-badge-sm side-badge-b">B</span>
                <span class="compare-table-side-name">{sideB.name}</span>
              </span>
            </th>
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
      <p class="eyebrow">Setup comparison</p>
      <h1 class="compare-view-title" id="compare-heading">{sideA.name} vs {sideB.name}</h1>
      <p class="compare-view-sub">
        {#if previewMode === 'side-by-side'}
          Both drawings share the same crank angle. Tables use {units === 'metric' ? 'metric' : 'imperial'}
          display units; delta is B minus A.
        {:else}
          Use Switch to morph between setups. {emphasizeDifferences
            ? `Arrows are magnified ${DIFFERENCE_MAGNIFICATION}× and labels show true distances.`
            : ''}
          Tables use {units === 'metric' ? 'metric' : 'imperial'} display units; delta is B minus A.
        {/if}
      </p>
    </div>
    <div class="compare-view-actions">
      <div class="preview-mode-toggle" role="group" aria-label="Preview mode">
        <button
          type="button"
          class:active={previewMode === 'side-by-side'}
          aria-pressed={previewMode === 'side-by-side'}
          onclick={() => selectPreviewMode('side-by-side')}
        >
          <Icon name="compare" size={15} />
          <span>Side by side</span>
        </button>
        <button
          type="button"
          class:active={previewMode === 'switch'}
          aria-pressed={previewMode === 'switch'}
          disabled={!switchPreviewAvailable}
          title={switchPreviewAvailable
            ? 'Switch between setup drawings with animation'
            : 'Both setups must be drawable to use Switch preview'}
          onclick={() => selectPreviewMode('switch')}
        >
          <Icon name="switch" size={15} />
          <span>Switch preview</span>
        </button>
      </div>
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

  {#if !switchPreviewAvailable}
    <p class="compare-mode-note" role="status">
      Switch preview needs two drawable setups. Side by side stays available.
    </p>
  {/if}

  {#if previewMode === 'side-by-side'}
    <div class="compare-drawings">
      {#each sides as side (side.id)}
        <article class="compare-side" aria-labelledby={`compare-${side.id}-title`}>
          <header class="compare-side-head">
            <span class={`side-badge side-badge-${side.id.toLowerCase()}`}>{side.id}</span>
            <div class="compare-side-title">
              <h2 id={`compare-${side.id}-title`}>{side.name}</h2>
              <p>{side.summary}</p>
            </div>
            <button
              type="button"
              class="side-btn"
              aria-label={`Edit setup ${side.id}`}
              onclick={() => onEdit(side.id)}
            >
              Edit {side.id}
            </button>
          </header>
          <div class="canvas-area compare-canvas">
            <div class="sheet-marks" aria-hidden="true">
              <span>{side.id} / side elevation</span>
              <span>{units === 'metric' ? 'Units / mm' : 'Units / in'}</span>
            </div>
            {#if side.model}
              <BikeCanvas
                geometry={side.model.bike}
                model={side.model}
                {crankAngle}
                {showCallouts}
                {units}
                anchorGround
              />
            {:else}
              <div class="canvas-error" role="alert">
                <div class="error-icon"><Icon name="warning" size={24} /></div>
                <div class="error-copy">
                  <h2>{side.name} cannot be drawn</h2>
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
  {:else}
    <article class="compare-side compare-switch-side" aria-labelledby="compare-switch-title">
      <header class="compare-side-head">
        <span class={`side-badge side-badge-${activeSide.id.toLowerCase()}`}>{activeSide.id}</span>
        <div class="compare-side-title">
          <h2 id="compare-switch-title">{activeSide.name}</h2>
          <p>{activeSide.summary}</p>
        </div>
        <div class="compare-switch-actions">
          <button
            type="button"
            class="switch-btn"
            aria-label={`Switch to setup ${otherSide.id}: ${otherSide.name}`}
            onclick={toggleSwitch}
          >
            <Icon name="switch" size={15} />
            <span>Switch to {otherSide.id}</span>
          </button>
          <button
            type="button"
            class="toggle-btn switch-emphasis-btn"
            class:active={emphasizeDifferences}
            aria-pressed={emphasizeDifferences}
            title={emphasizeDifferences
              ? 'Hide the other setup ghost and magnified difference arrows'
              : 'Show the other setup ghost and magnified difference arrows'}
            onclick={() => {
              emphasizeDifferences = !emphasizeDifferences
              switchSequence += 1
            }}
          >
            <Icon name="magnify" size={14} />
            <span>Emphasize changes</span>
          </button>
          <button
            type="button"
            class="side-btn"
            aria-label={`Edit setup ${activeSide.id}`}
            onclick={() => onEdit(activeSide.id)}
          >
            Edit setup
          </button>
        </div>
      </header>
      <div class="canvas-area compare-canvas">
        <div class="sheet-marks" aria-hidden="true">
          <span>{activeSide.id} / {activeSide.name} / side elevation</span>
          <span>{units === 'metric' ? 'Units / mm' : 'Units / in'}</span>
        </div>
        {#if emphasizeDifferences && ghostFrame}
          <div class="switch-ghost" aria-hidden="true">
            <BikeCanvas
              geometry={ghostFrame.geometry}
              model={ghostFrame.model}
              {crankAngle}
              showCallouts={false}
              {units}
              anchorGround
            />
          </div>
        {/if}
        {#if switchFrame}
          <BikeCanvas
            geometry={switchFrame.geometry}
            model={switchFrame.model}
            {crankAngle}
            {showCallouts}
            {units}
            anchorGround
          />
        {:else}
          <div class="canvas-error" role="alert">
            <div class="error-icon"><Icon name="warning" size={24} /></div>
            <div class="error-copy">
              <h2>{activeSide.name} cannot be drawn</h2>
              {#each activeSide.errors as message, index (index)}
                <p>{message}</p>
              {/each}
              <p class="error-hint">Switch back to Side by side to inspect each setup.</p>
            </div>
          </div>
        {/if}
        {#if emphasizeDifferences}
          {#key switchSequence}
            <DifferenceOverlay {sideA} {sideB} {units} />
          {/key}
          <div class="difference-legend" aria-hidden="true">
            <span>A → B</span>
            <span>Ghost = other setup</span>
            <span>Arrows ×{DIFFERENCE_MAGNIFICATION}</span>
            <span>Labels = true distance</span>
          </div>
        {/if}
      </div>
    </article>
  {/if}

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
      {@render comparisonTable('Frame inputs', inputRows, 'compare-inputs-title')}
    </div>
    <div class="compare-table-column">
      {@render comparisonTable('Assumptions', assumptionRows, 'compare-assumptions-title')}
      {@render comparisonTable('Solved geometry & fit', outcomeRows, 'compare-outcomes-title')}
    </div>
  </div>
</section>
