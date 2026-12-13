import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getAllNotes, getFile, hideFromResume, isFinished, setRating, setWords, updateMeta, type Annotation, type BookMeta } from '../lib/db'
import { searchNotes } from '../lib/noteSearch'
import { backupDue } from '../lib/backupReminder'
import { isNativeApp } from '../lib/updater'
import { getStorageStatus, requestPersistence, type StorageStatus } from '../lib/storage'
import { useToast } from '../hooks/useToast'
import { useSelection } from '../hooks/useSelection'
import { useLibrary } from '../hooks/useLibrary'
import { useImport } from '../hooks/useImport'
import { useFolders } from '../hooks/useFolders'
import { useBackup } from '../hooks/useBackup'
import { useAutoBackup } from '../hooks/useAutoBackup'
import { useUpdateCheck } from '../hooks/useUpdateCheck'
import { useDeviceScan } from '../hooks/useDeviceScan'
import { deviceBooksSupported } from '../lib/deviceBooks'
import type { PdfOptions } from '../lib/pdfOptions'
import { ExportError, exportFormats, isOwnFormat, type BookFormat } from '../lib/bookExport'
import { autoSyncPhoneNames, openDownloadsFolder, phoneFileOf, saveBookToPhone, syncPhoneNames } from '../lib/phoneFiles'
import { formatBookName, splitBookName, type BookName } from '../lib/bookName'
import { libraryNames, type LibraryNames } from '../lib/bookLookup'
import { identifyWithCover } from '../lib/coverIdentify'
import { bookDetails } from '../lib/bookText'
import { hasConsent, setConsent, SERVICE_HOST } from '../lib/consent'
import { IdentifyDialog, type NameChange } from './library/IdentifyDialog'
import { copyGroups } from '../lib/bookCopies'
import { CopiesDialog } from './library/CopiesDialog'
import { blindDue, runBlindTest } from '../lib/blindTest'
import { backfillLeft, dropPending, unnamedIds, loadPending, setBackfillLeft, subscribePending, type PendingName } from '../lib/autoIdentify'
import { confirmName, countOutcome, declineName, learnFromEdit, recordOutcome, samePlace } from '../lib/identifyLearning'
import { loadSettings } from '../lib/settings'
import { exitApp, useBackGesture } from '../hooks/useBackGesture'
import { useConfirm } from '../hooks/useConfirm'
import { useLatest } from '../hooks/useLatest'
import { hasTag, listTags, parseTags } from '../lib/tags'
import { localeTag, t } from '../i18n'
import { GoalsDialog } from './library/GoalsDialog'
import { FinishedYearDialog } from './library/FinishedYearDialog'
import { byRating } from '../lib/finishedYear'
import { ReviewDialog } from './library/ReviewDialog'
import { BackupMenu } from './library/BackupMenu'
import { SettingsScreen, type PageId } from './settings/SettingsScreen'
import { forgetSettings, rememberedSettings } from './settings/remember'
import { LibSearch, LibTools, type Sort } from './library/LibTools'
import { PickBooksDialog } from './library/PickBooksDialog'
import { wordsOfFile } from '../lib/wordCount'
import { bookType, byLength, inResume, isFiltering, isStale, longestOf, NO_FILTER, typesOf, type LibraryFilter } from '../lib/libraryFilter'
import { folderKey, groupFolders } from '../lib/folders'
import { folderLinks } from '../lib/coAuthors'
import { remainingText } from '../lib/formatDuration'
import { BookGrid } from './library/BookGrid'
import { readFoldersFirst, readListView, saveFoldersFirst, saveListView } from '../lib/listView'
import { NoteHits } from './library/NoteHits'
import { ResumeCarousel } from './library/ResumeCarousel'
import { FolderBar, FolderLinks, FolderList } from './library/FolderBar'
import {
  ConfirmDeleteDialog,
  ConfirmDialog,
  DuplicateAskDialog,
  DuplicateBatchDialog,
  EditBookDialog,
  FolderNameDialog,
  MoveDialog,
  FormatDialog,
  PasswordDialog,
} from './library/Dialogs'
import { BookLoader } from './BookLoader'
import { useKeepAlive } from '../hooks/useKeepAlive'
/** the formats offered when several books are shared at once: each as it is, or all in one format */
const MANY_FORMATS: BookFormat[] = ['original', 'epub', 'pdf', 'docx', 'txt', 'html']

type Props = {
  onOpen: (id: string, cfi?: string) => void
  /** open the settings screen on this page right away (the reader's link to the full settings) */
  startSettings?: PageId
  onSettingsClosed?: () => void
}

/** splits "+ Add book" into the plus sign and the words, so a narrow phone can show only the plus (the words stay in the accessible name) */
function addLabel(text: string) {
  const m = /^(\+\s*)(.*)$/.exec(text)
  if (!m) return text
  return (
    <>
      <span className="add-plus">{m[1]?.trim()}</span>{' '}
      <span className="add-words">{m[2]}</span>
    </>
  )
}

export default function Library({ onOpen, startSettings, onSettingsClosed }: Props) {
  const [busy, setBusy] = useState<string>()
  // a conversion, download, share, backup or OCR goes on when the app leaves the screen
  useKeepAlive(busy)
  /** set while a long job can be cancelled from the wait dialog */
  const [cancelBusy, setCancelBusy] = useState<() => void>()
  const [downloading, setDownloading] = useState<{ books: BookMeta[]; formats: BookFormat[]; mode: 'save' | 'share' }>()
  const [error, setError] = useState<string>()
  const [drag, setDrag] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [loadedAt] = useState(Date.now)
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER)
  const [picking, setPicking] = useState(false)
  const [editing, setEditing] = useState<BookMeta>()
  const [editName, setEditName] = useState<BookName>({ series: '', number: '', title: '' })
  const [editLookup, setEditLookup] = useState<{ busy: boolean; note?: string }>({ busy: false })
  const [editError, setEditError] = useState<string>()
  /** counts the edit dialogs opened, so a lookup that ends after its dialog closed changes nothing */
  const editRun = useRef(0)
  const [identifying, setIdentifying] = useState<{ books: BookMeta[]; online: boolean; waiting?: PendingName[]; library?: LibraryNames }>()
  const [editAuthor, setEditAuthor] = useState('')
  const [editTags, setEditTags] = useState('')
  /** the book has a file on the phone that can be renamed along with it; undefined = not known (or not an Android app) */
  const [editPhone, setEditPhone] = useState(false)
  const [editSync, setEditSync] = useState(true)
  /** words counted for a book that had none stored (books from before the count) */
  const [counted, setCounted] = useState<{ id: string; n: number }>()
  const [tag, setTag] = useState('')
  const [list, setList] = useState(readListView)
  const changeList = (v: boolean) => {
    setList(v)
    saveListView(v)
  }
  const [foldersFirst, setFoldersFirst] = useState(readFoldersFirst)
  const changeFoldersFirst = (v: boolean) => {
    setFoldersFirst(v)
    saveFoldersFirst(v)
  }
  const input = useRef<HTMLInputElement>(null)
  const header = useRef<HTMLElement>(null)
  // the search box pins right under the header, whose height varies with the safe area
  useEffect(() => {
    const el = header.current
    if (!el) return
    const set = () => el.parentElement?.style.setProperty('--lib-header-h', el.offsetHeight + 'px')
    set()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const restoreInput = useRef<HTMLInputElement>(null)
  const [storage, setStorage] = useState<StorageStatus>()
  const [dismissed, setDismissed] = useState(false)
  const reqPersist = async () => {
    const ok = await requestPersistence()
    setStorage(await getStorageStatus())
    showToast(ok ? t('lib.persistOk') : t('lib.persistDenied'))
  }
  const [goalsOpen, setGoalsOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [finishedOpen, setFinishedOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(() => !!startSettings || rememberedSettings() !== null)
  const [settingsPage, setSettingsPage] = useState(startSettings)
  const [confirmDel, setConfirmDel] = useState<BookMeta[]>()
  useEffect(() => {
    getStorageStatus().then(setStorage)
  }, [])

  const { toast, showToast, clearToast } = useToast()
  const selection = useSelection()
  const { selecting, setSelecting, selected, setSelected, selectedFolders, setSelectedFolders, exitSelect } = selection
  const { books, createdNames, loaded, refresh, deleteBooks } = useLibrary(setError, { showToast, clearToast })
  const { pending: confirmAsk, confirm } = useConfirm()
  const imp = useImport({ refresh, setError, showToast })
  const backup = useBackup({ refresh, setBusy, setError, showToast, onBackedUp: () => setDismissed(true), confirm })
  const checkUpdate = useUpdateCheck({ setBusy, setError, showToast, confirm })
  // a public-domain book shipped with the app, so a first-time reader can try the reader before owning any file
  const addSampleBook = () =>
    void imp.addFiles([
      {
        name: 'shakespeare-sonnets.epub',
        load: async () => {
          const res = await fetch(new URL('sample/shakespeare-sonnets.epub', document.baseURI))
          if (!res.ok) throw new Error(String(res.status))
          return new File([await res.blob()], 'shakespeare-sonnets.epub', { type: 'application/epub+zip' })
        },
      },
    ])
  const scanDevice = useDeviceScan({ addFiles: imp.addFiles, setBusy, setError, showToast, confirm })
  const auto = useAutoBackup({ setError, showToast })

  // without persistent storage the browser may evict the library, so remind sooner
  const unprotected = storage ? !storage.persisted : false
  // read on every render: it is two localStorage reads, and the interval can change in the settings
  // the browser may evict the library; the Android app keeps it in its own storage, so the reminder is for the website only
  const remind = !isNativeApp && !dismissed && backupDue(unprotected)

  const tags = useMemo(() => listTags(books), [books])

  // the edit dialog shows the book's word count; a book added before words were counted is counted when its dialog opens
  useEffect(() => {
    if (!editing || editing.kind === 'audio' || editing.words !== undefined) return
    let alive = true
    ;(async () => {
      let n = 0
      try {
        const f = await getFile(editing.id)
        n = f ? await wordsOfFile(f) : 0
      } catch (e) {
        console.error(e)
      }
      await setWords(editing.id, n)
      if (alive) setCounted({ id: editing.id, n })
      await refresh()
    })()
    return () => {
      alive = false
    }
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  // a tag that no book carries any more stops filtering
  const activeTag = tags.some((x) => x.key === tag) ? tag : ''

  // books added before words were counted get their count the first time "longest" is asked for
  const needLengths = sort === 'longest' || filter.smart === 'longest'
  const lengths = useMemo(() => new Map(books.map((b) => [b.id, b.words ?? 0])), [books])
  useEffect(() => {
    if (!needLengths) return
    const missing = books.filter((b) => b.kind !== 'audio' && b.words === undefined)
    if (!missing.length) return
    let alive = true
    showToast(t('lib.countingWords'))
    ;(async () => {
      for (const b of missing) {
        if (!alive) return
        try {
          const f = await getFile(b.id)
          await setWords(b.id, f ? await wordsOfFile(f) : 0)
        } catch (e) {
          console.error(e)
          await setWords(b.id, 0)
        }
      }
      clearToast()
      await refresh()
    })()
    return () => {
      alive = false
    }
  }, [needLengths, books, showToast, clearToast, refresh])

  // books passing the filter and tag pickers, before the text query
  const scoped = useMemo(() => {
    const now = loadedAt
    const longest = filter.smart === 'longest' ? longestOf(books, lengths) : undefined
    const state = (b: BookMeta) => (isFinished(b) ? 'finished' : b.fraction ? 'reading' : 'unread')
    return books.filter(
      (b) =>
        (filter.state === 'all' || state(b) === filter.state) &&
        (!filter.type || bookType(b) === filter.type) &&
        (filter.folder === undefined || folderKey(b) === filter.folder) &&
        (!filter.ids.size || filter.ids.has(b.id)) &&
        (!activeTag || hasTag(b, activeTag)) &&
        (filter.smart !== 'stale' || isStale(b, now)) &&
        (!longest || longest.has(b.id)),
    )
  }, [books, filter, activeTag, lengths, loadedAt])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = scoped.filter(
      (b) =>
        // the direction marks in a name (formatBookName) are not typed in a search
        (!q || `${b.title} ${b.author} ${b.fileName} ${(b.tags ?? []).join(' ')}`.replace(/[\u200E\u200F]/g, '').toLowerCase().includes(q)),
    )
    const by = (f: (b: BookMeta) => string) => (a: BookMeta, b: BookMeta) =>
      f(a).localeCompare(f(b), localeTag())
    if (sort === 'title') list.sort(by((b) => b.title))
    else if (sort === 'author') list.sort(by((b) => b.author || '￿'))
    else if (sort === 'added') list.sort((a, b) => b.addedAt - a.addedAt)
    else if (sort === 'longest') list.sort(byLength(lengths))
    else if (sort === 'loved') list.sort((a, b) => byRating(a, b) || by((x) => x.title)(a, b))
    return list // 'recent' keeps the order listBooks returns
  }, [scoped, query, sort, lengths])

  // highlights and notes of every book are read once a search starts, and searched along with the titles
  const searchingText = !!query.trim()
  const [allNotes, setAllNotes] = useState<Map<string, Annotation[]>>()
  useEffect(() => {
    if (!searchingText) return
    let alive = true
    getAllNotes()
      .then((m) => alive && setAllNotes(m))
      .catch(console.error)
    return () => {
      alive = false
    }
  }, [searchingText])
  const noteHits = useMemo(
    () => (searchingText && allNotes ? searchNotes(scoped, allNotes, query) : []),
    [scoped, allNotes, query, searchingText],
  )

  const types = useMemo(() => typesOf(books), [books])
  const filterFolders = useMemo(() => groupFolders(books), [books])

  // searching or filtering by tag looks through every folder at once
  const searching = !!query.trim() || !!activeTag
  const fo = useFolders({ books, shown, createdNames, searching, refresh, showToast, exitSelect, deleteBooks, confirm, sort, foldersFirst })
  const { folders, current } = fo

  // the phone's back swipe in the library: closes one layer per press (a question, a dialog, selection mode,
  // an open folder, search/filters) and only when nothing is left open asks before leaving the app
  useBackGesture(() => {
    if (confirmAsk) confirmAsk.answer(false)
    else if (fo.folderDialog) fo.setFolderDialog(undefined)
    else if (fo.moving) fo.setMoving(undefined)
    else if (downloading) setDownloading(undefined)
    else if (confirmDel) setConfirmDel(undefined)
    else if (editing) {
      editRun.current++
      setEditing(undefined)
    } else if (identifying) setIdentifying(undefined)
    else if (picking) setPicking(false)
    else if (goalsOpen) setGoalsOpen(false)
    else if (reviewOpen) setReviewOpen(false)
    else if (finishedOpen) setFinishedOpen(false)
    else if (selecting) exitSelect()
    else if (fo.openFolder !== undefined) fo.folderBack()
    else if (query || isFiltering(filter) || tag) {
      setQuery('')
      setFilter(NO_FILTER)
      setTag('')
    } else void confirm({ title: t('exit.title'), text: t('exit.text'), ok: t('exit.ok') }).then((yes) => yes && exitApp())
  })
  const inFolderList = !searching && !current
  const pickedFolders = folders.filter((f) => selectedFolders.has(f.key))

  // books still in progress, last opened first, offered as a one-tap way back
  const resume = useMemo(() => {
    if (selecting || query.trim() || isFiltering(filter) || activeTag) return []
    return books
      .filter((b) => inResume(b, loadedAt))
      .sort((a, b) => b.lastOpened! - a.lastOpened!)
  }, [books, selecting, query, filter, activeTag, loadedAt])

  const doDelete = async () => {
    const list = confirmDel
    if (!list) return
    setConfirmDel(undefined)
    await deleteBooks(list)
    exitSelect()
  }

  const openEdit = (b: BookMeta) => {
    editRun.current++
    setEditing(b)
    setEditName(splitBookName(b.title))
    setEditLookup({ busy: false })
    setEditError(undefined)
    setEditAuthor(b.author || '')
    setEditTags((b.tags ?? []).join(', '))
    setEditPhone(false)
    setEditSync(loadSettings().phoneRenameSync)
    if (deviceBooksSupported()) void phoneFileOf(b.id).then((p) => setEditPhone(!!p)).catch(() => {})
  }

  /** a scanned PDF made readable as text: slow, so only after a yes, and it can be cancelled */
  const ocrBookNow = async (b: BookMeta) => {
    const yes = await confirm({
      title: t('ocr.confirmTitle'),
      text: t('ocr.confirmText', { name: b.title }),
      ok: t('ocr.confirmOk'),
      cancel: t('common.cancel'),
    })
    if (!yes) return
    const ctl = new AbortController()
    setCancelBusy(() => () => ctl.abort())
    setBusy(t('ocr.starting'))
    try {
      const { ocrBook } = await import('../lib/pdfOcr')
      await ocrBook(b.id, (done, total) => setBusy(t('ocr.progress', { done, total })), ctl.signal)
      refresh()
      showToast(t('ocr.done', { name: b.title }), undefined, 5000)
    } catch (e) {
      if (!ctl.signal.aborted) setError(t('ocr.failed', { msg: e instanceof Error ? e.message : String(e) }))
    } finally {
      setCancelBusy(undefined)
      setBusy(undefined)
    }
  }

  /** "download to phone": a book that can be saved in other formats asks which one first */
  const downloadBook = (b: BookMeta) => {
    const formats = exportFormats(b)
    if (formats.length) setDownloading({ books: [b], formats, mode: 'save' })
    else void saveDownload(b)
  }

  /** "share": one book, the picked ones or whole folders; the format is asked first, as for a download. Several books get
   *  every format any of them can take; a book that can't take the one picked goes out as it is. */
  const shareList = (list: BookMeta[]) => {
    if (!list.length) return showToast(t('share.empty'), undefined, 4000)
    const formats = list.length === 1 ? exportFormats(list[0]!) : list.some((b) => exportFormats(b).length) ? MANY_FORMATS : []
    if (formats.length) setDownloading({ books: list, formats, mode: 'share' })
    else void doShare(list)
  }

  const doShare = async (list: BookMeta[], format?: BookFormat, pdf?: PdfOptions) => {
    const ctl = new AbortController()
    setCancelBusy(() => () => ctl.abort())
    const many = list.length > 1
    setBusy(t('share.preparing'))
    try {
      const { shareBooks } = await import('../lib/share')
      const res = await shareBooks(
        list.map((b) => b.id),
        format,
        many ? t('share.subjectMany', { n: list.length }) : list[0]!.title,
        (p) => {
          const head = many ? t('share.bookOf', { done: p.done, total: p.total, title: p.title }) : ''
          if (p.stage === 'book') setBusy(many ? head : t('share.preparing'))
          else {
            const step = t(p.stage === 'pages' ? 'book.convertingPages' : 'book.buildingPdf', { done: p.done, total: p.total })
            setBusy(many ? `${t('share.bookTitle', { title: p.title })} ${step}` : step)
          }
        },
        ctl.signal,
        pdf,
      )
      if (ctl.signal.aborted) return
      if (res.how === 'downloaded') showToast(t('share.downloaded', { n: res.sent }), undefined, 6000)
      if (res.kept) showToast(t('share.kept', { n: res.kept }), undefined, 6000)
    } catch (e) {
      if (ctl.signal.aborted) return
      const code = e instanceof Error ? e.message : String(e)
      if (e instanceof ExportError)
        setError(t('share.failed', { msg: t(code === 'noText' ? 'book.exportNoText' : code === 'script' ? 'book.exportScript' : code === 'empty' ? 'book.exportEmpty' : 'book.exportBroken') }))
      else setError(t('share.failed', { msg: code === 'share' ? t('share.noSheet') : code }))
    } finally {
      setCancelBusy(undefined)
      setBusy(undefined)
    }
  }

  const saveDownload = async (b: BookMeta, format?: BookFormat, pdf?: PdfOptions) => {
    const converting = !isOwnFormat(b, format)
    const ctl = new AbortController()
    if (converting) {
      setCancelBusy(() => () => ctl.abort())
      setBusy(t('book.converting', { format: t(`format.${format as Exclude<BookFormat, 'original'>}`) }))
    } else setBusy(t(deviceBooksSupported() ? 'book.saving' : 'book.preparing'))
    try {
      const name = await saveBookToPhone(
        b.id,
        format,
        (stage, done, total) => setBusy(t(stage === 'pages' ? 'book.convertingPages' : 'book.buildingPdf', { done, total })),
        ctl.signal,
        pdf,
      )
      if (ctl.signal.aborted) return
      if (name && deviceBooksSupported()) {
        setCancelBusy(undefined)
        setBusy(undefined)
        const open = await confirm({
          title: t('book.savedTitle'),
          text: t('book.savedText', { name }),
          ok: t('book.openLocation'),
          cancel: t('common.close'),
        })
        if (open) await openDownloadsFolder().catch(() => {})
      } else if (name) showToast(t('book.downloaded', { name }), undefined, 5000)
    } catch (e) {
      if (ctl.signal.aborted) return
      const code = e instanceof Error ? e.message : String(e)
      if (e instanceof ExportError)
        setError(t('book.saveFailed', { msg: t(code === 'noText' ? 'book.exportNoText' : code === 'script' ? 'book.exportScript' : code === 'empty' ? 'book.exportEmpty' : 'book.exportBroken') }))
      else setError(t('book.saveFailed', { msg: code === 'permission' ? t('book.savePermission') : code === 'save' ? t('book.saveWrite') : code }))
    } finally {
      setCancelBusy(undefined)
      setBusy(undefined)
    }
  }

  /** Google Books may be asked only after a yes; a no still identifies from the library's own names */
  const allowLookup = async () => {
    if (hasConsent('books')) return true
    const yes = await confirm({
      title: t('consent.title'),
      text: `${t('consent.books', { host: SERVICE_HOST.books })} ${t('consent.revoke')}`,
      ok: t('consent.allow'),
    })
    if (yes) setConsent('books', true)
    return yes
  }

  const identifyEditing = async () => {
    if (!editing) return
    const run = editRun.current
    const online = await allowLookup()
    if (run !== editRun.current) return
    setEditLookup({ busy: true })
    const { opening, meta } = await bookDetails(editing)
    if (run !== editRun.current) return
    const found = await identifyWithCover(
      { id: editing.id, cover: editing.cover, title: formatBookName(editName), author: editAuthor, fileName: editing.fileName },
      online,
      undefined,
      opening,
      meta,
      libraryNames(books),
    ).catch(() => undefined)
    if (run !== editRun.current) return
    if (found) {
      setEditName({ series: found.series, number: found.number, title: found.title })
      setEditAuthor(found.author)
    }
    const note = found?.failed
      ? 'edit.identifiedFailed'
      : found?.online
        ? 'edit.identifiedOnline'
      : found?.fromText
        ? online
          ? 'edit.identifiedTextLocal'
          : 'edit.identifiedTextOffline'
        : online
          ? 'edit.identifiedLocal'
          : 'edit.identifiedOffline'
    setEditLookup({ busy: false, note: t(note, { site: found?.sites?.join(' + ') || 'Google Books' }) })
  }

  const identifySelected = async () => {
    const list = books.filter((b) => selected.has(b.id))
    if (!list.length) return
    setIdentifying({ books: list, online: await allowLookup(), library: libraryNames(books) })
  }

  // names found in the background that wait for approval: only for books still in the library under the same name
  const pendingAll = useSyncExternalStore(subscribePending, loadPending)
  const pending = useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b]))
    return pendingAll.filter((p) => byId.get(p.id)?.title === p.was)
  }, [pendingAll, books])

  // one book in the library twice (lib/bookCopies), found again whenever a name changes; shown, then merged or set
  // apart group by group in the copies dialog
  const [notCopiesTick, setNotCopiesTick] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- notCopiesTick: read the user's "not the same" again
  const copies = useMemo(() => (loaded ? copyGroups(books) : []), [books, loaded, notCopiesTick])
  const [copiesOpen, setCopiesOpen] = useState(false)


  // The books already in the library are identified once, on the first start after automatic identification came in.
  // Which books that means is fixed when the library first loads, before anything added meanwhile shows up in it: a
  // book added now is identified as a new one, at the end of its own import.
  const backfill = useRef<string[] | undefined | null>(null) // null: not read yet
  const askLookup = useLatest(allowLookup)
  useEffect(() => {
    if (!loaded) return
    if (backfill.current === null) {
      // the books never gone over, and those still without a name that were not tried today
      const first = backfillLeft(books.map((b) => b.id))
      const ids = [...new Set([...(first ?? []), ...unnamedIds(books)])]
      if (first || ids.length) setBackfillLeft(ids) // an empty library is done at once: nothing to go back over
      backfill.current = ids.length ? ids : undefined
    }
    if (!backfill.current || imp.running || busy || !loadSettings().autoIdentify) return
    // read again: a run that was going on when this library opened may have finished it meanwhile
    const left = backfillLeft(backfill.current)
    backfill.current = undefined
    if (!left?.length) return
    // it runs once, so Google Books is asked about first; on a no it goes by the books' own files only
    void askLookup.current().then(() => imp.identifyLibrary(left))
  }, [loaded, imp, busy, books, askLookup])

  // The blind test (lib/blindTest): once a week, a minute after the library opens and when nothing else runs, a few books the
  // user named are identified again as new, offline, to measure the identification on this very library
  const blindStarted = useRef(false)
  useEffect(() => {
    if (!loaded || blindStarted.current || imp.running || busy || !loadSettings().autoIdentify || !blindDue()) return
    blindStarted.current = true
    const ctrl = new AbortController()
    const timer = setTimeout(() => void runBlindTest(books, ctrl.signal).catch(() => {}), 60_000)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
      blindStarted.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- started once a session, with the library as it was then
  }, [loaded, imp.running, busy])

  /** the settings' button: every book of the library is identified again now, with what the identification knows today */
  const identifyWholeLibrary = () => {
    if (imp.running) {
      showToast(t('identify.libraryBusy'))
      return
    }
    const ids = books.map((b) => b.id)
    if (!ids.length) return
    setBackfillLeft(ids) // kept, so a run cut short by closing the app goes on at the next start
    backfill.current = undefined
    void askLookup.current().then(() => imp.identifyLibrary(ids))
  }

  const reviewPending = () => {
    if (loaded) dropPending(pendingAll.filter((p) => !pending.includes(p)).map((p) => p.id))
    const ids = new Set(pending.map((p) => p.id))
    setIdentifying({ books: books.filter((b) => ids.has(b.id)), online: false, waiting: pending })
  }

  const saveIdentified = async (changes: NameChange[], declined: string[] = []) => {
    const reviewed = identifying?.waiting
    setIdentifying(undefined)
    if (reviewed) {
      // the user's answer about each name found in the background teaches which clues were right
      const said = new Map(changes.map((c) => [c.id, c.title]))
      const no = new Set(declined)
      for (const p of reviewed) {
        const kept = said.get(p.id)
        if (kept !== undefined) {
          const same = samePlace(p.title, kept)
          recordOutcome(p.evidence, p.conflicts, same)
          countOutcome(same ? 'approved' : 'corrected')
        } else if (no.has(p.id)) {
          recordOutcome(p.evidence, p.conflicts, false)
          countOutcome('declined')
          declineName(p.id, p.title)
        }
      }
      dropPending([...declined, ...changes.map((c) => c.id)])
    }
    // each book is saved on its own, so one that fails does not stop the rest
    const saved: string[] = []
    let failure: unknown
    for (const c of changes) {
      try {
        await updateMeta(c.id, c.title, c.author)
        confirmName(c.id, c.title, c.author)
        saved.push(c.id)
      } catch (e) {
        failure = e
      }
    }
    await refresh()
    exitSelect()
    const errors: string[] = []
    if (saved.length < changes.length) {
      const msg = failure instanceof Error ? failure.message : String(failure)
      errors.push(t('identify.saveFailed', { n: changes.length - saved.length, msg }))
    }
    if (saved.length) {
      showToast(t('identify.saved', { n: saved.length }), undefined, 4000)
      // what the user approved is a clue for the books around them
      imp.identifyAround(saved)
      const { failed } = await autoSyncPhoneNames(saved).catch(() => ({ renamed: 0, failed: 1 }))
      if (failed) errors.push(t('edit.phoneFailed'))
    }
    if (errors.length) setError(errors.join('\n'))
  }

  const saveEdit = async () => {
    if (!editing) return
    const title = formatBookName(editName)
    if (!title) return
    setEditError(undefined)
    try {
      await updateMeta(editing.id, title, editAuthor.trim(), parseTags(editTags))
    } catch (e) {
      // the dialog stays open with what was typed, so saving can be tried again
      setEditError(t('edit.saveFailed', { msg: e instanceof Error ? e.message : String(e) }))
      return
    }
    const syncPhone = editPhone && editSync
    const id = editing.id
    const nameChanged = title !== editing.title || editAuthor.trim() !== (editing.author ?? '').trim()
    // a name the user typed is the book's own: it judges a name saved for it by itself, and it is a clue for the books
    // around it
    if (nameChanged) learnFromEdit(id, title, editAuthor.trim())
    editRun.current++
    setEditing(undefined)
    await refresh()
    if (nameChanged) imp.identifyAround([id])
    if (syncPhone) {
      const { renamed, failed } = await syncPhoneNames([id]).catch(() => ({ renamed: 0, failed: 1 }))
      if (failed) setError(t('edit.phoneFailed'))
      else if (renamed) showToast(t('edit.phoneRenamed'), undefined, 4000)
    }
  }

  const { batch, now } = imp

  return (
    <div
      className={'library' + (drag ? ' drag' : '') + (books.length > 1 ? '' : ' no-search')}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        imp.addFiles(e.dataTransfer.files)
      }}
    >
      <a
        className="skip-link"
        href="#lib-content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('lib-content')?.focus()
        }}
      >
        {t('a11y.skip')}
      </a>
      <header className="lib-header" ref={header}>
        <button className="prefs-open quiet" aria-label={t('prefs.open')} title={t('prefs.open')} onClick={() => setSettingsOpen(true)}>
          ☰
        </button>
        <div className="lib-title">
          <h1>{t('lib.title')}</h1>
          {books.length > 0 && (
            <small className="lib-count" role="status">
              {t('books.count', { n: books.length })}
            </small>
          )}
        </div>
        <button className="primary add-book" onClick={() => input.current?.click()} disabled={!!busy}>
          {addLabel(t('lib.addBook'))}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept=".epub,.pdf,.txt,.docx,.mobi,.azw,.azw3,.fb2,.fbz,.cbz,.cbr,.m4b,.mp3,.m4a,.ogg,.opus,.flac,.wav,application/epub+zip,application/pdf,text/plain,application/vnd.comicbook+zip,application/x-cbz,application/vnd.comicbook-rar,application/x-cbr,audio/*"
          onChange={(e) => {
            if (e.target.files) imp.addFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <BackupMenu
          view={
            books.length > 0
              ? {
                  onNewFolder: inFolderList ? () => fo.setFolderDialog({ name: '' }) : undefined,
                  selecting,
                  onToggleSelect: () => (selecting ? exitSelect() : setSelecting(true)),
                }
              : undefined
          }
          busy={!!busy || imp.running}
          onBusy={() => showToast(t('menu.busyNow'), undefined, 5000)}
          onBackup={backup.askExport}
          onRestore={() => restoreInput.current?.click()}
          onGoals={() => setGoalsOpen(true)}
          onReview={() => setReviewOpen(true)}
          onFinished={() => setFinishedOpen(true)}
          onClearFilter={books.length > 1 && isFiltering(filter) ? () => setFilter(NO_FILTER) : undefined}
        />
        <input
          ref={restoreInput}
          type="file"
          hidden
          accept=".readerbackup"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) backup.doImport(f)
            e.target.value = ''
          }}
        />
      </header>

      <main id="lib-content" tabIndex={-1}>

      {remind && books.length > 0 && (
        <div className={'notice closable' + (unprotected ? ' error' : '')}>
          <span>
            {unprotected ? t('lib.remindUnprotected') : t('lib.remindOverdue')}
          </span>
          <button className="notice-close" aria-label={t('common.close')} onClick={() => setDismissed(true)}>✕</button>
        </div>
      )}

      {resume.length > 0 && (
        <ResumeCarousel
          books={resume}
          onOpen={(id) => onOpen(id)}
          onRemove={async (id) => {
            const title = resume.find((b) => b.id === id)?.title ?? ''
            if (!(await confirm({ title: t('lib.resumeRemoveTitle', { title }), text: t('lib.resumeRemoveText'), ok: t('lib.resumeRemoveOk'), danger: true }))) return
            await hideFromResume(id)
            await refresh()
          }}
        />
      )}

      {books.length > 1 && <LibSearch query={query} onQuery={setQuery} />}

      {books.length > 1 && (
        <LibTools
          filter={filter}
          onFilter={setFilter}
          types={types}
          folders={filterFolders}
          onPickBooks={() => setPicking(true)}
          sort={sort}
          onSort={setSort}
          tags={tags}
          tag={activeTag}
          onTag={setTag}
          list={list}
          onList={changeList}
          foldersFirst={foldersFirst}
          onFoldersFirst={changeFoldersFirst}
        />
      )}

      {selecting && (
        <div className="notice select-bar">
          {inFolderList ? (<>
            <span>{t('lib.foldersSelected', { n: selectedFolders.size })}</span>
            <button className="secondary" onClick={() => setSelectedFolders(new Set(folders.map((f) => f.key)))}>{t('lib.selectAllFolders')}</button>
            <button className="secondary" disabled={pickedFolders.length === 0} onClick={() => shareList(pickedFolders.flatMap((f) => f.books))}>
              {t('lib.shareBooks')}
            </button>
            <button
              className="danger"
              disabled={pickedFolders.length === 0}
              onClick={() => fo.deleteFolders(pickedFolders)}
            >
              {t('lib.deleteFolders')}
            </button>
          </>) : (<>
            <span>{t('lib.booksSelected', { n: selected.size })}</span>
            <button className="secondary" onClick={() => setSelected(new Set((searching ? shown : current!.books).map((b) => b.id)))}>{t('lib.selectAllBooks')}</button>
            <button className="secondary" disabled={selected.size === 0} onClick={() => fo.setMoving(books.filter((b) => selected.has(b.id)))}>
              {t('lib.moveBooks')}
            </button>
            <button className="secondary" disabled={selected.size === 0} onClick={() => void identifySelected()}>
              {t('lib.identifyBooks')}
            </button>
            <button className="secondary" disabled={selected.size === 0} onClick={() => shareList(books.filter((b) => selected.has(b.id)))}>
              {t('lib.shareBooks')}
            </button>
            <button
              className="danger"
              disabled={selected.size === 0}
              onClick={() => setConfirmDel(books.filter((b) => selected.has(b.id)))}
            >
              {t('lib.deleteBooks')}
            </button>
          </>)}
          <button className="primary" onClick={exitSelect}>{t('common.done')}</button>
        </div>
      )}

      {busy && (
        <div className="modal-backdrop">
          <div className="modal wait-modal" role="alertdialog" aria-modal="true" aria-busy="true" aria-label={t('common.wait')}>
            <BookLoader />
            <p role="status">{busy}</p>
            <p className="wait-hint">{t('common.wait')}</p>
            {cancelBusy && <button className="danger" onClick={cancelBusy}>{t('common.cancel')}</button>}
          </div>
        </div>
      )}

      {imp.running && !busy && (
        <div className="notice">
          {batch && (
            <div className="batch">
              <div className="batch-head">
                <span>
                  {t('lib.batchProgress', { done: batch.done, total: batch.total })}
                </span>
                <span>
                  {batch.deadline === undefined
                    ? t('lib.batchEstimating')
                    : remainingText(Math.max(0, Math.ceil((batch.deadline - now) / 1000)))}
                </span>
              </div>
              <progress value={batch.done} max={batch.total} />
            </div>
          )}
          <BookLoader inline />
          {imp.message}
          {imp.queue.length > 1 && (
            <ul className="import-queue">
              {imp.queue.map((it) => (
                <li key={it.id} className={it.active ? 'active' : undefined}>
                  <span>{it.name}</span>
                  <button
                    className="quiet"
                    aria-label={t('import.cancelOne', { name: it.name })}
                    title={t('import.cancelOne', { name: it.name })}
                    onClick={() => imp.cancelOne(it.id)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(
            <div className="import-actions">
              <small>{t(imp.identifying ? 'identify.libraryBackground' : 'import.background')}</small>
              <button className="danger" onClick={imp.cancel}>
                {imp.identifying ? t('identify.libraryCancel') : imp.queue.length > 1 ? t('import.cancelAll') : t('import.cancel')}
              </button>
            </div>
          )}
        </div>
      )}
      {pending.length > 0 && !imp.running && !busy && (
        <div className="notice closable" role="status">
          <span>{t('identify.pendingNotice', { n: pending.length })}</span>
          <button onClick={reviewPending}>{t('identify.review')}</button>
        </div>
      )}
      {copies.length > 0 && !imp.running && !busy && (
        <div className="notice closable" role="status">
          <span>{t('copies.notice', { n: copies.length })}</span>
          <button onClick={() => setCopiesOpen(true)}>{t('copies.show')}</button>
        </div>
      )}
      {error && (
        <div className="notice error closable" role="alert">
          <span>{error}</span>
          <button className="notice-close" aria-label={t('common.close')} onClick={() => setError(undefined)}>✕</button>
        </div>
      )}

      {!loaded ? (
        <div className="loading" role="status"><BookLoader label={t('common.loading')} /></div>
      ) : books.length === 0 && !busy && !imp.running ? (
        <div className="empty">
          <p>{t('lib.empty')}</p>
          <p>{t('lib.emptyHint')}</p>
          <div className="empty-actions">
            {deviceBooksSupported() && (
              <button className="primary" onClick={() => scanDevice()}>{t('lib.emptyScan')}</button>
            )}
            <button className={deviceBooksSupported() ? undefined : 'primary'} onClick={() => input.current?.click()}>
              {t('lib.addBook')}
            </button>
            <button onClick={addSampleBook}>{t('lib.emptySample')}</button>
          </div>
        </div>
      ) : shown.length === 0 ? (
        noteHits.length === 0 && (
          <div className="empty">
            <p>{query ? t('lib.noMatch', { query }) : t('lib.noMatchFilter')}</p>
          </div>
        )
      ) : inFolderList ? (
        <FolderList
          folders={folders}
          loose={fo.loose}
          linksOf={(f) => folderLinks(f, fo.allFolders, fo.loose)}
          onFollow={fo.followFolder}
          bookActions={{
            onOpen,
            onEdit: openEdit,
            onMove: (b) => fo.setMoving([b]),
            onDownload: downloadBook,
            onShare: (b) => shareList([b]),
            onOcr: ocrBookNow,
            onDelete: (b) => setConfirmDel([b]),
            refresh,
          }}
          list={list}
          selecting={selecting}
          selectedFolders={selectedFolders}
          onOpen={fo.setOpenFolder}
          onToggle={selection.toggleFolder}
        />
      ) : (
        <>
          {current && !searching && (
            <FolderBar
              folder={current}
              onBack={folders.length > 1 ? () => fo.setOpenFolder(undefined) : undefined}
              onRename={() => fo.setFolderDialog({ rename: current.name, name: current.name })}
              onDelete={() => fo.deleteFolders([current])}
              onShare={() => shareList(current.books)}
            />
          )}
          {current && !searching && (
            <FolderLinks links={folderLinks(current, fo.allFolders, fo.loose)} onFolder={fo.followFolder} onBook={onOpen} />
          )}
          {current && !current.books.length && !searching && (
            <div className="empty"><p>{t('lib.folderEmpty')}</p></div>
          )}
          <BookGrid
            books={searching ? shown : current!.books}
            list={list}
            selecting={selecting}
            selected={selected}
            onOpen={onOpen}
            onToggle={selection.toggleSelect}
            onEdit={openEdit}
            onMove={(b) => fo.setMoving([b])}
            onDownload={downloadBook}
            onShare={(b) => shareList([b])}
            onOcr={ocrBookNow}
            onDelete={(b) => setConfirmDel([b])}
            refresh={refresh}
          />
        </>
      )}

      {!selecting && <NoteHits hits={noteHits} onOpen={onOpen} />}

      {toast && (
        <div className="lib-toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && <button onClick={toast.undo}>{t('common.undo')}</button>}
        </div>
      )}

      </main>

      {imp.dupBatch && (
        <DuplicateBatchDialog
          batch={imp.dupBatch}
          detail={imp.dupDetail}
          onDetail={() => imp.setDupDetail(true)}
          onChange={imp.setDupBatch}
        />
      )}
      {imp.dupAsk && <DuplicateAskDialog ask={imp.dupAsk} onDone={() => imp.setDupAsk(undefined)} />}
      {confirmDel && (
        <ConfirmDeleteDialog books={confirmDel} onConfirm={doDelete} onCancel={() => setConfirmDel(undefined)} />
      )}
      {downloading && (
        <FormatDialog
          books={downloading.books}
          formats={downloading.formats}
          mode={downloading.mode}
          onPick={(f, pdf) => {
            setDownloading(undefined)
            if (downloading.mode === 'share') void doShare(downloading.books, f, pdf)
            else void saveDownload(downloading.books[0]!, f, pdf)
          }}
          onCancel={() => setDownloading(undefined)}
        />
      )}
      {fo.moving && (
        <MoveDialog
          books={fo.moving}
          folders={fo.allFolders}
          newFolder={fo.newFolder}
          onNewFolder={fo.setNewFolder}
          onMove={(name, created) => fo.moveTo(fo.moving!, name, created)}
          onCancel={() => fo.setMoving(undefined)}
        />
      )}
      {fo.folderDialog && (
        <FolderNameDialog
          dialog={fo.folderDialog}
          onChange={fo.setFolderDialog}
          onSave={fo.saveFolderDialog}
          onCancel={() => fo.setFolderDialog(undefined)}
        />
      )}
      {backup.pwAsk && (
        <PasswordDialog
          ask={backup.pwAsk}
          pw={backup.pw}
          onPw={backup.setPw}
          onSubmit={backup.submitPw}
          onCancel={() => backup.setPwAsk(undefined)}
        />
      )}
      {picking && (
        <PickBooksDialog
          books={books}
          picked={filter.ids}
          onDone={(ids) => {
            setFilter({ ...filter, ids })
            setPicking(false)
          }}
          onCancel={() => setPicking(false)}
        />
      )}
      {settingsOpen && (
        <SettingsScreen
          startPage={settingsPage}
          onClose={() => {
            forgetSettings()
            setSettingsPage(undefined)
            setSettingsOpen(false)
            onSettingsClosed?.()
            // the settings may have changed books (the check-up merges an author's spellings)
            void refresh()
          }}
          onCheckUpdate={checkUpdate}
          onScanDevice={scanDevice}
          onIdentifyLibrary={identifyWholeLibrary}
          backup={{
            busy: !!busy || imp.running,
            storage,
            onPersist: reqPersist,
            onBackup: backup.askExport,
            onRestore: () => restoreInput.current?.click(),
            auto: { state: auto.state, last: auto.last, onEnable: auto.enable, onDisable: auto.disable, onRenew: auto.renew },
          }}
        />
      )}
      {goalsOpen && <GoalsDialog
          onClose={() => setGoalsOpen(false)}
          onSettings={() => {
            setGoalsOpen(false)
            setSettingsPage('goals')
            setSettingsOpen(true)
          }}
        />}
      {copiesOpen && (
        <CopiesDialog
          groups={copies}
          confirm={confirm}
          onChanged={async () => {
            setNotCopiesTick((n) => n + 1)
            await refresh()
          }}
          onClose={() => setCopiesOpen(false)}
        />
      )}
      {reviewOpen && <ReviewDialog books={books} onClose={() => setReviewOpen(false)} />}
      {finishedOpen && (
        <FinishedYearDialog
          books={books}
          onOpen={(id) => {
            setFinishedOpen(false)
            onOpen(id)
          }}
          onClose={() => setFinishedOpen(false)}
        />
      )}
      {editing && (
        <EditBookDialog
          name={editName}
          author={editAuthor}
          tags={editTags}
          words={editing.kind === 'audio' ? null : (editing.words ?? (counted?.id === editing.id ? counted.n : undefined))}
          rating={editing.rating ?? 0}
          onRate={(r) => {
            const id = editing.id
            setEditing((e) => e && e.id === id ? { ...e, rating: r || undefined } : e)
            void setRating(id, r).then(refresh, console.error)
          }}
          knownTags={tags.map((x) => x.name)}
          phoneFile={editPhone ? { sync: editSync, onSync: setEditSync } : undefined}
          identify={{ ...editLookup, run: () => void identifyEditing() }}
          error={editError}
          onName={setEditName}
          onAuthor={setEditAuthor}
          onTags={setEditTags}
          onSave={saveEdit}
          onCancel={() => {
            editRun.current++
            setEditing(undefined)
          }}
        />
      )}
      {identifying && (
        <IdentifyDialog
          books={identifying.books}
          online={identifying.online}
          waiting={identifying.waiting}
          library={identifying.library}
          onSave={(c, declined) => void saveIdentified(c, declined)}
          onCancel={() => setIdentifying(undefined)}
        />
      )}
      {/* last, so a question asked from inside another dialog shows on top of it */}
      {confirmAsk && <ConfirmDialog ask={confirmAsk} />}
    </div>
  )
}
