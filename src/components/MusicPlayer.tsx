import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

interface Track {
  pathname: string
  url: string
  size: number
  uploadedAt: string
}

interface Item {
  id: string
  title: string
  url: string
  pathname?: string
  size?: number
  radio?: boolean
}

const RADIO: Item = {
  id: 'radio',
  title: 'Radio Metalcore · laut.fm',
  url: 'https://metalcore.stream.laut.fm/metalcore',
  radio: true,
}

const PIN_KEY = 'rawdeal-music-pin'
const AUDIO_RE = /\.(mp3|m4a|mp4|ogg|oga|opus|wav|flac)$/i

function trackTitle(pathname: string): string {
  const base = pathname.replace(/^music\//, '').replace(/\.[^.]+$/, '')
  try {
    return decodeURIComponent(base)
  } catch {
    return base
  }
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Nombre de archivo seguro para que quede legible en la URL del blob. */
function safePathname(file: File): string {
  const raw = file.name
    .replace(/[\\/]+/g, ' ')
    .replace(/[^\p{L}\p{N} .\-()&']/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
  const extMatch = raw.match(/\.[^.]+$/)
  const ext = (extMatch ? extMatch[0] : '.mp3').toLowerCase()
  const cut = extMatch?.index ?? raw.length
  const base = raw.slice(0, cut).trim() || 'cancion'
  return `music/${base}${ext}`
}

interface UploadRow {
  name: string
  pct: number
  error?: string
}

export function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const endedRef = useRef<() => void>(() => {})
  const barRef = useRef<HTMLDivElement | null>(null)

  const [tracks, setTracks] = useState<Track[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [currentId, setCurrentId] = useState('radio')
  const [playing, setPlaying] = useState(false)
  const [volume, setVolume] = useState(30)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [minimized, setMinimized] = useState(false)
  const [open, setOpen] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [pin, setPin] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [uploads, setUploads] = useState<UploadRow[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const items = useMemo<Item[]>(
    () => [
      RADIO,
      ...tracks.map((t) => ({
        id: t.pathname,
        title: trackTitle(t.pathname),
        url: t.url,
        pathname: t.pathname,
        size: t.size,
      })),
    ],
    [tracks],
  )
  const current = items.find((i) => i.id === currentId) ?? items[0]
  const currentIndex = current ? items.findIndex((i) => i.id === current.id) : -1
  const seekable = !current?.radio && duration > 0 && Number.isFinite(duration)
  const progress = seekable ? Math.min(100, (time / duration) * 100) : 0

  /* ---------- audio element ---------- */
  useEffect(() => {
    const a = new Audio()
    a.volume = 0.3
    audioRef.current = a

    const onTime = () => setTime(a.currentTime)
    const onMeta = () => setDuration(a.duration)
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => endedRef.current()

    a.addEventListener('timeupdate', onTime)
    a.addEventListener('loadedmetadata', onMeta)
    a.addEventListener('durationchange', onMeta)
    a.addEventListener('play', onPlay)
    a.addEventListener('pause', onPause)
    a.addEventListener('ended', onEnded)

    return () => {
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('loadedmetadata', onMeta)
      a.removeEventListener('durationchange', onMeta)
      a.removeEventListener('play', onPlay)
      a.removeEventListener('pause', onPause)
      a.removeEventListener('ended', onEnded)
      a.pause()
      a.removeAttribute('src')
      a.load()
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    const a = audioRef.current
    if (a) a.volume = volume / 100
  }, [volume])

  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(null), 4500)
    return () => window.clearTimeout(t)
  }, [notice])

  /* ---------- biblioteca ---------- */
  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/music', { cache: 'no-store' })
      if (!res.ok) throw new Error('bad status')
      const data = (await res.json()) as { tracks?: Track[] }
      setTracks(Array.isArray(data.tracks) ? data.tracks : [])
      setListState('ready')
    } catch {
      setListState('error')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Si la canción que estaba sonando se borró, volvemos a la radio.
  useEffect(() => {
    if (items.some((i) => i.id === currentId)) return
    audioRef.current?.pause()
    setPlaying(false)
    setCurrentId('radio')
  }, [items, currentId])

  const playItem = useCallback((item: Item) => {
    const a = audioRef.current
    if (!a) return
    setCurrentId(item.id)
    a.crossOrigin = item.radio ? 'anonymous' : null
    a.src = item.url
    a.load()
    setTime(0)
    setDuration(0)
    a.play().catch(() => {
      setPlaying(false)
      setNotice('No se pudo reproducir esa pista')
    })
  }, [])

  const toggle = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    if (playing) {
      a.pause()
      return
    }
    if (!a.src) {
      const first = items[0]
      if (first) playItem(first)
      return
    }
    a.play().catch(() => setPlaying(false))
  }, [playing, items, playItem])

  const step = useCallback(
    (delta: number) => {
      if (currentIndex < 0 || items.length === 0) return
      const nextIndex = (currentIndex + delta + items.length) % items.length
      const next = items[nextIndex]
      if (next) playItem(next)
    },
    [currentIndex, items, playItem],
  )

  // Al terminar una canción, seguimos con la siguiente (si la hay).
  useEffect(() => {
    endedRef.current = () => {
      const next = currentIndex >= 0 ? items[currentIndex + 1] : undefined
      if (next) playItem(next)
      else setPlaying(false)
    }
  })

  const select = (item: Item) => {
    if (item.id === currentId) toggle()
    else playItem(item)
  }

  const seekTo = (clientX: number) => {
    const a = audioRef.current
    const el = barRef.current
    if (!a || !el || !seekable) return
    const rect = el.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const target = ratio * duration
    a.currentTime = target
    setTime(target)
  }

  /* ---------- PIN y subida ---------- */
  const verifyPin = useCallback(async (value: string): Promise<boolean> => {
    if (!value) {
      setNotice('Escribí el PIN para subir o borrar')
      return false
    }
    try {
      const res = await fetch('/api/music', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pin: value }),
      })
      if (res.ok) {
        setUnlocked(true)
        try {
          sessionStorage.setItem(PIN_KEY, value)
        } catch {
          /* sin storage: se vuelve a pedir el PIN en la próxima sesión */
        }
        return true
      }
      setNotice('PIN incorrecto')
      return false
    } catch {
      setNotice('No se pudo comprobar el PIN')
      return false
    }
  }, [])

  // Recuperamos el PIN de esta sesión para no pedirlo en cada acción.
  useEffect(() => {
    let stored: string | null
    try {
      stored = sessionStorage.getItem(PIN_KEY)
    } catch {
      stored = null
    }
    if (!stored) return
    setPin(stored)
    void verifyPin(stored)
  }, [verifyPin])

  const ensurePin = useCallback(
    async (value: string): Promise<boolean> => {
      if (unlocked && value === pin) return true
      return verifyPin(value)
    },
    [unlocked, pin, verifyPin],
  )

  const runUploads = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => AUDIO_RE.test(f.name))
      if (files.length === 0) {
        setNotice('Solo se pueden subir archivos de audio (mp3, m4a, ogg, wav, flac)')
        return
      }
      if (!(await ensurePin(pin))) return

      // El SDK de subida pesa bastante: lo cargamos solo cuando hace falta.
      const { upload } = await import('@vercel/blob/client')

      setBusy(true)
      for (const file of files) {
        const pathname = safePathname(file)
        setUploads((prev) => [...prev, { name: file.name, pct: 0 }])
        try {
          await upload(pathname, file, {
            access: 'public',
            handleUploadUrl: '/api/music',
            clientPayload: pin,
            multipart: true,
            onUploadProgress: ({ percentage }) => {
              setUploads((prev) =>
                prev.map((u) => (u.name === file.name ? { ...u, pct: percentage } : u)),
              )
            },
          })
          setUploads((prev) => prev.map((u) => (u.name === file.name ? { ...u, pct: 100 } : u)))
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Error al subir'
          setUploads((prev) =>
            prev.map((u) => (u.name === file.name ? { ...u, pct: 0, error: message } : u)),
          )
        }
      }
      setBusy(false)
      await refresh()
      setNotice('Música subida a la nube')
    },
    [ensurePin, pin, refresh],
  )

  const remove = useCallback(
    async (trackUrl: string) => {
      if (!(await ensurePin(pin))) return
      try {
        const res = await fetch('/api/music', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ pin, url: trackUrl }),
        })
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string }
          setNotice(data.error ?? 'No se pudo borrar')
          return
        }
        await refresh()
        setNotice('Canción borrada')
      } catch {
        setNotice('No se pudo borrar')
      }
    },
    [ensurePin, pin, refresh],
  )

  /* ---------- vista ---------- */
  if (minimized) {
    return (
      <div className="music-player mp-min">
        <button
          className="mp-btn"
          title="Abrir reproductor"
          onClick={() => setMinimized(false)}
        >
          ♪
        </button>
      </div>
    )
  }

  return (
    <div className={`music-player${open ? ' mp-open' : ''}`}>
      <div className="mp-now">
        <span className={`mp-title${playing ? ' mp-live' : ''}`}>{current?.title ?? 'Radio'}</span>
        <span className="mp-time">
          {current?.radio ? 'EN VIVO' : `${formatTime(time)} / ${formatTime(duration)}`}
        </span>
      </div>

      <div
        ref={barRef}
        className={`mp-seek${seekable ? '' : ' mp-seek-off'}`}
        onPointerDown={(e) => seekTo(e.clientX)}
        title={seekable ? 'Clic para avanzar' : undefined}
      >
        <div className="mp-seek-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="mp-controls">
        <button className="mp-btn" title="Anterior" onClick={() => step(-1)}>
          ⏮
        </button>
        <button className="mp-btn mp-play" title={playing ? 'Pausar' : 'Reproducir'} onClick={toggle}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button className="mp-btn" title="Siguiente" onClick={() => step(1)}>
          ⏭
        </button>

        <div className="mp-vol" title="Volumen">
          <span className="mp-vol-icon">{volume === 0 ? '🔇' : '🔊'}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            aria-label="Volumen"
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </div>

        <button
          className={`mp-btn${open ? ' mp-active' : ''}`}
          title="Biblioteca"
          onClick={() => setOpen((v) => !v)}
        >
          ☰
        </button>
        <button
          className={`mp-btn${showUpload && open ? ' mp-active' : ''}`}
          title="Subir música"
          onClick={() => {
            setOpen(true)
            setShowUpload((v) => !v)
          }}
        >
          ⬆
        </button>
        <button className="mp-btn" title="Minimizar" onClick={() => setMinimized(true)}>
          —
        </button>
      </div>

      {open && (
        <div className="mp-panel">
          <div className="mp-panel-head">
            <strong>Biblioteca</strong>
            <span className="mp-count">
              {listState === 'loading'
                ? 'cargando…'
                : `${tracks.length} ${tracks.length === 1 ? 'canción' : 'canciones'}`}
            </span>
            <button className="mp-btn" title="Cerrar" onClick={() => setOpen(false)}>
              ✕
            </button>
          </div>

          {showUpload && (
            <div className="mp-upload">
              <div className="mp-pin">
                <input
                  type="password"
                  inputMode="numeric"
                  placeholder="PIN de administración"
                  value={pin}
                  aria-label="PIN de administración"
                  onChange={(e) => setPin(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void verifyPin(pin)
                  }}
                />
                <button onClick={() => void verifyPin(pin)} disabled={busy}>
                  {unlocked ? '✓' : 'Entrar'}
                </button>
              </div>

              <label
                className={`mp-drop${dragging ? ' mp-drop-on' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  void runUploads(e.dataTransfer.files)
                }}
              >
                <input
                  type="file"
                  className="mp-file"
                  accept="audio/*,.mp3,.m4a,.ogg,.wav,.flac,.opus"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) void runUploads(e.target.files)
                    e.target.value = ''
                  }}
                />
                {busy ? 'Subiendo…' : 'Arrastrá tus MP3 acá o tocá para elegir'}
              </label>

              {uploads.length > 0 && (
                <ul className="mp-uploads">
                  {uploads.map((u) => (
                    <li key={u.name}>
                      <span className="mp-up-name">{u.name}</span>
                      <span className={`mp-up-pct${u.error ? ' mp-up-err' : ''}`}>
                        {u.error ? u.error : `${u.pct}%`}
                      </span>
                      <div className="mp-up-bar">
                        <div style={{ width: `${u.pct}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {listState === 'error' && (
            <div className="mp-empty">
              No se pudo cargar la biblioteca.
              <button onClick={() => void refresh()}>Reintentar</button>
            </div>
          )}

          {listState === 'ready' && tracks.length === 0 && (
            <div className="mp-empty">
              Todavía no hay canciones. Tocá ⬆ para subir las primeras.
            </div>
          )}

          <ul className="mp-list">
            {items.map((item, i) => (
              <li key={item.id} className={item.id === current?.id ? 'mp-item-current' : ''}>
                <button className="mp-item-play" onClick={() => select(item)}>
                  <span className="mp-item-idx">{item.radio ? '📻' : i}</span>
                  <span className="mp-item-title">{item.title}</span>
                </button>
                <span className="mp-item-meta">
                  {item.radio ? 'en vivo' : formatSize(item.size ?? 0)}
                </span>
                {item.pathname && unlocked && (
                  <button
                    className="mp-btn mp-del"
                    title="Borrar"
                    onClick={() => void remove(item.url)}
                  >
                    🗑
                  </button>
                )}
              </li>
            ))}
          </ul>

          {notice && <div className="mp-notice">{notice}</div>}
        </div>
      )}
    </div>
  )
}
