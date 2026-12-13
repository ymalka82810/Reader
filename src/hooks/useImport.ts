import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { BookMeta } from '../lib/db'
import { placeNewBook, rememberPhoneFile } from '../lib/phoneFiles'
import { importFile, isAbort, isAlreadyInLibrary, DeferredDuplicate, type DuplicateChoice } from '../lib/importBook'
import { onLaunchFiles, takeSharedFiles } from '../lib/inbox'
import { startImportService, stopImportService, updateImportService } from '../lib/deviceBooks'
import { identifyAround as aroundOf, identifyNew, setBackfillLeft } from '../lib/autoIdentify'
import { loadSettings } from '../lib/settings'
import { begin, end, fileKey, forgetCrashed, pathKey } from '../lib/crashGuard'
import { t } from '../i18n'

export type DupBatch = {
  items: { name: string; title: string; existing: BookMeta; choice: DuplicateChoice }[]
  done: (choices: DuplicateChoice[]) => void
}
/** a file read only when its turn comes, so a long batch from the phone isn't held in memory all at once */
export type LazyFile = {
  name: string
  load: () => Promise<File>
  /** a book found on the phone: where its file is, so the file can follow the book's name later */
  devicePath?: string
}

export type AddOptions = {
  /** books from a scan of the phone: a book the library already has is skipped without asking or reporting it */
  skipDuplicates?: boolean
  /** called after each item that was added, skipped or failed; not for one that was cancelled, which is not dealt with */
  onEach?: (index: number) => void
}

export type DupAsk = { file: string; existing: BookMeta; answer: (c: DuplicateChoice) => void }

type Deps = {
  refresh: () => Promise<void>
  setError: (msg: string | undefined) => void
  showToast?: (msg: string) => void
}

type Batch = { done: number; total: number; deadline?: number }
/** a book still to be added (or being added now), as the screen lists it */
type QueueItem = { id: number; name: string; active: boolean }
type State = {
  /** the queue is working; the library stays usable meanwhile */
  running: boolean
  /** what the current book is going through ("reading", "counting"…) */
  message?: string
  batch?: Batch
  /** the books not finished yet, each of which can be cancelled alone */
  queue: QueueItem[]
  /** a same-title book already exists: waits for the user's choice */
  dupBatch?: DupBatch
  dupDetail: boolean
  dupAsk?: DupAsk
  /** the run identifies the books already in the library rather than adding any */
  identifying?: boolean
}

/*
 * The queue lives outside React, so it keeps going when the library is left (a book is opened to read) and
 * is picked up again, with its progress, when the library comes back. The screen only shows it.
 */
let state: State = { running: false, dupDetail: false, queue: [] }
const listeners = new Set<() => void>()
const setState = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** the crash guard's key of a file in the queue: its place on the phone, or its name and size */
const guardKey = (item: File | LazyFile) =>
  'devicePath' in item && item.devicePath ? pathKey(item.devicePath) : item instanceof File ? fileKey(item.name, item.size) : `file:${item.name}`

/** the library on screen: where books are refreshed and errors shown (none while a book is being read) */
let handlers: Deps | undefined
/** what finished while no library was on screen, shown when the next one mounts */
let pendingError: string | undefined

type Entry = { id: number; item: File | LazyFile; skipDuplicates?: boolean; onEach?: () => void; cancelled?: boolean; ctrl?: AbortController }
type Run = { entries: Entry[]; ctrl: AbortController; done: Promise<void>; processed: number; activeId?: number }
let nextId = 0

const queueOf = (run: Run): QueueItem[] =>
  run.entries
    .slice(run.processed)
    .filter((e) => !e.cancelled)
    .map((e) => ({ id: e.id, name: e.item.name, active: e.id === run.activeId }))
let current: Run | undefined

/** Adds files to the queue: starts it, or joins the one already running (its progress then covers them too). */
function enqueue(files: FileList | (File | LazyFile)[], { skipDuplicates, onEach }: AddOptions = {}): Promise<void> {
  const entries: Entry[] = Array.from(files).map((item, i) => ({ id: nextId++, item, skipDuplicates, onEach: onEach && (() => onEach(i)) }))
  if (current) {
    current.entries.push(...entries)
    // a single file shows no progress bar; with more joining, the bar counts them all
    if (entries.length) setState({ batch: { done: current.processed, total: current.entries.length }, queue: queueOf(current) })
    return current.done
  }
  const ctrl = new AbortController()
  const run: Run = { entries, ctrl, done: Promise.resolve(), processed: 0 }
  current = run
  run.done = work(run).finally(() => {
    current = undefined
    afterRun()
  })
  return run.done
}

/** stops one book: while it waits it is simply skipped, while it is being added it is dropped without a trace; the rest go on */
function cancelOne(id: number) {
  const e = current?.entries.find((x) => x.id === id)
  if (!e || e.cancelled) return
  e.cancelled = true
  e.ctrl?.abort()
  if (current?.activeId === id) state.dupAsk?.answer('skip') // its question, if it is waiting on one
  if (current) setState({ queue: queueOf(current) })
}

/**
 * Identifies the books already in the library, once (lib/autoIdentify's backfill), as a run of the queue: in the
 * background, with its notice, notification and cancel button. What is left is kept after each book, so a run cut short
 * by closing the app goes on at the next start; cancelling it ends it for good. Files added meanwhile wait and are added
 * after it. Starts nothing while another run is going.
 */
function identifyLibrary(ids: string[]) {
  if (current || !ids.length) return
  const ctrl = new AbortController()
  const run: Run = { entries: [], ctrl, done: Promise.resolve(), processed: 0 }
  current = run
  run.done = (async () => {
    const { signal } = ctrl
    const started = Date.now()
    setState({ running: true, identifying: true, message: t('identify.libraryProgress'), batch: { done: 0, total: ids.length }, queue: [] })
    let kept = false
    const service = startImportService(t('identify.libraryTitle'), '', 'identify').then((ok) => (kept = ok))
    let lastAt = 0
    const progress = (done: number, total: number) => {
      const now = Date.now()
      setState({ batch: { done, total, deadline: done ? now + ((now - started) / done) * (total - done) : undefined } })
      if (kept && now - lastAt >= 1000) {
        lastAt = now
        updateImportService(`${t('identify.libraryTitle')} (${done}/${total})`, '', done, total)
      }
    }
    try {
      // a pause between books keeps a large library under Google Books' limit on requests
      const r = await identifyNew(ids, signal, progress, (left) => setBackfillLeft(left), 400, (why) =>
        // said at once, not only at the end: what goes on now is read from the files alone
        setState({ message: t(why === 'quota' ? 'identify.offlineQuota' : 'identify.offlineNetwork') }),
      )
      handlers?.showToast?.(
        r.later
          ? t(r.why === 'quota' ? 'identify.libraryLaterQuota' : 'identify.libraryLater', { n: r.later })
          : t('identify.libraryDone', { saved: r.saved, pending: r.pending }),
      )
    } catch {
      setBackfillLeft(undefined) // cancelled: not started again
      handlers?.showToast?.(t('identify.libraryCancelled'))
    }
    void service.then(() => stopImportService('identify'))
    setState({ running: false, identifying: false, message: undefined, batch: undefined, queue: [] })
    await handlers?.refresh()
    if (run.entries.length) {
      // files added while it ran waited for it; cancelling the identification does not cancel them
      run.ctrl = new AbortController()
      await work(run)
    }
  })().finally(() => {
    current = undefined
    afterRun()
  })
}

/** the books whose names the user gave while another run was going: the books around them are identified after it */
const aroundLater = new Set<string>()

function afterRun() {
  if (!aroundLater.size) return
  const ids = [...aroundLater]
  aroundLater.clear()
  setTimeout(() => identifyAround(ids), 0)
}

/**
 * The user just gave these books their names: the books around them (their series, their author's books with no clear
 * name) are identified again with what that tells, as a run of the queue in the background. Nothing shows when there
 * are none; during another run it waits for it to end.
 */
function identifyAround(ids: string[]) {
  if (!ids.length || !loadSettings().autoIdentify) return
  if (current) {
    for (const id of ids) aroundLater.add(id)
    return
  }
  const ctrl = new AbortController()
  const run: Run = { entries: [], ctrl, done: Promise.resolve(), processed: 0 }
  current = run
  run.done = (async () => {
    const { signal } = ctrl
    // held like the queue, so it goes on when the app leaves the screen
    const service = startImportService(t('identify.aroundProgress'), '', 'around')
    try {
      const r = await aroundOf(ids, signal, (done, total) =>
        setState({ running: true, identifying: true, message: t('identify.aroundProgress'), batch: { done, total }, queue: [] }),
      )
      if (r && (r.saved || r.pending)) handlers?.showToast?.(t('identify.aroundDone', { saved: r.saved, pending: r.pending }))
    } catch {
      /* cancelled: the books stay as they were */
    }
    void service.then(() => stopImportService('around'))
    setState({ running: false, identifying: false, message: undefined, batch: undefined, queue: [] })
    await handlers?.refresh()
    if (run.entries.length) {
      run.ctrl = new AbortController()
      await work(run)
    }
  })().finally(() => {
    current = undefined
    afterRun()
  })
}

/**
 * Shows the books added so far, at most once in a while: refreshing the library after every book of a long batch read
 * the whole library and redrew every cover each time, which froze the screen and made it jump. The end of the run
 * refreshes at once anyway.
 */
const REFRESH_EVERY_MS = 2500
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let lastRefresh = 0
function refreshSoon() {
  if (refreshTimer) return
  const wait = Math.max(0, lastRefresh + REFRESH_EVERY_MS - Date.now())
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined
    lastRefresh = Date.now()
    void handlers?.refresh()
  }, wait)
}

/** stops the queue: the book in progress is dropped without a trace, the ones already added stay, the rest are not read */
function cancel() {
  if (current) setState({ message: t('import.cancelling'), batch: undefined, queue: [] }) // shown at once, before the work behind it winds down
  current?.ctrl.abort()
  // a question waiting for an answer would hold the queue open
  state.dupAsk?.answer('skip')
  state.dupBatch?.done(state.dupBatch.items.map(() => 'skip'))
}

async function work(run: Run) {
  const { entries, ctrl } = run
  const { signal } = ctrl
  handlers?.setError(undefined)
  pendingError = undefined
  const errors: string[] = []
  let started = Date.now()
  setState({ running: true, message: undefined, batch: entries.length > 1 ? { done: 0, total: entries.length } : undefined, queue: queueOf(run) })
  // keep the screen awake while importing; best-effort, released on completion
  let wake: { release(): Promise<void> } | undefined
  const takeWake = () =>
    (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
      ?.request('screen')
      .then((w) => (wake = w))
      .catch((e) => console.warn('wake lock unavailable', e)) // best-effort: importing works without it
  void takeWake()
  // Android app: a foreground service keeps the app alive while it is not on the screen, so the queue carries on
  // instead of pausing, and the ongoing notification shows its progress (no-op in the browser)
  let kept = false
  let lastKey = ''
  let lastAt = 0
  const showProgress = () => {
    if (!kept) return
    const b = state.batch
    const text = state.dupAsk || state.dupBatch ? t('import.bgAsk') : (state.message ?? '')
    const key = `${b?.done}/${b?.total}|${text}`
    const now = Date.now()
    if (key === lastKey || now - lastAt < 1000) return
    lastKey = key
    lastAt = now
    updateImportService(b ? `${t('import.bgTitle')} (${b.done}/${b.total})` : t('import.bgTitle'), text, b?.done ?? 0, b?.total ?? 0)
  }
  const service = startImportService(t('import.bgTitle'), '').then((ok) => {
    kept = ok
    showProgress() // what happened while the service was starting
    return ok
  })
  const unwatch = subscribe(showProgress)
  const warn = (e: BeforeUnloadEvent) => e.preventDefault()
  window.addEventListener('beforeunload', warn)
  const deferred: { name: string; err: DeferredDuplicate }[] = []
  /** the books added by this run, identified at its end */
  const added: string[] = []
  // entries can be added while this loop runs
  for (let i = 0; i < entries.length && !signal.aborted; i++) {
    const entry = entries[i]!
    const { item, skipDuplicates, onEach } = entry
    if (entry.cancelled) {
      // cancelled while waiting: not dealt with, so a scan of the phone offers it again
      run.processed = i + 1
      setState({ queue: queueOf(run), batch: entries.length > 1 ? { done: i + 1, total: entries.length } : undefined })
      continue
    }
    // leaving the tab pauses the queue instead of failing the next file; paused time doesn't count towards the ETA
    if (document.visibilityState === 'hidden') await service // whether the service holds the app decides if the queue pauses
    if (document.visibilityState === 'hidden' && !kept) {
      const pausedAt = Date.now()
      await new Promise<void>((resolve) => {
        const on = () => {
          if (document.visibilityState !== 'visible') return
          document.removeEventListener('visibilitychange', on)
          resolve()
        }
        document.addEventListener('visibilitychange', on)
      })
      started += Date.now() - pausedAt
      void takeWake()
    }
    // this book's own switch, which the whole queue's switch also throws
    const own = new AbortController()
    entry.ctrl = own
    const stopWithQueue = () => own.abort()
    signal.addEventListener('abort', stopWithQueue, { once: true })
    run.activeId = entry.id
    // written down while it is worked on: if it closes the app, the next start sets it aside (lib/crashGuard)
    const guard = guardKey(item)
    begin(guard, item.name, 'import')
    try {
      setState({ message: t('import.adding', { name: item.name }), queue: queueOf(run) })
      const f = 'load' in item ? await item.load() : item
      own.signal.throwIfAborted()
      const several = entries.length > 1
      const rec = await importFile(
        f,
        (message) => setState({ message }),
        skipDuplicates
          ? async () => 'skip'
          : // in a batch, duplicates wait until the rest are done and are then asked about together
            several
            ? async () => 'defer'
            : (existing) => new Promise<DuplicateChoice>((resolve) => setState({ dupAsk: { file: f.name, existing, answer: resolve } })),
        own.signal,
      )
      if ('devicePath' in item && item.devicePath) await rememberPhoneFile(rec.id, item.devicePath).catch(() => {})
      await placeNewBook(rec.id) // into the phone's books folder, in the sub-folder of its library folder
      added.push(rec.id)
      forgetCrashed(guard) // added by hand after it once closed the app: it went through this time
      refreshSoon() // the new book shows up soon, without redrawing the whole library after every single book
    } catch (e) {
      if (signal.aborted) break // the whole queue was cancelled: not a failure, and not worth reporting per file
      // only this book was cancelled: nothing to report, on to the next
      if (!(own.signal.aborted || isAbort(e))) {
        if (e instanceof DeferredDuplicate) deferred.push({ name: item.name, err: e })
        else if (!(skipDuplicates && isAlreadyInLibrary(e))) errors.push(`${item.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    } finally {
      end(guard)
      signal.removeEventListener('abort', stopWithQueue)
      run.activeId = undefined
      entry.ctrl = undefined
    }
    if (!own.signal.aborted) onEach?.() // a book cancelled while being added is not dealt with either
    const done = (run.processed = i + 1)
    const nowMs = Date.now()
    setState({
      dupAsk: undefined,
      queue: queueOf(run),
      batch:
        entries.length > 1
          ? { done, total: entries.length, deadline: nowMs + ((nowMs - started) / done) * (entries.length - done) }
          : undefined,
    })
  }
  if (deferred.length && !signal.aborted) {
    setState({ message: undefined, batch: undefined, dupDetail: false })
    const choices = await new Promise<DuplicateChoice[]>((done) =>
      setState({
        dupBatch: {
          items: deferred.map((d) => ({ name: d.name, title: d.err.title, existing: d.err.existing, choice: 'skip' })),
          done,
        },
      }),
    )
    setState({ dupBatch: undefined })
    for (const [i, d] of deferred.entries()) {
      if (signal.aborted) break
      const choice = choices[i] ?? 'skip'
      if (choice !== 'skip') setState({ message: t('import.adding', { name: d.name }) })
      const guard = `file:${d.name}`
      if (choice !== 'skip') begin(guard, d.name, 'import')
      try {
        // a converted book is converted again here (it isn't kept while waiting), so it reports progress and can be cancelled
        const rec = await d.err.commit(choice, (message) => setState({ message }), signal)
        if (rec) added.push(rec.id)
      } catch (e) {
        if (signal.aborted) break
        errors.push(`${d.name}: ${e instanceof Error ? e.message : String(e)}`)
      } finally {
        end(guard)
      }
    }
  }
  // the new books are identified while the queue still holds the app (and its notification) in the background
  if (added.length && !signal.aborted && loadSettings().autoIdentify) {
    setState({ batch: undefined, queue: [], dupAsk: undefined, message: t('identify.autoProgress', { done: 1, total: added.length }) })
    try {
      let offline: string | undefined
      const { saved, pending } = await identifyNew(
        added,
        signal,
        (done, total) =>
          setState({ message: offline ?? t('identify.autoProgress', { done: Math.min(done + 1, total), total }) }),
        undefined,
        0,
        (why) => setState({ message: (offline = t(why === 'quota' ? 'identify.offlineQuota' : 'identify.offlineNetwork')) }),
      )
      if (saved) handlers?.showToast?.(t('identify.autoSaved', { n: saved }))
      else if (pending) handlers?.showToast?.(t('identify.autoPending', { n: pending }))
    } catch {
      /* cancelled with the queue: the books stay as they were added */
    }
  }
  const cancelled = signal.aborted // also while the duplicates were being asked about or added
  window.removeEventListener('beforeunload', warn)
  unwatch()
  void service.then(() => stopImportService()) // also when the queue ended before the service had started
  void wake?.release().catch(() => {}) // already released by the browser (e.g. tab was hidden): nothing to do
  setState({ running: false, message: undefined, batch: undefined, dupAsk: undefined, queue: [] })
  const error = errors.length ? errors.join('\n') : undefined
  if (error) {
    if (handlers) handlers.setError(error)
    else pendingError = error
  }
  if (cancelled) handlers?.showToast?.(t('import.cancelled'))
  clearTimeout(refreshTimer)
  refreshTimer = undefined
  lastRefresh = Date.now()
  await handlers?.refresh()
}

/** importing files: a queue that works in the background and can be cancelled, duplicate prompts, and files shared into the app */
export function useImport(deps: Deps) {
  const s = useSyncExternalStore(subscribe, () => state)
  const [now, setNow] = useState(() => Date.now())
  const ticking = !!s.batch
  useEffect(() => {
    if (!ticking) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [ticking])

  // the latest library on screen receives the refreshes and errors; a finished import's error waits for it
  useLayoutEffect(() => {
    handlers = deps
    if (pendingError) {
      deps.setError(pendingError)
      pendingError = undefined
    }
    return () => {
      if (handlers === deps) handlers = undefined
    }
  })

  const addFiles = useCallback((files: FileList | (File | LazyFile)[], opts?: AddOptions) => enqueue(files, opts), [])
  const addRef = useRef(addFiles)
  useLayoutEffect(() => {
    addRef.current = addFiles
  })
  useEffect(() => {
    takeSharedFiles().then((f) => {
      if (f.length) addRef.current(f)
    })
    onLaunchFiles((f) => addRef.current(f))
  }, [])

  return {
    addFiles,
    identifyLibrary,
    identifyAround,
    identifying: !!s.identifying,
    cancel,
    cancelOne,
    queue: s.queue,
    running: s.running,
    message: s.message,
    batch: s.batch,
    now,
    dupBatch: s.dupBatch,
    setDupBatch: (dupBatch: DupBatch | undefined) => setState({ dupBatch }),
    dupDetail: s.dupDetail,
    setDupDetail: (dupDetail: boolean) => setState({ dupDetail }),
    dupAsk: s.dupAsk,
    setDupAsk: (dupAsk: DupAsk | undefined) => setState({ dupAsk }),
  }
}
