import { describe, expect, it } from 'vitest'
import { MITB_EVENT } from '../src/data/ple/events'
import { derivePLE, roundLabel, type PLEMatchView } from '../src/data/ple/derive'
import type { PLEEvent } from '../src/data/ple/types'

/**
 * Derivación del estado del PLE: quién sigue, quién fue eliminado y por quién,
 * qué lucha se está jugando y quién queda campeón. El estado crudo son solo
 * los `results` (ganador por lucha) cargados en el código.
 */

function play(event: PLEEvent, matchId: string, winnerId: string): PLEEvent {
  return { ...event, results: { ...event.results, [matchId]: winnerId } }
}

function playAll(event: PLEEvent, winners: Record<string, string>): PLEEvent {
  return { ...event, results: { ...event.results, ...winners } }
}

/**
 * Llave en estado limpio (sin resultados) para los escenarios: MITB_EVENT ya
 * trae el resultado real registrado (Triple H sobre Kurt Angle en left-r1-a).
 */
const CLEAN: PLEEvent = { ...MITB_EVENT, results: {} }

const match = (view: ReturnType<typeof derivePLE>, id: string): PLEMatchView => {
  const m = view.matches.find((x) => x.id === id)
  if (!m) throw new Error(`lucha ${id} no encontrada`)
  return m
}

const statusOf = (view: ReturnType<typeof derivePLE>, superstarId: string) =>
  view.participants.find((p) => p.superstarId === superstarId)?.status

describe('derivePLE — estado inicial', () => {
  const view = derivePLE(CLEAN)

  it('cuenta 11 luchas y ninguna jugada', () => {
    expect(view.totalMatches).toBe(11)
    expect(view.playedCount).toBe(0)
    expect(view.champion).toBeNull()
    expect(view.currentRound).toBe(1)
  })

  it('resuelve la Ronda 1 con los luchadores de la columna inicial', () => {
    expect(match(view, 'left-r1-a')).toMatchObject({ a: 'triple-h', b: 'kurt-angle', ready: true })
    expect(match(view, 'left-r1-b')).toMatchObject({ a: 'rvd', b: 'mankind', ready: true })
    expect(match(view, 'right-r1-a')).toMatchObject({ a: 'kane', b: 'jericho', ready: true })
    expect(match(view, 'right-r1-b')).toMatchObject({ a: 'booker-t', b: 'the-rock', ready: true })
  })

  it('deja la Ronda 2 con un pase libre y el rival por definir', () => {
    expect(match(view, 'left-r2-a')).toMatchObject({ a: 'edge', b: null, ready: false })
    expect(match(view, 'left-r2-b')).toMatchObject({ a: null, b: 'shelton-benjamin', ready: false })
    expect(match(view, 'right-r2-a')).toMatchObject({ a: 'cactus-jack', b: null, ready: false })
    expect(match(view, 'right-r2-b')).toMatchObject({ a: null, b: 'chyna', ready: false })
  })

  it('semifinales y final sin luchadores aún', () => {
    expect(match(view, 'left-sf')).toMatchObject({ a: null, b: null, ready: false })
    expect(match(view, 'right-sf')).toMatchObject({ a: null, b: null, ready: false })
    expect(match(view, 'final')).toMatchObject({ a: null, b: null, ready: false })
  })

  it('los pases libres esperan y los de Ronda 1 están en juego', () => {
    expect(statusOf(view, 'edge')).toBe('waiting')
    expect(statusOf(view, 'shelton-benjamin')).toBe('waiting')
    expect(statusOf(view, 'cactus-jack')).toBe('waiting')
    expect(statusOf(view, 'chyna')).toBe('waiting')
    expect(statusOf(view, 'triple-h')).toBe('playing')
    expect(statusOf(view, 'the-rock')).toBe('playing')
    expect(view.participants.filter((p) => p.status === 'eliminated')).toHaveLength(0)
  })

  it('etiqueta las luchas', () => {
    expect(match(view, 'left-r1-a').label).toBe('Ronda 1 · Izquierda 1')
    expect(match(view, 'right-r1-b').label).toBe('Ronda 1 · Derecha 2')
    expect(match(view, 'left-sf').label).toBe('Semifinal · Izquierda')
    expect(match(view, 'final').label).toBe('Final')
    expect(roundLabel(2)).toBe('Ronda 2')
    expect(roundLabel(null)).toBe('Torneo terminado')
  })
})

describe('derivePLE — avance del torneo', () => {
  it('al jugar una lucha de la Ronda 1 elimina al perdedor y abre la Ronda 2', () => {
    const view = derivePLE(play(CLEAN, 'left-r1-a', 'triple-h'))

    expect(view.playedCount).toBe(1)
    expect(statusOf(view, 'kurt-angle')).toBe('eliminated')
    expect(statusOf(view, 'triple-h')).toBe('playing')
    expect(view.participants.find((p) => p.superstarId === 'kurt-angle')?.eliminatedBy).toBe(
      'triple-h',
    )
    // La otra lucha de la Ronda 1 sigue pendiente: la ronda en curso sigue siendo 1.
    expect(view.currentRound).toBe(1)
    // El ganador entra a la Ronda 2 contra el pase libre.
    expect(match(view, 'left-r2-a')).toMatchObject({ a: 'edge', b: 'triple-h', ready: true })
    expect(match(view, 'left-r2-b')).toMatchObject({ a: null, b: 'shelton-benjamin', ready: false })
  })

  it('una lucha sin jugar sigue bloqueando las siguientes', () => {
    const view = derivePLE(play(CLEAN, 'left-r1-a', 'triple-h'))
    expect(match(view, 'left-r2-b').ready).toBe(false)
    expect(match(view, 'left-sf').ready).toBe(false)
    expect(match(view, 'final').ready).toBe(false)
  })

  it('al terminar la Ronda 1 pasa a la Ronda 2 con 4 eliminados', () => {
    const view = derivePLE(
      playAll(CLEAN, {
        'left-r1-a': 'triple-h',
        'left-r1-b': 'rvd',
        'right-r1-a': 'kane',
        'right-r1-b': 'the-rock',
      }),
    )

    expect(view.playedCount).toBe(4)
    expect(view.currentRound).toBe(2)
    expect(view.participants.filter((p) => p.status === 'eliminated')).toHaveLength(4)
    for (const id of ['kurt-angle', 'mankind', 'booker-t', 'jericho']) {
      expect(statusOf(view, id)).toBe('eliminated')
    }
    // Los 4 cruces de la Ronda 2 quedan listos.
    expect(view.matches.filter((m) => m.round === 2 && m.ready)).toHaveLength(4)
  })

  it('ignora un resultado cuyo ganador no está en la lucha', () => {
    const view = derivePLE(play(CLEAN, 'left-r1-a', 'chyna'))
    expect(view.playedCount).toBe(0)
    expect(match(view, 'left-r1-a').played).toBe(false)
    expect(statusOf(view, 'kurt-angle')).toBe('playing')
    expect(view.currentRound).toBe(1)
  })
})

describe('derivePLE — campeón', () => {
  const full = playAll(CLEAN, {
    'left-r1-a': 'triple-h',
    'left-r1-b': 'rvd',
    'right-r1-a': 'kane',
    'right-r1-b': 'the-rock',
    'left-r2-a': 'edge',
    'left-r2-b': 'rvd',
    'right-r2-a': 'cactus-jack',
    'right-r2-b': 'the-rock',
    'left-sf': 'edge',
    'right-sf': 'the-rock',
    final: 'edge',
  })
  const view = derivePLE(full)

  it('carga todas las luchas y el campeón', () => {
    expect(view.playedCount).toBe(11)
    expect(view.currentRound).toBeNull()
    expect(view.champion).toBe('edge')
    expect(statusOf(view, 'edge')).toBe('champion')
    expect(view.participants.filter((p) => p.status === 'eliminated')).toHaveLength(11)
    expect(view.participants.filter((p) => p.status === 'champion')).toHaveLength(1)
  })

  it('la final espera a ambas semifinales', () => {
    const sinFinal = playAll(CLEAN, {
      // Lado izquierdo completo hasta la semifinal.
      'left-r1-a': 'triple-h',
      'left-r1-b': 'rvd',
      'left-r2-a': 'edge',
      'left-r2-b': 'rvd',
      'left-sf': 'edge',
      // Lado derecho: Ronda 1 y 2 listas, semifinal sin jugar.
      'right-r1-a': 'kane',
      'right-r1-b': 'the-rock',
      'right-r2-a': 'cactus-jack',
      'right-r2-b': 'the-rock',
    })
    const v = derivePLE(sinFinal)
    expect(match(v, 'left-sf').played).toBe(true)
    expect(match(v, 'final')).toMatchObject({ a: 'edge', b: null, ready: false })
    expect(v.champion).toBeNull()
    expect(v.currentRound).toBe(3)
    expect(v.playedCount).toBe(9)
  })
})
