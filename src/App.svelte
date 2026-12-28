<script lang="ts">
  import { onDestroy } from 'svelte'
  import BikeCanvas from './lib/components/BikeCanvas.svelte'
  import CompareView from './lib/components/CompareView.svelte'
  import FitCards from './lib/components/FitCards.svelte'
  import Icon from './lib/components/Icon.svelte'
  import InputField from './lib/components/InputField.svelte'
  import PlaybackToolbar from './lib/components/PlaybackToolbar.svelte'
  import type { CompareSideId } from './lib/compare'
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
    BASELINE_RIDER,
    RIDER_STORAGE_KEY,
    cloneRider,
    createDefaultState,
    getMaxSaddleHeight,
    getRiderError,
    getTargetSaddleHeight,
    hasModifiedSetupValues,
    parseStoredRider,
    serializeStoredRider,
    toGeometryParams,
    type SetupState,
  } from './lib/setup'
  import {
    EDITOR_STATE_STORAGE_KEY,
    LEGACY_COMPARE_STORAGE_KEY,
    LEGACY_SETUPS_STORAGE_KEY,
    LEGACY_SETUPS_V2_STORAGE_KEY,
    MAX_SETUP_NAME_LENGTH,
    SETUPS_STORAGE_KEY,
    createSetupId,
    getSavedSetupSummary,
    migrateLegacyCompareSlotsData,
    normalizeSetupName,
    parseEditorMeta,
    parseSetups,
    parseSetupsMigration,
    resolveSeedRider,
    savedSetupMatchesState,
    savedSetupToState,
    serializeEditorMeta,
    serializeSetups,
    sortSavedSetups,
    toSavedSetup,
    updateSavedSetupRecord,
    validateSetupName,
    type EditorMeta,
    type SavedSetupRecord,
  } from './lib/setups'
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

  interface InitialEditorData {
    setups: SavedSetupRecord[]
    meta: EditorMeta | null
    rider: RiderInputs
  }

  function loadInitialEditorData(): InitialEditorData {
    if (typeof window === 'undefined') {
      return { setups: [], meta: null, rider: cloneRider(BASELINE_RIDER) }
    }

    let setups: SavedSetupRecord[] = []
    let legacyRiders = new Map<string, RiderInputs>()
    let migratedFromLegacy = false

    try {
      const current = window.localStorage.getItem(SETUPS_STORAGE_KEY)
      if (current !== null) {
        setups = parseSetups(current, 3)
      } else {
        const v2 = window.localStorage.getItem(LEGACY_SETUPS_V2_STORAGE_KEY)
        if (v2 !== null) {
          const parsed = parseSetupsMigration(v2, 2)
          setups = parsed.records
          legacyRiders = parsed.legacyRiders
          migratedFromLegacy = true
          window.localStorage.removeItem(LEGACY_SETUPS_V2_STORAGE_KEY)
        } else {
          const v1 = window.localStorage.getItem(LEGACY_SETUPS_STORAGE_KEY)
          if (v1 !== null) {
            const parsed = parseSetupsMigration(v1, 1)
            setups = parsed.records
            legacyRiders = parsed.legacyRiders
            migratedFromLegacy = true
            window.localStorage.removeItem(LEGACY_SETUPS_STORAGE_KEY)
          } else {
            const legacyCompare = window.localStorage.getItem(LEGACY_COMPARE_STORAGE_KEY)
            if (legacyCompare !== null) {
              const parsed = migrateLegacyCompareSlotsData(legacyCompare)
              setups = parsed.records
              legacyRiders = parsed.legacyRiders
              migratedFromLegacy = true
              window.localStorage.removeItem(LEGACY_COMPARE_STORAGE_KEY)
            }
          }
        }
        if (migratedFromLegacy) {
          const serialized = serializeSetups(setups)
          if (serialized) window.localStorage.setItem(SETUPS_STORAGE_KEY, serialized)
        }
      }
    } catch {
      // Storage can be blocked in private or embedded contexts.
    }

    let meta: EditorMeta | null = null
    try {
      meta = parseEditorMeta(window.localStorage.getItem(EDITOR_STATE_STORAGE_KEY))
    } catch {
      meta = null
    }

    let rider: RiderInputs | null = null
    try {
      rider = parseStoredRider(window.localStorage.getItem(RIDER_STORAGE_KEY))
    } catch {
      rider = null
    }

    if (rider === null) {
      rider = resolveSeedRider(meta?.activeId ?? null, setups, legacyRiders)
      try {
        const serialized = serializeStoredRider(rider)
        if (serialized) window.localStorage.setItem(RIDER_STORAGE_KEY, serialized)
      } catch {
        // Storage can be blocked in private or embedded contexts.
      }
    }

    return { setups, meta, rider }
  }

  type DialogMode = 'save' | 'rename' | 'load' | 'delete' | null

  const initialData = loadInitialEditorData()
  const initialSetups = initialData.setups
  const initialMeta = initialData.meta
  const initialActiveId =
    initialMeta &&
    initialMeta.search === initialSearch &&
    initialMeta.activeId &&
    initialSetups.some((record) => record.id === initialMeta.activeId)
      ? initialMeta.activeId
      : null

  let setup: SetupState = $state(decodeSetupFromSearch(initialSearch))
  let rider: RiderInputs = $state(cloneRider(initialData.rider))
  let riderPopoverOpen = $state(false)
  let playing = $state(!prefersReducedMotion)
  let cadence = $state(80)
  let crankAngle = $state(0)
  let showCallouts = $state(true)
  let savedSetups = $state<SavedSetupRecord[]>(initialSetups)
  let activeSavedId = $state<string | null>(initialActiveId)
  let selectedSavedId = $state<string | null>(initialActiveId)
  let dialogMode = $state<DialogMode>(null)
  let dialogTargetId = $state<string | null>(null)
  let nameDraft = $state('')
  let nameError = $state<string | null>(null)
  let compareChooserOpen = $state(false)
  let comparePickA = $state('')
  let comparePickB = $state('')
  let activeCompare = $state<Record<CompareSideId, SavedSetupRecord> | null>(null)
  let copyState = $state<'idle' | 'copied' | 'failed'>('idle')
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const geometryParams = $derived(toGeometryParams(setup, rider))
  const geometryResult = $derived(solveGeometry(geometryParams))
  const riderError = $derived(getRiderError(rider))
  const geometry = $derived(geometryResult.ok ? geometryResult.geometry : null)
  const riderModel = $derived(
    geometry && riderError === null ? buildRiderModel(geometry, rider) : null,
  )
  const errors = $derived([
    ...(geometryResult.ok ? [] : geometryResult.errors),
    ...(riderError ? [riderError] : []),
  ])

  const activeSaved = $derived(
    activeSavedId ? savedSetups.find((record) => record.id === activeSavedId) ?? null : null,
  )
  const selectedSaved = $derived(
    selectedSavedId
      ? savedSetups.find((record) => record.id === selectedSavedId) ?? null
      : null,
  )
  const sortedSavedSetups = $derived(sortSavedSetups(savedSetups))
  const dialogTarget = $derived(
    dialogTargetId ? savedSetups.find((record) => record.id === dialogTargetId) ?? null : null,
  )
  const setupTitle = $derived(activeSaved?.name ?? 'Current setup')
  const hasUnsavedChanges = $derived(
    activeSaved !== null && !savedSetupMatchesState(activeSaved.setup, setup),
  )
  const setupSummary = $derived(
    activeSaved
      ? getSavedSetupSummary(activeSaved.setup, setup.units, rider)
      : 'Custom setup values, not saved yet.',
  )
  const comparePicksValid = $derived(
    comparePickA !== '' &&
      comparePickB !== '' &&
      comparePickA !== comparePickB &&
      savedSetups.some((record) => record.id === comparePickA) &&
      savedSetups.some((record) => record.id === comparePickB),
  )

  const maxSaddleHeight = $derived(getMaxSaddleHeight(setup, rider))
  const targetSaddle = $derived(getTargetSaddleHeight(setup, rider))
  const targetSaddleForeAft = $derived(geometryParams.saddleForeAft)
  const saddleOverrideActive = $derived(setup.saddleOverride !== null)
  const saddleForeAftOverrideActive = $derived(setup.saddleForeAftOverride !== null)
  const saddleOverrideClamped = $derived(
    setup.saddleOverride !== null && setup.saddleOverride > maxSaddleHeight + 1e-9,
  )
  const saddleHeightHint = $derived.by(() => {
    if (setup.saddleOverride !== null && saddleOverrideClamped) {
      return `Saved override ${formatFitLength(setup.saddleOverride, setup.units)} is clamped to this rider's max (${formatFitLength(maxSaddleHeight, setup.units)})`
    }
    if (setup.saddleOverride !== null) {
      return `Manual; auto follows ${formatRiderInseam(rider.inseam, setup.units)} inseam`
    }
    return 'Saddle top to BB center; follows inseam at heel on 6 o’clock pedal'
  })
  // Display crank angle clockwise from forward (0 forward, 90 bottom, 180 back, 270 top).
  const crankDisplay = $derived(
    Math.min(359, Math.floor((((-crankAngle % 360) + 360) % 360)))
  )

  const riderControlSummary = $derived(
    `${formatRiderHeight(rider.height, setup.units)} / ${formatRiderInseam(rider.inseam, setup.units)}`,
  )
  const heightHint = $derived(
    setup.units === 'imperial' ? formatFeetInches(rider.height) : null,
  )

  const derivedItems = $derived(
    geometry
      ? [
          {
            label: 'Fork length (axle to crown)',
            value: formatCalloutLength(geometry.forkLength, setup.units, 1),
            warn: geometry.warnings.some((warning) => warning.startsWith('Fork length')),
          },
          {
            label: 'Fork offset',
            value: formatCalloutLength(geometry.forkOffset, setup.units, 1),
            warn: geometry.warnings.some((warning) => warning.startsWith('Fork offset')),
          },
          {
            label: 'Effective top tube',
            value: formatFitLength(geometry.effectiveTopTube, setup.units),
            warn: false,
          },
          {
            label: 'Wheel radius',
            value: formatFitLength(geometry.wheelRadius, setup.units),
            warn: false,
          },
        ]
      : [
          { label: 'Fork length (axle to crown)', value: 'n/a', warn: false },
          { label: 'Fork offset', value: 'n/a', warn: false },
          { label: 'Effective top tube', value: 'n/a', warn: false },
          { label: 'Wheel radius', value: 'n/a', warn: false },
        ],
  )

  const copyLabel = $derived(
    copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy link',
  )

  const canSaveCurrent = $derived(geometryResult.ok)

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
    try {
      window.localStorage.setItem(
        EDITOR_STATE_STORAGE_KEY,
        serializeEditorMeta({ activeId: activeSavedId, search: query }),
      )
    } catch {
      // Storage can be blocked in private or embedded contexts.
    }
  })

  $effect(() => {
    const raw = serializeSetups(savedSetups)
    try {
      if (raw === null) window.localStorage.removeItem(SETUPS_STORAGE_KEY)
      else window.localStorage.setItem(SETUPS_STORAGE_KEY, raw)
    } catch {
      // Storage can be blocked in private or embedded contexts.
    }
  })

  $effect(() => {
    const candidate = { height: rider.height, inseam: rider.inseam }
    const raw = serializeStoredRider(candidate)
    if (raw === null) return
    try {
      window.localStorage.setItem(RIDER_STORAGE_KEY, raw)
    } catch {
      // Storage can be blocked in private or embedded contexts.
    }
  })

  onDestroy(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })

  const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'a[href]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',')

  function clickOutside(node: HTMLElement) {
    function handleClick(event: MouseEvent) {
      if (
        riderPopoverOpen &&
        event.target instanceof Node &&
        !node.contains(event.target)
      ) {
        riderPopoverOpen = false
      }
    }

    document.addEventListener('click', handleClick)
    return {
      destroy() {
        document.removeEventListener('click', handleClick)
      },
    }
  }

  function modalDialog(node: HTMLElement) {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    function focusableElements(): HTMLElement[] {
      return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
      )
    }

    const initialFocus =
      node.querySelector<HTMLElement>('[data-autofocus="true"]') ?? focusableElements()[0] ?? null
    initialFocus?.focus()
    if (initialFocus instanceof HTMLInputElement && initialFocus.dataset.select === 'true') {
      initialFocus.select()
    }

    function handleKeydown(event: KeyboardEvent): void {
      if (event.key !== 'Tab') return
      const items = focusableElements()
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    node.addEventListener('keydown', handleKeydown)
    return {
      destroy() {
        node.removeEventListener('keydown', handleKeydown)
        if (previousFocus && document.contains(previousFocus)) previousFocus.focus()
      },
    }
  }

  function setGeometry<K extends keyof FrameGeometry>(field: K, value: number): void {
    setup.geometry[field] = value
  }

  function setRider(field: keyof RiderInputs, value: number): void {
    rider[field] = value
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

  function resetAll(): void {
    activeCompare = null
    setup = createDefaultState(setup.units)
    activeSavedId = null
    selectedSavedId = null
    closeDialog()
    compareChooserOpen = false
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

  function handleSavedSetupSelect(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value
    selectedSavedId = value || null
  }

  function openSaveDialog(): void {
    if (!canSaveCurrent) return
    dialogMode = 'save'
    dialogTargetId = null
    nameDraft = ''
    nameError = null
    compareChooserOpen = false
  }

  function updateActiveSetup(): void {
    if (!activeSaved || !hasUnsavedChanges || !canSaveCurrent) return
    savedSetups = updateSavedSetupRecord(savedSetups, activeSaved.id, setup)
    selectedSavedId = activeSaved.id
    closeDialog()
  }

  function revertActiveSetup(): void {
    if (!activeSaved || !hasUnsavedChanges) return
    setup = savedSetupToState(activeSaved.setup, setup.units)
  }

  function openRenameDialog(): void {
    const record = selectedSaved
    if (!record) return
    dialogMode = 'rename'
    dialogTargetId = record.id
    nameDraft = record.name
    nameError = null
    compareChooserOpen = false
  }

  function requestLoadSelected(): void {
    const record = selectedSaved
    if (!record) return
    const hasModifiedUnnamedSetup = activeSaved === null && hasModifiedSetupValues(setup)
    if (hasUnsavedChanges || hasModifiedUnnamedSetup) {
      dialogMode = 'load'
      dialogTargetId = record.id
      nameError = null
      compareChooserOpen = false
      return
    }
    applyLoad(record.id)
  }

  function applyLoad(id: string): void {
    const record = savedSetups.find((entry) => entry.id === id)
    if (!record) {
      closeDialog()
      return
    }
    setup = savedSetupToState(record.setup, setup.units)
    activeSavedId = record.id
    selectedSavedId = record.id
    compareChooserOpen = false
    closeDialog()
  }

  function confirmLoad(): void {
    if (!dialogTargetId) {
      closeDialog()
      return
    }
    applyLoad(dialogTargetId)
  }

  function openDeleteDialog(): void {
    const record = selectedSaved
    if (!record) return
    dialogMode = 'delete'
    dialogTargetId = record.id
    nameError = null
    compareChooserOpen = false
  }

  function confirmDelete(): void {
    const id = dialogTargetId
    if (!id) {
      closeDialog()
      return
    }
    savedSetups = savedSetups.filter((record) => record.id !== id)
    if (activeSavedId === id) activeSavedId = null
    if (selectedSavedId === id) selectedSavedId = activeSavedId
    closeDialog()
  }

  function closeDialog(): void {
    dialogMode = null
    dialogTargetId = null
    nameDraft = ''
    nameError = null
  }

  function submitNameDialog(event: SubmitEvent): void {
    event.preventDefault()
    const isRename = dialogMode === 'rename'
    const error = validateSetupName(
      nameDraft,
      savedSetups,
      isRename ? dialogTargetId ?? undefined : undefined,
    )
    if (error) {
      nameError = error
      return
    }
    const name = normalizeSetupName(nameDraft)

    if (dialogMode === 'save') {
      if (!canSaveCurrent) {
        closeDialog()
        return
      }
      const id = createSetupId(savedSetups.map((record) => record.id))
      const record: SavedSetupRecord = {
        id,
        name,
        setup: toSavedSetup(setup),
      }
      savedSetups = [...savedSetups, record]
      activeSavedId = id
      selectedSavedId = id
      closeDialog()
      return
    }

    if (isRename && dialogTargetId) {
      const id = dialogTargetId
      savedSetups = savedSetups.map((record) =>
        record.id === id ? { ...record, name } : record,
      )
      closeDialog()
    }
  }

  function openCompareChooser(): void {
    if (savedSetups.length < 2) return
    compareChooserOpen = true
    closeDialog()
    const sorted = sortSavedSetups(savedSetups)
    const aId =
      activeSavedId && savedSetups.some((record) => record.id === activeSavedId)
        ? activeSavedId
        : sorted[0].id
    const bId = sorted.find((record) => record.id !== aId)?.id ?? sorted[1].id
    comparePickA = aId
    comparePickB = bId
  }

  function closeCompareChooser(): void {
    compareChooserOpen = false
  }

  function startCompare(): void {
    if (!comparePicksValid) return
    const recordA = savedSetups.find((record) => record.id === comparePickA)
    const recordB = savedSetups.find((record) => record.id === comparePickB)
    if (!recordA || !recordB) return
    activeCompare = { A: recordA, B: recordB }
    compareChooserOpen = false
    scrollToTop()
  }

  function submitCompareChooser(event: SubmitEvent): void {
    event.preventDefault()
    startCompare()
  }

  function closeCompare(): void {
    activeCompare = null
    scrollToTop()
  }

  function editCompareSide(id: CompareSideId): void {
    const record = activeCompare?.[id]
    if (!record) return
    setup = savedSetupToState(record.setup, setup.units)
    activeSavedId = record.id
    selectedSavedId = record.id
    activeCompare = null
    scrollToTop()
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    if (dialogMode !== null) {
      closeDialog()
    } else if (compareChooserOpen) {
      compareChooserOpen = false
    } else if (riderPopoverOpen) {
      riderPopoverOpen = false
    }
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

<svelte:window onkeydown={handleWindowKeydown} />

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
          <circle cx="14" cy="30" r="10" />
          <circle cx="42" cy="30" r="10" />
          <path d="M14 30 21.8 15h15l1.2 4 4 11M38 19 26.8 32.2 14 30M26.8 32.2 21.8 15" />
          <path
            d="M21.8 15l-1.3-4.5M16.5 10.5h8.8M36.8 15l1.7-4.5M35 10.5h5.5a2 2 0 0 1 2 2v1.8"
          />
        </g>
        <circle cx="42" cy="30" r="2.8" fill="var(--accent)" />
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
      <div class="rider-control" use:clickOutside>
        <button
          type="button"
          class="btn btn-quiet rider-toggle"
          class:has-error={riderError !== null}
          aria-expanded={riderPopoverOpen}
          aria-haspopup="dialog"
          aria-controls="rider-popover"
          title="Edit global rider height and inseam"
          onclick={() => (riderPopoverOpen = !riderPopoverOpen)}
        >
          <Icon name="rider" size={16} />
          <span class="rider-toggle-label">Rider</span>
          <span class="rider-toggle-value">{riderControlSummary}</span>
          {#if riderError}
            <span class="rider-toggle-warning" aria-label="Rider settings have an error">
              <Icon name="warning" size={14} />
            </span>
          {/if}
        </button>
        {#if riderPopoverOpen}
          <div
            id="rider-popover"
            class="rider-popover"
            role="dialog"
            aria-label="Rider settings"
          >
            <div class="rider-popover-head">
              <div>
                <p class="eyebrow">Global rider</p>
                <p class="rider-popover-copy">Used across all setups and comparisons.</p>
              </div>
              <button
                type="button"
                class="rider-close"
                aria-label="Close rider settings"
                onclick={() => (riderPopoverOpen = false)}
              >
                <Icon name="close" size={13} />
              </button>
            </div>
            <InputField
              id="rider-height"
              label="Rider height"
              value={rider.height}
              {...FIELD_LIMITS.riderHeight}
              kind="rider"
              units={setup.units}
              hint={heightHint}
              onchange={(value) => setRider('height', value)}
            />
            <InputField
              id="rider-inseam"
              label="Inseam length"
              value={rider.inseam}
              {...FIELD_LIMITS.riderInseam}
              kind="rider"
              units={setup.units}
              error={riderError}
              hint="Sets default saddle height from the heel on the 6 o’clock pedal"
              onchange={(value) => setRider('inseam', value)}
            />
          </div>
        {/if}
      </div>
      {#if !activeCompare}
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
        setups={activeCompare}
        units={setup.units}
        {rider}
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
        onEdit={editCompareSide}
      />
    {:else}
    <section class="setups-bar" aria-label="Setups">
      <div class="setups-bar-head">
        <div class="setups-current">
          <div class="setups-current-line">
            <span class="bar-label">Setup</span>
            <span class="setup-current-name">{setupTitle}</span>
            {#if hasUnsavedChanges}
              <span class="unsaved-badge">Unsaved changes</span>
            {/if}
          </div>
          <p class="setups-note">{setupSummary}</p>
        </div>
        <div class="setups-actions">
          <button
            type="button"
            class="setup-action-btn"
            disabled={!activeSaved || !hasUnsavedChanges}
            title={!activeSaved
              ? 'Load or save a setup first'
              : !hasUnsavedChanges
                ? 'No unsaved changes to revert'
                : `Discard unsaved changes and restore saved setup ${activeSaved.name}`}
            onclick={revertActiveSetup}
          >
            <Icon name="reset" size={14} />
            <span>Revert changes</span>
          </button>
          <button
            type="button"
            class="setup-action-btn"
            disabled={!activeSaved || !hasUnsavedChanges || !canSaveCurrent}
            title={!activeSaved
              ? 'Load or save a setup first'
              : !canSaveCurrent
                ? 'Fix geometry errors before updating'
                : !hasUnsavedChanges
                  ? 'No unsaved changes to update'
                  : `Overwrite saved setup ${activeSaved.name} with current changes`}
            onclick={updateActiveSetup}
          >
            <Icon name="save" size={14} />
            <span>Update setup</span>
          </button>
          <button
            type="button"
            class="setup-action-btn setup-action-primary"
            disabled={!canSaveCurrent}
            title={canSaveCurrent
              ? 'Save the current setup as a new named setup'
              : 'Fix geometry errors before saving'}
            onclick={openSaveDialog}
          >
            <Icon name="save" size={14} />
            <span>Save as new setup</span>
          </button>
          <button
            type="button"
            class="compare-go"
            disabled={savedSetups.length < 2}
            title={savedSetups.length < 2
              ? 'Save at least two setups to compare'
              : 'Choose two saved setups to compare'}
            onclick={openCompareChooser}
          >
            <Icon name="compare" size={17} />
            <span>Compare setups</span>
            <Icon name="arrowRight" size={16} />
          </button>
        </div>
      </div>

      <div class="setups-library">
        <label class="bar-label" for="saved-setup-select">Saved setups</label>
        <select
          id="saved-setup-select"
          class="select-input setup-select"
          value={selectedSavedId ?? ''}
          onchange={handleSavedSetupSelect}
        >
          <option value="" disabled>Select a saved setup</option>
          {#each sortedSavedSetups as record (record.id)}
            <option value={record.id}>{record.name}</option>
          {/each}
        </select>
        <div class="setups-library-actions">
          <button
            type="button"
            class="setup-action-btn"
            disabled={!selectedSaved}
            title="Load the picked saved setup into the editor"
            onclick={requestLoadSelected}
          >
            Load
          </button>
          <button
            type="button"
            class="setup-action-btn"
            disabled={!selectedSaved}
            title="Rename the picked saved setup"
            onclick={openRenameDialog}
          >
            Rename
          </button>
          <button
            type="button"
            class="setup-action-btn"
            disabled={!selectedSaved}
            title="Delete the picked saved setup"
            onclick={openDeleteDialog}
          >
            Delete
          </button>
        </div>
        {#if savedSetups.length === 0}
          <p class="setups-empty">No saved setups yet. Save the current setup to build a library.</p>
        {/if}
      </div>

      {#if dialogMode === 'save' || dialogMode === 'rename'}
        <div
          class="setups-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="setup-dialog-title"
          use:modalDialog
        >
          <form class="dialog-form" onsubmit={submitNameDialog}>
            <div class="dialog-head">
              <h2 id="setup-dialog-title">
                {dialogMode === 'save' ? 'Save as new setup' : 'Rename setup'}
              </h2>
              <p class="dialog-copy">
                {dialogMode === 'save'
                  ? 'Save the current geometry and assumptions as a new setup.'
                  : 'Change the name of the picked saved setup.'}
              </p>
            </div>
            <label class="dialog-label" for="setup-name-input">Setup name</label>
            <input
              id="setup-name-input"
              class="text-input"
              type="text"
              maxlength={MAX_SETUP_NAME_LENGTH}
              placeholder="e.g., Road fit"
              bind:value={nameDraft}
              data-autofocus="true"
              data-select="true"
              oninput={() => (nameError = null)}
              aria-invalid={nameError ? 'true' : undefined}
              aria-describedby={nameError ? 'setup-name-error' : undefined}
            />
            {#if nameError}
              <p class="dialog-error" id="setup-name-error" role="alert">{nameError}</p>
            {/if}
            <div class="dialog-actions">
              <button type="submit" class="setup-action-btn setup-action-primary">Save</button>
              <button type="button" class="setup-action-btn" onclick={closeDialog}>Cancel</button>
            </div>
          </form>
        </div>
      {:else if dialogMode === 'load'}
        <div
          class="setups-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="load-dialog-title"
          use:modalDialog
        >
          <div class="dialog-head">
            <h2 id="load-dialog-title">Load {dialogTarget?.name ?? 'setup'}?</h2>
            <p class="dialog-copy">
              {#if hasUnsavedChanges}
                Unsaved changes to {setupTitle} will be lost.
              {:else}
                The current custom values are not saved and will be lost.
              {/if}
            </p>
          </div>
          <div class="dialog-actions">
            <button
              type="button"
              class="setup-action-btn setup-action-primary"
              data-autofocus="true"
              onclick={confirmLoad}
            >
              Load
            </button>
            <button type="button" class="setup-action-btn" onclick={closeDialog}>Cancel</button>
          </div>
        </div>
      {:else if dialogMode === 'delete'}
        <div
          class="setups-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          use:modalDialog
        >
          <div class="dialog-head">
            <h2 id="delete-dialog-title">Delete {dialogTarget?.name ?? 'setup'}?</h2>
            <p class="dialog-copy">
              This removes the saved setup from this browser. The current editor values stay as they are.
            </p>
          </div>
          <div class="dialog-actions">
            <button
              type="button"
              class="setup-action-btn setup-action-danger"
              onclick={confirmDelete}
            >
              Delete
            </button>
            <button
              type="button"
              class="setup-action-btn"
              data-autofocus="true"
              onclick={closeDialog}
            >
              Cancel
            </button>
          </div>
        </div>
      {/if}

      {#if compareChooserOpen}
        <div
          class="setups-dialog compare-chooser"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-chooser-title"
          use:modalDialog
        >
          <form class="dialog-form" onsubmit={submitCompareChooser}>
            <div class="dialog-head">
              <h2 id="compare-chooser-title">Compare setups</h2>
              <p class="dialog-copy">Choose two different saved setups to compare side by side.</p>
            </div>
            <div class="compare-chooser-fields">
              <label class="compare-pick">
                <span class="compare-pick-label">
                  <span class="side-badge side-badge-sm">A</span>
                  Setup A
                </span>
                <select class="select-input setup-select" bind:value={comparePickA}>
                  {#each sortedSavedSetups as record (record.id)}
                    <option value={record.id}>{record.name}</option>
                  {/each}
                </select>
              </label>
              <label class="compare-pick">
                <span class="compare-pick-label">
                  <span class="side-badge side-badge-sm side-badge-b">B</span>
                  Setup B
                </span>
                <select class="select-input setup-select" bind:value={comparePickB}>
                  {#each sortedSavedSetups as record (record.id)}
                    <option value={record.id}>{record.name}</option>
                  {/each}
                </select>
              </label>
            </div>
            {#if !comparePicksValid}
              <p class="dialog-hint">Choose two different saved setups.</p>
            {/if}
            <div class="dialog-actions">
              <button type="submit" class="compare-go" disabled={!comparePicksValid}>
                <Icon name="compare" size={17} />
                <span>Compare</span>
              </button>
              <button type="button" class="setup-action-btn" onclick={closeCompareChooser}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      {/if}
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
            id="frame-stack"
            label="Frame stack"
            value={setup.geometry.frameStack}
            {...FIELD_LIMITS.frameStack}
            kind="bike"
            units={setup.units}
            hint="BB center to head tube top, vertical"
            onchange={(value) => setGeometry('frameStack', value)}
          />
          <InputField
            id="frame-reach"
            label="Frame reach"
            value={setup.geometry.frameReach}
            {...FIELD_LIMITS.frameReach}
            kind="bike"
            units={setup.units}
            hint="BB center to head tube top, horizontal"
            onchange={(value) => setGeometry('frameReach', value)}
          />
          <InputField
            id="bb-drop"
            label="BB drop"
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
              id="headset-lower-stack"
              label="Headset lower stack"
              value={setup.advanced.headsetLowerStack}
              {...FIELD_LIMITS.headsetLowerStack}
              kind="bike"
              units={setup.units}
              hint="Fork crown race to head tube bottom; subtracted from axle-to-crown fork length"
              onchange={(value) => setAdvanced('headsetLowerStack', value)}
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
              hint={saddleHeightHint}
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
              <h1 class="stage-name">{setupTitle}</h1>
            </div>
            <div class="stage-meta">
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
                  <p class="error-hint">Adjust the inputs on the left, or reset the setup.</p>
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
