// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const service = vi.hoisted(() => ({
  startImportService: vi.fn(async () => true),
  updateImportService: vi.fn(),
  stopImportService: vi.fn(),
}))
vi.mock('../lib/deviceBooks', () => service)

import { useKeepAlive } from './useKeepAlive'

beforeEach(() => {
  service.startImportService.mockClear()
  service.stopImportService.mockClear()
  service.updateImportService.mockClear()
})

describe('useKeepAlive', () => {
  it('holds the app while the work runs and lets go when it ends, under its own name', async () => {
    const { rerender } = renderHook(({ label }: { label?: string }) => useKeepAlive(label), { initialProps: { label: undefined } as { label?: string } })
    expect(service.startImportService).not.toHaveBeenCalled()
    rerender({ label: 'ממיר' })
    expect(service.startImportService).toHaveBeenCalledTimes(1)
    const holder = (service.startImportService.mock.calls[0] as unknown as [string, string, string])[2]
    expect(holder).toBeTruthy()
    rerender({ label: 'ממיר 2/5' }) // progress does not start it again
    expect(service.startImportService).toHaveBeenCalledTimes(1)
    rerender({ label: undefined })
    expect(service.stopImportService).toHaveBeenCalledWith(holder)
  })

  it('lets go when the screen that ran the work closes', () => {
    const { unmount } = renderHook(() => useKeepAlive(true))
    unmount()
    expect(service.stopImportService).toHaveBeenCalledTimes(1)
  })
})
