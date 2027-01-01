import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { SUPERSTARS, BELTS } from '../data/cards'
import { buildDefaultDeck } from '../data/defaultDeck'
import { getBeltOwners } from '../online/stats'
import { AppBanner } from '../components/Branding'
import { CardFace } from '../components/CardView'
import { Toast } from '../components/Toast'
import { JoinRequestsPanel } from '../components/JoinRequestsPanel'
import { PrematchPrompt } from '../components/PrematchPrompt'
import { PLE_EVENTS } from '../data/ple/events'
import { derivePLE } from '../data/ple/derive'
import { mergePLEResults } from '../data/ple/record'
import { getPLEResults } from '../online/ple'
import type { GameMode } from '../online/types'

function starName(id: string): string {
  return SUPERSTARS.find((s) => s.id === id)?.name ?? id
}

export function LobbyPage() {
  const store = useAppStore.getState()
  const online = useAppStore((s) => s.online)
  const ownDecks = useAppStore((s) => s.decks)
  const lastError = useAppStore((s) => s.lastError)
  const clearError = useAppStore((s) => s.clearError)
  const beltOwners = useAppStore((s) => s.beltOwners)
  const setBeltOwners = useAppStore((s) => s.setBeltOwners)

  const [name, setName] = useState('')
  const [seats, setSeats] = useState(2)
  const [code, setCode] = useState('')
  const [gameMode, setGameMode] = useState<GameMode>('rumble')
  const [ownersLoaded, setOwnersLoaded] = useState(false)
  // Evento PLE que alimenta esta sala ('' = amistosa, no registra nada).
  // Viene preseleccionado si se llegó desde "Crear sala de este PLE".
  const [pleChoice, setPleChoice] = useState(() => useAppStore.getState().pleDraft ?? '')
  useEffect(() => {
    // Se consume una sola vez: la próxima apertura del lobby arranca limpio.
    if (useAppStore.getState().pleDraft) useAppStore.getState().setPLEDraft(null)
  }, [])
  // Resultados remotos del evento (null = aún sin cargar).
  const [pleResults, setPleResults] = useState<Record<string, string> | null>(null)
  // Selector de lucha de la llave antes de arrancar cada partida.
  const [plePick, setPlePick] = useState(false)
  const [pickId, setPickId] = useState<string | null>(null)
  // The room creator is asked whether to play the Pre-match phase before the
  // match starts (only shown when they press "Comenzar partida").
  const [askPrematch, setAskPrematch] = useState(false)

  useEffect(() => {
    getBeltOwners()
      .then((owners) => {
        setBeltOwners(owners)
        setOwnersLoaded(true)
      })
      .catch(() => setOwnersLoaded(true))
  }, [setBeltOwners])

  // La sala con PLE necesita los resultados remotos para mostrar solo las
  // luchas de la llave que están listas para jugarse.
  useEffect(() => {
    if (!online.pleId) {
      setPleResults(null)
      return
    }
    let alive = true
    getPLEResults(online.pleId).then((r) => {
      if (alive) setPleResults(r)
    })
    return () => {
      alive = false
    }
  }, [online.pleId])

  if (!online.role) {
    return (
      <div className="page">
        <AppBanner subtitle="Partida en línea" />
        <div className="card" style={{ maxWidth: 460, margin: '24px auto' }}>
          <h3>Crear una sala</h3>
          <label>Tu nombre</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Dwayne" />
          <label style={{ marginTop: 8 }}>Jugadores</label>
          <select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
            {[2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n} jugadores</option>
            ))}
          </select>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {seats} jugadores en total (vos + {seats - 1} más)
          </div>
          {seats > 2 && (
            <>
              <label style={{ marginTop: 10 }}>Modo de juego</label>
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                <button
                  className={gameMode === 'rumble' ? 'primary' : 'ghost'}
                  onClick={() => setGameMode('rumble')}
                >
                  Rumble
                </button>
                <button
                  className={gameMode === 'winner-takes-all' ? 'primary' : 'ghost'}
                  onClick={() => setGameMode('winner-takes-all')}
                >
                  Winner Takes All
                </button>
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {gameMode === 'rumble'
                  ? 'Se van eliminando jugadores hasta que quede uno solo.'
                  : 'Termina cuando el primero se queda sin cartas. Gana quien hizo el último golpe.'}
              </div>
            </>
          )}
          <label style={{ marginTop: 10 }}>Evento PLE (opcional)</label>
          <select value={pleChoice} onChange={(e) => setPleChoice(e.target.value)}>
            <option value="">Ninguno — partida amistosa</option>
            {PLE_EVENTS.map((ev) => (
              <option key={ev.id} value={ev.id}>{ev.name}</option>
            ))}
          </select>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {pleChoice
              ? 'Las luchas de esta sala se registran en la llave del evento: elegís qué lucha se juega antes de cada partida.'
              : 'La partida solo suma estadísticas: no toca ninguna llave.'}
          </div>
          <div className="row" style={{ marginTop: 14, gap: 8, justifyContent: 'flex-end' }}>
            <button className="ghost" onClick={() => store.setView('menu')}>Volver</button>
            <button
              className="primary"
              disabled={!name.trim()}
              onClick={() => {
                store.setGameMode(gameMode)
                store.createRoom(name.trim(), seats, pleChoice || null)
              }}
            >
              Crear sala
            </button>
          </div>
        </div>

        <div className="card" style={{ maxWidth: 460, margin: '0 auto' }}>
          <h3>Unirse a una sala</h3>
          <label>Tu nombre</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Stone Cold" />
          <label style={{ marginTop: 8 }}>Código de la sala</label>
          <input
            value={code}
            maxLength={5}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCDE"
            style={{ textTransform: 'uppercase' }}
          />
          <div className="row" style={{ marginTop: 14, gap: 8, justifyContent: 'flex-end' }}>
            <button
              className="primary"
              disabled={!name.trim() || code.trim().length < 3}
              onClick={() => store.joinRoom(code.trim(), name.trim())}
            >
              Unirse
            </button>
          </div>
        </div>

        {lastError && (
          <Toast message={lastError} onClose={clearError} />
        )}
      </div>
    )
  }

  const myIdx = online.myIdx
  const deckList = online.sharedDecks ?? []
  const ownDeckNames = new Set(ownDecks.map((d) => d.name))
  const hostDecks = deckList.filter((d) => !ownDeckNames.has(d.name))
  const selectedDeck = myIdx !== null ? online.roster[myIdx]?.deck : undefined
  const selectedDeckValue = selectedDeck?.name
    ? ownDeckNames.has(selectedDeck.name)
      ? `own:${selectedDeck.name}`
      : `host:${selectedDeck.name}`
    : 'auto'
  const connectedPlayers = online.roster.filter((r) => r.connected && !r.spectator && r.superstarId && r.deck)
  const connectedNonSpectators = online.roster.filter((r) => r.connected && !r.spectator)
  const allReady = connectedNonSpectators.every((r) => r.superstarId && r.deck)
  const belt = online.beltId ? BELTS.find((b) => b.id === online.beltId) ?? null : null
  const beltOwner = online.beltId ? beltOwners[online.beltId] ?? null : null
  const championSeat = beltOwner
    ? online.roster.find((r) => r.connected && !r.spectator && r.superstarId === beltOwner) ?? null
    : null
  const iAmChampion = championSeat !== null && championSeat.idx === online.myIdx
  const defensePending = belt !== null && beltOwner !== null && championSeat !== null && online.beltDefending === null
  const pleEvent = online.pleId ? PLE_EVENTS.find((e) => e.id === online.pleId) ?? null : null
  // Luchas de la llave con los dos luchadores definidos y sin jugar aún.
  const readyMatches =
    pleEvent && pleResults !== null
      ? derivePLE({ ...pleEvent, results: mergePLEResults(pleEvent.results, pleResults) }).matches.filter(
          (m) => m.ready,
        )
      : []
  const canStart =
    online.role === 'host' &&
    connectedPlayers.length >= 2 &&
    allReady &&
    ownersLoaded &&
    !defensePending

  return (
    <div className="page">
      <AppBanner
        subtitle={online.role === 'host' ? 'Tu sala · esperá a los rivales' : 'Sala del anfitrión'}
        right={
          <>
            <span className="stat-chip mono">Código: {online.code}</span>
            <button className="ghost" onClick={() => store.leaveOnline()}>Salir</button>
          </>
        }
      />

      <p className="muted" style={{ textAlign: 'center', marginTop: 4 }}>
        {online.role === 'host'
          ? `Compartí el código ${online.code} con tus rivales. Vos sos el jugador ${(myIdx ?? 0) + 1}.`
          : myIdx === null
            ? online.pendingApproval
              ? 'Solicitud enviada — esperando la aprobación del anfitrión…'
              : online.connected
                ? 'Conectado a la sala. Esperando al anfitrión…'
                : 'Conectando con la sala…'
            : `Te estás uniendo como jugador ${myIdx + 1}. El anfitrión comienza la partida.`}
      </p>

      {online.role === 'host' && !online.connected && (
        <p className="muted" style={{ textAlign: 'center', marginTop: -4 }}>
          Conectando con Supabase…
        </p>
      )}

      <div className="card" style={{ maxWidth: 640, margin: '0 auto' }}>
        <h3>Jugadores ({online.roster.filter((r) => r.connected).length}/{online.roster.length})</h3>
        {online.roster.map((r) => {
          const isMe = myIdx === r.idx
          return (
            <div key={r.idx} className="row" style={{ gap: 10, marginBottom: 10, alignItems: 'center' }}>
              <span className="stat-chip">{r.idx + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>
                  {r.name || (r.connected ? 'Conectado' : 'Esperando…')}
                  {isMe ? ' (vos)' : ''}
                </div>
              </div>
              {r.superstarId ? (
                <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                  <CardFace id={`superstar-${r.superstarId}`} size="xs" />
                  <span className="muted" style={{ fontSize: 12 }}>
                    {SUPERSTARS.find((s) => s.id === r.superstarId)?.name}
                    {beltOwner === r.superstarId ? ' 🏆' : ''}
                  </span>
                </div>
              ) : (
                <span className="muted" style={{ fontSize: 12 }}>Sin Superestrella</span>
              )}
            </div>
          )
        })}

        {myIdx !== null && online.isSpectator === undefined && (
          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <div className="big-label">¿Cómo querés entrar?</div>
            <p className="muted" style={{ marginBottom: 12 }}>
              Elegí si querés jugar o simplemente observar la partida.
            </p>
            <div className="row" style={{ gap: 12, justifyContent: 'center' }}>
              <button className="primary" style={{ padding: '10px 24px' }} onClick={() => store.setOnlineRole('player')}>
                Jugador
              </button>
              <button className="ghost" style={{ padding: '10px 24px' }} onClick={() => store.setOnlineRole('spectator')}>
                Espectador
              </button>
            </div>
          </div>
        )}

        {myIdx !== null && online.isSpectator === true && (
          <div style={{ marginTop: 16, textAlign: 'center' }}>
            <p className="muted">Estás observando la partida. Esperá a que el anfitrión comience.</p>
          </div>
        )}

        {myIdx !== null && online.isSpectator === false && (
          <div style={{ marginTop: 12 }}>
            <div className="big-label">Elegí tu Superestrella</div>
            <div className="chiprow" style={{ flexWrap: 'wrap' }}>
              {SUPERSTARS.map((s) => {
                const chosen = online.roster[myIdx]?.superstarId === s.id
                return (
                  <div key={s.id} style={{ cursor: 'pointer' }} onClick={() => store.onlinePickSuperstar(s.id)}>
                    <CardFace id={`superstar-${s.id}`} size="sm" selected={chosen} />
                  </div>
                )
              })}
            </div>

            <div className="row" style={{ alignItems: 'center', gap: 12, marginTop: 16 }}>
              <div style={{ flex: 1 }}>
                <div className="big-label">Elegí tu mazo</div>
                <select
                  style={{ width: '100%' }}
                  value={selectedDeckValue}
                  onChange={(e) => {
                    const v = e.target.value
                    const ss = online.roster[myIdx]?.superstarId
                    if (!ss) return
                    if (v === 'auto') {
                      const d = buildDefaultDeck(ss)
                      store.onlinePickSuperstar(ss, { name: null, arsenal: d.arsenal, backlashPre: d.pre, backlashMid: d.mid })
                      return
                    }
                    if (v.startsWith('own:')) {
                      const deck = ownDecks.find((d) => d.name === v.slice(4))
                      if (deck) {
                        store.onlinePickSuperstar(ss, {
                          name: deck.name,
                          arsenal: [...deck.arsenal],
                          backlashPre: [...deck.backlashPre],
                          backlashMid: [...deck.backlashMid],
                        })
                      }
                      return
                    }
                    const deck = deckList.find((d) => d.name === v.replace(/^host:/, ''))
                    if (deck) {
                      store.onlinePickSuperstar(ss, {
                        name: deck.name,
                        arsenal: [...deck.arsenal],
                        backlashPre: [...deck.backlashPre],
                        backlashMid: [...deck.backlashMid],
                      })
                    }
                  }}
                >
                  <option value="auto">Mazo automático</option>
                  {ownDecks.length > 0 && (
                    <optgroup label={`Tus mazos (${ownDecks.length})`}>
                      {ownDecks.map((d) => (
                        <option key={`own:${d.name}`} value={`own:${d.name}`}>{d.name}</option>
                      ))}
                    </optgroup>
                  )}
                  {hostDecks.length > 0 && (
                    <optgroup label="Mazos del anfitrión">
                      {hostDecks.map((d) => (
                        <option key={`host:${d.name}`} value={`host:${d.name}`}>{d.name}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  {selectedDeck?.name
                    ? `Usarás tu mazo "${selectedDeck.name}".`
                    : 'Usarás el mazo automático de tu Superestrella.'}
                </div>
                <div className="row" style={{ marginTop: 8, gap: 8 }}>
                  <button
                    className="ghost"
                    onClick={() => {
                      store.setActiveDeck(null)
                      store.setView('deck')
                    }}
                  >
                    Diseñar mazo…
                  </button>
                  <button
                    className="ghost"
                    disabled={!selectedDeck?.name || ownDeckNames.has(selectedDeck.name)}
                    onClick={() => {
                      const d = online.roster[myIdx]?.deck
                      const ss = online.roster[myIdx]?.superstarId
                      if (!d?.name || !ss) return
                      const err = store.saveDeck({
                        name: d.name,
                        superstarId: ss,
                        arsenal: [...d.arsenal],
                        backlashPre: [...d.backlashPre],
                        backlashMid: [...d.backlashMid],
                      })
                      if (err) store.setLastError(err)
                    }}
                  >
                    Guardar este mazo
                  </button>
                </div>
              </div>
              <div style={{ width: 110 }}>
                <div className="big-label">Cartas de mano</div>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={online.roster[myIdx]?.handSize ?? 7}
                  onChange={(e) => store.onlineSetHandSize(Number(e.target.value))}
                />
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Cuántas cartas recibís al empezar.
                </div>
              </div>
            </div>
          </div>
        )}

        {online.role === 'host' && <JoinRequestsPanel />}

        {online.role === 'host' && online.roster.length > 2 && (
          <div style={{ marginTop: 16 }}>
            <div className="big-label">Modo de juego</div>
            <div className="row" style={{ gap: 8, marginTop: 4 }}>
              <button
                className={online.gameMode === 'rumble' ? 'primary' : 'ghost'}
                onClick={() => store.setGameMode('rumble')}
              >
                Rumble
              </button>
              <button
                className={online.gameMode === 'winner-takes-all' ? 'primary' : 'ghost'}
                onClick={() => store.setGameMode('winner-takes-all')}
              >
                Winner Takes All
              </button>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {online.gameMode === 'rumble'
                ? 'Se van eliminando jugadores hasta que quede uno solo.'
                : 'Termina cuando el primero se queda sin cartas. Gana quien hizo el último golpe.'}
            </div>
          </div>
        )}

        {(online.role === 'host' || pleEvent) && (
          <div
            style={{
              marginTop: 16,
              padding: 10,
              borderRadius: 6,
              border: pleEvent ? '1px solid var(--gold, #ffd700)' : '1px solid var(--line, #333)',
              background: pleEvent ? 'rgba(255,215,0,0.06)' : 'transparent',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 13 }}>
              {pleEvent ? `🏟️ Esta sala cuenta para: ${pleEvent.name}` : '🏟️ Sala sin evento PLE'}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {pleEvent
                ? 'Antes de cada partida elegís la lucha de la llave y, al terminar, el resultado se registra solo en ese evento.'
                : 'Elegí un evento para que las luchas de esta sala se registren en su llave.'}
            </div>
            {online.role === 'host' && (
              <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 12 }}>Evento:</span>
                <select value={online.pleId ?? ''} onChange={(e) => store.setPLE(e.target.value || null)}>
                  <option value="">Ninguno — amistosa</option>
                  {PLE_EVENTS.map((ev) => (
                    <option key={ev.id} value={ev.id}>{ev.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {online.role === 'host' && (
          <div style={{ marginTop: 16 }}>
            <div className="big-label">Título (opcional)</div>
            <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
              Elegí un título (cinturón o la corona King of the Ring) para el campeón. No es obligatorio. Si el campeón no está en la sala, ese título queda bloqueado.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <div
                style={{ cursor: 'pointer', padding: '6px 12px', borderRadius: 6, border: !online.beltId ? '2px solid var(--accent)' : '2px solid transparent', background: !online.beltId ? 'var(--accent-bg, rgba(255,255,255,0.08))' : 'transparent' }}
                onClick={() => store.setBeltId(null)}
              >
                <span className="muted" style={{ fontSize: 13 }}>Ninguno</span>
              </div>
              {BELTS.map((b) => {
                const owner = beltOwners[b.id] ?? null
                const ownerSeat = owner
                  ? online.roster.find((r) => r.connected && !r.spectator && r.superstarId === owner) ?? null
                  : null
                const locked = owner !== null && ownerSeat === null
                const selected = online.beltId === b.id
                return (
                  <div
                    key={b.id}
                    title={owner ? `Campeón: ${starName(owner)}${locked ? ' · no está en la sala' : ''}` : 'Sin campeón'}
                    style={{
                      cursor: locked ? 'not-allowed' : 'pointer',
                      padding: 4,
                      borderRadius: 6,
                      border: selected ? '2px solid var(--accent)' : '2px solid transparent',
                      opacity: locked ? 0.45 : 1,
                      width: 88,
                      textAlign: 'center',
                    }}
                    onClick={() => {
                      if (locked) {
                        store.setLastError(`El campeón (${starName(owner ?? '')}) no está en la sala, así que ese cinturón no puede jugarse.`)
                        return
                      }
                      store.setBeltId(selected ? null : b.id)
                    }}
                  >
                    <img src={b.image} alt={b.name} style={{ height: 40, objectFit: 'contain', width: '100%' }} />
                    <div style={{ fontSize: 10, marginTop: 2, lineHeight: 1.2 }}>
                      {owner ? `${locked ? '🔒' : '🏆'} ${starName(owner)}` : 'Sin campeón'}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {online.role !== 'host' && belt && (
          <div style={{ marginTop: 16 }}>
            <div className="big-label">Título en juego</div>
            <div className="row" style={{ gap: 10, alignItems: 'center', marginTop: 4 }}>
              <img src={belt.image} alt={belt.name} style={{ height: 44, objectFit: 'contain' }} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{belt.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {beltOwner ? `Campeón: ${starName(beltOwner)}` : 'Sin campeón todavía'}
                </div>
              </div>
            </div>
          </div>
        )}

        {belt && beltOwner && championSeat && (
          <div style={{ marginTop: 14, padding: 10, borderRadius: 6, border: '1px solid var(--gold, #ffd700)', background: 'rgba(255,215,0,0.06)' }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>
              🏆 {starName(beltOwner)} es campeón/a de {belt.name}
            </div>
            {iAmChampion && online.beltDefending === null ? (
              <>
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  ¿Defendés el cinturón en esta partida?
                </div>
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <button className="primary" onClick={() => store.answerBeltDefense(true)}>Sí, lo defiendo</button>
                  <button className="ghost" onClick={() => store.answerBeltDefense(false)}>No lo defiendo</button>
                </div>
              </>
            ) : (
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {online.beltDefending === null
                  ? `Esperando la respuesta de ${championSeat.name || 'el campeón'}…`
                  : online.beltDefending
                    ? 'El campeón defiende el cinturón: si gana, retiene el título.'
                    : 'El campeón no lo defiende: el cinturón queda en juego como exhibición.'}
              </div>
            )}
          </div>
        )}

        {online.role === 'host' && (
          <div className="row" style={{ marginTop: 16, gap: 10, justifyContent: 'flex-end' }}>
            <button
              className="primary"
              style={{ fontSize: 16, padding: '10px 22px' }}
              disabled={!canStart}
              onClick={() => {
                if (online.pleId) {
                  const pre =
                    online.pleMatchId && readyMatches.some((m) => m.id === online.pleMatchId)
                      ? online.pleMatchId
                      : null
                  setPickId(pre)
                  setPlePick(true)
                } else {
                  setAskPrematch(true)
                }
              }}
            >
              Comenzar partida
            </button>
            {!canStart && (
              <span className="muted">
                {connectedPlayers.length < 2
                  ? `Se necesitan al menos 2 jugadores conectados. Compartí el código ${online.code} para que ingresen.`
                  : defensePending
                    ? `El campeón tiene que responder si defiende el cinturón ${belt?.name ?? ''}.`
                    : !ownersLoaded
                      ? 'Cargando cinturones…'
                      : 'Todos los conectados deben elegir Superestrella y mazo.'}
              </span>
            )}
          </div>
        )}

        {askPrematch && online.role === 'host' && (
          <PrematchPrompt
            onCancel={() => setAskPrematch(false)}
            onChoose={(skipPrematch) => {
              setAskPrematch(false)
              store.startOnlineGame(skipPrematch)
            }}
          />
        )}

        {plePick && online.role === 'host' && (
          <div className="card" style={{ marginTop: 14 }}>
            <h3>¿Qué lucha del PLE se juega?</h3>
            <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
              {pleEvent?.name ?? 'El evento'}: elegí la lucha de la llave. Solo aparecen las que están
              listas (los dos luchadores definidos y sin jugar).
            </div>
            {pleResults === null ? (
              <div className="muted">Cargando la llave…</div>
            ) : readyMatches.length === 0 ? (
              <div className="muted">
                No hay luchas listas en la llave: todas están sin definir o ya jugadas.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {readyMatches.map((m) => {
                  const selected = pickId === m.id
                  return (
                    <div
                      key={m.id}
                      onClick={() => setPickId(m.id)}
                      style={{
                        cursor: 'pointer',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: selected ? '2px solid var(--gold, #d8a92f)' : '1px solid var(--line, #333)',
                        background: selected ? 'rgba(216,169,47,0.08)' : 'transparent',
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{m.label}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {m.a ? starName(m.a) : '—'} vs {m.b ? starName(m.b) : '—'}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="row" style={{ gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
              <button className="ghost" onClick={() => setPlePick(false)}>Cancelar</button>
              <button
                className="ghost"
                onClick={() => {
                  store.setPLEMatch(null)
                  setPlePick(false)
                  setAskPrematch(true)
                }}
              >
                Jugar sin registrar
              </button>
              <button
                className="primary"
                disabled={!pickId}
                onClick={() => {
                  if (!pickId) return
                  store.setPLEMatch(pickId)
                  setPlePick(false)
                  setAskPrematch(true)
                }}
              >
                Registrar esta lucha
              </button>
            </div>
          </div>
        )}
      </div>

      {lastError && (
        <Toast message={lastError} onClose={clearError} />
      )}
    </div>
  )
}