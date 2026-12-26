import { describe, expect, it } from 'vitest'
import {
  EMPTY_FILTERS,
  GENERIC_LOGO,
  TRAIT_OPTIONS,
  activeFilterCount,
  countFacet,
  matchOption,
  matchesFilters,
  normalizeLogo,
  smartBrand,
  toggleFilter,
  type CardFilterState,
} from '../src/components/CardFilters'
import { ALL_CARDS } from '../src/data/cards'
import type { CardDef } from '../src/data/types'

const mk = (over: Partial<CardDef>): CardDef => ({
  id: 'test-card',
  name: 'Test Card',
  type: 'Maneuver',
  fortitude: 0,
  damage: 0,
  text: '',
  ...over,
})

const f = (over: Partial<CardFilterState>): CardFilterState => ({ ...EMPTY_FILTERS, ...over })

describe('matching por tipo (híbridos)', () => {
  const hybrid = mk({ type: 'Maneuver', extraTypes: ['Reversal'] })

  it('una híbrida Maniobra+Reversal pasa por ambos filtros de tipo', () => {
    expect(matchesFilters(hybrid, f({ type: ['Maneuver'] }))).toBe(true)
    expect(matchesFilters(hybrid, f({ type: ['Reversal'] }))).toBe(true)
    expect(matchesFilters(hybrid, f({ type: ['Action'] }))).toBe(false)
  })

  it('OR dentro del grupo de tipo', () => {
    expect(matchesFilters(mk({ type: 'Action' }), f({ type: ['Maneuver', 'Action'] }))).toBe(true)
  })

  it('AND entre grupos: tipo + trait', () => {
    const c = mk({ type: 'Reversal', traits: ['Chain'] })
    expect(matchesFilters(c, f({ type: ['Reversal'], trait: ['Chain'] }))).toBe(true)
    expect(matchesFilters(c, f({ type: ['Reversal'], trait: ['Heat'] }))).toBe(false)
    expect(matchesFilters(mk({ type: 'Reversal', traits: ['Heat'] }), f({ type: ['Reversal'], trait: ['Chain'] }))).toBe(false)
  })

  it('Híbrida/Superstar solo matchean su tipo principal', () => {
    expect(matchesFilters(mk({ type: 'Hybrid' }), f({ type: ['Hybrid'] }))).toBe(true)
    expect(matchesFilters(mk({ type: 'Maneuver' }), f({ type: ['Hybrid'] }))).toBe(false)
    expect(matchesFilters(mk({ type: 'Superstar' }), f({ type: ['Superstar'] }))).toBe(true)
  })
})

describe('marca inteligente', () => {
  it('usa brand cuando existe', () => {
    expect(smartBrand(mk({ brand: 'Raw' }))).toBe('Raw')
  })

  it('hereda la marca del trait cuando brand es undefined', () => {
    expect(smartBrand(mk({ traits: ['SmackDown'] }))).toBe('SmackDown')
    expect(smartBrand(mk({ traits: ['Raw'] }))).toBe('Raw')
    expect(smartBrand(mk({}))).toBeNull()
  })

  it('filtra por la marca heredada del trait', () => {
    expect(matchesFilters(mk({ traits: ['SmackDown'] }), f({ brand: ['SmackDown'] }))).toBe(true)
    expect(matchesFilters(mk({ traits: ['SmackDown'] }), f({ brand: ['Raw'] }))).toBe(false)
  })
})

describe('traits', () => {
  it('coincide sin importar mayúsculas/minúsculas', () => {
    expect(matchesFilters(mk({ traits: ['Fan Favorite!'] }), f({ trait: ['fan favorite!'] }))).toBe(true)
  })

  it('OR dentro del grupo de traits', () => {
    const c = mk({ traits: ['Chain', 'Throwback'] })
    expect(matchesFilters(c, f({ trait: ['Heat', 'Throwback'] }))).toBe(true)
    expect(matchesFilters(c, f({ trait: ['Heat', 'Cheater'] }))).toBe(false)
  })
})

describe('logo de superestrella', () => {
  it('normaliza alias de logos (RVD, HHH, mayúculas, espacios)', () => {
    expect(normalizeLogo('RVD')).toBe('rvd')
    expect(normalizeLogo('rvd')).toBe('rvd')
    expect(normalizeLogo('Rob Van Dam')).toBe('rvd')
    expect(normalizeLogo('HHH')).toBe('triple-h')
    expect(normalizeLogo('Triple H')).toBe('triple-h')
    expect(normalizeLogo('Kane')).toBe('kane')
    expect(normalizeLogo('Kurt Angle')).toBe('kurt-angle')
    expect(normalizeLogo('Shelton Benjamin')).toBe('shelton-benjamin')
    expect(normalizeLogo('The Rock')).toBe('the-rock')
    expect(normalizeLogo('Mr. Pay-Per-View')).toBe('mr-pay-per-view')
  })

  it('una carta con logo crudo "RVD" pasa el filtro "rvd"', () => {
    expect(matchesFilters(mk({ superstar: ['RVD'] }), f({ logo: ['rvd'] }))).toBe(true)
    expect(matchesFilters(mk({ superstar: ['rvd'] }), f({ logo: ['rvd'] }))).toBe(true)
    expect(matchesFilters(mk({ superstar: ['kane'] }), f({ logo: ['rvd'] }))).toBe(false)
  })

  it('las cartas genéricas pasan por "__generic__" y no por un logo', () => {
    const gen = mk({})
    const logoed = mk({ superstar: ['Edge'] })
    expect(matchOption(gen, 'logo', GENERIC_LOGO)).toBe(true)
    expect(matchOption(logoed, 'logo', GENERIC_LOGO)).toBe(false)
    expect(matchesFilters(gen, f({ logo: [GENERIC_LOGO] }))).toBe(true)
    expect(matchesFilters(logoed, f({ logo: [GENERIC_LOGO] }))).toBe(false)
  })
})

describe('conteos facetados', () => {
  const pool = [
    mk({ id: 'a', type: 'Maneuver', traits: ['Chain'], superstar: ['rvd'] }),
    mk({ id: 'b', type: 'Maneuver', traits: ['Heat'] }),
    mk({ id: 'c', type: 'Action', traits: ['Chain'], superstar: ['kane'] }),
    mk({ id: 'd', type: 'Reversal' }),
  ]

  it('ignora el propio grupo y aplica el resto', () => {
    // Con trait Chain activo: Maniobra=1 (a), Action=1 (c), Reversal=0.
    const state = f({ trait: ['Chain'] })
    expect(countFacet(pool, state, 'type', 'Maneuver')).toBe(1)
    expect(countFacet(pool, state, 'type', 'Action')).toBe(1)
    expect(countFacet(pool, state, 'type', 'Reversal')).toBe(0)
    // En el grupo trait, el tipo activo se respeta: "Chain" sigue en 2 y
    // "Heat" muestra cuántas habría si se cambiara la opción (carta b = 1).
    expect(countFacet(pool, state, 'trait', 'Chain')).toBe(2)
    expect(countFacet(pool, state, 'trait', 'Heat')).toBe(1)
  })

  it('cuenta por logo y genérico', () => {
    expect(countFacet(pool, EMPTY_FILTERS, 'logo', 'rvd')).toBe(1)
    expect(countFacet(pool, EMPTY_FILTERS, 'logo', 'kane')).toBe(1)
    expect(countFacet(pool, EMPTY_FILTERS, 'logo', GENERIC_LOGO)).toBe(2)
  })
})

describe('estado de filtros', () => {
  it('toggleFilter agrega y quita sin mutar el estado anterior', () => {
    const one = toggleFilter(EMPTY_FILTERS, 'trait', 'Chain')
    expect(one).toEqual(f({ trait: ['Chain'] }))
    expect(EMPTY_FILTERS.trait).toEqual([])
    const two = toggleFilter(one, 'trait', 'Heat')
    expect(two.trait).toEqual(['Chain', 'Heat'])
    expect(one.trait).toEqual(['Chain'])
    expect(toggleFilter(two, 'trait', 'Chain').trait).toEqual(['Heat'])
  })

  it('activeFilterCount suma los cuatro grupos', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
    expect(activeFilterCount(f({ type: ['Maneuver'], logo: [GENERIC_LOGO, 'rvd'] }))).toBe(3)
  })

  it('sin filtros activos todo pasa', () => {
    expect(matchesFilters(mk({ type: 'Action' }), EMPTY_FILTERS)).toBe(true)
  })
})

describe('filtro BASH (catálogo real)', () => {
  const conBash = ALL_CARDS.filter((c) => (c.traits ?? []).some((t) => t.toLowerCase() === 'bash'))

  it('las cartas con trait Bash existen en el catálogo', () => {
    expect(conBash.length).toBeGreaterThanOrEqual(3)
    expect(conBash.map((c) => c.name)).toContain('BASH Punch')
    expect(conBash.map((c) => c.name)).toContain('BASH Headlock')
  })

  it('el chip Bash está en las opciones de trait', () => {
    expect(TRAIT_OPTIONS.some((o) => o.value === 'Bash')).toBe(true)
  })

  it('matchOption y matchesFilters encuentran las cartas Bash', () => {
    for (const c of conBash) {
      expect(matchOption(c, 'trait', 'Bash')).toBe(true)
      expect(matchesFilters(c, { ...EMPTY_FILTERS, trait: ['Bash'] })).toBe(true)
    }
    // Una carta sin el trait no pasa el filtro.
    const sinBash = ALL_CARDS.find((c) => c.type === 'Action' && !(c.traits ?? []).includes('Bash'))
    expect(sinBash).toBeTruthy()
    expect(matchesFilters(sinBash!, { ...EMPTY_FILTERS, trait: ['Bash'] })).toBe(false)
  })

  it('el conteo facetado coincide con las cartas del catálogo', () => {
    expect(countFacet(ALL_CARDS, EMPTY_FILTERS, 'trait', 'Bash')).toBe(conBash.length)
  })
})

describe('filtro Zona (Backlash deck)', () => {
  const pre = mk({ backlash: 'Pre-match' })
  const mid = mk({ backlash: 'Mid-match' })
  const normal = mk({})

  it('matchOption distingue Pre-match y Mid-match', () => {
    expect(matchOption(pre, 'zone', 'Pre-match')).toBe(true)
    expect(matchOption(pre, 'zone', 'Mid-match')).toBe(false)
    expect(matchOption(mid, 'zone', 'Mid-match')).toBe(true)
    expect(matchOption(normal, 'zone', 'Pre-match')).toBe(false)
  })

  it('AND entre zona y el resto de los grupos', () => {
    expect(matchesFilters(pre, f({ zone: ['Pre-match'] }))).toBe(true)
    expect(matchesFilters(mid, f({ zone: ['Pre-match'] }))).toBe(false)
    expect(matchesFilters(mk({ backlash: 'Pre-match', traits: ['Heat'] }), f({ zone: ['Pre-match'], trait: ['Heat'] }))).toBe(true)
    expect(matchesFilters(mk({ backlash: 'Pre-match', traits: ['Chain'] }), f({ zone: ['Pre-match'], trait: ['Heat'] }))).toBe(false)
    // Una carta normal (sin backlash) no pasa el filtro de zona.
    expect(matchesFilters(normal, f({ zone: ['Pre-match'] }))).toBe(false)
  })

  it('OR dentro del grupo de zona', () => {
    expect(matchesFilters(pre, f({ zone: ['Pre-match', 'Mid-match'] }))).toBe(true)
    expect(matchesFilters(mid, f({ zone: ['Pre-match', 'Mid-match'] }))).toBe(true)
  })

  it('activeFilterCount incluye la zona', () => {
    expect(activeFilterCount(f({ zone: ['Pre-match'], trait: ['Heat'] }))).toBe(2)
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
    expect(EMPTY_FILTERS.zone).toEqual([])
  })

  it('catálogo real: el pool del backlash se filtra por zona', () => {
    const pool = ALL_CARDS.filter((c) => c.backlash)
    expect(pool.length).toBeGreaterThan(0)
    const prePool = pool.filter((c) => matchesFilters(c, f({ zone: ['Pre-match'] })))
    const midPool = pool.filter((c) => matchesFilters(c, f({ zone: ['Mid-match'] })))
    expect(prePool.length).toBeGreaterThan(0)
    expect(prePool.every((c) => c.backlash === 'Pre-match')).toBe(true)
    expect(midPool.length).toBeGreaterThan(0)
    expect(midPool.every((c) => c.backlash === 'Mid-match')).toBe(true)
    // El conteo facetado del chip coincide con el resultado.
    expect(countFacet(pool, EMPTY_FILTERS, 'zone', 'Pre-match')).toBe(prePool.length)
    expect(countFacet(pool, EMPTY_FILTERS, 'zone', 'Mid-match')).toBe(midPool.length)
  })
})
