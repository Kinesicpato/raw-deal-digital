import type { GameState } from '../engine/types'
import { PLE_EVENTS } from '../data/ple/events'
import { pleRecordRejection, type PLERemoteResults } from '../data/ple/record'
import { getSupabase } from './supabase'

/**
 * Resultados de luchas PLE en Supabase (tabla `ple_match_results`).
 *
 * Una fila por (evento, lucha) con restricción única: la primera registrada
 * gana. La página PLE hace merge de esto con los resultados del código.
 */

export interface PLEResultRow {
  id: string
  created_at: string
  ple_id: string
  match_id: string
  winner_superstar: string
  winner_name: string | null
  room_code: string | null
  player_names: string[]
  player_superstars: string[]
}

const TABLE = 'ple_match_results'

/** Resultados remotos de un evento: matchId -> superstarId. Vacío si falla. */
export async function getPLEResults(pleId: string): Promise<PLERemoteResults> {
  try {
    const supabase = await getSupabase()
    const { data, error } = await supabase
      .from(TABLE)
      .select('match_id, winner_superstar')
      .eq('ple_id', pleId)
    if (error) throw error
    const out: PLERemoteResults = {}
    for (const row of (data ?? []) as { match_id: string; winner_superstar: string }[]) {
      out[row.match_id] = row.winner_superstar
    }
    return out
  } catch {
    return {}
  }
}

/**
 * Guarda el resultado de una lucha. Devuelve `true` si esta llamada fue la
 * que insertó la fila; `false` si ya existía (la primera registrada gana).
 */
export async function savePLEResult(row: {
  pleId: string
  matchId: string
  winnerSuperstar: string
  winnerName?: string | null
  roomCode?: string | null
  playerNames?: string[]
  playerSuperstars?: string[]
}): Promise<boolean> {
  const supabase = await getSupabase()
  const { data, error } = await supabase
    .from(TABLE)
    .upsert(
      {
        ple_id: row.pleId,
        match_id: row.matchId,
        winner_superstar: row.winnerSuperstar,
        winner_name: row.winnerName ?? null,
        room_code: row.roomCode ?? null,
        player_names: row.playerNames ?? [],
        player_superstars: row.playerSuperstars ?? [],
      },
      { onConflict: 'ple_id,match_id', ignoreDuplicates: true },
    )
    .select('id')
  if (error) throw error
  return (data ?? []).length > 0
}

/** Filas completas para el panel de corrección en Estadísticas. */
export async function listPLEResults(): Promise<PLEResultRow[]> {
  try {
    const supabase = await getSupabase()
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []) as PLEResultRow[]
  } catch {
    return []
  }
}

/** Corrección manual: borra un resultado mal registrado (Estadísticas). */
export async function deletePLEResult(id: string): Promise<void> {
  const supabase = await getSupabase()
  const { error } = await supabase.from(TABLE).delete().eq('id', id)
  if (error) throw error
}

export type PLERecordOutcome = 'saved' | 'ignored' | 'invalid' | 'no-winner'

/**
 * Gancho del fin de partida (solo el host de una sala con PLE): valida el
 * resultado contra la llave y lo registra si corresponde.
 */
export async function recordGameForPLE(
  game: GameState,
  pleId: string,
  matchId: string,
  roomCode: string | null,
): Promise<PLERecordOutcome> {
  const event = PLE_EVENTS.find((e) => e.id === pleId)
  if (!event) return 'ignored'
  const winnerIdx = game.winner?.[0]
  if (winnerIdx === undefined || !game.players[winnerIdx]) return 'no-winner'
  const winner = game.players[winnerIdx]
  const remote = await getPLEResults(pleId)
  const rejection = pleRecordRejection(event, matchId, winner.superstarId, remote)
  if (rejection === 'already-recorded') return 'ignored'
  if (rejection !== null) return 'invalid'
  const saved = await savePLEResult({
    pleId,
    matchId,
    winnerSuperstar: winner.superstarId,
    winnerName: winner.name ?? null,
    roomCode,
    playerNames: game.players.map((p) => p.name),
    playerSuperstars: game.players.map((p) => p.superstarId),
  })
  return saved ? 'saved' : 'ignored'
}
