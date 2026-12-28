// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import CompareView from './CompareView.svelte'
import { fixtureRider, fixtureState } from '../testFixtures'
import { toSavedSetup, type SavedSetupRecord } from '../setups'

function makeRecords(reachDelta: number): Record<'A' | 'B', SavedSetupRecord> {
  const stateA = fixtureState('road')
  const stateB = fixtureState('road')
  stateB.geometry.frameReach += reachDelta
  return {
    A: { id: 'a', name: 'Setup A', setup: toSavedSetup(stateA) },
    B: { id: 'b', name: 'Setup B', setup: toSavedSetup(stateB) },
  }
}

function renderCompare(reachDelta: number): void {
  const noop = vi.fn()
  render(CompareView, {
    props: {
      setups: makeRecords(reachDelta),
      units: 'metric',
      rider: fixtureRider('road'),
      crankAngle: 0,
      crankDisplay: 0,
      playing: false,
      cadence: 80,
      showCallouts: true,
      onTogglePlay: noop,
      onCadenceChange: noop,
      onCrankChange: noop,
      onToggleCallouts: noop,
      onBack: noop,
      onEdit: noop,
    },
  })
}

function rowFor(label: string): HTMLElement {
  const header = screen.getByRole('rowheader', { name: label })
  const row = header.closest('tr')
  if (!row) throw new Error(`Row not found: ${label}`)
  return row
}

describe('CompareView table rows', () => {
  afterEach(() => {
    cleanup()
  })

  it('marks rows as same when values and delta are equal at display precision', () => {
    renderCompare(0.03)
    const row = rowFor('Frame reach')
    expect(row.classList.contains('is-changed')).toBe(false)
    const cells = within(row).getAllByRole('cell')
    expect(cells[0].textContent).toBe('390.9 mm')
    expect(cells[1].textContent).toBe('390.9 mm')
    expect(cells[2].textContent).toBe('same')
  })

  it('shows a nonzero display delta for changed rows', () => {
    renderCompare(1.5)
    const row = rowFor('Frame reach')
    expect(row.classList.contains('is-changed')).toBe(true)
    const cells = within(row).getAllByRole('cell')
    expect(cells[2].textContent).toBe('+1.5 mm')
  })
})

describe('CompareView switch preview emphasis', () => {
  afterEach(() => {
    cleanup()
  })

  it('shows the other setup as a ghost and labels a 25 mm change with its true distance', async () => {
    renderCompare(25)
    await fireEvent.click(screen.getByRole('button', { name: 'Switch preview' }))

    const emphasis = screen.getByRole('button', { name: 'Emphasize changes' })
    expect(emphasis.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.switch-ghost')).not.toBeNull()
    expect(
      screen.getByRole('img', {
        name: /Ground-anchored differences from Setup A to Setup B/,
      }),
    ).toBeTruthy()
    expect(screen.getAllByText('25.0 mm')).toHaveLength(2)

    await fireEvent.click(emphasis)
    expect(emphasis.getAttribute('aria-pressed')).toBe('false')
    expect(document.querySelector('.switch-ghost')).toBeNull()
    expect(
      screen.queryByRole('img', { name: /Ground-anchored differences/ }),
    ).toBeNull()
    expect(screen.queryByText('25.0 mm')).toBeNull()
  })
})
