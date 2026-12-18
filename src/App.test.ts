// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { tick } from 'svelte'
import App from './App.svelte'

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
    expect(screen.getByRole('heading', { name: 'Frame & rider inputs' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Solved geometry & fit' })).toBeTruthy()
  })
})
