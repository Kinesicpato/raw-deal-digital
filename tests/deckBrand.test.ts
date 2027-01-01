import { describe, expect, it } from 'vitest'
import { computeDeckProfile } from '../src/engine/deckProfile'
import { getCard } from '../src/data/cards'

/**
 * Regresión del perfil de mazo: las cartas con logo RAW / SmackDown! impreso
 * en el arte deben contar en la marca (detectadas a mano sobre el arte de
 * public/cards y verificadas visualmente).
 */
describe('deck profile marca', () => {
  it('cuenta cartas Raw en el perfil', () => {
    const p = computeDeckProfile(['highlight-reel', 'highlight-reel', 'the-king-interferes'], getCard)
    expect(p.raw).toBe(3)
    expect(p.smackdown).toBe(0)
  })

  it('cuenta cartas SmackDown en el perfil', () => {
    const p = computeDeckProfile(['banned-from-ringside', 'kurt-suicide-lariat'], getCard)
    expect(p.smackdown).toBe(2)
    expect(p.raw).toBe(0)
  })

  it('las cartas sin logo de marca no cuentan', () => {
    const p = computeDeckProfile(['kurt-ankle-lock'], getCard)
    expect(p.raw).toBe(0)
    expect(p.smackdown).toBe(0)
  })

  it('el mazo de Kurt Angle puede mezclar Raw y SmackDown por la errata, pero el perfil los cuenta por separado', () => {
    const p = computeDeckProfile(
      ['kurt-ankle-lock', 'kurt-hold-on', 'hhh-its-all-about-control'],
      getCard,
    )
    expect(p.raw).toBe(1)
    expect(p.smackdown).toBe(1)
    expect(p.total).toBe(3)
  })
})
