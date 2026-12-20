import type { ReactNode } from 'react'

interface PrematchPromptProps {
  /** Called when the starter backs out without starting the match. */
  onCancel: () => void
  /**
   * `false` = start with the Pre-match phase (all phases), `true` = skip it
   * and open the match with the starting hand already dealt.
   */
  onChoose: (skipPrematch: boolean) => void
  children?: ReactNode
}

/**
 * The question asked to whoever starts the match (the room creator online,
 * whoever presses "Comenzar partida" locally): do you want to play the
 * Pre-match phase? "Sí" runs every phase as usual; "No" skips Pre-match and
 * the match opens with the starting hand already dealt.
 */
export function PrematchPrompt({ onCancel, onChoose, children }: PrematchPromptProps) {
  return (
    <div className="modal-backdrop">
      <div className="modal" style={{ maxWidth: 480 }}>
        <h3>¿Iniciar la fase Pre-match?</h3>
        <p className="muted">
          Es la fase previa al primer turno: cada jugador, en orden, puede jugar o
          pasar sus cartas de Pre-match en las etapas <b>Venue</b>, <b>Feud</b>,{' '}
          <b>Stipulation</b>, <b>Manager</b> y <b>Event</b>.
        </p>
        {children}
        <div
          className="row"
          style={{ marginTop: 16, gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}
        >
          <button className="ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button className="ghost" onClick={() => onChoose(true)}>
            No, saltar Pre-match
          </button>
          <button className="primary" onClick={() => onChoose(false)}>
            Sí, iniciar con Pre-match
          </button>
        </div>
      </div>
    </div>
  )
}
