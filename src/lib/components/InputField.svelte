<script lang="ts">
  import {
    canonicalToDisplay,
    clamp,
    displayToCanonical,
    formatNumber,
    getDisplaySpec,
    type NumericInputKind,
    type UnitSystem,
  } from '../units'
  import Icon from './Icon.svelte'

  interface Props {
    id: string
    label: string
    value: number
    min: number
    max: number
    step: number
    kind: NumericInputKind
    units: UnitSystem
    error?: string | null
    hint?: string | null
    badge?: string | null
    actionLabel?: string | null
    onchange: (value: number) => void
    onaction?: () => void
  }

  let {
    id,
    label,
    value,
    min,
    max,
    step,
    kind,
    units,
    error = null,
    hint = null,
    badge = null,
    actionLabel = null,
    onchange,
    onaction,
  }: Props = $props()

  const spec = $derived(getDisplaySpec(kind, step, units))
  const displayValue = $derived(canonicalToDisplay(value, spec))
  const displayMin = $derived(canonicalToDisplay(min, spec))
  const displayMax = $derived(canonicalToDisplay(max, spec))
  const formattedValue = $derived(formatNumber(displayValue, spec.decimals))
  const pct = $derived(
    clamp((displayValue - displayMin) / (displayMax - displayMin), 0, 1) * 100,
  )
  const rangeText = $derived(
    `${formatNumber(displayMin, spec.decimals)} to ${formatNumber(displayMax, spec.decimals)} ${spec.suffix}`,
  )

  let draft = $state<string | null>(null)
  let localError = $state<string | null>(null)
  let lastUnits: UnitSystem | undefined

  const shownValue = $derived(draft ?? formattedValue)
  const shownError = $derived(localError ?? error)
  const describedBy = $derived(
    shownError ? `${id}-error` : hint ? `${id}-hint` : undefined,
  )

  $effect(() => {
    // A unit switch converts every displayed value, so any half-typed draft is stale.
    const currentUnits = units
    if (lastUnits !== undefined && currentUnits !== lastUnits) {
      draft = null
      localError = null
    }
    lastUnits = currentUnits
  })

  function emitCanonical(canonical: number): void {
    const bounded = clamp(canonical, min, max)
    onchange(Math.round(bounded * 1000) / 1000)
  }

  function handleNumberInput(event: Event): void {
    const raw = (event.currentTarget as HTMLInputElement).value
    draft = raw

    const trimmed = raw.trim()
    if (trimmed === '') {
      localError = 'Enter a number'
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed)) {
      localError = 'Enter a number'
      return
    }

    const canonical = displayToCanonical(parsed, spec)
    if (canonical < min - 1e-6 || canonical > max + 1e-6) {
      localError = `Enter ${rangeText}`
      return
    }

    localError = null
    emitCanonical(canonical)
  }

  function handleRangeInput(event: Event): void {
    const parsed = Number((event.currentTarget as HTMLInputElement).value)
    if (!Number.isFinite(parsed)) return
    draft = null
    localError = null
    emitCanonical(displayToCanonical(parsed, spec))
  }

  function handleBlur(): void {
    draft = null
    localError = null
  }
</script>

<div class="field" class:has-error={shownError}>
  <div class="field-top">
    <div class="field-label-wrap">
      <label class="field-label" for={id}>{label}</label>
      {#if badge}
        <span class="field-badge">{badge}</span>
      {/if}
    </div>
    <span class="num-wrap">
      <input
        id={id}
        class="num-input"
        type="number"
        inputmode="decimal"
        value={shownValue}
        min={displayMin}
        max={displayMax}
        step={spec.numberStep}
        aria-invalid={shownError ? 'true' : undefined}
        aria-describedby={describedBy}
        oninput={handleNumberInput}
        onblur={handleBlur}
      />
      <span class="num-unit" aria-hidden="true">{spec.suffix}</span>
    </span>
  </div>

  <input
    class="range range-sm"
    type="range"
    min={displayMin}
    max={displayMax}
    step={spec.sliderStep}
    value={displayValue}
    aria-label={`${label} slider`}
    style={`--pct: ${pct}%`}
    oninput={handleRangeInput}
  />

  {#if shownError}
    <p class="field-error" id={`${id}-error`} role="alert">
      <Icon name="warning" size={13} />
      <span>{shownError}</span>
    </p>
  {/if}

  {#if (hint && !shownError) || (actionLabel && onaction)}
    <div class="field-meta">
      {#if hint && !shownError}
        <span class="field-hint" id={`${id}-hint`}>{hint}</span>
      {/if}
      {#if actionLabel && onaction}
        <button type="button" class="field-action" onclick={() => onaction?.()}>
          {actionLabel}
        </button>
      {/if}
    </div>
  {/if}
</div>
