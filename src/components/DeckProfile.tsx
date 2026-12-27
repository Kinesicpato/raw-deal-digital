import type { DeckProfile } from '../engine/deckProfile'
import { canPackFaceAndHeel } from '../engine/rules'

/**
 * Perfil de construcción del mazo de un jugador en la pantalla de juego:
 * solo la IDENTIFICACIÓN del perfil (sin conteos), para ver de un vistazo si
 * el mazo es coherente con las reglas de construcción:
 *
 *   "Heel/SmackDown!, Fan Favorite!"
 *
 * Alineación (Face/Heel), marca (Raw/SmackDown!) y los traits con regla
 * (Cheater, Fan Favorite!, BASH). Lo que mezcla reglas se resalta en rojo —
 * Face/Heel solo cuenta como violación si la Superstar no puede mezclar
 * (solo Kurt Angle puede, por la errata del FAQ).
 *
 * Se muestra debajo de la carta de la Superstar en el panel de cada jugador,
 * así todos ven el perfil sin tener que abrir el mazo.
 */
export function DeckProfileChips({
  profile,
  superstarId,
}: {
  profile?: DeckProfile
  superstarId?: string
}) {
  if (!profile || profile.total === 0) return null

  type Chip = { label: string; title: string; danger?: boolean; muted?: boolean }
  const chips: Chip[] = []

  // Alineación y marca del mazo, en un solo chip ("Heel/SmackDown!").
  const bothAlign = profile.face > 0 && profile.heel > 0
  const bothBrands = profile.raw > 0 && profile.smackdown > 0
  const align = bothAlign ? 'Face/Heel' : profile.face > 0 ? 'Face' : profile.heel > 0 ? 'Heel' : null
  const brand = bothBrands ? 'Raw/SmackDown!' : profile.raw > 0 ? 'Raw' : profile.smackdown > 0 ? 'SmackDown!' : null
  const alignIllegal = bothAlign && !canPackFaceAndHeel({ id: superstarId })
  const incoherente = alignIllegal || bothBrands

  if (align && brand) {
    chips.push({
      label: `${align}/${brand}`,
      title: incoherente
        ? 'El mazo mezcla reglas de construcción (no cumple)'
        : 'Alineación y marca del mazo',
      danger: incoherente,
    })
  } else {
    if (align) {
      chips.push({
        label: align,
        title: alignIllegal
          ? 'El mazo mezcla Face y Heel y esta Superstar no puede (solo Kurt Angle, errata del FAQ)'
          : `Alineación del mazo: ${align}`,
        danger: alignIllegal,
      })
    }
    if (brand) {
      chips.push({
        label: brand,
        title: bothBrands ? 'El mazo mezcla Raw y SmackDown! (no cumple)' : `Marca del mazo: ${brand}`,
        danger: bothBrands,
      })
    }
  }

  // Traits con regla de construcción, sin conteos.
  const cheaterFan = profile.cheater > 0 && profile.fan > 0
  if (cheaterFan) {
    chips.push({
      label: 'Cheater + Fan Favorite!',
      title: 'El mazo mezcla Cheater y Fan Favorite! (no cumple)',
      danger: true,
    })
  } else {
    if (profile.cheater > 0) chips.push({ label: 'Cheater', title: 'El mazo tiene cartas Cheater' })
    if (profile.fan > 0) chips.push({ label: 'Fan Favorite!', title: 'El mazo tiene cartas Fan Favorite!' })
  }
  if (profile.bash > 0) {
    chips.push({
      label: 'BASH',
      title: 'El mazo tiene cartas BASH (con ellas no se packean genéricas Face/Heel/Raw/SmackDown!/Chain/Heat/Volley)',
    })
  }

  if (chips.length === 0) {
    chips.push({ label: 'Sin reglas de construcción', title: 'El mazo no tiene traits ni marca con regla', muted: true })
  }

  return (
    <div className="deck-profile" title="Perfil de construcción del mazo: alineación, marca, Cheater, Fan Favorite! y BASH">
      <span className="deck-profile-label">Perfil</span>
      {chips.map((c) => (
        <span
          key={c.label}
          className={`stat-chip${c.danger ? ' deck-profile-danger' : ''}${c.muted ? ' deck-profile-muted' : ''}`}
        >
          {c.label}
        </span>
      ))}
    </div>
  )
}
