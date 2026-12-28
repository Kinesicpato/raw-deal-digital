import { checkPlay } from '../engine/legality'
import { RulesNotice } from '../components/RulesNotice'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { useAppStore, getCardSafe } from '../store/useAppStore'
import type { GameState, PlayerState } from '../engine/types'
import { getCard } from '../data/cards'
import { deckProfileFromPlayer } from '../engine/deckProfile'
import { CardFace, CardDetailModal, cardTypeLabel } from '../components/CardView'
import { DeckProfileChips } from '../components/DeckProfile'
import { CardZoomPreview } from '../components/CardZoom'
import { DecisionModal } from '../components/DecisionModal'
import { PlayerToolsModal } from '../components/PlayerTools'
import type { ManualZone } from '../engine/game'
import { PREMATCH_STAGES, canPlayPrematchCard } from '../engine/game'
import { computeFortitude } from '../engine/rules'
import { CardTypeTabs, classifyCard, type CardClassFilter } from '../components/CardTypeTabs'
import { AppBanner } from '../components/Branding'
import { Toast } from '../components/Toast'
import { buildClientView } from '../online/types'
import { MusicPlayer } from '../components/MusicPlayer'
import { PlaySummary } from '../components/PlaySummary'
import { JoinRequestsPanel } from '../components/JoinRequestsPanel'
import { ArsenalPositionPicker } from '../components/ArsenalPositionPicker'
import type { ArsenalPosition } from '../engine/game'
import { getDrag, setDrag } from '../components/DragState'
import { BELTS } from '../data/cards'

function useDropZone(playerIdx: number, zone: ManualZone) {
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    ;(e.currentTarget as HTMLElement).classList.add('zone-drop-target')
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    ;(e.currentTarget as HTMLElement).classList.remove('zone-drop-target')
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).classList.remove('zone-drop-target')
    const info = getDrag()
    if (!info) return
    if (info.playerIdx !== playerIdx) return
    if (info.from === zone) return
    setDrag(null)
    if (zone === 'arsenal') {
      useAppStore.getState().setPendingArsenalMove({ playerIdx, from: info.from, cardIds: [info.cardId] })
    } else {
      useAppStore.getState().manualMove(playerIdx, info.from, zone, [info.cardId])
    }
  }, [playerIdx, zone])

  return { onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop }
}

export function GamePage() {
  const game = useAppStore((s) => s.game)
  const lastError = useAppStore((s) => s.lastError)
  const clearError = useAppStore((s) => s.clearError)
  const online = useAppStore((s) => s.online)
  const pendingArsenalMove = useAppStore((s) => s.pendingArsenalMove)
  const [detail, setDetail] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const [tools, setTools] = useState<{ player: number; zone?: ManualZone } | null>(null)
  const [playConfirm, setPlayConfirm] = useState<{ id: string; zone?: 'hand' | 'midmatch' | 'prematch' } | null>(null)
  // The play-by-play box lives in its own right-hand column: open where
  // there's room for it, minimized to an edge tab on narrow screens.
  const [summaryOpen, setSummaryOpen] = useState(
    () => typeof window === 'undefined' || window.matchMedia('(min-width: 901px)').matches,
  )

  // Clear the corner zoom as soon as a playable card resolves (the hovered
  // card either left the hand or is no longer the active play), so it doesn't
  // stay stuck on mobile where mouseleave never fires.
  const resolutionId = game?.resolution?.cardId ?? null
  useEffect(() => {
    if (!resolutionId) setZoom(null)
  }, [resolutionId])

  // Each time the turn passes, bring the active player's panel into view so
  // the screen "expands" toward whoever is on turn (notably in local play on
  // mobile/with several seats).
  const activeIdx = game?.activeIndex ?? null
  useEffect(() => {
    if (activeIdx == null) return
    const raf = requestAnimationFrame(() => {
      document
        .querySelector(`[data-player="${activeIdx}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => cancelAnimationFrame(raf)
  }, [activeIdx])

  if (!game) {
    return (
      <div className="page">
        <p>No hay partida activa.</p>
        <button onClick={() => useAppStore.getState().setView('menu')}>Volver al menú</button>
      </div>
    )
  }

  const isOnline = online.role !== null && online.role !== undefined
  const myIdx = online.myIdx
  // A spectator never gets a player's seat view: host-side snapshots for them
  // are already full (viewerIdx -1), so re-deriving with a seat index could
  // both hide the table and, worse, hand them the controls of whatever player
  // happens to share their seat index.
  const amSpectator = online.isSpectator === true
  const viewerIdx = amSpectator ? -1 : myIdx
  // Online viewers only ever see the rules-allowed snapshot of the game
  // (opponents' hands/Arsenal/Backlash stay hidden unless a reveal decision
  // exposes them), applied to the host's own screen too.
  const displayGame = isOnline && viewerIdx != null ? buildClientView(game, viewerIdx) : game
  const displayActive = displayGame.players[displayGame.activeIndex]
  const isMyTurn = !amSpectator && (!isOnline || displayGame.activeIndex === myIdx)
  const showHandControls = isMyTurn && !!displayActive && !displayActive.isAI

  return (
    <div className="page">
      <AppBanner
        subtitle={isOnline && online.role === 'host' ? 'Partida en línea · anfitrión' : isOnline ? 'Partida en línea' : 'Partida en curso'}
        right={
          <>
            {displayGame.beltId && (() => {
              const belt = BELTS.find((b) => b.id === displayGame.beltId)
              return belt ? <img src={belt.image} alt={belt.name} style={{ height: 32, objectFit: 'contain', marginRight: 4 }} /> : null
            })()}
            {displayGame.beltId && displayGame.beltChampionId && (
              <span className="stat-chip">
                {displayGame.beltDefending ? '🛡 Defensa de título' : 'Título en juego'}
              </span>
            )}
            {displayGame.gameMode === 'winner-takes-all' && (
              <span className="stat-chip">Winner Takes All</span>
            )}
            <span className="stat-chip">Turno {displayGame.turnNumber}</span>
            <span className="stat-chip">
              {displayGame.phase === 'prematch'
                ? `Pre-match · Etapa ${Math.min(displayGame.prematchStage + 1, PREMATCH_STAGES.length)}/${PREMATCH_STAGES.length} · ${PREMATCH_STAGES[displayGame.prematchStage] ?? 'Event'}`
                : (phaseLabel[displayGame.phase] ?? displayGame.phase)}
            </span>
            {displayGame.phase !== 'gameover' && displayActive && (
              <span className="stat-chip">Juega {displayActive.name}</span>
            )}
            {isOnline && <span className="stat-chip mono">Código: {online.code}</span>}
            <button className="ghost" onClick={() => useAppStore.getState().setView('menu')}>
              Volver al menú
            </button>
          </>
        }
      />

      <div className={`game-layout${summaryOpen ? ' has-summary' : ''}`} style={{ marginTop: 12 }}>
        <div className="game-main">
          <div className="opponents">
            {displayGame.players.map((p, i) => (
              <PlayerPanel
                key={p.id}
                p={p}
                idx={i}
                game={displayGame}
                onCardClick={setDetail}
                onCardHover={setZoom}
                onTools={(zone) => setTools({ player: i, zone })}
                toolsOpen={tools?.player === i}
                toolsEnabled={!isOnline || (!amSpectator && i === myIdx)}
                canControl={!isOnline || (!amSpectator && i === myIdx)}
                compact={isOnline ? false : i !== displayGame.activeIndex}
              />
            ))}
          </div>

          <RingZone game={displayGame} onCardClick={setDetail} onCardHover={setZoom} />

          {displayGame.phase === 'prematch' && (
            <PrematchZone
              game={displayGame}
              canAct={showHandControls}
              onCardClick={(id) => {
                setZoom(null)
                setPlayConfirm({ id, zone: 'prematch' })
              }}
              onCardHover={setZoom}
            />
          )}

          {displayGame.resolution?.overturning && displayGame.pendingDecision?.type === 'overturnCards' && (
            <OverturnBanner game={displayGame} />
          )}

          {displayGame.phase === 'gameover' && <GameOver game={displayGame} />}

          {displayActive && !displayActive.isAI && displayGame.phase === 'main' && showHandControls && (
            <HandZone
              player={displayActive}
              playerIdx={displayGame.activeIndex}
              onCardClick={(id, zone) => {
                setZoom(null)
                setPlayConfirm({ id, zone })
              }}
              onCardHover={setZoom}
            />
          )}
          {displayGame.phase === 'main' && !showHandControls && isOnline && !amSpectator && myIdx != null && displayGame.players[myIdx] && (
            <HandZone
              player={displayGame.players[myIdx]}
              playerIdx={myIdx}
              onCardClick={() => {}}
              onCardHover={setZoom}
            />
          )}
          {displayGame.phase === 'main' && !showHandControls && !isOnline && (
            <div className="card" style={{ textAlign: 'center' }}>
              <span className="muted">
                {isOnline ? `Esperando que juegue ${displayActive?.name ?? 'otro jugador'}…` : 'Turno de la IA…'}
              </span>
            </div>
          )}

          {showHandControls && displayGame.phase === 'main' && (
            <button className="primary btn-turn" onClick={() => useAppStore.getState().endTurnAction()}>
              Terminar turno
            </button>
          )}
        </div>

        <div className="game-side">
          <PlaySummary game={displayGame} open={summaryOpen} onOpenChange={setSummaryOpen} />
        </div>
      </div>

      {tools !== null && (
        <PlayerToolsModal
          game={displayGame}
          playerIdx={tools.player}
          initialZone={tools.zone}
          onClose={() => setTools(null)}
        />
      )}
      {pendingArsenalMove && (
        <ArsenalPositionPicker
          cardCount={pendingArsenalMove.cardIds.length}
          onPick={(position: ArsenalPosition) => {
            const { playerIdx, from, cardIds } = pendingArsenalMove
            useAppStore.getState().manualMove(playerIdx, from, 'arsenal', cardIds, position)
            useAppStore.getState().setPendingArsenalMove(null)
          }}
          onCancel={() => useAppStore.getState().setPendingArsenalMove(null)}
        />
      )}
      {displayGame.pendingDecision && (
        <div className="modal-chips-bar">
          {displayGame.players.map((pl, i) => {
            const rating = computeFortitude([...pl.midmatchPlayed, ...pl.ring], getCardSafe)
            const isMe = isOnline ? !amSpectator && i === myIdx : i === displayGame.activeIndex
            return (
              <div key={pl.id} className={`modal-chip-group ${isMe ? 'me' : ''}`}>
                <span className="modal-chip">{pl.name.split(' ')[0]}</span>
                <span className="modal-chip mono">F{rating}</span>
                <span className="modal-chip mono">Mano {pl.hand.length}</span>
              </div>
            )
          })}
        </div>
      )}
      <DecisionModal />
      <PlayConfirmModal confirm={playConfirm} game={displayGame} onClose={() => setPlayConfirm(null)} />
      <CardDetailModal id={detail} onClose={() => setDetail(null)} />
      <CardZoomPreview id={detail ? null : zoom} />
      {lastError && <Toast message={lastError} onClose={clearError} />}
      {isOnline && online.role === 'host' && <JoinRequestsPanel floating />}
      <MusicPlayer />
    </div>
  )
}

const phaseLabel: Record<string, string> = {
  opening: 'Elegí tu mano inicial',
  prematch: 'Pre-match',
  start: 'Inicio de turno',
  draw: 'Draw Segment',
  main: 'Main Segment',
  reversalWindow: 'Ventana de Reversal',
  overturning: 'Volteando cartas…',
  gameover: 'Fin de la partida',
}

function PlayerPanel({
  p,
  idx,
  game,
  onCardClick,
  onCardHover,
  onTools,
  toolsOpen,
  toolsEnabled,
  canControl,
  compact,
}: {
  p: PlayerState
  idx: number
  game: GameState
  onCardClick: (id: string) => void
  onCardHover: (id: string | null) => void
  onTools: (zone?: ManualZone) => void
  toolsOpen: boolean
  toolsEnabled: boolean
  canControl: boolean
  compact?: boolean
}) {
  const isActive = game.activeIndex === idx && game.phase !== 'gameover'
  const isTarget = game.resolution?.target === idx
  const isOverturning = game.resolution?.overturning === true
  const isHandRevealed = p.handRevealedTo !== null
  // The Arsenal reveal this player granted (only the owner and the target
  // receive it in their snapshot, so third viewers never see this chip).
  const reveal = game._shownCard
  const shownArsenal = reveal && reveal.from === idx && reveal.zone === 'arsenal' ? reveal : null
  const hit = isTarget && isOverturning
  // Fortitude Rating shown live: sum of the "D" (Damage) box of every card in
  // the player's Ring area plus Mid-match/Pre-match cards played.
  const rating = computeFortitude([...p.midmatchPlayed, ...p.ring], getCardSafe)
  // How many cards the "Robar" button takes from the Arsenal (default: 1).
  const [drawCount, setDrawCount] = useState('1')
  const drawQty = Math.min(99, Math.max(1, Math.floor(Number(drawCount) || 1)))
  // How many cards the "Overturn" button flips into the Ringside (default: 1).
  const [overturnCount, setOverturnCount] = useState('1')
  const overturnQty = Math.min(99, Math.max(1, Math.floor(Number(overturnCount) || 1)))
  const canDraw = p.arsenal.length > 0
  // All useDropZone hooks MUST be called unconditionally to satisfy React's
  // Rules of Hooks — they cannot live inside conditional branches.
  const arsenalDrop = useDropZone(idx, 'arsenal')
  const midmatchDrop = useDropZone(idx, 'midmatch')
  const ringDrop = useDropZone(idx, 'ring')
  const ringsideDrop = useDropZone(idx, 'ringside')
  const backlashMidDrop = useDropZone(idx, 'backlashMid')
  // Perfil de construcción del mazo (Arsenal + Backlash). Si el estado no lo
  // trae (partida guardada con un código anterior, o de un host
  // desactualizado), se recalcula con todas las zonas actuales del jugador.
  const deckProfile = useMemo(() => p.deckProfile ?? deckProfileFromPlayer(p, getCard), [p])
  return (
    <div className={`panel ${isActive ? 'active' : ''} ${hit ? 'panel-hit' : ''} ${p.eliminated ? 'eliminated' : ''} ${compact ? 'compact' : ''}`} data-player={idx}>
      <div className="panel-head">
        {p.superstarId && (
          <span
            style={{ cursor: 'pointer', lineHeight: 0 }}
            onMouseEnter={() => onCardHover(`superstar-${p.superstarId}`)}
            onMouseLeave={() => onCardHover(null)}
            onClick={() => onCardClick(`superstar-${p.superstarId}`)}
          >
            <CardFace id={`superstar-${p.superstarId}`} size="xs" />
          </span>
        )}
        <span>{p.name}</span>
        {p.isAI && <span className="stat-chip">IA</span>}
        {isTarget && <span className="stat-chip" style={{ background: 'var(--red-bright)' }}>Objetivo</span>}
      </div>
      {/* Perfil de construcción del mazo: lo ven todos los jugadores. */}
      <DeckProfileChips profile={deckProfile} superstarId={p.superstarId} />
      <div className="row player-counts" style={{ gap: 8, margin: '8px 0' }}>
        {hit && <span className="stat-chip damage-chip mono" style={{ background: 'var(--red-bright)', color: '#fff' }}>−{game.resolution?.damageDealt}</span>}
        <span className="stat-chip badge-fort mono" title="Fortitude Rating = suma de la casilla D (Daño) de tus cartas en Ring Area y Mid-match/Pre-match jugadas">
          Fortitude <b>{rating}</b>
        </span>
        <button
          className="zone-chip zone-hand"
          title={isHandRevealed ? `Mano visible para ${game.players[p.handRevealedTo!]?.name ?? 'un oponente'}` : 'Mano oculta · clic para ver/mover cartas'}
          onClick={() => onTools('hand')}
        >
          {isHandRevealed ? '👁 ' : ''}Mano <b>{p.hand.length}</b>
        </button>
        <div
          className="zone-chip zone-arsenal"
          title={
            shownArsenal
              ? `Arsenal visible para ${game.players[shownArsenal.to]?.name ?? 'un oponente'} — clic para verlo`
              : 'Arrastrá cartas acá · clic para ver/mover'
          }
          onClick={() => onTools('arsenal')}
          data-zone="arsenal"
          data-player={idx}
          {...arsenalDrop}
          style={{ cursor: 'pointer' }}
        >
          {shownArsenal ? '👁 ' : ''}Arsenal <b>{p.arsenal.length}</b>
        </div>
        <button className="zone-chip zone-ringside" title="Clic para ver/mover cartas del Ringside" onClick={() => onTools('ringside')}>
          Ringside <b>{p.ringside.length}</b>
        </button>
        {toolsEnabled && (
          <div className="draw-controls">
            <input
              className="draw-count"
              type="number"
              min={1}
              max={99}
              step={1}
              value={drawCount}
              title="Cuántas cartas robar del Arsenal"
              aria-label="Cartas a robar"
              onChange={(e) => setDrawCount(e.target.value)}
              onBlur={() => setDrawCount(String(drawQty))}
            />
            <button
              className="draw-btn"
              disabled={!canDraw}
              title={canDraw ? `Robar ${drawQty} carta(s) del Arsenal a tu mano` : 'Arsenal vacío — no se puede robar'}
              onClick={() => {
                const err = useAppStore.getState().manualDrawFromArsenal(idx, drawQty)
                if (err) useAppStore.getState().setLastError(err)
              }}
            >
              🃏 Robar
            </button>
            <input
              className="draw-count"
              type="number"
              min={1}
              max={99}
              step={1}
              value={overturnCount}
              title="Cuántas cartas voltear (Overturn) del Arsenal al Ringside"
              aria-label="Cartas a voltear"
              onChange={(e) => setOverturnCount(e.target.value)}
              onBlur={() => setOverturnCount(String(overturnQty))}
              style={{ marginLeft: 4 }}
            />
            <button
              className="draw-btn"
              disabled={!canDraw}
              title={canDraw ? `Voltear ${overturnQty} carta(s) del Arsenal al Ringside, boca arriba` : 'Arsenal vacío — no hay cartas para voltear'}
              onClick={() => {
                const err = useAppStore.getState().manualOverturn(idx, overturnQty)
                if (err) useAppStore.getState().setLastError(err)
              }}
            >
              🔄 Overturn
            </button>
            <button
              className={`tools-btn ${toolsOpen ? 'open' : ''}`}
              title="Herramientas manuales"
              onClick={() => onTools()}
            >
              ⚙ Herramientas
            </button>
          </div>
        )}
      </div>
      {compact ? (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '6px 0 2px' }}>
          {!p.eliminated && (
            <>
              <span className="stat-chip mono" title="Mid-match / Pre-match jugadas">Mid {p.midmatchPlayed.length}</span>
              <span className="stat-chip mono" title="Ring Area">Ring {p.ring.length}</span>
              <span className="stat-chip mono" title="Backlash">Back {p.backlashPre.length + p.backlashMid.length}</span>
            </>
          )}
          {p.eliminated && <span className="muted" style={{ fontSize: 11 }}>Eliminado ({p.eliminatedReason})</span>}
        </div>
      ) : p.eliminated ? (
        <div className="muted" style={{ fontSize: 12 }}>Eliminado ({p.eliminatedReason})</div>
      ) : (
        <div className="player-zones">
          <div
            className={`zone ${isActive ? 'zone-active' : ''}`}
            title="Cartas de Mid-match / Pre-match jugadas durante el encuentro"
            data-zone="midmatch"
            data-player={idx}
            {...midmatchDrop}
          >
            <div className="zone-title">
              <span>Mid-match</span>
              <span className="mono">{p.midmatchPlayed.length}</span>
            </div>
            <div className="zone-body">
              <div className="zone-cardrow">
                {p.midmatchPlayed.map((id) => {
                  const card = getCardSafe(id)
                  const hasEffect = card.effect ? card.effect.length > 0 : false
                  return (
                    <div key={id} className="ring-card-cell" onClick={(e) => e.stopPropagation()}>
                      <CardFace
                        id={id}
                        size="sm"
                        onClick={() => onCardClick(id)}
                        onMouseEnter={() => onCardHover(id)}
                        onMouseLeave={() => onCardHover(null)}
                        draggable={canControl}
                        dragFrom="midmatch"
                        dragPlayerIdx={idx}
                      />
                      {canControl && isActive && hasEffect && (
                        <button
                          className="ghost ring-activate-btn"
                          title="Activar efecto (se queda en Mid-match)"
                          onClick={(e) => {
                            e.stopPropagation()
                            useAppStore.getState().activateRingAction(id)
                          }}
                        >
                          ⚡ efecto
                        </button>
                      )}
                    </div>
                  )
                })}
                {p.midmatchPlayed.length === 0 && (
                  <span className="muted" style={{ fontSize: 12 }}>Vacío — las cartas Mid-match/Pre-match jugadas quedan acá.</span>
                )}
              </div>
              <span className="muted" style={{ fontSize: 11 }}>Arsenal {p.arsenal.length} — usá ⚙ para verlo.</span>
            </div>
          </div>

          <div
            className={`zone clickable ${isActive ? 'zone-active' : ''}`}
            onClick={toolsEnabled ? () => onTools('ring') : undefined}
            title="Clic para ver/mover cartas del Ring Area"
            data-zone="ring"
            data-player={idx}
            {...ringDrop}
          >
            <div className="zone-title">
              <span>Ring Area</span>
              <span className="mono">{p.ring.length}</span>
            </div>
            <div className="zone-body">
              <div className="zone-cardrow">
                {p.ring.map((id) => {
                  const card = getCardSafe(id)
                  const hasEffect = card.effect ? card.effect.length > 0 : false
                  return (
                    <div key={id} className="ring-card-cell" onClick={(e) => e.stopPropagation()}>
                      <CardFace
                        id={id}
                        size="sm"
                        onClick={() => onCardClick(id)}
                        onMouseEnter={() => onCardHover(id)}
                        onMouseLeave={() => onCardHover(null)}
                        draggable={canControl}
                        dragFrom="ring"
                        dragPlayerIdx={idx}
                      />
                      {canControl && isActive && hasEffect && (
                        <button
                          className="ghost ring-activate-btn"
                          title="Activar efecto (ACE)"
                          onClick={(e) => {
                            e.stopPropagation()
                            useAppStore.getState().activateRingAction(id)
                          }}
                        >
                          ⚡ efecto
                        </button>
                      )}
                    </div>
                  )
                })}
                {p.ring.length === 0 && <span className="muted" style={{ fontSize: 12 }}>Ring vacío — jugá una carta exitosa en tu turno.</span>}
              </div>
            </div>
          </div>

          <div
            className={`zone clickable ${isTarget ? 'zone-target' : ''}`}
            onClick={toolsEnabled ? () => onTools('ringside') : undefined}
            title="Clic para ver/mover cartas del Ringside"
            data-zone="ringside"
            data-player={idx}
            {...ringsideDrop}
          >
            <div className="zone-title">
              <span>Ringside · descarte/daño</span>
              <span className="mono">{p.ringside.length}</span>
            </div>
            <div className="zone-body">
              <div className="zone-cardrow">
                {p.ringside.map((id) => (
                  <div key={id} className="ring-card-cell" onClick={(e) => e.stopPropagation()}>
                    <CardFace
                      id={id}
                      size="sm"
                      onClick={() => onCardClick(id)}
                      onMouseEnter={() => onCardHover(id)}
                      onMouseLeave={() => onCardHover(null)}
                      draggable={canControl}
                      dragFrom="ringside"
                      dragPlayerIdx={idx}
                    />
                  </div>
                ))}
                {p.ringside.length === 0 && (
                  <span className="muted" style={{ fontSize: 12 }}>Vacío — acá van el daño y las cartas volteadas.</span>
                )}
              </div>
              <Pile label="Ringside" count={p.ringside.length} />
            </div>
          </div>

          <div
            className={`zone ${isActive ? 'zone-active' : ''}`}
            data-zone="backlashMid"
            data-player={idx}
            {...backlashMidDrop}
          >
            <div className="zone-title">
              <span>Backlash</span>
              <span className="mono">
                {p.backlashPre.length + p.backlashMid.length}
              </span>
            </div>
            <div className="zone-body">
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {p.backlashPre.length > 0 && (
                  <Pile label="Pre-match" count={p.backlashPre.length} faceDown />
                )}
                {p.backlashMid.length > 0 && (
                  <Pile label="Mid-match" count={p.backlashMid.length} faceDown />
                )}
                {p.backlashPre.length + p.backlashMid.length === 0 && (
                  <span className="muted" style={{ fontSize: 12 }}>Sin cartas Backlash.</span>
                )}
              </div>
              <span className="muted" style={{ fontSize: 11 }}>Aparte de la mano; se juegan en sus fases.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Mini graphic representing a face-down/face-up pile. */
function Pile({
  label,
  count,
  faceDown,
  hit,
  onClick,
}: {
  label: string
  count: number
  faceDown?: boolean
  hit?: boolean
  onClick?: (id: string) => void
}) {
  return (
    <div
      className={`pile-stack ${hit ? 'hit' : ''}`}
      onClick={onClick ? () => onClick('') : undefined}
      title={onClick ? undefined : `${count} cartas`}
    >
      <div className="pile-squares">
        <div className={`sq ${faceDown ? 'b' : 'f'}`} />
        <div className={`sq ${faceDown ? 'b' : 'f'}`} />
        <div className={`sq ${faceDown ? 'b' : 'f'}`} />
      </div>
      <div>
        <div className="big-label" style={{ margin: 0 }}>{label}</div>
        <div className={`sq-count ${hit ? 'pop' : ''}`}>{count}</div>
      </div>
    </div>
  )
}

function RingZone({ game, onCardClick, onCardHover }: { game: GameState; onCardClick: (id: string) => void; onCardHover: (id: string | null) => void }) {
  const res = game.resolution
  if (!res) return null
  const attacker = game.players[res.attacker]
  const defender = game.players[res.target]

  return (
    <div className="ring-zone">
      <div className="ring-cards">
        <div style={{ textAlign: 'center' }}>
          <div className="big-label" style={{ color: '#d8a92f' }}>{attacker?.name} juega</div>
          <div
            key={`played-${res.cardId}`}
            className="ring-card-played md"
            style={{ display: 'flex', justifyContent: 'center' }}
            onClick={() => onCardClick(res.cardId)}
            onMouseEnter={() => onCardHover(res.cardId)}
            onMouseLeave={() => onCardHover(null)}
          >
            <CardFace id={res.cardId} size="md" />
          </div>
        </div>
        <div style={{ alignSelf: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="stat-chip" style={{ background: 'rgba(0,0,0,0.45)', color: '#fff' }}>
            vs {defender?.name}
          </div>
          {res.overturning && (
            <div className="stat-chip" style={{ background: 'var(--red-bright)', marginTop: 0 }}>
              Daño tomado: {res.damageDealt} (imprime {res.damageToDeal})
            </div>
          )}
          {res.partialReversal && (
            <div className="stat-chip" style={{ background: 'var(--yellow)', color: '#221a05' }}>
              Multi: necesita {res.reversalHitsNeeded - res.reversalHits} más
            </div>
          )}
          {game.phase === 'reversalWindow' && (
            <div className="stat-chip" style={{ background: 'var(--gold)', color: '#221a05' }}>
              Ventana de reversión abierta
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Pre-match phase: one player at a time decides, stage by stage (Venue →
 * Feud → Stipulation → Manager → Event), whether to put a Pre-match card
 * from their Backlash into the Ring or to pass. The order walks every alive
 * player once per stage, so it works the same for two players or more.
 */
function PrematchZone({
  game,
  canAct,
  onCardClick,
  onCardHover,
}: {
  game: GameState
  canAct: boolean
  onCardClick: (id: string) => void
  onCardHover: (id: string | null) => void
}) {
  const actor = game.players[game.activeIndex]
  const trait = PREMATCH_STAGES[game.prematchStage] ?? 'Event'
  const pile = actor?.backlashPre ?? []

  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <div className="row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="stat-chip" style={{ background: 'var(--gold)', color: '#221a05' }}>
          Pre-match · Etapa {game.prematchStage + 1}/{PREMATCH_STAGES.length}
        </span>
        <span className="stat-chip">{trait}</span>
        {actor && <span className="stat-chip">Le toca a {actor.name}</span>}
        <div className="spacer" />
        {canAct && (
          <button className="primary" onClick={() => useAppStore.getState().passPrematchAction()}>
            Pasar
          </button>
        )}
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0' }}>
        {canAct
          ? `Jugá una carta ${trait} de tu pila Pre-match (máx. 5 Pre-match en tu Ring) o pasá: después le toca al siguiente jugador.`
          : `Esperando que ${actor?.name ?? 'el otro jugador'} juegue o pase…`}
      </div>
      {canAct &&
        (pile.length > 0 ? (
          <div className="hand">
            {pile.map((id, i) => {
              // Illegal cards stay visible but say why they can't be played.
              const reason = canPlayPrematchCard(game, game.activeIndex, id)
              return (
                <CardFace
                  key={`${id}-${i}`}
                  id={id}
                  size="sm"
                  playable={!reason}
                  onClick={() => (reason ? useAppStore.getState().setLastError(reason) : onCardClick(id))}
                  onMouseEnter={() => onCardHover(id)}
                  onMouseLeave={() => onCardHover(null)}
                />
              )
            })}
          </div>
        ) : (
          <span className="muted">No te quedan cartas Pre-match: pasá la etapa.</span>
        ))}
    </div>
  )
}

function HandZone({
  player,
  playerIdx,
  onCardClick,
  onCardHover,
}: {
  player: PlayerState
  playerIdx: number
  onCardClick: (id: string, zone?: 'hand' | 'midmatch' | 'prematch') => void
  onCardHover: (id: string | null) => void
}) {
  const game = useAppStore((s) => s.game)
  const [filter, setFilter] = useState<CardClassFilter>('all')
  if (!game) return null
  const shown = player.hand.filter((id) => {
    const c = getCardSafe(id)
    return filter === 'all' || classifyCard(c) === filter
  })
  return (
    <div
      className="hand-fan"
      data-zone="hand"
      data-player={playerIdx}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; (e.currentTarget as HTMLElement).classList.add('zone-drop-target') }}
      onDragLeave={(e) => { (e.currentTarget as HTMLElement).classList.remove('zone-drop-target') }}
      onDrop={(e) => {
        e.preventDefault()
        ;(e.currentTarget as HTMLElement).classList.remove('zone-drop-target')
        const info = getDrag()
        if (!info || info.playerIdx !== playerIdx || info.from === 'hand') return
        setDrag(null)
        useAppStore.getState().manualMove(playerIdx, info.from, 'hand', [info.cardId])
      }}
    >
      <div className="fan-title">
        <h3 style={{ margin: 0 }}>Tu mano ({player.hand.length})</h3>
        <span className="muted">Toca una carta para jugarla · el resto va manual</span>
        <div className="spacer" />
        <CardTypeTabs value={filter} onChange={setFilter} />
      </div>
      <div className="hand">
        {shown.map((id, i) => (
          <CardFace
            key={`${id}-${i}`}
            id={id}
            size="sm"
            playable
            onClick={() => onCardClick(id, 'hand')}
            onMouseEnter={() => onCardHover(id)}
            onMouseLeave={() => onCardHover(null)}
            draggable
            dragFrom="hand"
            dragPlayerIdx={playerIdx}
          />
        ))}
        {shown.length === 0 && <span className="muted">No hay cartas en este filtro.</span>}
      </div>
      {player.backlashMid.length > 0 && (
        <>
          <div className="big-label">Mid-match (Backlash)</div>
          <div className="hand">
            {player.backlashMid.map((id, i) => (
              <CardFace
                key={`${id}-${i}`}
                id={id}
                size="sm"
                playable
                onMouseEnter={() => onCardHover(id)}
                onMouseLeave={() => onCardHover(null)}
                onClick={() => onCardClick(id, 'midmatch')}
                draggable
                dragFrom="backlashMid"
                dragPlayerIdx={playerIdx}
              />
            ))}
          </div>
        </>
      )}
      {player.backlashPre.length > 0 && (
        <>
          <div className="big-label">Pre-match (Backlash)</div>
          <div className="hand">
            {player.backlashPre.map((id, i) => (
              <CardFace
                key={`${id}-${i}`}
                id={id}
                size="sm"
                playable
                onMouseEnter={() => onCardHover(id)}
                onMouseLeave={() => onCardHover(null)}
                onClick={() => onCardClick(id, 'prematch')}
                draggable
                dragFrom="backlashMid"
                dragPlayerIdx={playerIdx}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function PlayConfirmModal({
  confirm,
  game,
  onClose,
}: {
  game: GameState
  confirm: { id: string; zone?: 'hand' | 'midmatch' | 'prematch' } | null
  onClose: () => void
}) {
  if (!confirm) return null
  const c = getCardSafe(confirm.id)
  const zoneLabel = confirm.zone === 'hand' ? 'de tu mano' : confirm.zone === 'prematch' ? 'Pre-match (Backlash)' : 'Mid-match (Backlash)'
  const zoneKind: 'hand' | 'midmatch' | 'prematch' = confirm.zone ?? 'hand'
  const check = checkPlay(game, game.activeIndex, confirm.id)
  const blocked = check.blocks.length > 0
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
          <CardFace id={confirm.id} size="lg" />
          <div className="grid" style={{ flex: 1, gap: 6 }}>
            <h3 style={{ margin: 0 }}>{c.name}</h3>
            <div className="muted">
              {cardTypeLabel(c)} · {zoneLabel}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className="stat-chip">
Fortitude <b>{c.fortitude}F</b>
                </span>
                <span className="stat-chip">
                  Daño <b>{c.damage}D</b>
                </span>
            </div>
            {c.traits && c.traits.length > 0 && (
              <div className="row" style={{ gap: 6 }}>
                {c.traits.map((t) => (
                  <span key={t} className="stat-chip">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <p style={{ lineHeight: 1.5, margin: 0 }}>{c.text}</p>
          </div>
        </div>
        <RulesNotice check={check} title="No podés jugar esta carta" />
        <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end', gap: 8 }}>
          <button className={blocked ? 'primary' : 'ghost'} onClick={onClose}>
            Volver
          </button>
          <button
            className={blocked ? 'ghost' : 'primary'}
            onClick={() => {
              onClose()
              useAppStore.getState().playCardAction(confirm.id, zoneKind, blocked)
            }}
          >
            {blocked ? 'Un efecto me lo permite: jugar igual' : 'Jugar'}{' '}
            {!blocked && c.fortitude > 0 && (
              <span className="mono" style={{ opacity: 0.85 }}>
                ({c.fortitude}F)
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

function OverturnBanner({ game }: { game: GameState }) {
  const d = game.pendingDecision
  if (!d || d.type !== 'overturnCards') return null
  const p = game.players[d.playerIdx]
  const res = game.resolution
  if (!p || !res) return null
  const flipped = p.ringside.slice(-d.overturned)
  if (flipped.length === 0) return null
  return (
    <div className="card" style={{ border: '1px solid var(--gold)', marginBottom: 8 }}>
      <div className="row" style={{ alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span className="overturn-label">Volteando cartas</span>
        <span className="stat-chip mono">Daño {d.overturned}/{d.damageToDeal}</span>
        <span className="stat-chip mono">Arsenal {p.arsenal.length}</span>
      </div>
      <div className="hand" style={{ flexWrap: 'wrap', gap: 6 }}>
        {flipped.map((id, i) => (
          <div key={`${id}-${i}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <CardFace id={id} size="xs" />
            <span className="muted" style={{ fontSize: 10, marginTop: 2 }}>#{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function GameOver({ game }: { game: GameState }) {
  const winners = game.winner ?? []
  const winner = winners[0]
  const belt = game.beltId ? BELTS.find((b) => b.id === game.beltId) : null
  const winnerSuperstar = winner !== undefined ? game.players[winner]?.superstarId ?? null : null
  const retained =
    belt !== null &&
    winners.length === 1 &&
    game.beltDefending === true &&
    game.beltChampionId !== null &&
    winnerSuperstar === game.beltChampionId
  return (
    <div className="card" style={{ textAlign: 'center', borderColor: 'var(--gold)' }}>
      {belt && winners.length === 1 && (
        <div style={{ marginBottom: 16 }}>
          <img
            src={belt.image}
            alt={belt.name}
            style={{ maxWidth: 320, width: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0 20px rgba(255,215,0,0.6))' }}
          />
        </div>
      )}
      <h2>
        {winners.length === 1 && winner !== undefined
          ? `¡${game.players[winner]?.name} gana la partida!`
          : '¡Partida terminada!'}
      </h2>
      {belt && winners.length === 1 && (
        <p style={{ fontSize: 20, fontWeight: 700, color: 'var(--gold)', margin: '8px 0' }}>
          {retained ? '🏆 CAMPEÓN — DEFENSA EXITOSA 🏆' : '🏆 NUEVO CAMPEÓN 🏆'}
        </p>
      )}
      <p className="muted">
        {game.winType === 'pin' && 'Victoria por Pinfall'}
        {game.winType === 'countout' && 'Victoria por Count Out'}
        {game.winType === 'draw' && 'Empate'}
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 8 }}>
        <button className="primary" onClick={() => useAppStore.getState().newGameAgain()}>
          Volver al menú
        </button>
      </div>
    </div>
  )
}