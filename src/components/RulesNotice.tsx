import type { PlayCheck } from '../engine/legality'

/** Aviso de reglas: en rojo lo que bloquea la jugada, en gris lo que hay que leer. */
export function RulesNotice({ check, title }: { check: PlayCheck; title: string }) {
  if (check.blocks.length === 0 && check.notes.length === 0) return null
  return (
    <div className={`rules-notice${check.blocks.length > 0 ? ' blocked' : ''}`} role={check.blocks.length > 0 ? 'alert' : 'status'}>
      {check.blocks.length > 0 && <strong>{title}</strong>}
      {check.blocks.map((b) => (
        <p key={b}>{b}</p>
      ))}
      {check.notes.map((n) => (
        <p key={n} className="muted">
          {n}
        </p>
      ))}
      {check.blocks.length > 0 && (
        <p className="muted">
          Si un efecto te lo permite, podés seguir igual: queda anotado en el resumen y tu rival lo ve.
        </p>
      )}
    </div>
  )
}
