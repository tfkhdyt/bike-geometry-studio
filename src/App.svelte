<script lang="ts">
  import { onDestroy } from 'svelte'
  import BikeCanvas from './lib/components/BikeCanvas.svelte'
  import CompareView from './lib/components/CompareView.svelte'
  import FitCards from './lib/components/FitCards.svelte'
  import Icon from './lib/components/Icon.svelte'
  import InputField from './lib/components/InputField.svelte'
  import PlaybackToolbar from './lib/components/PlaybackToolbar.svelte'
  import {
    COMPARE_SLOT_IDS,
    COMPARE_STORAGE_KEY,
    createEmptySlots,
    getSavedSlotSummary,
    getSavedSlotTitle,
    parseCompareSlots,
    savedSetupToState,
    serializeCompareSlots,
    toSavedSetup,
    type CompareSlots,
    type CompareSlotId,
  } from './lib/compare'
  import {
    FIELD_LIMITS,
    WHEEL_STANDARDS,
    isWheelStandardId,
    solveGeometry,
    type AdvancedNumericField,
    type FrameGeometry,
  } from './lib/geometry'
  import { buildRiderModel, type RiderInputs } from './lib/fit'
  import {
    PRESETS,
    applyPreset,
    createDefaultState,
    getActivePreset,
    getPreset,
    getMaxSaddleHeight,
    getRiderError,
    getTargetSaddleHeight,
    toGeometryParams,
    type PresetId,
    type SetupState,
  } from './lib/setup'
  import { decodeSetupFromSearch, encodeSetupForUrl } from './lib/urlState'
  import {
    formatCalloutLength,
    formatFeetInches,
    formatFitLength,
    formatRiderHeight,
    formatRiderInseam,
    type UnitSystem,
  } from './lib/units'

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const initialSearch = typeof window !== 'undefined' ? window.location.search : ''

  function loadSavedCompareSlots(): CompareSlots {
    if (typeof window === 'undefined') return createEmptySlots()
    try {
      return parseCompareSlots(window.localStorage.getItem(COMPARE_STORAGE_KEY))
    } catch {
      return createEmptySlots()
    }
  }

  let setup: SetupState = $state(decodeSetupFromSearch(initialSearch))
  let playing = $state(!prefersReducedMotion)
  let cadence = $state(80)
  let crankAngle = $state(0)
  let showCallouts = $state(true)
  let compareSlots = $state<CompareSlots>(loadSavedCompareSlots())
  let compareMode = $state(false)
  let copyState = $state<'idle' | 'copied' | 'failed'>('idle')
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const geometryParams = $derived(toGeometryParams(setup))
  const geometryResult = $derived(solveGeometry(geometryParams))
  const riderError = $derived(getRiderError(setup.rider))
  const geometry = $derived(geometryResult.ok ? geometryResult.geometry : null)
  const riderModel = $derived(
    geometry && riderError === null ? buildRiderModel(geometry, setup.rider) : null,
  )
  const errors = $derived([
    ...(geometryResult.ok ? [] : geometryResult.errors),
    ...(riderError ? [riderError] : []),
  ])

  const activePreset = $derived(getActivePreset(setup))
  const setupName = $derived(activePreset?.name ?? 'Custom setup')
  const setupSummary = $derived(
    activePreset?.summary ?? 'Edited from a preset, inputs no longer match a saved setup',
  )

  const maxSaddleHeight = $derived(getMaxSaddleHeight(setup))
  const targetSaddle = $derived(getTargetSaddleHeight(setup))
  const targetSaddleForeAft = $derived(geometryParams.saddleForeAft)
  const saddleOverrideActive = $derived(setup.saddleOverride !== null)
  const saddleForeAftOverrideActive = $derived(setup.saddleForeAftOverride !== null)
  // Display crank angle clockwise from forward (0 forward, 90 bottom, 180 back, 270 top).
  const crankDisplay = $derived(
    Math.min(359, Math.floor((((-crankAngle % 360) + 360) % 360)))
  )

  const riderSummary = $derived(
    `${formatRiderHeight(setup.rider.height, setup.units)} rider · ${formatRiderInseam(setup.rider.inseam, setup.units)} inseam`,
  )
  const heightHint = $derived(
    setup.units === 'imperial' ? formatFeetInches(setup.rider.height) : null,
  )

  const derivedItems = $derived(
    geometry
      ? [
          {
            label: 'Fork offset',
            value: formatCalloutLength(geometry.forkOffset, setup.units, 1),
            warn: geometry.warnings.length > 0,
          },
          {
            label: 'Wheel radius',
            value: formatFitLength(geometry.wheelRadius, setup.units),
            warn: false,
          },
          {
            label: 'Stack',
            value: formatFitLength(geometry.stack, setup.units),
            warn: false,
          },
          {
            label: 'Reach',
            value: formatFitLength(geometry.reach, setup.units),
            warn: false,
          },
        ]
      : [
          { label: 'Fork offset', value: 'n/a', warn: false },
          { label: 'Wheel radius', value: 'n/a', warn: false },
          { label: 'Stack', value: 'n/a', warn: false },
          { label: 'Reach', value: 'n/a', warn: false },
        ],
  )

  const copyLabel = $derived(
    copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy link',
  )

  const canSaveCurrent = $derived(geometry !== null && riderModel !== null && errors.length === 0)
  const slotViews = $derived(
    COMPARE_SLOT_IDS.map((id) => {
      const saved = compareSlots[id]
      return {
        id,
        saved,
        title: saved ? getSavedSlotTitle(saved) : 'Empty slot',
        summary: saved
          ? getSavedSlotSummary(saved, setup.units)
          : id === 'A'
            ? 'Save the current setup as A.'
            : 'Change inputs, then save the second setup as B.',
      }
    }),
  )
  const compareReady = $derived(compareSlots.A !== null && compareSlots.B !== null)
  const activeCompare = $derived(
    compareMode && compareSlots.A !== null && compareSlots.B !== null
      ? { A: compareSlots.A, B: compareSlots.B }
      : null,
  )

  // Forward pedaling turns the crank clockwise in math coordinates, so the math
  // angle decreases as the animation plays.
  $effect(() => {
    if (!playing) return
    const rpm = cadence
    let frame = 0
    let last = performance.now()

    const step = (now: number) => {
      const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      crankAngle -= rpm * 6 * elapsed
      frame = requestAnimationFrame(step)
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  })

  $effect(() => {
    const search = encodeSetupForUrl(setup)
    const query = search ? `?${search}` : ''
    const next = `${window.location.pathname}${query}${window.location.hash}`
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (next !== current) {
      try {
        window.history.replaceState(window.history.state, '', next)
      } catch {
        // Some embedded or file-based previews block history updates.
      }
    }
  })

  $effect(() => {
    const raw = serializeCompareSlots(compareSlots)
    try {
      if (raw === null) window.localStorage.removeItem(COMPARE_STORAGE_KEY)
      else window.localStorage.setItem(COMPARE_STORAGE_KEY, raw)
    } catch {
      // Storage can be blocked in private or embedded contexts.
    }
  })

  $effect(() => {
    if (setup.saddleOverride !== null && setup.saddleOverride > maxSaddleHeight) {
      setup.saddleOverride = maxSaddleHeight
    }
  })

  onDestroy(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })

  function setGeometry<K extends keyof FrameGeometry>(field: K, value: number): void {
    setup.geometry[field] = value
  }

  function setRider(field: keyof RiderInputs, value: number): void {
    setup.rider[field] = value
  }

  function setAdvanced(field: AdvancedNumericField, value: number): void {
    setup.advanced[field] = value
  }

  function setWheelStandard(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    if (isWheelStandardId(value)) {
      setup.advanced.wheelStandard = value
    }
  }

  function setSaddleOverride(value: number): void {
    setup.saddleOverride = Math.min(value, maxSaddleHeight)
  }

  function resetSaddleToInseam(): void {
    setup.saddleOverride = null
  }

  function setSaddleForeAftOverride(value: number): void {
    setup.saddleForeAftOverride = value
  }

  function resetSaddleForeAftToKops(): void {
    setup.saddleForeAftOverride = null
  }

  function setUnits(units: UnitSystem): void {
    setup.units = units
  }

  function selectPreset(id: PresetId): void {
    setup = applyPreset(setup, getPreset(id))
  }

  function resetAll(): void {
    compareMode = false
    setup = createDefaultState()
    crankAngle = 0
    cadence = 80
    playing = !prefersReducedMotion
    showCallouts = true
  }

  function scrollToTop(): void {
    if (typeof window === 'undefined') return
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }

  function togglePlay(): void {
    playing = !playing
  }

  function handleCadenceChange(value: number): void {
    cadence = value
  }

  function handleCrankChange(value: number): void {
    // The visible angle is clockwise from forward, so math coordinates are negated.
    crankAngle = -value
    // Scrubbing is easier to control while the animation is stopped.
    playing = false
  }

  function saveCurrentToSlot(id: CompareSlotId): void {
    if (!canSaveCurrent) return
    compareSlots[id] = toSavedSetup(setup)
  }

  function clearSlot(id: CompareSlotId): void {
    compareSlots[id] = null
  }

  function loadSlot(id: CompareSlotId): void {
    const saved = compareSlots[id]
    if (!saved) return
    setup = savedSetupToState(saved, setup.units)
  }

  function openCompare(): void {
    if (!compareReady) return
    compareMode = true
    scrollToTop()
  }

  function closeCompare(): void {
    compareMode = false
    scrollToTop()
  }

  function editSlot(id: CompareSlotId): void {
    loadSlot(id)
    closeCompare()
  }

  async function copyLink(): Promise<void> {
    const url = window.location.href
    let ok = false

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        ok = true
      }
    } catch {
      ok = false
    }

    if (!ok) {
      try {
        const helper = document.createElement('textarea')
        helper.value = url
        helper.setAttribute('readonly', '')
        helper.style.position = 'fixed'
        helper.style.opacity = '0'
        document.body.appendChild(helper)
        helper.select()
        ok = document.execCommand('copy')
        helper.remove()
      } catch {
        ok = false
      }
    }

    copyState = ok ? 'copied' : 'failed'
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copyState = 'idle'
    }, 1800)
  }
</script>

<div class="app-shell">
  <header class="site-header">
    <div class="brand">
      <svg class="brand-mark" viewBox="0 0 56 44" aria-hidden="true">
        <g
          fill="none"
          stroke="currentColor"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="14" cy="29" r="10" />
          <circle cx="42" cy="29" r="10" />
          <path d="M14 29 25 13h12l5 16M25 13l6 16H14M37 13l-4-6h7" />
        </g>
        <circle cx="39.5" cy="29" r="2.8" fill="var(--accent)" />
      </svg>
      <div class="brand-text">
        <span class="brand-name">Bike Geometry Studio</span>
        <span class="brand-tag">Geometry × rider fit</span>
      </div>
    </div>

    <div class="header-actions">
      <div class="unit-toggle" role="group" aria-label="Unit system">
        <button
          type="button"
          class:active={setup.units === 'metric'}
          aria-pressed={setup.units === 'metric'}
          onclick={() => setUnits('metric')}>Metric</button
        >
        <button
          type="button"
          class:active={setup.units === 'imperial'}
          aria-pressed={setup.units === 'imperial'}
          onclick={() => setUnits('imperial')}>Imperial</button
        >
      </div>
      {#if !compareMode}
        <button type="button" class="btn btn-quiet" onclick={copyLink}>
          <Icon name={copyState === 'copied' ? 'check' : 'copy'} size={16} />
          <span aria-live="polite">{copyLabel}</span>
        </button>
        <button type="button" class="btn btn-quiet" onclick={resetAll}>
          <Icon name="reset" size={16} />
          <span>Reset</span>
        </button>
      {/if}
    </div>
  </header>

  <main>
    {#if activeCompare}
      <CompareView
        slots={activeCompare}
        units={setup.units}
        {crankAngle}
        {crankDisplay}
        {playing}
        {cadence}
        {showCallouts}
        onTogglePlay={togglePlay}
        onCadenceChange={handleCadenceChange}
        onCrankChange={handleCrankChange}
        onToggleCallouts={() => (showCallouts = !showCallouts)}
        onBack={closeCompare}
        onEdit={editSlot}
      />
    {:else}
    <section class="setup-bar" aria-label="Bike presets">
      <div class="preset-group">
        <span class="bar-label">Setup</span>
        <div class="preset-chips" role="group" aria-label="Presets">
          {#each PRESETS as preset (preset.id)}
            <button
              type="button"
              class="preset-chip"
              class:active={activePreset?.id === preset.id}
              aria-pressed={activePreset?.id === preset.id}
              title={preset.summary}
              onclick={() => selectPreset(preset.id)}
            >
              {preset.name}
            </button>
          {/each}
          {#if !activePreset}
            <span class="custom-badge"><span class="custom-dot"></span>Custom</span>
          {/if}
        </div>
      </div>
      <p class="setup-note">{setupSummary}</p>
    </section>

    <section class="compare-bar" aria-label="Compare setups">
      <div class="compare-bar-head">
        <div class="compare-bar-title">
          <span class="bar-label">Compare</span>
          <p>Save two setups in this browser, then compare their drawings, inputs, and fit outcomes side by side.</p>
        </div>
        <button
          type="button"
          class="compare-go"
          disabled={!compareReady}
          title={compareReady ? 'Compare setup A and setup B' : 'Save both slots to compare'}
          onclick={openCompare}
        >
          <Icon name="compare" size={17} />
          <span>Compare A + B</span>
          <Icon name="arrowRight" size={16} />
        </button>
      </div>

      <div class="compare-slots">
        {#each slotViews as slot (slot.id)}
          <div class="compare-slot" class:compare-slot-filled={slot.saved !== null}>
            <span class={`slot-badge slot-badge-${slot.id.toLowerCase()}`}>{slot.id}</span>
            <div class="slot-info">
              <span class="slot-title">{slot.title}</span>
              <span class="slot-summary">{slot.summary}</span>
            </div>
            {#if slot.saved}
              <div class="slot-actions">
                <button
                  type="button"
                  class="slot-btn"
                  title={`Load saved setup ${slot.id} into the editor`}
                  onclick={() => loadSlot(slot.id)}
                >
                  Load
                </button>
                <button
                  type="button"
                  class="slot-btn"
                  disabled={!canSaveCurrent}
                  title={canSaveCurrent ? `Replace slot ${slot.id} with the current setup` : 'Fix geometry errors before saving'}
                  onclick={() => saveCurrentToSlot(slot.id)}
                >
                  Replace
                </button>
                <button
                  type="button"
                  class="slot-icon-btn"
                  aria-label={`Clear saved setup ${slot.id}`}
                  title={`Clear saved slot ${slot.id}`}
                  onclick={() => clearSlot(slot.id)}
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            {:else}
              <button
                type="button"
                class="slot-btn slot-btn-save"
                disabled={!canSaveCurrent}
                title={canSaveCurrent ? `Save the current setup as ${slot.id}` : 'Fix geometry errors before saving'}
                onclick={() => saveCurrentToSlot(slot.id)}
              >
                <Icon name="save" size={14} />
                <span>Save current</span>
              </button>
            {/if}
          </div>
        {/each}
      </div>
    </section>

    <div class="workspace">
      <aside class="controls-panel" aria-label="Geometry inputs">
        <section class="control-group">
          <h2 class="group-title">Frame</h2>
          <InputField
            id="seat-tube-length"
            label="Seat tube length"
            value={setup.geometry.seatTubeLength}
            {...FIELD_LIMITS.seatTubeLength}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('seatTubeLength', value)}
          />
          <InputField
            id="seat-tube-angle"
            label="Seat tube angle"
            value={setup.geometry.seatTubeAngle}
            {...FIELD_LIMITS.seatTubeAngle}
            kind="angle"
            units={setup.units}
            onchange={(value) => setGeometry('seatTubeAngle', value)}
          />
          <InputField
            id="head-tube-length"
            label="Head tube length"
            value={setup.geometry.headTubeLength}
            {...FIELD_LIMITS.headTubeLength}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('headTubeLength', value)}
          />
          <InputField
            id="head-tube-angle"
            label="Head tube angle"
            value={setup.geometry.headTubeAngle}
            {...FIELD_LIMITS.headTubeAngle}
            kind="angle"
            units={setup.units}
            onchange={(value) => setGeometry('headTubeAngle', value)}
          />
          <InputField
            id="effective-top-tube"
            label="Effective top tube"
            value={setup.geometry.effectiveTopTube}
            {...FIELD_LIMITS.effectiveTopTube}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('effectiveTopTube', value)}
          />
          <InputField
            id="bb-drop"
            label="BB drop (BB offset)"
            value={setup.geometry.bbDrop}
            {...FIELD_LIMITS.bbDrop}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('bbDrop', value)}
          />
          <InputField
            id="chainstay-length"
            label="Chainstay length"
            value={setup.geometry.chainstayLength}
            {...FIELD_LIMITS.chainstayLength}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('chainstayLength', value)}
          />
          <InputField
            id="wheelbase"
            label="Wheelbase"
            value={setup.geometry.wheelbase}
            {...FIELD_LIMITS.wheelbase}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('wheelbase', value)}
          />
        </section>

        <section class="control-group">
          <h2 class="group-title">Cockpit</h2>
          <InputField
            id="stem-angle"
            label="Stem angle"
            value={setup.geometry.stemAngle}
            {...FIELD_LIMITS.stemAngle}
            kind="angle"
            units={setup.units}
            hint="Rise from square to steerer"
            onchange={(value) => setGeometry('stemAngle', value)}
          />
          <InputField
            id="stem-length"
            label="Stem length"
            value={setup.geometry.stemLength}
            {...FIELD_LIMITS.stemLength}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('stemLength', value)}
          />
          <InputField
            id="headset-spacer"
            label="Headset spacer"
            value={setup.geometry.headsetSpacer}
            {...FIELD_LIMITS.headsetSpacer}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('headsetSpacer', value)}
          />
        </section>

        <section class="control-group">
          <h2 class="group-title">Drivetrain</h2>
          <InputField
            id="crank-length"
            label="Crank length"
            value={setup.geometry.crankLength}
            {...FIELD_LIMITS.crankLength}
            kind="bike"
            units={setup.units}
            onchange={(value) => setGeometry('crankLength', value)}
          />
        </section>

        <section class="control-group">
          <h2 class="group-title">Rider</h2>
          <InputField
            id="rider-height"
            label="Rider height"
            value={setup.rider.height}
            {...FIELD_LIMITS.riderHeight}
            kind="rider"
            units={setup.units}
            hint={heightHint}
            onchange={(value) => setRider('height', value)}
          />
          <InputField
            id="rider-inseam"
            label="Inseam length"
            value={setup.rider.inseam}
            {...FIELD_LIMITS.riderInseam}
            kind="rider"
            units={setup.units}
            error={riderError}
            hint="Sets saddle height to the heel on the 6 o’clock pedal"
            onchange={(value) => setRider('inseam', value)}
          />
        </section>

        <details class="advanced">
          <summary>
            <span class="advanced-title">
              <span class="advanced-chevron"><Icon name="chevron" size={16} /></span>
              Advanced assumptions
            </span>
            <span class="advanced-meta">Overrides</span>
          </summary>
          <div class="advanced-body">
            <div class="field">
              <div class="field-top">
                <label class="field-label" for="wheel-standard">Wheel standard</label>
                <select
                  id="wheel-standard"
                  class="select-input"
                  value={setup.advanced.wheelStandard}
                  onchange={setWheelStandard}
                >
                  {#each WHEEL_STANDARDS as wheel (wheel.id)}
                    <option value={wheel.id}>{wheel.label}</option>
                  {/each}
                </select>
              </div>
            </div>

            <InputField
              id="tire-width"
              label="Tire width"
              value={setup.advanced.tireWidth}
              {...FIELD_LIMITS.tireWidth}
              kind="bike"
              units={setup.units}
              hint="Adds to rim radius for wheel radius"
              onchange={(value) => setAdvanced('tireWidth', value)}
            />
            <InputField
              id="fork-length"
              label="Fork length"
              value={setup.advanced.forkLength}
              {...FIELD_LIMITS.forkLength}
              kind="bike"
              units={setup.units}
              hint="Axle to crown; fork offset is solved"
              onchange={(value) => setAdvanced('forkLength', value)}
            />
            <InputField
              id="hood-forward"
              label="Hood forward offset"
              value={setup.advanced.hoodForward}
              {...FIELD_LIMITS.hoodForward}
              kind="bike"
              units={setup.units}
              onchange={(value) => setAdvanced('hoodForward', value)}
            />
            <InputField
              id="hood-rise"
              label="Hood rise"
              value={setup.advanced.hoodRise}
              {...FIELD_LIMITS.hoodRise}
              kind="bike"
              units={setup.units}
              onchange={(value) => setAdvanced('hoodRise', value)}
            />
            <InputField
              id="saddle-height"
              label="Saddle height"
              value={targetSaddle}
              {...FIELD_LIMITS.saddleHeight}
              max={maxSaddleHeight}
              kind="rider"
              units={setup.units}
              badge={saddleOverrideActive ? 'Override' : 'Auto'}
              actionLabel={saddleOverrideActive ? 'Auto (inseam)' : null}
              onaction={resetSaddleToInseam}
              hint={
                saddleOverrideActive
                  ? `Manual; auto uses ${formatRiderInseam(setup.rider.inseam, setup.units)}`
                  : 'Heel on 6 o’clock pedal; follows inseam'
              }
              onchange={setSaddleOverride}
            />
            <InputField
              id="saddle-fore-aft"
              label="Saddle fore/aft"
              value={targetSaddleForeAft}
              {...FIELD_LIMITS.saddleForeAft}
              kind="bike"
              units={setup.units}
              badge={saddleForeAftOverrideActive ? 'Override' : 'KOPS'}
              actionLabel={saddleForeAftOverrideActive ? 'KOPS (auto)' : null}
              onaction={resetSaddleForeAftToKops}
              hint={
                saddleForeAftOverrideActive
                  ? 'Manual; positive is forward. Auto aligns knee over 3 o’clock pedal'
                  : 'Positive is forward; knee over pedal spindle at 3 o’clock'
              }
              onchange={setSaddleForeAftOverride}
            />

            <div class="derived-block">
              <div class="derived-head">
                <span>Derived outputs</span>
                <span class="derived-lock">Read-only</span>
              </div>
              <div class="derived-grid">
                {#each derivedItems as item (item.label)}
                  <div class="derived-item" class:derived-warn={item.warn}>
                    <span class="derived-label">{item.label}</span>
                    <span class="derived-value">{item.value}</span>
                  </div>
                {/each}
              </div>
              {#if geometry}
                {#each geometry.warnings as warning (warning)}
                  <p class="derived-warning">
                    <Icon name="warning" size={14} />
                    <span>{warning}</span>
                  </p>
                {/each}
              {/if}
            </div>
          </div>
        </details>
      </aside>

      <section class="visual-panel" aria-label="Side elevation">
        <div class="stage-card">
          <div class="stage-head">
            <div class="stage-title">
              <p class="eyebrow">Side elevation</p>
              <h1 class="stage-name">{setupName}</h1>
            </div>
            <div class="stage-meta">
              <span class="rider-facts">{riderSummary}</span>
              <button
                type="button"
                class="toggle-btn"
                class:active={showCallouts}
                aria-pressed={showCallouts}
                onclick={() => (showCallouts = !showCallouts)}
              >
                <Icon name="ruler" size={16} />
                <span>Dimensions</span>
              </button>
            </div>
          </div>

          {#if geometry && geometry.warnings.length > 0}
            <div class="stage-warning" role="status">
              <Icon name="warning" size={15} />
              <span>{geometry.warnings.join(' ')}</span>
            </div>
          {/if}

          <div class="canvas-area">
            <div class="sheet-marks" aria-hidden="true">
              <span>Sheet 01 / Bike + rider</span>
              <span>{setup.units === 'metric' ? 'Units / mm' : 'Units / in'}</span>
            </div>
            {#if geometry && riderModel}
              <BikeCanvas
                {geometry}
                model={riderModel}
                {crankAngle}
                {showCallouts}
                units={setup.units}
              />
            {:else}
              <div class="canvas-error" role="alert">
                <div class="error-icon"><Icon name="warning" size={26} /></div>
                <div class="error-copy">
                  <h2>This setup cannot be drawn</h2>
                  {#each errors as message, index (index)}
                    <p>{message}</p>
                  {/each}
                  <p class="error-hint">Adjust the inputs on the left, or choose a preset.</p>
                </div>
              </div>
            {/if}
          </div>

          {#if geometry && riderModel}
            <PlaybackToolbar
              {playing}
              {cadence}
              {crankDisplay}
              onTogglePlay={togglePlay}
              onCadenceChange={handleCadenceChange}
              onCrankChange={handleCrankChange}
            />
          {/if}
        </div>
      </section>
    </div>

    {#if riderModel}
      <FitCards metrics={riderModel.metrics} units={setup.units} />
    {:else}
      <section class="fit-section" aria-labelledby="fit-heading-empty">
        <div class="fit-head">
          <div>
            <p class="eyebrow">Fit readout</p>
            <h2 class="fit-heading" id="fit-heading-empty">Position at a glance</h2>
          </div>
        </div>
        <div class="fit-empty">
          <Icon name="info" size={17} />
          <span>Fit angles and positions appear when the bike and rider can be drawn.</span>
        </div>
      </section>
    {/if}
    {/if}
  </main>

  <footer class="site-footer">
    <p>
      A 2D side-view model for geometry exploration. Fit angles are estimates from body
      proportions, not medical or professional bike-fit advice.
    </p>
    <p class="footer-meta">
      {setup.units === 'metric'
        ? '2D drafting model · 1 unit = 1 mm'
        : '2D drafting model · display in inches'}
    </p>
  </footer>
</div>
