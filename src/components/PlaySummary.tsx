import type { GameState, ManualZone, PlayKind } from '../engine/types'
import { getCardSafe } from '../store/useAppStore'

/** How each kind of play is worded in one summary line. */
function playVerb(kind: PlayKind | 'move' | undefined): string {
  switch (kind) {
    case 'reversal':
      return 'revirtió'
    case 'action':
      return 'jugó acción'
    case 'prematch':
      return 'jugó pre-match'
    case 'midmatch':
      return 'jugó mid match'
    case 'maneuver':
      return 'jugó maniobra'
    default:
      return 'jugó'
  }
}

/**
 * Zone names as they read inside a sentence of the summary. Deliberately
 * lowercase and short: the box is only 228px wide.
 */
const ZONE_LABEL: Record<ManualZone, string> = {
  hand: 'mano',
  arsenal: 'arsenal',
  ring: 'ring',
  ringside: 'ringside',
  midmatch: 'mid match',
  backlashMid: 'backlash mid',
  out: 'fuera del juego',
}

/**
 * Play-by-play summary: a tall, narrow box docked to the right edge of the
 * screen that recites every play in one line —
 * "Jugador 1 jugó Golpe Estrella, F:5, D:10" — newest first.
 *
 * Zone movements get their own line ("Jugador 1 movió 2 cartas: mano →
 * arsenal") that NEVER names the cards, so the opponent only learns that a
 * move happened, not what moved.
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
        {entries.length === 0 && <div className="ps-empty">Todavía no hubo jugadas.</div>}
        {entries
          .slice()
          .reverse()
          .map((e) => {
            const player = game.players[e.playerIdx]
            const who = player?.name ?? `Jugador ${e.playerIdx + 1}`
            const turn = (
              <span className="ps-turn mono" title={`Turno ${e.turn}`}>
                T{e.turn}
              </span>
            )

            // A movement names no cards on purpose: only the action is shown.
            if (e.kind === 'move' && e.move) {
              const { count, from, to } = e.move
              return (
                <div key={e.id} className="ps-line ps-line-move">
                  {turn}
                  <span className="ps-text">
                    <b>{who}</b> movió {count} {count === 1 ? 'carta' : 'cartas'}: {ZONE_LABEL[from]} →{' '}
                    {ZONE_LABEL[to]}
                  </span>
                </div>
              )
            }

            // A pass names no cards either: only the stage that was passed.
            if (e.kind === 'pass') {
              return (
                <div key={e.id} className="ps-line ps-line-move">
                  {turn}
                  <span className="ps-text">
                    <b>{who}</b> pasó la etapa {e.stage ?? 'de Pre-match'}
                  </span>
                </div>
              )
            }

            const card = e.cardId ? getCardSafe(e.cardId) : null
            return (
              <div key={e.id} className="ps-line">
                {turn}
                <span className="ps-text">
                  <b>{who}</b> {playVerb(e.kind)} {card ? card.name : 'carta'}
                  {card ? `, F:${e.fortitude ?? card.fortitude}, D:${e.damage ?? card.damage}` : ''}
                  {e.forced && e.forced.length > 0 && (
                    <span className="ps-forced">Jugada igual, por un efecto. {e.forced.join(' ')}</span>
                  )}
                </span>
              </div>
            )
          })}
      </div>
    </aside>
  )
}
