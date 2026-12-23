import { waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { preloadEditorFeatures } from '@/loader'
import { act, DocumentEditor, fireEvent, render, screen } from '../helpers'

const lazyOverlays = vi.hoisted(() => {
  let releaseGate: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    releaseGate = resolve
  })
  return {
    importCount: 0,
    gate,
    release: () => releaseGate(),
  }
})

vi.mock('@/editor/lazy/floatingOverlays', async (importOriginal) => {
  lazyOverlays.importCount += 1
  await lazyOverlays.gate
  return importOriginal<typeof import('@/editor/lazy/floatingOverlays')>()
})

describe('DocumentEditor 惰性功能首次加载', () => {
  it('首次打开块工具时按需加载浮层并复用同一加载请求', async () => {
    const onChange = vi.fn()
    render(<DocumentEditor value="正文" onChange={onChange} />)

    expect(lazyOverlays.importCount).toBe(0)
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()

    const handle = screen.getByRole('button', { name: '打开块工具' })
    fireEvent.click(handle)

    await waitFor(() => expect(lazyOverlays.importCount).toBe(1))
    expect(screen.queryByRole('menu', { name: '块工具' })).toBeNull()

    const concurrentPreloads = Promise.all([
      preloadEditorFeatures(['floating-overlays']),
      preloadEditorFeatures(['floating-overlays']),
    ])
    await act(async () => {
      lazyOverlays.release()
      await concurrentPreloads
    })
    await expect(concurrentPreloads).resolves.toEqual([
      { loaded: ['floating-overlays'], failed: [] },
      { loaded: ['floating-overlays'], failed: [] },
    ])

    const menu = await screen.findByRole('menu', { name: '块工具' })
    expect(lazyOverlays.importCount).toBe(1)
    fireEvent.click(within(menu).getByRole('menuitem', { name: '创建副本' }))
    expect(onChange).toHaveBeenLastCalledWith('正文\n\n正文')
  })
})
