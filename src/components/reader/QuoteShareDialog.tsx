import { useEffect, useRef, useState } from 'react'
import { download } from '../../lib/download'
import { nativeImageOut, saveToGallery, shareNativeImage } from '../../lib/imageOut'
import { DECORS, renderQuoteImage, type CreditAlign, type CreditPlace } from '../../lib/quoteImage'
import {
  GROUPS,
  loadStyle,
  PRESETS,
  saveStyle,
  SIZE_SCALE,
  styleColors,
  styleDecor,
  styleFont,
  swatchBackground,
  type QuoteSize,
  type QuoteStyle,
} from '../../lib/quoteStyle'
import { FONTS } from '../../lib/settings'
import { Panel, Seg } from './shared'
import { t, type MessageKey } from '../../i18n'
import './quoteShare.css'

const PREF_KEY = 'reader:quoteCredit'

type Mode = 'book' | 'speaker'
interface Pref {
  mode: Mode
}

/** only the choice of book or speaker is remembered: every quote starts with the book's title or an empty speaker */
function loadPref(): Pref {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}') as Partial<Pref>
    return { mode: p.mode === 'speaker' ? 'speaker' : 'book' }
  } catch {
    return { mode: 'book' }
  }
}

function savePref(p: Pref) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p))
  } catch {
    /* private mode: the choice is not remembered */
  }
}

const fileName = (title: string) => `${title.replace(/[\\/:*?"<>|]/g, '_').trim() || t('quote.fileName')}.png`

/** share a passage as an image (in quotation marks, credited to the book or to a speaker, in a look the reader picks)
 *  or as plain text */
export function QuoteShareDialog({
  text,
  note,
  title,
  colors,
  fontFamily,
  onClose,
  flash,
}: {
  text: string
  /** the reader's own note on the passage, sent along with the text */
  note?: string
  title: string
  colors: { bg: string; fg: string }
  fontFamily: string
  onClose: () => void
  flash: (msg: string) => void
}) {
  const [pref, setPref] = useState(loadPref)
  const [style, setStyle] = useState(loadStyle)
  const [designing, setDesigning] = useState(false)
  const [bookName, setBookName] = useState(title)
  const [speaker, setSpeaker] = useState('')
  const credit = pref.mode === 'book' ? bookName : speaker
  const look = styleColors(style, colors)
  const { decor, accent } = styleDecor(style)
  const font = styleFont(style, fontFamily)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const lastUrl = useRef('')
  const native = nativeImageOut()

  useEffect(() => {
    let stale = false
    renderQuoteImage({
      text,
      credit,
      colors: { bg: look.bg, bg2: look.bg2, fg: look.fg },
      fontFamily: font,
      scale: SIZE_SCALE[style.size],
      decor,
      accent,
      creditPlace: style.place,
      creditAlign: style.align,
    })
      .then((b) => {
        if (stale) return
        if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
        lastUrl.current = URL.createObjectURL(b)
        setBlob(b)
        setUrl(lastUrl.current)
      })
      .catch((e) => {
        console.error(e)
        if (!stale) flash(t('quote.failed'))
      })
    return () => {
      stale = true
    }
  }, [text, credit, look.bg, look.bg2, look.fg, decor, accent, font, style.size, style.place, style.align, flash])
  useEffect(() => () => {
    if (lastUrl.current) URL.revokeObjectURL(lastUrl.current)
  }, [])

  const update = (patch: Partial<Pref>) =>
    setPref((p) => {
      const next = { ...p, ...patch }
      savePref(next)
      return next
    })
  const restyle = (patch: Partial<QuoteStyle>) =>
    setStyle((s) => {
      const next = { ...s, ...patch }
      saveStyle(next)
      return next
    })
  const edit = (v: string) => (pref.mode === 'book' ? setBookName(v) : setSpeaker(v))

  /** the Android app: straight into the gallery (the WebView cannot download a file) */
  const saveGallery = async () => {
    if (!blob || busy) return
    setBusy(true)
    try {
      await saveToGallery(blob, fileName(title))
      flash(t('quote.savedGallery'))
    } catch (e) {
      console.error(e)
      flash(t('quote.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const shareImage = async () => {
    if (!blob || busy) return
    const name = fileName(title)
    if (native) {
      setBusy(true)
      try {
        await shareNativeImage(blob, name, title)
        onClose()
      } catch (e) {
        console.error(e)
        flash(t('quote.saveFailed'))
        setBusy(false)
      }
      return
    }
    const file = new File([blob], name, { type: 'image/png' })
    navigator.share({ files: [file] }).then(onClose, () => {})
  }

  /** a browser: a normal download */
  const saveFile = () => {
    if (!blob) return
    download(blob, fileName(title))
    flash(t('quote.saved'))
  }

  /** hands the passage to whatever app the reader picks, e.g. a notes app */
  const shareText = () => {
    const lines = [`“${text.trim()}”`]
    if (credit.trim()) lines.push(`— ${credit.trim()}`)
    if (note) lines.push('', note)
    navigator.share({ text: lines.join('\n'), title }).then(onClose, () => {})
  }

  const canShareFile =
    native || (typeof navigator.canShare === 'function' && !!blob && navigator.canShare({ files: [new File([blob], 'q.png', { type: 'image/png' })] }))

  return (
    <Panel label={t('quote.title')} className="quote-share">
      {url && <img className="quote-preview" src={url} alt={t('quote.preview')} />}
      <Seg<Mode>
        value={pref.mode}
        onChange={(mode) => update({ mode })}
        options={[
          ['book', t('quote.bookName')],
          ['speaker', t('quote.speakerName')],
        ]}
      />
      <input
        type="text"
        value={credit}
        onChange={(e) => edit(e.target.value)}
        placeholder={pref.mode === 'book' ? t('quote.bookName') : t('quote.speakerPlaceholder')}
        aria-label={pref.mode === 'book' ? t('quote.bookName') : t('quote.speakerName')}
      />

      <button className="quote-design-toggle" aria-expanded={designing} onClick={() => setDesigning((d) => !d)}>
        {t('quote.design')}
      </button>
      {designing && (
        <div className="quote-design">
          <div className="quote-field">
            <span>{t('quote.background')}</span>
            {GROUPS.map((g) => (
              <div key={g} className="quote-group">
                <span className="quote-group-name">{t(`quote.group.${g}` as MessageKey)}</span>
                <div className="quote-swatches" role="group" aria-label={t(`quote.group.${g}` as MessageKey)}>
                  {g === 'basic' && (
                    <button
                      className={`swatch${style.preset === 'theme' ? ' on' : ''}`}
                      style={{ background: colors.bg, color: colors.fg }}
                      aria-label={t('quote.bg.theme')}
                      aria-pressed={style.preset === 'theme'}
                      title={t('quote.bg.theme')}
                      onClick={() => restyle({ preset: 'theme' })}
                    >
                      A
                    </button>
                  )}
                  {PRESETS.filter((p) => p.group === g).map((p) => (
                    <button
                      key={p.id}
                      className={`swatch${style.preset === p.id ? ' on' : ''}`}
                      style={{ background: swatchBackground(p), color: p.fg }}
                      aria-label={t(`quote.bg.${p.id}` as MessageKey)}
                      aria-pressed={style.preset === p.id}
                      title={t(`quote.bg.${p.id}` as MessageKey)}
                      onClick={() => restyle({ preset: p.id })}
                    >
                      A
                    </button>
                  ))}
                  {g === 'basic' && (
                    <button
                      className={`swatch custom${style.preset === 'custom' ? ' on' : ''}`}
                      style={{ background: style.custom.bg, color: style.custom.fg }}
                      aria-label={t('quote.bg.custom')}
                      aria-pressed={style.preset === 'custom'}
                      title={t('quote.bg.custom')}
                      onClick={() => restyle({ preset: 'custom' })}
                    >
                      +
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {style.preset === 'custom' && (
            <div className="quote-colors">
              <label>
                <span>{t('quote.colorBg')}</span>
                <input type="color" value={style.custom.bg} onChange={(e) => restyle({ custom: { ...style.custom, bg: e.target.value } })} />
              </label>
              <label>
                <span>{t('quote.colorText')}</span>
                <input type="color" value={style.custom.fg} onChange={(e) => restyle({ custom: { ...style.custom, fg: e.target.value } })} />
              </label>
            </div>
          )}
          <label className="quote-field">
            <span>{t('quote.font')}</span>
            <select value={style.font} onChange={(e) => restyle({ font: e.target.value })}>
              <option value="">{t('quote.fontReader')}</option>
              {Object.entries(FONTS).map(([k, f]) => (
                <option key={k} value={k}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="quote-field">
            <span>{t('quote.decor')}</span>
            <select value={style.decor} onChange={(e) => restyle({ decor: e.target.value as QuoteStyle['decor'] })}>
              <option value="auto">{t('quote.decor.auto')}</option>
              {DECORS.map((d) => (
                <option key={d} value={d}>
                  {t(`quote.decor.${d}` as MessageKey)}
                </option>
              ))}
            </select>
          </label>
          <div className="quote-field">
            <span>{t('quote.size')}</span>
            <Seg<QuoteSize>
              value={style.size}
              onChange={(size) => restyle({ size })}
              options={[
                ['small', t('quote.size.small')],
                ['medium', t('quote.size.medium')],
                ['large', t('quote.size.large')],
              ]}
            />
          </div>
          <div className="quote-field">
            <span>{t('quote.creditPlace')}</span>
            <Seg<CreditPlace>
              value={style.place}
              onChange={(place) => restyle({ place })}
              options={[
                ['top', t('quote.place.top')],
                ['bottom', t('quote.place.bottom')],
              ]}
            />
          </div>
          <div className="quote-field">
            <span>{t('quote.creditAlign')}</span>
            <Seg<CreditAlign>
              value={style.align}
              onChange={(align) => restyle({ align })}
              options={[
                ['auto', t('quote.align.auto')],
                ['right', t('quote.align.right')],
                ['center', t('quote.align.center')],
                ['left', t('quote.align.left')],
              ]}
            />
          </div>
        </div>
      )}

      <div className="row">
        {native ? (
          <button className="primary" onClick={() => void saveGallery()} disabled={!blob || busy}>
            {t('quote.saveGallery')}
          </button>
        ) : (
          <button className={canShareFile ? '' : 'primary'} onClick={saveFile} disabled={!blob}>
            {t('quote.saveImage')}
          </button>
        )}
        {canShareFile && (
          <button className={native ? '' : 'primary'} onClick={() => void shareImage()} disabled={!blob || busy}>
            {t('quote.shareImage')}
          </button>
        )}
        {typeof navigator.share === 'function' && <button onClick={shareText}>{t('quote.shareText')}</button>}
        <span style={{ flex: 1 }} />
        <button onClick={onClose}>{t('common.close')}</button>
      </div>
    </Panel>
  )
}
