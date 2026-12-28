/**
 * Perfil de construcción del mazo de un jugador.
 *
 * Se calcula UNA VEZ con el mazo completo con el que se armó (Arsenal +
 * Backlash, en `newGame`) y viaja en el estado del juego, para que todos los
 * jugadores vean en la pantalla de partida las características con reglas de
 * construcción: alineación (Face / Heel), marca (Raw / SmackDown!), Cheater,
 * Fan Favorite! y BASH.
 */
import type { CardDef } from '../data/types'
import { cardBrand } from './rules'

export interface DeckProfile {
  /** Cartas del Arsenal con el que se armó el mazo. */
  total: number
  face: number
  heel: number
  raw: number
  smackdown: number
  cheater: number
  fan: number
  bash: number
}

export function emptyDeckProfile(): DeckProfile {
  return { total: 0, face: 0, heel: 0, raw: 0, smackdown: 0, cheater: 0, fan: 0, bash: 0 }
}

/**
 * Cuenta las características de construcción de cada carta del mazo. Los ids
 * desconocidos se ignoran (un mazo importado puede traer cartas que ya no
 * existen en el catálogo).
 */
export function computeDeckProfile(ids: string[], getCard: (id: string) => CardDef): DeckProfile {
  const p = emptyDeckProfile()
  p.total = ids.length
  for (const id of ids) {
    let c: CardDef
    try {
      c = getCard(id)
    } catch {
      continue
    }
    const traits = c.traits ?? []
    if (traits.includes('Face')) p.face++
    if (traits.includes('Heel')) p.heel++
    const brand = cardBrand(c)
    if (brand === 'Raw') p.raw++
    else if (brand === 'SmackDown') p.smackdown++
    if (traits.includes('Cheater')) p.cheater++
    if (traits.includes('Fan Favorite!')) p.fan++
    if (traits.includes('Bash')) p.bash++
  }
  return p
}

/** Zonas de un jugador que contienen sus cartas. */
interface PlayerZones {
  arsenal: string[]
  ringside: string[]
  ring: string[]
  hand: string[]
  outOfGame: string[]
  midmatchPlayed: string[]
  backlashPre: string[]
  backlashMid: string[]
}

/**
 * Recalcula el perfil con TODAS las zonas del jugador. Se usa para partidas
 * creadas con un código anterior (el perfil no existía o solo contemplaba el
 * Arsenal) y cuando el estado llega de un host que no tiene el campo: así el
 * panel siempre identifica el mazo completo y su Backlash, sin importar la
 * Superstar.
 */
export function deckProfileFromPlayer(p: PlayerZones, getCard: (id: string) => CardDef): DeckProfile {
  return computeDeckProfile(
    [
      ...p.arsenal,
      ...p.backlashPre,
      ...p.backlashMid,
      ...p.hand,
      ...p.ringside,
      ...p.ring,
      ...p.outOfGame,
      ...p.midmatchPlayed,
    ],
    getCard,
  )
}
