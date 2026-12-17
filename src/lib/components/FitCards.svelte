<script lang="ts">
  import type { FitMetric } from '../fit'
  import {
    formatFitAngle,
    formatFitLength,
    formatFitLengthRange,
    type UnitSystem,
  } from '../units'
  import Icon from './Icon.svelte'

  interface Props {
    metrics: FitMetric[]
    units: UnitSystem
  }

  let { metrics, units }: Props = $props()

  function valueText(metric: FitMetric): string {
    if (metric.unit === 'length') return formatFitLength(metric.value, units)
    return formatFitAngle(metric.value)
  }

  function rangeText(metric: FitMetric): string {
    if (!metric.range) return metric.note ?? ''
    if (metric.unit === 'length') {
      return `Common ${formatFitLengthRange(metric.range, units)}`
    }
    return `Common ${metric.range[0]}°-${metric.range[1]}°`
  }
</script>

<section class="fit-section" aria-labelledby="fit-heading">
  <div class="fit-head">
    <div>
      <p class="eyebrow">Fit readout</p>
      <h2 class="fit-heading" id="fit-heading">Position at a glance</h2>
    </div>
    <p class="fit-disclaimer">
      <Icon name="info" size={15} />
      <span>Estimates from body proportions and 2D mechanics. Not professional bike-fit advice.</span>
    </p>
  </div>

  <div class="fit-grid">
    {#each metrics as metric (metric.id)}
      <article
        class="fit-card"
        class:fit-card-hint={metric.status === 'hint'}
        class:fit-card-neutral={metric.status === 'neutral'}
        data-metric={metric.id}
      >
        <div class="fit-card-top">
          <span class="fit-label">{metric.label}</span>
          {#if metric.status === 'ok'}
            <span class="fit-mark fit-mark-ok" aria-label="Inside the common range">
              <Icon name="check" size={13} />
            </span>
          {:else if metric.status === 'hint'}
            <span class="fit-mark fit-mark-hint" aria-label="Outside the common range">
              <Icon name="warning" size={13} />
            </span>
          {/if}
        </div>
        <div class="fit-value">{valueText(metric)}</div>
        <div class="fit-foot">
          <span class="fit-range">{rangeText(metric)}</span>
          {#if metric.hint}
            <span class="fit-hint">{metric.hint}</span>
          {/if}
        </div>
      </article>
    {/each}
  </div>
</section>
