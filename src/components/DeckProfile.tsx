import type { DeckProfile } from '../engine/deckProfile'

/**
 * Perfil de construcción del mazo de un jugador en la pantalla de juego:
 * marca (Raw / SmackDown!), alineación (Face / Heel), Cheater, Fan
 * Favorite!, BASH, Unique y Set-up, según cómo se armó el Arsenal.
 *
 * Se muestra debajo de la carta de la Superstar en el panel de cada jugador,
 * así todos ven el perfil sin tener que abrir el mazo.
 */
export function DeckProfileChips({ profile }: { profile?: DeckProfile }) {
  if (!profile || profile.total === 0) return null

  type Chip = { label: string; title: string; danger?: boolean; muted?: boolean }
  const chips: Chip[] = []

  // Alineación del mazo (mezcla = regla violada al construir).
  const bothAlign = profile.face > 0 && profile.heel > 0
  if (bothAlign) {
    chips.push({
      label: `Face ${profile.face} / Heel ${profile.heel}`,
      title: 'El mazo mezcla cartas Face y Heel',
      danger: true,
    })
  } else if (profile.face > 0) {
    chips.push({ label: `Face ${profile.face}`, title: 'Mazo Face (cartas con el trait Face)' })
  } else if (profile.heel > 0) {
    chips.push({ label: `Heel ${profile.heel}`, title: 'Mazo Heel (cartas con el trait Heel)' })
  } else {
    chips.push({ label: 'Sin alineación', title: 'El mazo no tiene cartas Face ni Heel', muted: true })
  }

  // Marca del mazo.
  const bothBrands = profile.raw > 0 && profile.smackdown > 0
  if (bothBrands) {
    chips.push({
      label: `Raw ${profile.raw} / SmackDown! ${profile.smackdown}`,
      title: 'El mazo mezcla cartas Raw y SmackDown!',
      danger: true,
    })
  } else if (profile.raw > 0) {
    chips.push({ label: `Raw ${profile.raw}`, title: 'Mazo Raw' })
  } else if (profile.smackdown > 0) {
    chips.push({ label: `SmackDown! ${profile.smackdown}`, title: 'Mazo SmackDown!' })
  } else {
    chips.push({ label: 'Sin marca', title: 'El mazo no tiene cartas Raw ni SmackDown!', muted: true })
  }

  if (profile.cheater > 0) {
    chips.push({ label: `Cheater ${profile.cheater}`, title: 'Cartas con el trait Cheater' })
  }
  if (profile.fan > 0) {
    chips.push({ label: `Fan Favorite! ${profile.fan}`, title: 'Cartas con el trait Fan Favorite!' })
  }
  if (profile.bash > 0) {
    chips.push({ label: `BASH ${profile.bash}`, title: 'Cartas con el trait BASH' })
  }
  if (profile.unique > 0) {
    chips.push({ label: `Unique ${profile.unique}`, title: 'Cartas Unique / Universally Unique' })
  }
  if (profile.setup > 0) {
    chips.push({ label: `Set-up ${profile.setup}`, title: 'Cartas con el trait Set-up' })
  }

  return (
    <div className="deck-profile" title={`Perfil de construcción del mazo · ${profile.total} cartas en el Arsenal inicial`}>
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
