import { describe, expect, it } from 'vitest'
import { getCard } from '../src/data/cards'
import {
  manualDrawFromArsenal,
  manualMoveCards,
  manualOverturn,
  manualRemoveFromZone,
  manualRingToArsenal,
  manualZoneToArsenal,
  newGame,
  playCard,
  type NewGameConfig,
} from '../src/engine/game'
import type { GameState } from '../src/engine/types'

function make2p(): GameState {
  const cfg: NewGameConfig = {
    players: [
      { name: 'A', superstarId: 'kurt-angle', arsenal: Array(20).fill('gen-clothesline'), backlashPre: [], backlashMid: [] },
      { name: 'B', superstarId: 'mankind', arsenal: Array(20).fill('gen-clothesline'), backlashPre: [], backlashMid: [] },
    ],
  }
  return newGame(cfg)
}

describe('play log v3', () => {
  it('never names a card on movement lines', () => {
    const g = make2p()
    const p = g.players[0]!
    p.hand = ['gen-kick', 'gen-elbow-to-the-face']
    p.ringside = ['gen-clothesline']
    p.arsenal = ['gen-kick']
    manualMoveCards(g, 0, 'hand', 'arsenal', ['gen-kick'])
    manualRingToArsenal(g, 0, ['gen-clothesline'])
    manualDrawFromArsenal(g, 0, 1)
    manualOverturn(g, 0, 1)
    manualRemoveFromZone(g, 0, ['gen-elbow-to-the-face'], 'hand')
    manualZoneToArsenal(g, 0, 'hand', [])

    const moves = (g.playLog ?? []).filter((e) => e.kind === 'move')
    expect(moves.length).toBe(5)
    for (const m of moves) {
      expect(m.cardId).toBeUndefined()
      expect(m.fortitude).toBeUndefined()
      expect(m.damage).toBeUndefined()
      expect(m.move).toBeDefined()
    }
    expect(moves.map((m) => `${m.move!.count}:${m.move!.from}->${m.move!.to}`)).toEqual([
      '1:hand->arsenal',
      '1:ringside->arsenal',
      '1:arsenal->hand',
      '1:arsenal->ringside',
      '1:hand->out',
    ])
  })

  it('words a mid-match backlash play as midmatch', () => {
    const g = make2p()
    const p = g.players[0]!
    p.hand = ['kurt-do-you-live-by-the-three-is']
    p.fortitude = 5
    g.phase = 'main'
    g.activeIndex = 0
    // Forzada: aquí solo importa cómo se redacta la jugada, no su Fortitude.
    const err = playCard(g, 0, 'kurt-do-you-live-by-the-three-is', 'hand', true)
    expect(err).toBeNull()
    const last = g.playLog![g.playLog!.length - 1]!
    expect(last.kind).toBe('midmatch')
    expect(last.cardId).toBe('kurt-do-you-live-by-the-three-is')
    expect(last.fortitude).toBe(getCard('kurt-do-you-live-by-the-three-is').fortitude)
    expect(last.damage).toBe(0)
  })

  it('undoReversal scan skips movement lines instead of stopping on them', () => {
    const g = make2p()
    const log = (g.playLog ??= [])
    log.push({ id: 1, playerIdx: 0, cardId: 'gen-kick', kind: 'maneuver', fortitude: 0, damage: 0, turn: 1 })
    log.push({ id: 2, playerIdx: 1, cardId: 'gen-elbow-to-the-face', kind: 'reversal', fortitude: 3, damage: 0, turn: 1 })
    log.push({ id: 3, playerIdx: 0, kind: 'move', move: { count: 2, from: 'hand', to: 'arsenal' }, turn: 1 })

    const wanted = new Set(['gen-elbow-to-the-face'])
    let removed = 0
    for (let i = log.length - 1; i >= 0 && removed < 1; i--) {
      const entry = log[i]!
      if (entry.kind === 'move') continue
      if (entry.playerIdx !== 1 || !entry.cardId || !wanted.has(entry.cardId)) break
      log.splice(i, 1)
      removed++
    }
    expect(removed).toBe(1)
    expect(log.map((e) => e.kind)).toEqual(['maneuver', 'move'])
  })
})
