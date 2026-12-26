import { ALL_CARDS } from '../data/cards'
import type { CardDef } from '../data/types'

/**
 * Filtros inteligentes del deckbuilder.
 *
 * Cada grupo (Tipo / Marca / Trait / Logo / Zona) usa OR dentro del grupo y
 * AND entre grupos. Los conteos de cada chip son facetados: muestran cuántas
 * cartas verías si activaras esa opción con el resto de los filtros ya
 * puestos. Un chip con conteo 0 queda deshabilitado.
 *
 * El grupo "Zona" (Pre-match / Mid-match) es solo para la lista del Backlash
 * deck: se muestra con el prop `showZone`.
 */

export type FilterGroup = 'type' | 'brand' | 'trait' | 'logo' | 'zone'

export interface CardFilterState {
  type: string[]
  brand: string[]
  trait: string[]
  logo: string[]
  zone: string[]
}

export const EMPTY_FILTERS: CardFilterState = { type: [], brand: [], trait: [], logo: [], zone: [] }

/** Pseudo-opción del grupo logo: cartas sin ningún logo de superestrella. */
export const GENERIC_LOGO = '__generic__'

/* ── Opciones ─────────────────────────────────────────────────────── */

export const TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Maneuver', label: 'Maniobra' },
  { value: 'Reversal', label: 'Reversal' },
  { value: 'Action', label: 'Action' },
  { value: 'Hybrid', label: 'Híbrida' },
  { value: 'Superstar', label: 'Superestrella' },
]

export const BRAND_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Raw', label: 'Raw' },
  { value: 'SmackDown', label: 'SmackDown!' },
]

/** Zona del Backlash deck (solo cartas con `backlash`). */
export const ZONE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Pre-match', label: 'Pre-match' },
  { value: 'Mid-match', label: 'Mid-match' },
]

export const TRAIT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Chain', label: 'Chain' },
  { value: 'Set-up', label: 'Set-up' },
  { value: 'Foreign Object', label: 'Foreign Object' },
  { value: 'Run-in', label: 'Run-in' },
  { value: 'Special', label: 'Special' },
  { value: 'Multi', label: 'Multi' },
  { value: 'Volley', label: 'Volley' },
  { value: 'Heat', label: 'Heat' },
  { value: 'Active', label: 'Active' },
  { value: 'Permanent', label: 'Permanent' },
  { value: 'Unique', label: 'Unique' },
  { value: 'Universally Unique', label: 'Universally Unique' },
  { value: 'Restricted Modification', label: 'Restricted Modification' },
  { value: 'Face', label: 'Face' },
  { value: 'Heel', label: 'Heel' },
  { value: 'Throwback', label: 'Throwback' },
  { value: 'Cheater', label: 'Cheater' },
  { value: 'Fan Favorite!', label: 'Fan Favorite!' },
  { value: 'Ace', label: 'Ace' },
  { value: 'Survivor Series', label: 'Survivor Series' },
  { value: 'Bash', label: 'Bash' },
]

/** Logos pedidos, con su clave canónica (ver `normalizeLogo`). */
export const LOGO_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'kurt-angle', label: 'Kurt Angle' },
  { value: 'your-freaking-hero', label: 'Your Freaking Hero' },
  { value: 'mankind', label: 'Mankind' },
  { value: 'cactus-jack', label: 'Cactus Jack' },
  { value: 'rvd', label: 'Rob Van Dam' },
  { value: 'jericho', label: 'Chris Jericho' },
  { value: 'kane', label: 'Kane' },
  { value: 'booker-t', label: 'Booker T' },
  { value: 'triple-h', label: 'Triple H' },
  { value: 'edge', label: 'Edge' },
  { value: 'shelton-benjamin', label: 'Shelton Benjamin' },
  { value: 'chyna', label: 'Chyna' },
  { value: 'the-rock', label: 'The Rock' },
  { value: 'mr-pay-per-view', label: 'Mr. Pay-Per-View' },
]

/** Alias de logos (los datos mezclan `rvd`/`RVD`, `Kane`/`kane`, `HHH`/`triple-h`…). */
const LOGO_ALIAS: Record<string, string> = {
  'kurt-angle': 'kurt-angle',
  angle: 'kurt-angle',
  'your-freaking-hero': 'your-freaking-hero',
  'freaking hero': 'your-freaking-hero',
  yfh: 'your-freaking-hero',
  mankind: 'mankind',
  'cactus-jack': 'cactus-jack',
  'rob van dam': 'rvd',
  rvd: 'rvd',
  'chris jericho': 'jericho',
  jericho: 'jericho',
  kane: 'kane',
  'booker-t': 'booker-t',
  'triple-h': 'triple-h',
  hhh: 'triple-h',
  edge: 'edge',
  'shelton-benjamin': 'shelton-benjamin',
  chyna: 'chyna',
  'the-rock': 'the-rock',
  rock: 'the-rock',
  'mr. pay-per-view': 'mr-pay-per-view',
  'mr pay-per-view': 'mr-pay-per-view',
  'mr-pay-per-view': 'mr-pay-per-view',
  'pay-per-view': 'mr-pay-per-view',
  ppv: 'mr-pay-per-view',
}

/** Normaliza un valor crudo de `card.superstar` a su clave canónica. */
export function normalizeLogo(raw: string): string {
  const k = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  const kebab = k.replace(/\s+/g, '-')
  return LOGO_ALIAS[k] ?? LOGO_ALIAS[kebab] ?? kebab
}

/** Logos canónicos de una carta (vacío = genérica). */
export function cardLogos(c: CardDef): string[] {
  return [...new Set((c.superstar ?? []).map(normalizeLogo))]
}

/** Logos que existen en el catálogo pero no están en la lista pedida. */
export const EXTRA_LOGO_OPTIONS: Array<{ value: string; label: string }> = (() => {
  const requested = new Set(LOGO_OPTIONS.map((o) => o.value))
  const variants = new Map<string, Map<string, number>>() // canonical -> crudo -> n
  for (const c of ALL_CARDS) {
    for (const raw of c.superstar ?? []) {
      const canon = normalizeLogo(raw)
      const counts = variants.get(canon) ?? new Map<string, number>()
      counts.set(raw, (counts.get(raw) ?? 0) + 1)
      variants.set(canon, counts)
    }
  }
  const out: Array<{ value: string; label: string; n: number }> = []
  for (const [canon, counts] of variants) {
    if (requested.has(canon)) continue
    let best = canon
    let bestN = -1
    for (const [raw, n] of counts) {
      if (n > bestN) {
        best = raw
        bestN = n
      }
    }
    out.push({ value: canon, label: best, n: bestN })
  }
  out.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
  return out.map(({ value, label }) => ({ value, label }))
})()

/* ── Matching ─────────────────────────────────────────────────────── */

/** Marca inteligente: `brand` si está, si no la que declara el trait. */
export function smartBrand(c: CardDef): string | null {
  if (c.brand) return c.brand
  const traits = (c.traits ?? []).map((t) => t.toLowerCase())
  if (traits.includes('raw')) return 'Raw'
  if (traits.includes('smackdown')) return 'SmackDown'
  return null
}

/** ¿La carta cumple la opción dada dentro de su grupo? */
export function matchOption(c: CardDef, group: FilterGroup, option: string): boolean {
  switch (group) {
    case 'type': {
      if (option === 'Hybrid') return c.type === 'Hybrid'
      if (option === 'Superstar') return c.type === 'Superstar'
      return c.type === option || (c.extraTypes ?? []).includes(option as CardDef['type'])
    }
    case 'brand':
      return smartBrand(c) === option
    case 'zone':
      return c.backlash === option
    case 'trait': {
      const want = option.toLowerCase()
      return (c.traits ?? []).some((t) => t.toLowerCase() === want)
    }
    case 'logo': {
      const logos = cardLogos(c)
      return option === GENERIC_LOGO ? logos.length === 0 : logos.includes(option)
    }
  }
}

function matchesExcept(c: CardDef, f: CardFilterState, skip?: FilterGroup): boolean {
  for (const g of ['type', 'brand', 'zone', 'trait', 'logo'] as FilterGroup[]) {
    if (g === skip) continue
    const sel = f[g]
    if (sel.length === 0) continue
    if (!sel.some((o) => matchOption(c, g, o))) return false
  }
  return true
}

/** AND entre grupos, OR dentro de cada grupo. */
export function matchesFilters(c: CardDef, f: CardFilterState): boolean {
  return matchesExcept(c, f)
}

/**
 * Conteo facetado: cartas del `pool` (ya filtrado por búsqueda) que pasarían
 * con el resto de los grupos activos + esta opción del grupo indicado.
 */
export function countFacet(pool: CardDef[], f: CardFilterState, group: FilterGroup, option: string): number {
  let n = 0
  for (const c of pool) {
    if (matchesExcept(c, f, group) && matchOption(c, group, option)) n++
  }
  return n
}

export function activeFilterCount(f: CardFilterState): number {
  return f.type.length + f.brand.length + f.trait.length + f.logo.length + f.zone.length
}

/** Agrega/quita una opción (inmutando el estado). */
export function toggleFilter(f: CardFilterState, group: FilterGroup, option: string): CardFilterState {
  const sel = f[group]
  const next = sel.includes(option) ? sel.filter((v) => v !== option) : [...sel, option]
  return { ...f, [group]: next }
}

/* ── UI ───────────────────────────────────────────────────────────── */

function Chip({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={'tab' + (active ? ' active' : '')}
      disabled={!active && count === 0}
      title={count === 0 && !active ? 'Sin cartas con esta opción' : `${count} cartas`}
      onClick={onClick}
    >
      {label} <span className="tab-count">{count}</span>
    </button>
  )
}

export function CardFilters({
  pool,
  filters,
  onChange,
  showZone = false,
}: {
  /** Cartas ya filtradas por búsqueda (base de los conteos facetados). */
  pool: CardDef[]
  filters: CardFilterState
  onChange: (f: CardFilterState) => void
  /** Muestra el grupo Zona (Pre-match / Mid-match) — lista del Backlash. */
  showZone?: boolean
}) {
  const renderGroup = (
    title: string,
    group: FilterGroup,
    options: Array<{ value: string; label: string }>,
  ) => (
    <div className="fgroup" key={group}>
      <div className="fgroup-title">{title}</div>
      <div className="chiprow">
        {options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            count={countFacet(pool, filters, group, o.value)}
            active={filters[group].includes(o.value)}
            onClick={() => onChange(toggleFilter(filters, group, o.value))}
          />
        ))}
      </div>
    </div>
  )

  return (
    <div className="cardfilters">
      {showZone && renderGroup('Zona', 'zone', ZONE_OPTIONS)}
      {renderGroup('Tipo', 'type', TYPE_OPTIONS)}
      {renderGroup('Marca', 'brand', BRAND_OPTIONS)}
      {renderGroup('Trait', 'trait', TRAIT_OPTIONS)}
      {renderGroup(
        'Logo de superestrella',
        'logo',
        [{ value: GENERIC_LOGO, label: 'Genérico (sin logo)' }, ...LOGO_OPTIONS, ...EXTRA_LOGO_OPTIONS],
      )}
    </div>
  )
}
