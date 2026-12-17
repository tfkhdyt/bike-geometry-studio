<script lang="ts">
  import Icon from './Icon.svelte'

  interface Props {
    playing: boolean
    cadence: number
    crankDisplay: number
    onTogglePlay: () => void
    onCadenceChange: (value: number) => void
    onCrankChange: (value: number) => void
  }

  let {
    playing,
    cadence,
    crankDisplay,
    onTogglePlay,
    onCadenceChange,
    onCrankChange,
  }: Props = $props()

  const cadencePct = $derived(((cadence - 40) / 80) * 100)
  const crankPct = $derived((crankDisplay / 359) * 100)

  function handleCadence(event: Event): void {
    const value = Number((event.currentTarget as HTMLInputElement).value)
    if (Number.isFinite(value)) onCadenceChange(value)
  }

  function handleCrank(event: Event): void {
    const value = Number((event.currentTarget as HTMLInputElement).value)
    if (Number.isFinite(value)) onCrankChange(value)
  }
</script>

<div class="toolbar" aria-label="Pedaling controls">
  <button
    type="button"
    class="play-btn"
    aria-label={playing ? 'Pause pedaling' : 'Play pedaling'}
    onclick={onTogglePlay}
  >
    <Icon name={playing ? 'pause' : 'play'} size={17} />
    <span>{playing ? 'Pause' : 'Play'}</span>
  </button>

  <div class="tool-control">
    <div class="tool-label">
      <span>Cadence</span>
      <span class="tool-value">{cadence} rpm</span>
    </div>
    <input
      class="range range-tool"
      type="range"
      min="40"
      max="120"
      step="1"
      value={cadence}
      aria-label="Cadence in revolutions per minute"
      style={`--pct: ${cadencePct}%`}
      oninput={handleCadence}
    />
  </div>

  <div class="tool-control tool-control-wide">
    <div class="tool-label">
      <span>Crank angle</span>
      <span class="tool-value">{crankDisplay}°</span>
    </div>
    <input
      class="range range-tool"
      type="range"
      min="0"
      max="359"
      step="1"
      value={crankDisplay}
      aria-label="Crank angle in degrees clockwise from forward; 90 is the bottom of the stroke. Scrubbing pauses playback."
      style={`--pct: ${crankPct}%`}
      oninput={handleCrank}
    />
  </div>
</div>
