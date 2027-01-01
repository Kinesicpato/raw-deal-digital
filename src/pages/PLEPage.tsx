import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore'
import { AppBanner } from '../components/Branding'
import { SUPERSTARS } from '../data/cards'
import { CURRENT_PLE } from '../data/ple/events'
import { derivePLE, roundLabel, type PLEMatchView, type PLEParticipantView } from '../data/ple/derive'
import { mergePLEResults, type PLERemoteResults } from '../data/ple/record'
import { getPLEResults } from '../online/ple'

function nameOf(id: string | null): string {
  if (!id) return '—'
  return SUPERSTARS.find((s) => s.id === id)?.name ?? id
}

/** Miniatura de la carta de la Superstar; si no hay arte, se oculta la imagen. */
function ParticipantThumb({ superstarId }: { superstarId: string }) {
  return (
    <img
      className="ple-thumb"
      src={`/cards/superstar-${superstarId}.png`}
      alt={nameOf(superstarId)}
      onError={(e) => {
        e.currentTarget.style.visibility = 'hidden'
      }}
    />
  )
}

function MatchRow({ m }: { m: PLEMatchView }) {
  const aName = m.a ? nameOf(m.a) : 'Por definir'
  const bName = m.b ? nameOf(m.b) : 'Por definir'
  return (
    <div className={`ple-match${m.played ? ' played' : ''}`}>
      <span className="ple-match-label">{m.label}</span>
      <span className={`ple-match-side${m.winner === m.a ? ' won' : ''}${m.a ? '' : ' missing'}`}>
        {aName}
      </span>
      <span className="ple-match-vs">vs</span>
      <span className={`ple-match-side${m.winner === m.b ? ' won' : ''}${m.b ? '' : ' missing'}`}>
        {bName}
      </span>
      {m.played && (
        <span className="ple-match-result" title="Ganador de la lucha">
          ✅ {nameOf(m.winner)}
        </span>
      )}
    </div>
  )
}

function ParticipantRow({ p }: { p: PLEParticipantView }) {
  let status: string
  if (p.status === 'champion') status = '🏆 Campeón'
  else if (p.status === 'eliminated') status = `❌ Eliminado por ${nameOf(p.eliminatedBy)}`
  else if (p.status === 'playing') status = '⚔️ En juego'
  else status = p.bye ? '🎟️ Pase libre' : '⏳ Esperando'

  return (
    <div className={`ple-participant ${p.status}`}>
      <ParticipantThumb superstarId={p.superstarId} />
      <div className="ple-participant-info">
        <span className="ple-participant-name">{nameOf(p.superstarId)}</span>
        <span className="ple-participant-status">{status}</span>
      </div>
    </div>
  )
}

export function PLEPage() {
  const setView = useAppStore((s) => s.setView)
  const setPLEDraft = useAppStore((s) => s.setPLEDraft)
  const event = CURRENT_PLE
  // Resultados que registraron las salas en línea (null = aún sin cargar).
  const [remote, setRemote] = useState<PLERemoteResults | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const loadRemote = useCallback(() => {
    setRefreshing(true)
    getPLEResults(event.id)
      .then((r) => setRemote(r))
      .finally(() => setRefreshing(false))
  }, [event.id])

  useEffect(() => {
    loadRemote()
  }, [loadRemote])

  const view = derivePLE({ ...event, results: mergePLEResults(event.results, remote ?? {}) })

  const rounds: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4]
  const eliminated = view.participants.filter((p) => p.status === 'eliminated').length

  return (
    <div className="page">
      <AppBanner title="RAW DEAL" subtitle="eventos PLE" />

      <div className="ple-head">
        <img className="ple-logo" src={event.logo} alt={event.name} />
        <div className="ple-head-text">
          <h1>{event.name}</h1>
          <div className="muted">{event.date}</div>
          <div className="ple-status">
            {view.champion ? (
              <span className="ple-champion-badge">🏆 Campeón: {nameOf(view.champion)}</span>
            ) : (
              <span>
                {roundLabel(view.currentRound)} · {view.playedCount}/{view.totalMatches} luchas jugadas
              </span>
            )}
          </div>
          <button
            style={{ marginTop: 8, alignSelf: 'flex-start' }}
            onClick={() => {
              setPLEDraft(event.id)
              setView('lobby')
            }}
            title="Abre el lobby con este evento ya seleccionado: la sala que crees registra sus resultados en esta llave"
          >
            🏠 Crear sala de este PLE
          </button>
        </div>
      </div>

      <div className="ple-layout">
        <div className="card ple-bracket">
          <h3>Llave</h3>
          <img
            className="ple-bracket-img"
            src={event.bracket}
            alt="Llave del torneo"
            onClick={() => window.open(event.bracket, '_blank', 'noopener')}
            title="Ver a tamaño completo"
          />
          <div className="muted ple-hint">Toca la llave para verla a tamaño completo</div>
        </div>

        <div className="ple-side">
          <div className="card">
            <h3>Estado del torneo</h3>
            {view.champion ? (
              <div className="ple-champion-line">🏆 Ganador del maletín: <b>{nameOf(view.champion)}</b></div>
            ) : (
              <div className="ple-champion-line">
                Ronda en curso: <b>{roundLabel(view.currentRound)}</b>
              </div>
            )}
            <div className="muted">
              {view.playedCount} de {view.totalMatches} luchas jugadas · {eliminated} de{' '}
              {view.participants.length} eliminados
            </div>
            <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                className="ghost"
                style={{ fontSize: 12, padding: '4px 10px' }}
                onClick={loadRemote}
                disabled={refreshing}
              >
                {refreshing ? 'Actualizando…' : '🔄 Actualizar resultados'}
              </button>
              <span className="muted" style={{ fontSize: 12 }}>
                {remote === null
                  ? 'Cargando resultados de las salas…'
                  : 'Resultados en vivo de las salas del evento'}
              </span>
            </div>
            <div className="ple-prize">
              {event.prize ? (
                <>
                  <b>Maletín:</b> {event.prize.text}
                  {event.prize.image && <img className="ple-prize-img" src={event.prize.image} alt="Maletín" />}
                </>
              ) : (
                <span className="muted">🎖️ Maletín del premio: se mostrará cuando se anuncie.</span>
              )}
            </div>
          </div>

          <div className="card">
            <h3>Luchas</h3>
            {rounds.map((r) => {
              const ms = view.matches.filter((m) => m.round === r)
              if (ms.length === 0) return null
              return (
                <div className="ple-round" key={r}>
                  <div className="ple-round-title">{roundLabel(r)}</div>
                  {ms.map((m) => (
                    <MatchRow key={m.id} m={m} />
                  ))}
                </div>
              )
            })}
          </div>

          <div className="card">
            <h3>Participantes</h3>
            <div className="ple-participants">
              {view.participants.map((p) => (
                <ParticipantRow key={`${p.side}-${p.slot}`} p={p} />
              ))}
            </div>
          </div>

          <button className="ghost" onClick={() => setView('menu')}>
            Volver
          </button>
        </div>
      </div>
    </div>
  )
}
