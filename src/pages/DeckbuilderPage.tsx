import { useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { ALL_CARDS, getCard, getSuperstar } from '../data/cards'
import type { CardDef } from '../data/types'
import { validateBacklashDeck, validateDeck, getCopiesLimit, type ValidationIssue } from '../engine/rules'
import { Toast } from '../components/Toast'
import { CardFace, CardDetailModal, CardRemoveModal } from '../components/CardView'
import {
  CardFilters,
  EMPTY_FILTERS,
  activeFilterCount,
  matchesFilters,
  type CardFilterState,
} from '../components/CardFilters'
import { CardZoomPreview } from '../components/CardZoom'
import { AppBanner } from '../components/Branding'
import { downloadDeckDocx } from '../export/deckDocx'
import { importDeckBytes, uniqueDeckName } from '../export/deckImport'

type Back = 'none' | 'Pre-match' | 'Mid-match'

type RemoveTarget = { id: string; zone: 'arsenal' | 'pre' | 'mid' }

/**
 * Códigos que NO se avisan: ya se ven en los contadores del panel
 * (tamaño del mazo, falta de Superstar, límites del Backlash).
 */
const IGNORAR_AVISOS = new Set(['deck-size', 'no-superstar', 'backlash-size', 'backlash-pre', 'backlash-mid'])

/** ¿Esta issue es nueva respecto de las anteriores y merece aviso? */
function esAvisoNuevo(i: ValidationIssue, previas: ValidationIssue[]): boolean {
  if (IGNORAR_AVISOS.has(i.code)) return false
  // Por código, no por mensaje: algunos mensajes cambian según las cartas
  // ofensoras (bash) y no queremos volver a avisar por la misma regla.
  return !previas.some((j) => j.code === i.code)
}

/** Sort key: superstars first, then yellow Maneuvers, hybrids, Actions, Reversals. */
function colorRank(c: CardDef): number {
  if (c.type === 'Superstar') return 0
  const extras = (c.extraTypes ?? []).filter((t) => t !== c.type)
  if (c.type === 'Hybrid' || extras.length > 0) return 2
  if (c.type === 'Maneuver') return 1
  if (c.type === 'Action') return 3
  return 4
}

export function DeckbuilderPage() {
  const decks = useAppStore((s) => s.decks)
  const activeDeckId = useAppStore((s) => s.activeDeckId)
  const setView = useAppStore((s) => s.setView)
  const saveDeck = useAppStore((s) => s.saveDeck)
  const deleteDeck = useAppStore((s) => s.deleteDeck)
  const setActiveDeck = useAppStore((s) => s.setActiveDeck)
  const onlineRole = useAppStore((s) => s.online.role)
  const backTo = onlineRole ? 'lobby' : 'menu'

  const [zoom, setZoom] = useState<string | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<RemoveTarget | null>(null)

  const active = decks.find((d) => d.name === activeDeckId)

  /** Returns a "Mazo N" name that doesn't collide with any saved deck. */
  const nextDefaultName = (): string => {
    let n = 1
    while (decks.some((d) => d.name === `Mazo ${n}`)) n++
    return `Mazo ${n}`
  }

  const [superstarId, setSuperstarId] = useState(active?.superstarId ?? '')
  const [arsenal, setArsenal] = useState<string[]>(active?.arsenal ?? [])
  const [pre, setPre] = useState<string[]>(active?.backlashPre ?? [])
  const [mid, setMid] = useState<string[]>(active?.backlashMid ?? [])
  const [deckName, setDeckName] = useState(active?.name ?? nextDefaultName())

  const [search, setSearch] = useState('')
  const [backlashSearch, setBacklashSearch] = useState('')
  const [filters, setFilters] = useState<CardFilterState>(EMPTY_FILTERS)
  const [showFilters, setShowFilters] = useState(false)
  const [backlashFilters, setBacklashFilters] = useState<CardFilterState>(EMPTY_FILTERS)
  const [showBacklashFilters, setShowBacklashFilters] = useState(false)
  const [notice, setNotice] = useState('')
  const [exporting, setExporting] = useState(false)

  const validation = useMemo(() => {
    if (!superstarId) {
      return { valid: false, issues: [{ code: 'no-superstar', message: 'Elegí tu Superstar: elegí su carta desde la pestaña Superstar de la lista.' }] }
    }
    return validateDeck(arsenal, superstarId, getCard, (id) => {
      const s = getSuperstar(id)
      return { name: s.name, alignment: s.alignment, gender: s.gender, brand: s.brand, abilityText: s.abilityText }
    })
  }, [arsenal, superstarId])
  const backlashValidation = useMemo(
    () =>
      validateBacklashDeck(pre, mid, getCard, {
        arsenal,
        superstarId: superstarId || undefined,
        getSuperstar: (id) => {
          const s = getSuperstar(id)
          return { name: s.name, abilityText: s.abilityText, backlashLimit: s.backlashLimit }
        },
      }),
    [pre, mid, arsenal, superstarId],
  )

  /**
   * Reglas de construcción violadas (excluye lo que ya se ve en los
   * contadores: faltan/sobran cartas y los límites del Backlash).
   */
  const avisos = useMemo(() => {
    const out: ValidationIssue[] = []
    for (const i of [...validation.issues, ...backlashValidation.issues]) {
      if (IGNORAR_AVISOS.has(i.code)) continue
      // Una vez por regla violada (Arsenal y Backlash emiten mensajes distintos).
      if (out.some((x) => x.code === i.code)) continue
      out.push(i)
    }
    return out
  }, [validation, backlashValidation])

  /** Diferencia de issues provocada por agregar `id` al Arsenal (para avisar). */
  const nuevasIssuesDeArsenal = (id: string): ValidationIssue[] => {
    if (!superstarId) return []
    const nuevas = validateDeck([...arsenal, id], superstarId, getCard, (sid) => {
      const s = getSuperstar(sid)
      return { name: s.name, alignment: s.alignment, gender: s.gender, brand: s.brand, abilityText: s.abilityText }
    }).issues
    return nuevas.filter((i) => esAvisoNuevo(i, validation.issues))
  }

  /** Base de la lista (y de los conteos facetados): solo búsqueda, sin filtros. */
  const searchPool = useMemo(() => {
    return ALL_CARDS.filter((c) => {
      if (c.backlash) return false
      if (search && !`${c.name} ${c.text}`.toLowerCase().includes(search.toLowerCase())) return false
      return true
    }).sort((a, b) => colorRank(a) - colorRank(b))
  }, [search])

  const filtered = useMemo(() => {
    return searchPool.filter((c) => matchesFilters(c, filters))
  }, [searchPool, filters])

  /** Base de la lista del Backlash: solo búsqueda (base de los conteos facetados). */
  const backlashPool = useMemo(() => {
    return ALL_CARDS.filter((c) => {
      if (!c.backlash) return false
      if (backlashSearch && !`${c.name} ${c.text}`.toLowerCase().includes(backlashSearch.toLowerCase())) return false
      return true
    })
  }, [backlashSearch])

  const backlashCards = useMemo(() => {
    return backlashPool.filter((c) => matchesFilters(c, backlashFilters)).sort((a, b) => colorRank(a) - colorRank(b))
  }, [backlashPool, backlashFilters])

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const id of arsenal) m.set(id, (m.get(id) ?? 0) + 1)
    return m
  }, [arsenal])

  const canAddToArsenal = (c: CardDef): boolean => {
    if (c.type === 'Superstar') return false
    if (arsenal.length >= 60) return false
    const limit = getCopiesLimit(c)
    return (counts.get(c.id) ?? 0) < limit
  }

  const addToArsenal = (id: string) => {
    const c = getCard(id)
    if (c.type === 'Superstar') {
      setSuperstarId(c.superstar?.[0] ?? '')
      return
    }
    if (!canAddToArsenal(c)) return
    // Notificación al momento de construir: si esta carta rompe una regla de
    // construcción que no se violaba antes, avisamos en el toast.
    const nuevas = nuevasIssuesDeArsenal(id)
    setArsenal((a) => [...a, id])
    if (nuevas.length > 0) setNotice(nuevas.map((i) => i.message).join(' '))
  }
  const removeFromArsenal = (id: string) => {
    setArsenal((a) => {
      const idx = a.indexOf(id)
      if (idx < 0) return a
      const next = [...a]
      next.splice(idx, 1)
      return next
    })
  }
  const addBacklash = (id: string, where: Back) => {
    const c = getCard(id)
    if (c.backlash !== where) return
    let preMax = 10
    let midMax = 10
    if (superstarId) {
      const s = getSuperstar(superstarId)
      preMax = s.backlashLimit?.preMatch ?? 10
      midMax = s.backlashLimit?.midMatch ?? 10
    }
    const prev = where === 'Pre-match' ? pre : mid
    const limite = where === 'Pre-match' ? preMax : midMax
    if (prev.length >= limite) return

    // Misma notificación que en el Arsenal: reglas nuevas que rompe esta carta.
    const nextPre = where === 'Pre-match' ? [...pre, id] : pre
    const nextMid = where === 'Mid-match' ? [...mid, id] : mid
    const nuevas = validateBacklashDeck(nextPre, nextMid, getCard, {
      arsenal,
      superstarId: superstarId || undefined,
      getSuperstar: (sid) => {
        const s = getSuperstar(sid)
        return { name: s.name, abilityText: s.abilityText, backlashLimit: s.backlashLimit }
      },
    }).issues.filter((i) => esAvisoNuevo(i, [...validation.issues, ...backlashValidation.issues]))

    if (where === 'Pre-match') setPre((a) => [...a, id])
    else setMid((a) => [...a, id])
    if (nuevas.length > 0) setNotice(nuevas.map((i) => i.message).join(' '))
  }

  const confirmRemove = () => {
    if (!pendingRemove) return
    const { id, zone } = pendingRemove
    if (zone === 'arsenal') removeFromArsenal(id)
    else if (zone === 'pre') setPre((a) => a.filter((x) => x !== id))
    else setMid((a) => a.filter((x) => x !== id))
    setPendingRemove(null)
  }

  const save = () => {
    if (!superstarId) {
      setDetail('superstar-kurt-angle')
      return
    }
    const err = saveDeck({ name: deckName, superstarId, arsenal, backlashPre: pre, backlashMid: mid })
    if (err) {
      alert(err)
      return
    }
    if (onlineRole === 'host') useAppStore.getState().reshareDecks()
    setView(backTo)
  }

  const exportDocx = async () => {
    if (exporting) return
    if (arsenal.length === 0 && pre.length === 0 && mid.length === 0) {
      alert('El mazo está vacío: agregá cartas antes de descargarlo.')
      return
    }
    setExporting(true)
    try {
      await downloadDeckDocx({ name: deckName, superstarId, arsenal, backlashPre: pre, backlashMid: mid })
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo generar el documento Word.')
    } finally {
      setExporting(false)
    }
  }

  const [importing, setImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /** Loads an exported .docx (or bare deck JSON) into the editor for review. */
  const importFile = async (file: File) => {
    if (importing) return
    setImporting(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { deck, error, dropped } = importDeckBytes(bytes)
      if (!deck) {
        alert(error ?? 'No se pudo leer el archivo.')
        return
      }
      let name = deck.name
      const taken = decks.some((d) => d.name === name)
      if (taken) {
        const over = confirm(
          `Ya existe un mazo llamado "${name}".\n\nOK = sobrescribirlo con el mazo del archivo.\nCancelar = guardarlo con otro nombre.`,
        )
        if (!over) name = uniqueDeckName(decks.map((d) => d.name), name)
      }
      // Load into the editor (not saved yet): the user reviews, then presses
      // "Guardar mazo" — same flow as building a deck by hand.
      setSuperstarId(deck.superstarId)
      setArsenal(deck.arsenal)
      setPre(deck.backlashPre)
      setMid(deck.backlashMid)
      setDeckName(name)
      setActiveDeck(null)
      const notes: string[] = [`Mazo "${name}" cargado en el editor. Revisalo y presioná "Guardar mazo".`]
      if (dropped.length > 0) {
        notes.push(`Cartas desconocidas en esta versión (quitadas): ${dropped.join(', ')}.`)
      }
      if (!taken && decks.length >= 10) {
        notes.push('Atención: ya tenés 10 mazos guardados; borrá uno antes de poder guardar este.')
      }
      alert(notes.join('\n\n'))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo leer el archivo.')
    } finally {
      setImporting(false)
    }
  }

  // The export mirrors these arrays as-is, so the .docx keeps the pick order.
  const pickOrderCount = arsenal.length + pre.length + mid.length

  const newDeck = () => {
    setSuperstarId('')
    setArsenal([])
    setPre([])
    setMid([])
    setDeckName(nextDefaultName())
    setActiveDeck(null)
  }

  const quickBuild = () => {
    if (!superstarId) {
      setDetail('superstar-kurt-angle')
      return
    }
    const pool = ALL_CARDS.filter(
      (c) =>
        c.type !== 'Superstar' &&
        !c.backlash &&
        (c.superstar === undefined || c.superstar.length === 0 || c.superstar.includes(superstarId)),
    )
    const score = (c: CardDef): number => {
      let n = 0
      if (c.superstar?.includes(superstarId)) n += 100
      if (c.type === 'Maneuver') n += 30
      if (c.type === 'Reversal') n += 20
      n += Math.min(40, c.fortitude * 4)
      n += Math.min(20, (c.damage ?? 0) * 2)
      return n
    }
    const ordered = pool.sort((a, b) => score(b) - score(a))
    const out: string[] = []
    const used = new Set<string>()
    for (const c of ordered) {
      if (out.length >= 60) break
      if (used.has(c.id)) continue // duplicate catalog entry for the same id
      used.add(c.id)
      const limit = getCopiesLimit(c)
      const add = Math.min(limit, 60 - out.length)
      if (limit === Infinity) continue
      for (let k = 0; k < add; k++) out.push(c.id)
    }
    const ownBacklash = ALL_CARDS.filter((c) => c.backlash && (c.superstar?.includes(superstarId) ?? false))
    const genericBacklash = ALL_CARDS.filter((c) => c.backlash && (!c.superstar || c.superstar.length === 0))
    const pickBack = (where: 'Pre-match' | 'Mid-match'): string[] =>
      [...ownBacklash, ...genericBacklash]
        .filter((c) => c.backlash === where)
        .reduce<string[]>((acc, c) => (acc.includes(c.id) ? acc : [...acc, c.id]), [])
        .slice(0, 10)
    setArsenal(out)
    setPre(pickBack('Pre-match'))
    setMid(pickBack('Mid-match'))
  }

  const superstar = superstarId ? getSuperstar(superstarId) : null

  return (
    <div className="page">
      <AppBanner subtitle="Deckbuilder" />
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="spacer" />
        <button className="ghost" onClick={() => setView(backTo)}>Volver</button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: 16 }}>
        <div>
          <div className="filters">
            <input
              placeholder="Buscar…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: '1 1 180px' }}
            />
            <button
              type="button"
              className={'tab' + (showFilters ? ' active' : '')}
              onClick={() => setShowFilters((v) => !v)}
            >
              Filtros
              {activeFilterCount(filters) > 0 && (
                <span className="tab-count">{activeFilterCount(filters)}</span>
              )}
            </button>
            {activeFilterCount(filters) > 0 && (
              <button type="button" className="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
                Limpiar filtros
              </button>
            )}
            <span className="muted" style={{ alignSelf: 'center', fontSize: 13 }}>
              {filtered.length} cartas
            </span>
          </div>

          {showFilters && (
            <CardFilters pool={searchPool} filters={filters} onChange={setFilters} />
          )}

          <div className="cardlist" style={{ maxHeight: 600, overflowY: 'auto' }}>
            {filtered.map((c, i) => {
              const n = counts.get(c.id) ?? 0
              const limit = getCopiesLimit(c)
              const atLimit = !canAddToArsenal(c)
              const isMySuperstar = c.type === 'Superstar' && c.superstar?.[0] === superstarId
              const limitLabel = limit === Infinity ? '∞' : String(limit)
              return (
                // El catálogo repite ids, así que el índice evita keys duplicadas.
                <div key={`${c.id}-${i}`} style={{ cursor: atLimit ? 'not-allowed' : 'pointer', position: 'relative' }}
                  onMouseEnter={() => setZoom(c.id)}
                  onMouseLeave={() => setZoom(null)}
                >
                  <CardFace
                    id={c.id}
                    size="sm"
                    selected={isMySuperstar}
                    onClick={() => addToArsenal(c.id)}
                  />
                  <div
                    className="stat-chip mono"
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      background: n >= limit ? 'var(--red-bright)' : 'var(--bg-3)',
                    }}
                  >
                    {n}/{limitLabel}
                  </div>
                  <button
                    className="ghost"
                    title="Ver carta ampliada"
                    style={{ position: 'absolute', bottom: 6, right: 6, padding: '2px 6px', fontSize: 12 }}
                    onClick={() => setDetail(c.id)}
                  >
                    🔍
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card" style={{ alignSelf: 'start', maxHeight: '88vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: 14 }}>
          {superstar ? (
            <>
              <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                <CardFace id={`superstar-${superstar.id}`} size="sm" onClick={() => setDetail(`superstar-${superstar.id}`)} />
                <div>
                  <h3 style={{ margin: 0 }}>{superstar.name}</h3>
                  <div className="muted">
                    Mano {superstar.handSize} · Valor {superstar.value} · {superstar.alignment === 'Both' ? 'Face/Heel' : superstar.alignment}
                  </div>
                  <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>{superstar.abilityText}</p>
                </div>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <label style={{ flex: 1 }}>Nombre del mazo</label>
                <input value={deckName} onChange={(e) => setDeckName(e.target.value)} />
              </div>
            </>
          ) : (
            <p className="muted">
              Elegí tu Superstar: tocá su carta (aparece primera en la lista).
            </p>
          )}

          <div className="row" style={{ marginTop: 12 }}>
            <span className={`deckcount ${validation.valid ? 'ok' : 'bad'}`}>{arsenal.length}/60</span>
            {backlashValidation.valid ? <span className="deckcount ok">{pre.length + mid.length}/20 Backlash</span> : <span className="deckcount bad">{pre.length + mid.length}/20 Backlash</span>}
          </div>

          {avisos.length > 0 && (
            <div className="deck-warnings" role="alert">
              <div className="dw-title">⚠ Reglas de construcción violadas</div>
              <ul>
                {avisos.map((i, k) => (
                  <li key={`${i.code}-${k}`}>{i.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="big-label">Arsenal ({arsenal.length})</div>
          <div className="chiprow">
            {arsenal.map((id, i) => (
              <div key={`${id}-${i}`}>
                <CardFace
                  id={id}
                  size="xs"
                  onMouseEnter={() => setZoom(id)}
                  onMouseLeave={() => setZoom(null)}
                  onClick={() => setPendingRemove({ id, zone: 'arsenal' })}
                />
              </div>
            ))}
            {arsenal.length === 0 && <span className="muted">Vacío — agrega cartas del catálogo.</span>}
          </div>

          <div className="big-label">Pre-match ({pre.length}/10)</div>
          <div className="chiprow">
            {pre.map((id) => (
              <div key={id}>
                <CardFace
                  id={id}
                  size="xs"
                  onMouseEnter={() => setZoom(id)}
                  onMouseLeave={() => setZoom(null)}
                  onClick={() => setPendingRemove({ id, zone: 'pre' })}
                />
              </div>
            ))}
            {pre.length === 0 && <span className="muted">Vacío.</span>}
          </div>
          <div className="big-label">Mid-match ({mid.length}/10)</div>
          <div className="chiprow">
            {mid.map((id) => (
              <div key={id}>
                <CardFace
                  id={id}
                  size="xs"
                  onMouseEnter={() => setZoom(id)}
                  onMouseLeave={() => setZoom(null)}
                  onClick={() => setPendingRemove({ id, zone: 'mid' })}
                />
              </div>
            ))}
            {mid.length === 0 && <span className="muted">Vacío.</span>}
          </div>
          <div className="big-label">Añadir Backlash</div>
          <div className="filters">
            <input
              placeholder="Buscar backlash…"
              value={backlashSearch}
              onChange={(e) => setBacklashSearch(e.target.value)}
              style={{ flex: '1 1 140px' }}
            />
            <button
              type="button"
              className={'tab' + (showBacklashFilters ? ' active' : '')}
              onClick={() => setShowBacklashFilters((v) => !v)}
            >
              Filtros
              {activeFilterCount(backlashFilters) > 0 && (
                <span className="tab-count">{activeFilterCount(backlashFilters)}</span>
              )}
            </button>
            {activeFilterCount(backlashFilters) > 0 && (
              <button type="button" className="ghost" onClick={() => setBacklashFilters(EMPTY_FILTERS)}>
                Limpiar filtros
              </button>
            )}
            <span className="muted" style={{ alignSelf: 'center', fontSize: 13 }}>
              {backlashCards.length} cartas
            </span>
          </div>

          {showBacklashFilters && (
            <CardFilters
              pool={backlashPool}
              filters={backlashFilters}
              onChange={setBacklashFilters}
              showZone
            />
          )}

          <div className="chiprow">
            {backlashCards.map((c, i) => (
              // Mismo caso que la lista principal: el catálogo repite ids.
              <div key={`${c.id}-${i}`}>
                <CardFace
                  id={c.id}
                  size="xs"
                  onMouseEnter={() => setZoom(c.id)}
                  onMouseLeave={() => setZoom(null)}
                  onClick={() => addBacklash(c.id, c.backlash as Back)}
                />
              </div>
            ))}
          </div>
          </div>

          <div style={{ borderTop: '1px solid var(--line)', padding: '12px 14px 14px', background: 'var(--bg-2)' }}>
            <div className="row">
              <button className="primary" style={{ flex: 1 }} onClick={save}>Guardar mazo</button>
              {active && (
                <button className="danger" onClick={() => { deleteDeck(active.name); setActiveDeck(null); setView(backTo) }}>
                  Borrar
                </button>
              )}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="ghost" style={{ flex: 1 }} onClick={newDeck}>Nuevo mazo</button>
              <button className="ghost" style={{ flex: 1 }} onClick={quickBuild}>Mazo de ejemplo</button>
              <button className="ghost" style={{ flex: 1 }} onClick={() => setArsenal([])}>Limpiar</button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button
                className="ghost"
                style={{ flex: 1 }}
                disabled={exporting || pickOrderCount === 0}
                title={
                  pickOrderCount === 0
                    ? 'Agregá cartas para descargar el documento.'
                    : `Descarga las ${pickOrderCount} cartas elegidas, en el orden en que las vas juntando.`
                }
                onClick={() => void exportDocx()}
              >
                {exporting ? 'Generando…' : 'Descargar .docx'}
              </button>
              <button
                className="ghost"
                style={{ flex: 1 }}
                disabled={importing}
                title="Carga un mazo descargado desde otro navegador o computadora (el .docx que generó el juego)."
                onClick={() => fileInputRef.current?.click()}
              >
                {importing ? 'Leyendo…' : 'Subir .docx'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.json"
                aria-label="Archivo de mazo para importar (.docx)"
                style={{ position: 'absolute', width: 1, height: 1, opacity: 0, padding: 0, border: 0, outline: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // allow picking the same file again
                  if (file) void importFile(file)
                }}
              />
            </div>
            <div className="muted" style={{ marginTop: 6, fontSize: 11, textAlign: 'center' }}>
              Mazos guardados: {decks.length}/10
            </div>
            <div className="muted" style={{ marginTop: 4, fontSize: 11, textAlign: 'center' }}>
              Para llevar tu mazo a otro navegador o computadora: descargá el .docx y subilo acá.
            </div>
          </div>
        </div>
      </div>

      <CardDetailModal id={detail} onClose={() => setDetail(null)} />
      <CardRemoveModal id={pendingRemove?.id ?? null} onConfirm={confirmRemove} onCancel={() => setPendingRemove(null)} />
      <CardZoomPreview id={zoom} />
      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
    </div>
  )
}
