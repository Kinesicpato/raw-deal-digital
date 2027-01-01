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

/**
 * Respaldo local: si la tabla todavía no existe en Supabase (o no hay
 * conexión), el resultado se guarda en localStorage para que la llave se
 * actualice igual. Al leer, lo remoto pisa a lo local.
 */
const LOCAL_KEY = 'raw-deal.ple_match_results.v1'
const LOCAL_PREFIX = 'local:'

function readLocalRows(): PLEResultRow[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as PLEResultRow[]) : []
  } catch {
    return []
  }
}

function writeLocalRows(rows: PLEResultRow[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(LOCAL_KEY, JSON.stringify(rows))
    return true
  } catch {
    return false // almacenamiento bloqueado o lleno
  }
}

/**
 * Guarda en el respaldo local. Devuelve false si esa lucha ya estaba
 * (la primera registrada gana); lanza si no se pudo persistir, para que
 * el llamador avise en vez de fallar en silencio.
 */
function saveLocalResult(row: {
  pleId: string
  matchId: string
  winnerSuperstar: string
  winnerName?: string | null
  roomCode?: string | null
  playerNames?: string[]
  playerSuperstars?: string[]
}): boolean {
  const rows = readLocalRows()
  const id = `${LOCAL_PREFIX}${row.pleId}:${row.matchId}`
  if (rows.some((r) => r.id === id)) return false
  const ok = writeLocalRows([
    ...rows,
    {
      id,
      created_at: new Date().toISOString(),
      ple_id: row.pleId,
      match_id: row.matchId,
      winner_superstar: row.winnerSuperstar,
      winner_name: row.winnerName ?? null,
      room_code: row.roomCode ?? null,
      player_names: row.playerNames ?? [],
      player_superstars: row.playerSuperstars ?? [],
    },
  ])
  if (!ok) throw new Error('No hay almacenamiento local para registrar el resultado del PLE')
  return true
}

/** Resultados remotos de un evento: matchId -> superstarId. */
export async function getPLEResults(pleId: string): Promise<PLERemoteResults> {
  const out: PLERemoteResults = {}
  for (const row of readLocalRows()) {
    if (row.ple_id === pleId) out[row.match_id] = row.winner_superstar
  }
  try {
    const supabase = await getSupabase()
    const { data, error } = await supabase
      .from(TABLE)
      .select('match_id, winner_superstar')
      .eq('ple_id', pleId)
    if (error) throw error
    for (const row of (data ?? []) as { match_id: string; winner_superstar: string }[]) {
      out[row.match_id] = row.winner_superstar // lo remoto pisa a lo local
    }
  } catch {
    // Sin tabla o sin conexión: valen los resultados locales.
  }
  return out
}

/**
 * Guarda el resultado de una lucha. Devuelve `true` si esta llamada fue la
 * que registró la fila; `false` si ya existía (la primera registrada gana).
 * Si Supabase no está disponible (tabla sin crear, sin conexión), cae al
 * respaldo local para que la llave no se quede sin actualizar.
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
  try {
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
  } catch {
    return saveLocalResult(row)
  }
}

/** Filas completas para el panel de corrección en Estadísticas. */
export async function listPLEResults(): Promise<PLEResultRow[]> {
  const local = readLocalRows()
  try {
    const supabase = await getSupabase()
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    const remote = (data ?? []) as PLEResultRow[]
    return [...remote, ...local].sort((a, b) => b.created_at.localeCompare(a.created_at))
  } catch {
    return local
  }
}

/** Corrección manual: borra un resultado mal registrado (Estadísticas). */
export async function deletePLEResult(id: string): Promise<void> {
  if (id.startsWith(LOCAL_PREFIX)) {
    writeLocalRows(readLocalRows().filter((r) => r.id !== id))
    return
  }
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
