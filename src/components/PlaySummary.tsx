import type { GameState, PlayKind } from '../engine/types'
import { getCardSafe } from '../store/useAppStore'

/** How each kind of play is worded in one summary line. */
function playVerb(kind: PlayKind | undefined): string {
  switch (kind) {
    case 'reversal':
      return 'revirtió'
    case 'action':
      return 'jugó acción'
    case 'prematch':
      return 'jugó pre-match'
    case 'maneuver':
      return 'jugó maniobra'
    default:
      return 'jugó'
  }
}

/**
 * Play-by-play summary: a tall, narrow box docked to the right edge of the
 * screen that recites every play in one line —
 * "Jugador 1 jugó Golpe Estrella, F:5, D:10" — newest first.
 *
 * It can be minimized to a slim tab on the edge, so it never covers (nor
 * reflows) the actual game screens.
 */
export function PlaySummary({
  game,
  open,
  onOpenChange,
}: {
  game: GameState
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const entries = game.playLog ?? []

  if (!open) {
    return (
      <button className="ps-tab" title="Abrir el resumen de jugadas" onClick={() => onOpenChange(true)}>
        <span className="ps-tab-icon" aria-hidden>
          ▸
        </span>
        <span className="ps-tab-label">Jugadas</span>
        <span className="ps-tab-count mono">{entries.length}</span>
      </button>
    )
  }

  return (
    <aside className="ps-box" aria-label="Resumen de jugadas">
      <div className="ps-head">
        <strong>Resumen de jugadas</strong>
        <span className="ps-count mono">{entries.length}</span>
        <button className="ps-btn" title="Minimizar" onClick={() => onOpenChange(false)}>
          —
        </button>
      </div>

      <div className="ps-list">
        {entries.length === 0 && <div className="ps-empty">Todavía no se jugó ninguna carta.</div>}
        {entries
          .slice()
          .reverse()
          .map((e) => {
            const card = getCardSafe(e.cardId)
            const player = game.players[e.playerIdx]
            return (
              <div key={e.id} className="ps-line">
                <span className="ps-turn mono" title={`Turno ${e.turn}`}>
                  T{e.turn}
                </span>
                <span className="ps-text">
                  <b>{player?.name ?? `Jugador ${e.playerIdx + 1}`}</b> {playVerb(e.kind)} {card.name}, F:
                  {e.fortitude}, D:{e.damage}
                </span>
              </div>
            )
          })}
      </div>
    </aside>
  )
}
