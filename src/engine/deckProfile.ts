/**
 * Perfil de construcción del mazo de un jugador.
 *
 * Se calcula UNA VEZ con el Arsenal completo con el que se armó el mazo (en
 * `newGame`) y viaja en el estado del juego, para que todos los jugadores
 * vean en la pantalla de partida las características de construcción: marca
 * (Raw / SmackDown!), alineación (Face / Heel), Cheater, Fan Favorite!,
 * BASH, Unique y Set-up.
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
  unique: number
  setup: number
}

export function emptyDeckProfile(): DeckProfile {
  return { total: 0, face: 0, heel: 0, raw: 0, smackdown: 0, cheater: 0, fan: 0, bash: 0, unique: 0, setup: 0 }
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
    if (traits.includes('Unique') || traits.includes('Universally Unique')) p.unique++
    if (traits.includes('Set-up')) p.setup++
  }
  return p
}
