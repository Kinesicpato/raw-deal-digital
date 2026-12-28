import { describe, expect, it } from 'vitest'
import { computeDeckProfile, deckProfileFromPlayer, emptyDeckProfile } from '../src/engine/deckProfile'
import { newGame } from '../src/engine/game'
import type { CardDef } from '../src/data/types'

/**
 * Perfil de construcción del mazo (marca, alineación, Cheater/Fan/BASH,
 * Unique, Set-up): se calcula al crear la partida y se muestra en la
 * pantalla de juego junto a la carta de la Superstar.
 */

const card = (over: Partial<CardDef> & { id: string }): CardDef => ({
  name: over.id,
  type: 'Action',
  fortitude: 0,
  damage: 0,
  text: '',
  ...over,
})

const bank = new Map<string, CardDef>()
const put = (c: CardDef) => {
  bank.set(c.id, c)
  return c.id
}
const getCard = (id: string): CardDef => {
  const c = bank.get(id)
  if (!c) throw new Error(`carta desconocida en el test: ${id}`)
  return c
}

describe('computeDeckProfile', () => {
  it('cuenta alineación, marca y traits de construcción (sin Unique/Set-up)', () => {
    const face = put(card({ id: 'dp-face', traits: ['Face'] }))
    const heel = put(card({ id: 'dp-heel', traits: ['Heel'] }))
    const raw = put(card({ id: 'dp-raw', traits: ['Raw'] }))
    const sd = put(card({ id: 'dp-sd', traits: ['SmackDown'] }))
    const cheater = put(card({ id: 'dp-cheater', traits: ['Cheater'] }))
    const fan = put(card({ id: 'dp-fan', traits: ['Fan Favorite!'] }))
    const bash = put(card({ id: 'dp-bash', traits: ['Bash'] }))
    const neutra = put(card({ id: 'dp-neutra' }))

    const p = computeDeckProfile([face, heel, raw, sd, cheater, fan, bash, neutra, neutra], getCard)
    expect(p.total).toBe(9)
    expect(p.face).toBe(1)
    expect(p.heel).toBe(1)
    expect(p.raw).toBe(1)
    expect(p.smackdown).toBe(1)
    expect(p.cheater).toBe(1)
    expect(p.fan).toBe(1)
    expect(p.bash).toBe(1)
    // Solo reglas de construcción: no cuenta Unique ni Set-up.
    expect(p).not.toHaveProperty('unique')
    expect(p).not.toHaveProperty('setup')
  })

  it('una carta con Face y Heel cuenta en los dos (perfil, no validación)', () => {
    const doble = put(card({ id: 'dp-doble', traits: ['Face', 'Heel'] }))
    const p = computeDeckProfile([doble], getCard)
    expect(p.face).toBe(1)
    expect(p.heel).toBe(1)
  })

  it('marca impresa (brand) también cuenta, no solo la del trait', () => {
    const impresa = put(card({ id: 'dp-brand-impresa', brand: 'Raw' }))
    const p = computeDeckProfile([impresa], getCard)
    expect(p.raw).toBe(1)
    expect(p.smackdown).toBe(0)
  })

  it('ids desconocidos no rompen el cálculo', () => {
    const ok = put(card({ id: 'dp-ok', traits: ['Heel'] }))
    const p = computeDeckProfile([ok, 'id-que-no-existe', 'otro-id-raro'], getCard)
    expect(p.total).toBe(3)
    expect(p.heel).toBe(1)
  })

  it('mazo vacío → perfil en ceros', () => {
    expect(computeDeckProfile([], getCard)).toEqual(emptyDeckProfile())
  })
})

describe('deckProfileFromPlayer (recalcula con todas las zonas)', () => {
  it('suma Arsenal, Backlash, mano, ring, ringside y mid-match', () => {
    const raw = put(card({ id: 'dpz-raw', traits: ['Raw'] }))
    const heel = put(card({ id: 'dpz-heel', traits: ['Heel'] }))
    const fan = put(card({ id: 'dpz-fan', traits: ['Fan Favorite!'] }))

    const p = deckProfileFromPlayer(
      {
        arsenal: [raw],
        backlashPre: [heel],
        backlashMid: [fan],
        hand: [raw],
        ringside: [heel],
        ring: [],
        outOfGame: [],
        midmatchPlayed: [fan],
      },
      getCard,
    )
    expect(p.total).toBe(6)
    expect(p.raw).toBe(2) // arsenal + mano
    expect(p.heel).toBe(2) // backlash pre + ringside
    expect(p.fan).toBe(2) // backlash mid + midmatchPlayed
    expect(p.face).toBe(0)
  })

  it('cartas desconocidas no rompen el recálculo', () => {
    const ok = put(card({ id: 'dpz-ok', traits: ['Cheater'] }))
    const p = deckProfileFromPlayer(
      {
        arsenal: [ok, 'id-viejo-que-no-existe'],
        backlashPre: [],
        backlashMid: [],
        hand: [],
        ringside: [],
        ring: [],
        outOfGame: [],
        midmatchPlayed: [],
      },
      getCard,
    )
    expect(p.total).toBe(2)
    expect(p.cheater).toBe(1)
  })
})

describe('newGame calcula el perfil del mazo inicial', () => {
  it('guarda deckProfile en cada jugador con el Arsenal completo', () => {
    // Cartas reales del catálogo: Bait Opponent es Heel, Spit at Opponent
    // no tiene traits de construcción.
    const g = newGame({
      players: [
        {
          name: 'Ana',
          superstarId: 'mankind',
          arsenal: ['bait-opponent', 'gen-spit-at-opponent'],
          backlashPre: [],
          backlashMid: [],
        },
        {
          name: 'Luis',
          superstarId: 'kurt-angle',
          arsenal: ['gen-spit-at-opponent'],
          backlashPre: [],
          backlashMid: [],
        },
      ],
    })

    const a = g.players[0]!.deckProfile
    expect(a).toBeDefined()
    expect(a!.total).toBe(2)
    expect(a!.heel).toBe(1)
    expect(a!.face).toBe(0)
    expect(a!.raw).toBe(0)
    expect(a!.smackdown).toBe(0)

    const b = g.players[1]!.deckProfile
    expect(b!.total).toBe(1)
    expect(b!.heel).toBe(0)
  })

  it('incluye las cartas del Backlash deck en el perfil (Arsenal + Backlash)', () => {
    // Banned from Ringside es SmackDown! y Pre-match: sin el Backlash, el
    // perfil diría "Sin marca".
    const g = newGame({
      players: [
        {
          name: 'Ana',
          superstarId: 'kurt-angle',
          arsenal: ['gen-spit-at-opponent'],
          backlashPre: ['banned-from-ringside'],
          backlashMid: [],
        },
      ],
    })
    const p = g.players[0]!.deckProfile!
    expect(p.total).toBe(2) // Arsenal + Backlash
    expect(p.smackdown).toBe(1) // viene del Backlash
    expect(p.face).toBe(0)
    expect(p.heel).toBe(0)
  })

  it('el perfil no cambia a medida que se juega (es el mazo con el que se armó)', () => {
    const g = newGame({
      players: [
        {
          name: 'Ana',
          superstarId: 'mankind',
          arsenal: ['bait-opponent', 'gen-spit-at-opponent'],
          backlashPre: [],
          backlashMid: [],
        },
      ],
    })
    const antes = { ...g.players[0]!.deckProfile! }
    g.players[0]!.arsenal = [] // simula robar todo el Arsenal
    g.players[0]!.hand = ['bait-opponent']
    expect(g.players[0]!.deckProfile).toEqual(antes)
  })
})
