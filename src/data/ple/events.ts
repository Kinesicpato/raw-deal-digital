import type { PLEEvent, PLEMatch, PLESide } from './types'

/**
 * Money in the Bank — llave de 12 participantes (6 por lado).
 *
 * Estructura por lado:
 *   col1 (6 luchadores; extremos con PASE LIBRE)
 *     → col2 (4: 2 pases libres + 2 ganadores de la Ronda 1)
 *     → col3 (2 ganadores de la Ronda 2) → semifinal del lado
 *     → flank (1) → FINAL contra el otro lado.
 *
 * Rondas: R1 = 4 luchas, R2 = 4, R3 = 2 semifinales, R4 = final → 11 luchas.
 */

const seed = (side: PLESide, slot: number) => ({ kind: 'seed', side, slot } as const)
const winner = (match: string) => ({ kind: 'winner', match } as const)

const sideMatches = (side: PLESide): PLEMatch[] => [
  // Ronda 1: los luchadores 2-3 y 4-5; los extremos (1 y 6) tienen pase libre.
  { id: `${side}-r1-a`, round: 1, side, sources: [seed(side, 2), seed(side, 3)] },
  { id: `${side}-r1-b`, round: 1, side, sources: [seed(side, 4), seed(side, 5)] },
  // Ronda 2: pase libre contra ganador de la Ronda 1.
  { id: `${side}-r2-a`, round: 2, side, sources: [seed(side, 1), winner(`${side}-r1-a`)] },
  { id: `${side}-r2-b`, round: 2, side, sources: [winner(`${side}-r1-b`), seed(side, 6)] },
  // Semifinal del lado: los dos ganadores de la Ronda 2.
  { id: `${side}-sf`, round: 3, side, sources: [winner(`${side}-r2-a`), winner(`${side}-r2-b`)] },
]

export const MITB_EVENT: PLEEvent = {
  id: 'mitb-2026',
  name: 'Money in the Bank',
  date: 'Torneo Money in the Bank · Belicosos',
  logo: '/ple/mitb-logo.jpg',
  bracket: '/ple/mitb-bracket-v2.png',
  participants: [
    // Lado izquierdo (de arriba hacia abajo)
    { superstarId: 'edge', side: 'left', slot: 1, bye: true },
    { superstarId: 'triple-h', side: 'left', slot: 2, bye: false },
    { superstarId: 'kurt-angle', side: 'left', slot: 3, bye: false },
    { superstarId: 'rvd', side: 'left', slot: 4, bye: false },
    { superstarId: 'mankind', side: 'left', slot: 5, bye: false },
    { superstarId: 'shelton-benjamin', side: 'left', slot: 6, bye: true },
    // Lado derecho (de arriba hacia abajo)
    { superstarId: 'cactus-jack', side: 'right', slot: 1, bye: true },
    { superstarId: 'kane', side: 'right', slot: 2, bye: false },
    { superstarId: 'jericho', side: 'right', slot: 3, bye: false },
    { superstarId: 'booker-t', side: 'right', slot: 4, bye: false },
    { superstarId: 'the-rock', side: 'right', slot: 5, bye: false },
    { superstarId: 'chyna', side: 'right', slot: 6, bye: true },
  ],
  matches: [
    ...sideMatches('left'),
    ...sideMatches('right'),
    {
      id: 'final',
      round: 4,
      side: null,
      sources: [winner('left-sf'), winner('right-sf')],
    },
  ],
  // Resultados registrados (Ronda 1): Triple H sobre Kurt Angle (lado izq.)
  // y Kane sobre Chris Jericho (lado der., partida del 1/1/2027).
  results: { 'left-r1-a': 'triple-h', 'right-r1-a': 'jericho' },
}

/** Eventos en orden cronológico; el primero es el que se muestra. */
export const PLE_EVENTS: PLEEvent[] = [MITB_EVENT]

export const CURRENT_PLE: PLEEvent = PLE_EVENTS[0] ?? MITB_EVENT
