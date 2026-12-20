import { describe, it, expect } from 'vitest'
import { newGame, PREMATCH_STAGES, type NewGameConfig } from '../src/engine/game'
import type { GameState } from '../src/engine/types'

/**
 * The starter of a match (room creator online, whoever presses
 * "Comenzar partida" locally) is asked whether to play the Pre-match phase:
 *   - answering YES opens the match in the Pre-match phase as always;
 *   - answering NO skips it and the match opens on the first turn with the
 *     starting hand already dealt — the exact state a finished Pre-match
 *     hands over to startMatch().
 *
 * Start order used here: booker-t (Value 4) beats kurt-angle (Value 3),
 * so the second player takes the first turn.
 */

const PRE = ['backstage-ambush-attempt']

function makeGame(skipPrematch?: boolean): GameState {
  const cfg: NewGameConfig = {
    players: [0, 1].map((i) => ({
      name: `P${i}`,
      superstarId: i === 0 ? 'kurt-angle' : 'booker-t',
      seat: i,
      handSize: 7,
      arsenal: Array(30).fill('gen-kick'),
      backlashPre: [...PRE],
      backlashMid: [],
    })),
    skipPrematch,
  }
  return newGame(cfg)
}

describe('conditional Pre-match', () => {
  it('by default the match opens in the Pre-match phase', () => {
    const g = makeGame()
    expect(g.phase).toBe('prematch')
    expect(g.prematchStage).toBe(0)
    expect(g._prematchActed).toEqual([])
    expect(g.turnNumber).toBe(1)
  })

  it('declining opens the match on the first turn with the hand already dealt', () => {
    const g = makeGame(true)
    expect(g.phase).toBe('main')
    expect(g.turnNumber).toBe(1)
    // Same start order as a normal start: booker-t (Value 4) goes first.
    expect(g.activeIndex).toBe(1)
    const active = g.players[g.activeIndex]!
    // Starting hand (7) + the turn-1 Draw Segment (booker-t draws 1).
    expect(active.hand).toHaveLength(8)
    expect(active.arsenal).toHaveLength(30 - 8)
    // Pre-match cards stay in their pile: the phase never happened.
    expect(active.backlashPre).toEqual(PRE)
    expect(active.ring).toHaveLength(0)
    expect(active.midmatchPlayed).toHaveLength(0)
  })

  it('declining never enters the Pre-match phase', () => {
    const g = makeGame(true)
    expect(PREMATCH_STAGES).toHaveLength(5)
    expect(g.phase).not.toBe('prematch')
    expect(g.prematchStage).toBe(0)
  })

  it('every player gets their full starting hand when declining', () => {
    const g = makeGame(true)
    expect(g.players[0]!.hand).toHaveLength(7) // not their turn yet: no Draw Segment
    expect(g.players[1]!.hand).toHaveLength(8) // active: hand + turn-1 draw
  })
})
