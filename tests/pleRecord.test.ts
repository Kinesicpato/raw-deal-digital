import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MITB_EVENT } from '../src/data/ple/events'
import { canRecordPLEResult, mergePLEResults, pleRecordRejection } from '../src/data/ple/record'
import type { GameState } from '../src/engine/types'

/**
 * Reglas de registro de una partida para un evento PLE: qué resultados
 * cuentan para la llave y cuáles se rechazan. Todo puro, sin red.
 */

const remote1 = { 'left-r1-a': 'triple-h' }

// La llave real ya trae el resultado registrado (Triple H sobre Kurt Angle);
// estos tests prueban las reglas sobre una llave limpia, sin resultados.
vi.mock('../src/data/ple/events', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/data/ple/events')>()
  const clean = { ...orig.MITB_EVENT, results: {} }
  return { ...orig, MITB_EVENT: clean, PLE_EVENTS: [clean], CURRENT_PLE: clean }
})

// ─── recordGameForPLE con un Supabase falso (sin red) ───
const db = vi.hoisted(() => ({
  remote: [] as { ple_id: string; match_id: string; winner_superstar: string }[],
  inserted: [] as Record<string, unknown>[],
  /** Simula la tabla ple_match_results ausente en Supabase. */
  fail: false,
}))

vi.mock('../src/online/supabase', () => ({
  getSupabase: async () => ({
    from: () => ({
      select: () => ({
        eq: async () =>
          db.fail
            ? {
                data: null,
                error: { message: 'relation "public.ple_match_results" does not exist' },
              }
            : {
                data: db.remote.map((r) => ({
                  match_id: r.match_id,
                  winner_superstar: r.winner_superstar,
                })),
                error: null,
              },
      }),
      upsert: (row: Record<string, unknown>) => ({
        select: async () => {
          if (db.fail) {
            return {
              data: null,
              error: { message: 'relation "public.ple_match_results" does not exist' },
            }
          }
          const dup = db.remote.some(
            (r) => r.ple_id === row.ple_id && r.match_id === row.match_id,
          )
          if (dup) return { data: [], error: null } // la primera registrada gana
          db.remote.push(row as (typeof db.remote)[number])
          db.inserted.push(row)
          return { data: [{ id: 'row1' }], error: null }
        },
      }),
    }),
  }),
}))

const { recordGameForPLE, getPLEResults, listPLEResults, deletePLEResult } = await import(
  '../src/online/ple'
)

function fakeGame(winnerSuperstar: string | null): GameState {
  return {
    winner: winnerSuperstar === null ? null : [0],
    players: [
      { name: 'HostTester', superstarId: winnerSuperstar ?? 'triple-h' },
      { name: 'RivalTester', superstarId: 'kurt-angle' },
    ],
  } as unknown as GameState
}

beforeEach(() => {
  db.remote.length = 0
  db.inserted.length = 0
  db.fail = false
  // localStorage en memoria: el respaldo local se prueba de verdad.
  const mem = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mergePLEResults', () => {
  it('los resultados remotos de las salas pisan a los del código', () => {
    const base = { 'left-r1-a': 'kurt-angle', 'right-r1-a': 'kane' }
    const remote = { 'left-r1-a': 'triple-h' }
    expect(mergePLEResults(base, remote)).toEqual({
      'left-r1-a': 'triple-h',
      'right-r1-a': 'kane',
    })
  })
})

describe('pleRecordRejection — resultado válido', () => {
  it('acepta a cualquiera de los dos luchadores de una lucha lista', () => {
    expect(pleRecordRejection(MITB_EVENT, 'left-r1-a', 'triple-h', {})).toBeNull()
    expect(pleRecordRejection(MITB_EVENT, 'left-r1-a', 'kurt-angle', {})).toBeNull()
    expect(canRecordPLEResult(MITB_EVENT, 'left-r1-a', 'triple-h', {})).toBe(true)
  })

  it('acepta el resultado que habilita las luchas siguientes', () => {
    // Con left-r1-a jugada, la Ronda 2 del lado izquierdo queda lista.
    expect(pleRecordRejection(MITB_EVENT, 'left-r2-a', 'edge', remote1)).toBeNull()
    expect(pleRecordRejection(MITB_EVENT, 'left-r2-a', 'triple-h', remote1)).toBeNull()
  })
})

describe('pleRecordRejection — resultados que no cuentan', () => {
  it('rechaza un ganador que no está en la lucha (partida amistosa con otros)', () => {
    expect(pleRecordRejection(MITB_EVENT, 'left-r1-a', 'chyna', {})).toBe('winner-not-in-match')
    // El perdedor de la Ronda 1 ya eliminado no puede aparecer en la Ronda 2.
    expect(pleRecordRejection(MITB_EVENT, 'left-r2-a', 'kurt-angle', remote1)).toBe(
      'winner-not-in-match',
    )
  })

  it('rechaza una lucha que no pertenece a la llave', () => {
    expect(pleRecordRejection(MITB_EVENT, 'no-existe', 'triple-h', {})).toBe('unknown-match')
  })

  it('rechaza luchas cuyos luchadores aún no están definidos', () => {
    expect(pleRecordRejection(MITB_EVENT, 'final', 'edge', {})).toBe('undefined-wrestlers')
    expect(pleRecordRejection(MITB_EVENT, 'left-sf', 'edge', {})).toBe('undefined-wrestlers')
    // Ronda 2 sin jugar su Ronda 1: el rival del pase libre sigue sin definir.
    expect(pleRecordRejection(MITB_EVENT, 'right-r2-a', 'cactus-jack', remote1)).toBe(
      'undefined-wrestlers',
    )
  })

  it('rechaza repetir una lucha ya registrada (la primera gana)', () => {
    expect(pleRecordRejection(MITB_EVENT, 'left-r1-a', 'triple-h', remote1)).toBe('already-recorded')
    // Tampoco se pisa con un ganador distinto.
    expect(pleRecordRejection(MITB_EVENT, 'left-r1-a', 'kurt-angle', remote1)).toBe(
      'already-recorded',
    )
    expect(canRecordPLEResult(MITB_EVENT, 'left-r1-a', 'triple-h', remote1)).toBe(false)
  })
})

describe('recordGameForPLE — gancho del fin de partida', () => {
  it('registra el ganador de una lucha lista de la sala con PLE', async () => {
    const outcome = await recordGameForPLE(fakeGame('triple-h'), 'mitb-2026', 'left-r1-a', 'XPU67')
    expect(outcome).toBe('saved')
    expect(db.inserted).toHaveLength(1)
    expect(db.inserted[0]).toMatchObject({
      ple_id: 'mitb-2026',
      match_id: 'left-r1-a',
      winner_superstar: 'triple-h',
      room_code: 'XPU67',
      player_superstars: ['triple-h', 'kurt-angle'],
    })
  })

  it('ignora un evento PLE desconocido', async () => {
    const outcome = await recordGameForPLE(fakeGame('triple-h'), 'otro-evento', 'left-r1-a', null)
    expect(outcome).toBe('ignored')
    expect(db.inserted).toHaveLength(0)
  })

  it('no registra una partida sin ganador (empate)', async () => {
    const outcome = await recordGameForPLE(fakeGame(null), 'mitb-2026', 'left-r1-a', 'XPU67')
    expect(outcome).toBe('no-winner')
    expect(db.inserted).toHaveLength(0)
  })

  it('rechaza un ganador que no corresponde a la lucha elegida', async () => {
    const outcome = await recordGameForPLE(fakeGame('chyna'), 'mitb-2026', 'left-r1-a', 'XPU67')
    expect(outcome).toBe('invalid')
    expect(db.inserted).toHaveLength(0)
  })

  it('no repite una lucha ya registrada (la primera registrada gana)', async () => {
    db.remote.push({ ple_id: 'mitb-2026', match_id: 'left-r1-a', winner_superstar: 'triple-h' })
    const outcome = await recordGameForPLE(fakeGame('kurt-angle'), 'mitb-2026', 'left-r1-a', 'XPU67')
    expect(outcome).toBe('ignored')
    expect(db.inserted).toHaveLength(0)
  })
})

describe('respaldo local cuando falta la tabla en Supabase', () => {
  it('registra en localStorage y la llave lo ve igual', async () => {
    db.fail = true
    const outcome = await recordGameForPLE(fakeGame('kane'), 'mitb-2026', 'right-r1-a', 'XPU67')
    expect(outcome).toBe('saved')
    expect(db.inserted).toHaveLength(0) // nada llegó a Supabase
    expect(await getPLEResults('mitb-2026')).toEqual({ 'right-r1-a': 'kane' })
  })

  it('la primera registrada gana también en el respaldo', async () => {
    db.fail = true
    await recordGameForPLE(fakeGame('kane'), 'mitb-2026', 'right-r1-a', 'XPU67')
    const again = await recordGameForPLE(fakeGame('jericho'), 'mitb-2026', 'right-r1-a', 'XPU67')
    expect(again).toBe('ignored')
    expect(await getPLEResults('mitb-2026')).toEqual({ 'right-r1-a': 'kane' })
  })

  it('lista y borra los resultados locales (panel de Estadísticas)', async () => {
    db.fail = true
    await recordGameForPLE(fakeGame('kane'), 'mitb-2026', 'right-r1-a', 'XPU67')
    const rows = await listPLEResults()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      ple_id: 'mitb-2026',
      match_id: 'right-r1-a',
      winner_superstar: 'kane',
    })
    await deletePLEResult(rows[0].id)
    expect(await listPLEResults()).toHaveLength(0)
    expect(await getPLEResults('mitb-2026')).toEqual({})
  })

  it('con Supabase disponible no escribe respaldo local', async () => {
    const outcome = await recordGameForPLE(fakeGame('kane'), 'mitb-2026', 'right-r1-a', 'XPU67')
    expect(outcome).toBe('saved')
    expect(db.inserted).toHaveLength(1)
    expect(await listPLEResults()).toHaveLength(0)
  })

  it('un resultado remoto pisa al local al leer', async () => {
    db.fail = true
    await recordGameForPLE(fakeGame('kane'), 'mitb-2026', 'right-r1-a', 'XPU67')
    db.fail = false
    db.remote.push({ ple_id: 'mitb-2026', match_id: 'right-r1-a', winner_superstar: 'jericho' })
    expect(await getPLEResults('mitb-2026')).toEqual({ 'right-r1-a': 'jericho' })
  })
})
