import { useEffect, useId, useRef } from 'react'
import { useLatest } from './useLatest'
import { startImportService, stopImportService, updateImportService } from '../lib/deviceBooks'
import { t } from '../i18n'

/**
 * While `label` is set (a long piece of work is running: a conversion, a download or share, a backup, OCR, the phone's
 * file manager), the Android app is held alive when it leaves the screen (home button, another app, screen off), so
 * the work carries on instead of being frozen by Android until the user comes back. The ongoing notification shows
 * the label. No-op in the browser.
 */
export function useKeepAlive(label: string | boolean | undefined) {
  const id = useId()
  const on = !!label
  const kept = useRef(false)
  const latest = useLatest(label)
  useEffect(() => {
    if (!on) return
    let live = true
    const text = typeof latest.current === 'string' ? latest.current : ''
    void startImportService(t('bg.working'), text, id).then((ok) => {
      kept.current = live && ok
      // the label may have changed while the service was starting
      if (kept.current && typeof latest.current === 'string' && latest.current !== text) {
        updateImportService(t('bg.working'), latest.current, 0, 0)
      }
    })
    return () => {
      live = false
      kept.current = false
      stopImportService(id)
    }
  }, [on, id, latest])
  const lastAt = useRef(0)
  useEffect(() => {
    if (!kept.current || typeof label !== 'string') return
    const now = Date.now()
    if (now - lastAt.current < 1000) return // progress texts change often; Android limits notification updates
    lastAt.current = now
    updateImportService(t('bg.working'), label, 0, 0)
  }, [label])
}
