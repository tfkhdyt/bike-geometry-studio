// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { tick } from 'svelte'
import App from './App.svelte'
import { createDefaultState } from './lib/setup'
import { toSavedSetup } from './lib/setups'

function installBrowserStubs(): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
  window.scrollTo = vi.fn()
}

function savedSetupsSelect(): HTMLSelectElement {
  return screen.getByLabelText('Saved setups') as HTMLSelectElement
}

function optionByName(name: string): HTMLOptionElement {
  const option = Array.from(savedSetupsSelect().querySelectorAll('option')).find(
    (entry) => entry.textContent?.trim() === name,
  )
  if (!option) throw new Error(`Option not found: ${name}`)
  return option as HTMLOptionElement
}

async function saveAs(name: string): Promise<void> {
  await fireEvent.click(screen.getByRole('button', { name: 'Save as new setup' }))
  const dialog = await screen.findByRole('dialog', { name: 'Save as new setup' })
  const input = within(dialog).getByLabelText('Setup name')
  await fireEvent.input(input, { target: { value: name } })
  await fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await tick()
}

function currentSetupName(): string | null {
  return document.querySelector('.setup-current-name')?.textContent ?? null
}

describe('App setup and dialog flows', () => {
  beforeEach(() => {
    installBrowserStubs()
    window.localStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('opens Save with focus on the name field and returns focus on Escape', async () => {
    render(App)
    const openButton = screen.getByRole('button', { name: 'Save as new setup' })
    openButton.focus()
    await fireEvent.click(openButton)

    const dialog = await screen.findByRole('dialog', { name: 'Save as new setup' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const input = within(dialog).getByLabelText('Setup name')
    expect(document.activeElement).toBe(input)

    await fireEvent.keyDown(window, { key: 'Escape' })
    await tick()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(openButton)
  })

  it('saves a named setup and applies updates', async () => {
    render(App)
    await saveAs('Road fit')

    expect(currentSetupName()).toBe('Road fit')
    expect(optionByName('Road fit')).toBeTruthy()
    expect(screen.queryByText('Unsaved changes')).toBeNull()

    const stemLength = screen.getByLabelText('Stem length')
    await fireEvent.input(stemLength, { target: { value: '110' } })
    await tick()
    expect(screen.getByText('Unsaved changes')).toBeTruthy()

    const updateButton = screen.getByRole('button', { name: 'Update setup' })
    expect((updateButton as HTMLButtonElement).disabled).toBe(false)
    await fireEvent.click(updateButton)
    await tick()
    expect(screen.queryByText('Unsaved changes')).toBeNull()
  })

  it('reverts unsaved changes back to the active saved setup and keeps display units', async () => {
    render(App)
    await saveAs('Road fit')

    const revertButton = screen.getByRole('button', { name: 'Revert changes' })
    expect((revertButton as HTMLButtonElement).disabled).toBe(true)

    const stemLength = screen.getByLabelText('Stem length') as HTMLInputElement
    await fireEvent.input(stemLength, { target: { value: '110' } })
    await fireEvent.blur(stemLength)
    await tick()
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    expect((revertButton as HTMLButtonElement).disabled).toBe(false)

    await fireEvent.click(screen.getByRole('button', { name: 'Imperial' }))
    await tick()
    await fireEvent.click(revertButton)
    await tick()
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    expect((screen.getByLabelText('Stem length') as HTMLInputElement).value).toBe('3.94')
    expect(screen.getByRole('button', { name: 'Imperial' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect((revertButton as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps display units on Reset and confirms before Load discards an unnamed setup', async () => {
    render(App)
    await saveAs('Saved A')

    await fireEvent.click(screen.getByRole('button', { name: 'Imperial' }))
    expect(screen.getByRole('button', { name: 'Imperial' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    await fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await tick()
    expect(screen.getByRole('button', { name: 'Imperial' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(currentSetupName()).toBe('Current setup')

    await fireEvent.click(screen.getByRole('button', { name: 'Metric' }))
    const stemLength = screen.getByLabelText('Stem length') as HTMLInputElement
    await fireEvent.input(stemLength, { target: { value: '110' } })
    await fireEvent.blur(stemLength)
    await fireEvent.change(savedSetupsSelect(), {
      target: { value: optionByName('Saved A').value },
    })
    await tick()

    await fireEvent.click(screen.getByRole('button', { name: 'Load' }))
    const dialog = await screen.findByRole('dialog', { name: 'Load Saved A?' })
    expect(
      within(dialog).getByText('The current custom values are not saved and will be lost.'),
    ).toBeTruthy()
    const confirmLoad = within(dialog).getByRole('button', { name: 'Load' })
    expect(document.activeElement).toBe(confirmLoad)

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await tick()
    expect((screen.getByLabelText('Stem length') as HTMLInputElement).value).toBe('110')

    await fireEvent.click(screen.getByRole('button', { name: 'Load' }))
    const secondDialog = await screen.findByRole('dialog', { name: 'Load Saved A?' })
    await fireEvent.click(within(secondDialog).getByRole('button', { name: 'Load' }))
    await tick()
    expect(currentSetupName()).toBe('Saved A')
    expect((screen.getByLabelText('Stem length') as HTMLInputElement).value).toBe('100')
  })

  it('asks for confirmation on Delete and focuses Cancel first', async () => {
    render(App)
    await saveAs('Delete me')

    await fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Delete me?' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
    expect(document.activeElement).toBe(cancel)

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await tick()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(currentSetupName()).toBe('Current setup')
    expect(
      Array.from(savedSetupsSelect().querySelectorAll('option')).some(
        (entry) => entry.textContent?.trim() === 'Delete me',
      ),
    ).toBe(false)
  })

  it('compares two saved setups from a focused dialog', async () => {
    render(App)
    await saveAs('Alpha')
    await fireEvent.input(screen.getByLabelText('Stem length'), { target: { value: '120' } })
    await saveAs('Beta')

    await fireEvent.click(screen.getByRole('button', { name: /Compare setups/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Compare setups' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const firstSelect = within(dialog).getAllByRole('combobox')[0]
    expect(document.activeElement).toBe(firstSelect)

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Compare' }))
    await tick()
    expect(screen.getByRole('heading', { level: 1, name: / vs / })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Frame inputs' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Solved geometry & fit' })).toBeTruthy()
    expect(screen.queryByRole('rowheader', { name: 'Rider height' })).toBeNull()
    expect(screen.queryByRole('rowheader', { name: 'Inseam length' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Rider 175 cm \/ 81 cm$/ })).toBeTruthy()
  })

  it('edits the global rider from the header popover and persists valid values', async () => {
    render(App)
    await tick()
    const riderButton = screen.getByRole('button', { name: 'Rider 175 cm / 81 cm' })
    expect(riderButton.getAttribute('aria-expanded')).toBe('false')

    await fireEvent.click(riderButton)
    const popover = await screen.findByRole('dialog', { name: 'Rider settings' })
    expect(riderButton.getAttribute('aria-expanded')).toBe('true')
    const heightInput = within(popover).getByLabelText('Rider height') as HTMLInputElement
    expect(within(popover).getByLabelText('Inseam length')).toBeTruthy()

    await fireEvent.input(heightInput, { target: { value: '185' } })
    await fireEvent.blur(heightInput)
    await tick()
    expect(screen.getByRole('button', { name: 'Rider 185 cm / 81 cm' })).toBeTruthy()
    expect(
      JSON.parse(window.localStorage.getItem('bike-geometry-studio.rider.v1') ?? 'null'),
    ).toEqual({ v: 1, height: 1850, inseam: 810 })

    await fireEvent.keyDown(window, { key: 'Escape' })
    await tick()
    expect(screen.queryByRole('dialog', { name: 'Rider settings' })).toBeNull()
  })

  it('keeps the global rider outside setup edits and Reset', async () => {
    render(App)
    await saveAs('Road fit')

    await fireEvent.click(screen.getByRole('button', { name: 'Rider 175 cm / 81 cm' }))
    const popover = await screen.findByRole('dialog', { name: 'Rider settings' })
    const heightInput = within(popover).getByLabelText('Rider height') as HTMLInputElement
    await fireEvent.input(heightInput, { target: { value: '185' } })
    await fireEvent.blur(heightInput)
    await tick()
    expect(screen.queryByText('Unsaved changes')).toBeNull()
    const updateButton = screen.getByRole('button', { name: 'Update setup' })
    expect((updateButton as HTMLButtonElement).disabled).toBe(true)

    await fireEvent.click(document.body)
    await tick()
    expect(screen.queryByRole('dialog', { name: 'Rider settings' })).toBeNull()

    await fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await tick()
    expect(screen.getByRole('button', { name: 'Rider 185 cm / 81 cm' })).toBeTruthy()
    expect(currentSetupName()).toBe('Current setup')
  })

  it('keeps a stored saddle override intact and clamps it at runtime when the rider changes', async () => {
    window.history.replaceState({}, '', '/?saddleHeight=900')
    render(App)
    await saveAs('Override fit')
    await tick()

    const storedSetups = () =>
      JSON.parse(window.localStorage.getItem('bike-geometry-studio.setups.v3') ?? 'null') as {
        setups: Array<{ setup: { saddleOverride: number | null } }>
      }
    expect(storedSetups().setups[0].setup.saddleOverride).toBe(900)
    const initialHint = screen.getByText(
      /Saved override 900 mm is clamped to this rider's max/,
    ).textContent

    await fireEvent.click(screen.getByRole('button', { name: 'Rider 175 cm / 81 cm' }))
    const popover = await screen.findByRole('dialog', { name: 'Rider settings' })
    const heightInput = within(popover).getByLabelText('Rider height') as HTMLInputElement
    const inseamInput = within(popover).getByLabelText('Inseam length') as HTMLInputElement
    await fireEvent.input(heightInput, { target: { value: '160' } })
    await fireEvent.blur(heightInput)
    await fireEvent.input(inseamInput, { target: { value: '70' } })
    await fireEvent.blur(inseamInput)
    await tick()

    expect(screen.queryByText('Unsaved changes')).toBeNull()
    expect(storedSetups().setups[0].setup.saddleOverride).toBe(900)
    const changedHint = screen.getByText(
      /Saved override 900 mm is clamped to this rider's max/,
    ).textContent
    expect(changedHint).not.toBe(initialHint)
  })

  it('migrates legacy saved setups and seeds the global rider on load', async () => {
    const legacySetup = toSavedSetup(createDefaultState())
    window.localStorage.setItem(
      'bike-geometry-studio.setups.v2',
      JSON.stringify({
        v: 2,
        setups: [
          {
            id: 'legacy-id',
            name: 'Legacy road',
            setup: { ...legacySetup, rider: { height: 1800, inseam: 850 } },
          },
        ],
      }),
    )
    window.localStorage.setItem(
      'bike-geometry-studio.editor.v1',
      JSON.stringify({ v: 1, activeId: 'legacy-id', search: '' }),
    )

    render(App)
    await tick()

    expect(currentSetupName()).toBe('Legacy road')
    expect(screen.getByRole('button', { name: 'Rider 180 cm / 85 cm' })).toBeTruthy()
    expect(window.localStorage.getItem('bike-geometry-studio.setups.v2')).toBeNull()
    const stored = JSON.parse(
      window.localStorage.getItem('bike-geometry-studio.setups.v3') ?? 'null',
    ) as { v: number; setups: Array<{ setup: Record<string, unknown> }> }
    expect(stored.v).toBe(3)
    expect('rider' in stored.setups[0].setup).toBe(false)
    expect(
      JSON.parse(window.localStorage.getItem('bike-geometry-studio.rider.v1') ?? 'null'),
    ).toEqual({ v: 1, height: 1800, inseam: 850 })
  })
})
