import type { PLEEvent } from './types'
import { derivePLE } from './derive'

/**
 * Reglas para que una partida registrada cuente para un evento PLE.
 *
 * Todo es puro y sincrónico: la base de datos solo aplica la restricción
 * única (evento, lucha) — la primera registrada gana —, pero la decisión de
 * si el resultado *debería* contar se toma acá y se puede testear sin red.
 */

/** Resultados remotos tal como vienen de la base: matchId -> superstarId. */
export type PLERemoteResults = Record<string, string>

/**
 * Merge de resultados del código (fallback offline) con los remotos.
 * Los remotos mandan: son los que registraron las salas en vivo.
 */
export function mergePLEResults(
  base: PLERemoteResults,
  remote: PLERemoteResults,
): PLERemoteResults {
  return { ...base, ...remote }
}

export type PLERecordRejection =
  | 'unknown-match'
  | 'undefined-wrestlers'
  | 'winner-not-in-match'
  | 'already-recorded'

/**
 * Devuelve `null` si el resultado puede registrarse, o el motivo por el que
 * no debe contar. `remote` son los resultados ya cargados en la base.
 */
export function pleRecordRejection(
  event: PLEEvent,
  matchId: string,
  winnerSuperstar: string,
  remote: PLERemoteResults,
): PLERecordRejection | null {
  const view = derivePLE({ ...event, results: mergePLEResults(event.results, remote) })
  const match = view.matches.find((m) => m.id === matchId)
  if (!match) return 'unknown-match'
  if (match.played) return 'already-recorded'
  if (match.a === null || match.b === null) return 'undefined-wrestlers'
  if (winnerSuperstar !== match.a && winnerSuperstar !== match.b) return 'winner-not-in-match'
  return null
}

/** ¿Se puede registrar este resultado para este evento? */
export function canRecordPLEResult(
  event: PLEEvent,
  matchId: string,
  winnerSuperstar: string,
  remote: PLERemoteResults,
): boolean {
  return pleRecordRejection(event, matchId, winnerSuperstar, remote) === null
}
