import { describe, expect, it } from 'vitest'
import { getCard } from '../src/data/cards'
import { applyDecision, newGame, passReversal, playCard, playReversal } from '../src/engine/game'
import { checkPlay, checkReversal } from '../src/engine/legality'
import type { GameState } from '../src/engine/types'
import { buildClientView } from '../src/online/types'

const KICK = 'gen-kick' // Strike 0F 5D

function game(): GameState {
  const deck = Array(40).fill(KICK)
  const g = newGame({
    skipPrematch: true,
    players: [
      { name: 'A', superstarId: 'the-rock', arsenal: deck, backlashPre: [], backlashMid: [] },
      { name: 'B', superstarId: 'kane', arsenal: deck, backlashPre: [], backlashMid: [] },
    ],
  })
  g.activeIndex = 0
  g.players[1]!.hand = []
  return g
}
/** Juega y conecta una carta sin que la reviertan. */
function connect(g: GameState, id: string) {
  g.players[0]!.hand.push(id)
  expect(playCard(g, 0, id)).toBeNull()
  passReversal(g)
  applyDecision(g, g.pendingDecision!, 'stop')
}

describe('control de reglas al jugar', () => {
  it('bloquea por Fortitude, sin mover ninguna carta', () => {
    const g = game()
    const id = 'the-peoples-ddt'
    expect(getCard(id).fortitude).toBeGreaterThan(5)
    g.players[0]!.hand = [id]
    const before = JSON.stringify(g)
    expect(playCard(g, 0, id)).toMatch(/Fortitude insuficiente/)
    expect(JSON.stringify(g)).toBe(before)
  })

  it('deja forzar la jugada y la anota en el resumen', () => {
    const g = game()
    g.players[0]!.hand = ['the-peoples-ddt']
    expect(playCard(g, 0, 'the-peoples-ddt', 'hand', true)).toBeNull()
    expect(g.playLog!.at(-1)!.forced!.join()).toMatch(/Fortitude insuficiente/)
  })

  it('permite la carta cuando alcanza la Fortitude y no anota nada', () => {
    const g = game()
    g.players[0]!.ring = Array(6).fill(KICK)
    g.players[0]!.hand = ['the-peoples-ddt']
    expect(playCard(g, 0, 'the-peoples-ddt')).toBeNull()
    expect(g.playLog!.at(-1)!.forced).toBeUndefined()
  })

  it('"after a successfully played…" mira la carta anterior del turno', () => {
    const g = game()
    g.players[0]!.ring = Array(10).fill(KICK)
    expect(checkPlay(g, 0, 'lionsault').blocks.join()).toMatch(/No se cumple/)
    connect(g, KICK)
    expect(checkPlay(g, 0, 'lionsault').blocks).toEqual([])
  })

  it('un Reversal puro no se juega en el turno propio', () => {
    expect(checkPlay(game(), 0, 'gen-step-aside').blocks.join()).toMatch(/Es un Reversal/)
  })
})

describe('control de reglas al revertir', () => {
  function attacked(id: string): GameState {
    const g = game()
    g.players[0]!.ring = Array(20).fill(KICK)
    g.players[0]!.hand = [id]
    expect(playCard(g, 0, id, 'hand', true)).toBeNull()
    return g
  }

  it('Step Aside revierte un Strike', () => {
    const g = attacked(KICK)
    g.players[1]!.hand = ['gen-step-aside']
    expect(playReversal(g, 1, ['hand:0:gen-step-aside'])).toBeNull()
  })

  it('Step Aside no revierte un Grapple, y nada se mueve', () => {
    const g = attacked('bash-suplex')
    g.players[1]!.hand = ['gen-step-aside']
    const before = JSON.stringify(g)
    expect(playReversal(g, 1, ['hand:0:gen-step-aside'])).toMatch(/no revierte/)
    expect(JSON.stringify(g)).toBe(before)
  })

  it('una carta que no es Reversal no sirve, salvo que se fuerce', () => {
    const g = attacked(KICK)
    g.players[1]!.hand = [KICK]
    const d = g.pendingDecision!
    expect(applyDecision(g, d, { cardIds: [`hand:0:${KICK}`] })).toMatch(/No es un Reversal/)
    expect(applyDecision(g, d, { cardIds: [`hand:0:${KICK}`], force: true })).toBeNull()
    expect(g.playLog!.at(-1)!.forced!.length).toBe(1)
  })

  it('respeta el límite de daño del Reversal', () => {
    const g = attacked('bash-punch') // 8D
    expect(checkReversal(g, 1, 'gen-elbow-to-the-face').blocks.join()).toMatch(/no revierte/)
  })

  it('en línea, el invitado ve el mismo resultado con cartas ocultas', () => {
    const g = attacked('bash-suplex')
    g.players[1]!.hand = ['gen-step-aside']
    const view = buildClientView(g, 1)
    expect(checkReversal(view, 1, 'gen-step-aside')).toEqual(checkReversal(g, 1, 'gen-step-aside'))
  })
})
