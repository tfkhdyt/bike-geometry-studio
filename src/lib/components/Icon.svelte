<script lang="ts">
  type IconName =
    | 'play'
    | 'pause'
    | 'copy'
    | 'check'
    | 'reset'
    | 'warning'
    | 'info'
    | 'ruler'
    | 'chevron'
    | 'compare'
    | 'magnify'
    | 'close'
    | 'save'
    | 'arrowRight'
    | 'arrowLeft'
    | 'switch'
    | 'rider'

  interface Props {
    name: IconName
    size?: number
  }

  let { name, size = 18 }: Props = $props()
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if name === 'play'}
    <path d="M8.2 5.2 19 12 8.2 18.8Z" fill="currentColor" stroke="none" />
  {:else if name === 'pause'}
    <rect x="6.5" y="5" width="4" height="14" rx="1.1" fill="currentColor" stroke="none" />
    <rect x="13.5" y="5" width="4" height="14" rx="1.1" fill="currentColor" stroke="none" />
  {:else if name === 'copy'}
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M15 6.5V5.8A1.8 1.8 0 0 0 13.2 4H5.8A1.8 1.8 0 0 0 4 5.8v7.4A1.8 1.8 0 0 0 5.8 15h.7" />
  {:else if name === 'check'}
    <path d="m5 12.6 4.4 4.4L19 7.5" />
  {:else if name === 'reset'}
    <path d="M4.5 4.5v5.8h5.8" />
    <path d="M5.4 14.9a8 8 0 1 0 1.8-8.4L4.5 10.3" />
  {:else if name === 'warning'}
    <path d="M12 3.8 21.3 20H2.7L12 3.8Z" />
    <path d="M12 9.6v4.7" />
    <circle cx="12" cy="16.9" r="0.9" fill="currentColor" stroke="none" />
  {:else if name === 'info'}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11.2v5.3" />
    <circle cx="12" cy="7.9" r="0.9" fill="currentColor" stroke="none" />
  {:else if name === 'ruler'}
    <rect x="2.5" y="8" width="19" height="8" rx="1.6" />
    <path d="M7 8v3M11 8v4.6M15 8v3M18.5 8v4.6" />
  {:else if name === 'chevron'}
    <path d="m6 9 6 6 6-6" />
  {:else if name === 'compare'}
    <rect x="3.5" y="5" width="7" height="14" rx="1.6" />
    <rect x="13.5" y="5" width="7" height="14" rx="1.6" />
  {:else if name === 'magnify'}
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 4.5 4.5M10.5 7.6v5.8M7.6 10.5h5.8" />
  {:else if name === 'close'}
    <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />
  {:else if name === 'save'}
    <path d="M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-4.2L5.5 20V5.5a1 1 0 0 1 1-1Z" />
  {:else if name === 'arrowRight'}
    <path d="M5 12h14m-5.5-5.5L19 12l-5.5 5.5" />
  {:else if name === 'arrowLeft'}
    <path d="M19 12H5m5.5-5.5L5 12l5.5 5.5" />
  {:else if name === 'switch'}
    <path d="M4 8h13m-3.5-3.5L17 8l-3.5 3.5" />
    <path d="M20 16H7m3.5-3.5L7 16l3.5 3.5" />
  {:else if name === 'rider'}
    <circle cx="12" cy="7.2" r="3" />
    <path d="M5.4 20c.8-4 3.3-6 6.6-6s5.8 2 6.6 6" />
  {/if}
</svg>
