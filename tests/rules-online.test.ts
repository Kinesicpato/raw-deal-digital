import { beforeEach, describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => [] as Array<[number, string]>)
vi.mock('../src/online/network', async (original) => ({
  ...(await original<typeof import('../src/online/network')>()),
  hostSendError: (idx: number, message: string) => void sent.push([idx, message]),
}))

import { newGame } from '../src/engine/game'
import { hostSetGameStarted } from '../src/online/network'
import { applyRemoteIntent, useAppStore } from '../src/store/useAppStore'

const DDT = 'the-peoples-ddt' // 12F

describe('control de reglas en línea', () => {
  beforeEach(() => {
    sent.length = 0
    const deck = Array(40).fill('gen-kick')
    const game = newGame({
      skipPrematch: true,
      players: ['kane', 'the-rock'].map((superstarId) => ({ name: superstarId, superstarId, arsenal: deck, backlashPre: [], backlashMid: [] })),
    })
    game.activeIndex = 1
    game.players[1]!.hand = [DDT]
    hostSetGameStarted(true)
    useAppStore.setState({
      online: { role: 'host', code: 'TEST', myIdx: 0, roster: [], sharedDecks: [], connected: true },
      game,
      lastError: null,
    })
  })

  it('el anfitrión frena la jugada y el aviso le llega al invitado, no a él', () => {
    applyRemoteIntent(useAppStore.getState, 1, 'playCardAction', [DDT, 'hand'])
    expect(sent).toHaveLength(1)
    expect(sent[0]![0]).toBe(1)
    expect(sent[0]![1]).toMatch(/Fortitude insuficiente/)
    expect(useAppStore.getState().lastError).toBeNull()
    expect(useAppStore.getState().game!.players[1]!.hand).toEqual([DDT])
  })

  it('si el invitado la fuerza, pasa y queda anotada', () => {
    applyRemoteIntent(useAppStore.getState, 1, 'playCardAction', [DDT, 'hand', true])
    expect(sent).toHaveLength(0)
    const g = useAppStore.getState().game!
    expect(g.pendingDecision?.type).toBe('reversalChoice')
    expect(g.playLog!.at(-1)!.forced).toHaveLength(1)
  })
})
