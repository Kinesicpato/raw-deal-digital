import type { PLEEvent, PLEMatch, PLESource, PLESide } from './types'

/** Derivación del estado del torneo a partir de los resultados cargados. */

export interface PLEMatchView {
  id: string
  round: 1 | 2 | 3 | 4
  side: PLESide | null
  /** Etiqueta para mostrar, p. ej. "Ronda 1 · Izquierda 1". */
  label: string
  /** superstarId de cada luchador; null si aún no se define. */
  a: string | null
  b: string | null
  winner: string | null
  /** Los dos luchadores conocidos y sin jugar. */
  ready: boolean
  played: boolean
}

export type PLEParticipantStatus = 'champion' | 'eliminated' | 'playing' | 'waiting'

export interface PLEParticipantView {
  superstarId: string
  side: PLESide
  slot: number
  bye: boolean
  status: PLEParticipantStatus
  /** Quién lo eliminó (solo si fue eliminado). */
  eliminatedBy: string | null
}

export interface PLETournamentView {
  matches: PLEMatchView[]
  participants: PLEParticipantView[]
  /** superstarId del ganador de la final; null si aún no se jugó. */
  champion: string | null
  /** Ronda en curso (la más baja con luchas sin jugar); null si terminó. */
  currentRound: 1 | 2 | 3 | 4 | null
  playedCount: number
  totalMatches: number
}

const ROUND_NAMES: Record<number, string> = {
  1: 'Ronda 1',
  2: 'Ronda 2',
  3: 'Semifinal',
  4: 'Final',
}

const SIDE_NAMES: Record<PLESide, string> = {
  left: 'Izquierda',
  right: 'Derecha',
}

export function roundLabel(round: number | null): string {
  if (round === null) return 'Torneo terminado'
  return ROUND_NAMES[round] ?? `Ronda ${round}`
}

export function derivePLE(event: PLEEvent): PLETournamentView {
  const results = event.results

  const seedKey = (side: PLESide, slot: number) => `${side}:${slot}`
  const seeds = new Map<string, string>()
  for (const p of event.participants) seeds.set(seedKey(p.side, p.slot), p.superstarId)

  // Fase 1: validar resultados en orden de ronda. Un ganador solo avanza si la
  // lucha tenía los dos luchadores definidos y el ganador estaba en ella.
  const validated = new Map<string, string>()
  const byRound = [...event.matches].sort((m1, m2) => m1.round - m2.round)
  const resolveSource = (src: PLESource): string | null => {
    if (src.kind === 'seed') return seeds.get(seedKey(src.side, src.slot)) ?? null
    return validated.get(src.match) ?? null
  }
  for (const m of byRound) {
    const a = resolveSource(m.sources[0])
    const b = resolveSource(m.sources[1])
    const raw = results[m.id] ?? null
    if (raw !== null && (raw === a || raw === b)) validated.set(m.id, raw)
  }

  // Fase 2: vistas de luchas con etiquetas de display.
  const counters = new Map<string, number>()
  const labelFor = (m: PLEMatch): string => {
    if (m.round === 4 || m.side === null) return 'Final'
    const key = `${m.round}:${m.side}`
    const n = (counters.get(key) ?? 0) + 1
    counters.set(key, n)
    const side = SIDE_NAMES[m.side]
    return m.round === 3 ? `Semifinal · ${side}` : `${ROUND_NAMES[m.round]} · ${side} ${n}`
  }

  const matches: PLEMatchView[] = event.matches.map((m) => {
    const a = resolveSource(m.sources[0])
    const b = resolveSource(m.sources[1])
    const winnerId = validated.get(m.id) ?? null
    return {
      id: m.id,
      round: m.round,
      side: m.side,
      label: labelFor(m),
      a,
      b,
      winner: winnerId,
      ready: a !== null && b !== null && winnerId === null,
      played: winnerId !== null,
    }
  })

  const finalMatch = matches.find((m) => m.round === 4) ?? null

  const participants: PLEParticipantView[] = event.participants.map((p) => {
    const inMatch = matches.filter((m) => m.a === p.superstarId || m.b === p.superstarId)
    const lost = inMatch.find(
      (m) => m.played && m.winner !== null && m.winner !== p.superstarId,
    )
    const champion = finalMatch?.winner === p.superstarId

    let status: PLEParticipantStatus
    if (champion) status = 'champion'
    else if (lost) status = 'eliminated'
    else {
      const next = inMatch.find((m) => !m.played)
      status = next?.ready ? 'playing' : 'waiting'
    }

    return {
      superstarId: p.superstarId,
      side: p.side,
      slot: p.slot,
      bye: p.bye,
      status,
      eliminatedBy: lost?.winner ?? null,
    }
  })

  const pending = matches.filter((m) => !m.played)
  const currentRound =
    pending.length > 0 ? (Math.min(...pending.map((m) => m.round)) as 1 | 2 | 3 | 4) : null

  return {
    matches,
    participants,
    champion: finalMatch?.winner ?? null,
    currentRound,
    playedCount: matches.filter((m) => m.played).length,
    totalMatches: matches.length,
  }
}
