import { describe, expect, it } from 'vitest'
import {
  canPackFaceAndHeel,
  cardBrand,
  getCopiesLimit,
  motivoDeBloqueoArsenal,
  motivoDeBloqueoBacklash,
  validateBacklashDeck,
  validateDeck,
} from '../src/engine/rules'
import type { CardDef } from '../src/data/types'

/**
 * Reglas de construcción según el rulebook v17 y el FAQ oficial (omnifaq):
 * mezcla Raw/SmackDown, Face/Heel (solo Kurt Angle), Cheater/Fan Favorite!,
 * Unique por título (Throwback + original), límites del Backlash.
 */

const card = (over: Partial<CardDef> & { id: string }): CardDef => ({
  name: over.id,
  type: 'Action',
  fortitude: 0,
  damage: 0,
  text: '',
  ...over,
})

type FakeSuperstar = {
  name: string
  alignment: 'Face' | 'Heel' | 'Both'
  gender: string
  brand: string | null
  abilityText?: string
}

const SUPERSTARS: Record<string, FakeSuperstar> = {
  'kurt-angle': { name: 'Kurt Angle', alignment: 'Both', gender: 'male', brand: null },
  mankind: { name: 'Mankind', alignment: 'Both', gender: 'male', brand: null },
  edge: { name: 'Edge', alignment: 'Face', gender: 'male', brand: 'Raw' },
}

const getSuperstar = (id: string): FakeSuperstar => SUPERSTARS[id] ?? SUPERSTARS.mankind!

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

describe('cardBrand (marca inteligente)', () => {
  it('usa brand impreso o lo que declara el trait', () => {
    expect(cardBrand(card({ id: 'a', brand: 'Raw' }))).toBe('Raw')
    expect(cardBrand(card({ id: 'b', traits: ['Raw'] }))).toBe('Raw')
    expect(cardBrand(card({ id: 'c', traits: ['SmackDown'] }))).toBe('SmackDown')
    expect(cardBrand(card({ id: 'd' }))).toBeNull()
  })
})

describe('validateDeck: mezcla de marca', () => {
  const raw = put(card({ id: 'raw-1', traits: ['Raw'] }))
  const sd = put(card({ id: 'sd-1', traits: ['SmackDown'] }))
  const neutra = put(card({ id: 'neutra' }))

  it('detecta mezcla Raw + SmackDown! por traits', () => {
    const deck = [...Array(29).fill(neutra), raw, ...Array(30).fill(neutra)]
    expect(validateDeck([...deck, sd], 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'brand')).toBe(true)
  })

  it('no avisa si todas son de la misma marca (o sin marca)', () => {
    const deck = [...Array(59).fill(neutra), raw]
    const res = validateDeck(deck, 'mankind', getCard, getSuperstar)
    expect(res.issues.some((i) => i.code === 'brand')).toBe(false)
  })
})

describe('validateDeck: Face y Heel', () => {
  const face = put(card({ id: 'face-1', traits: ['Face'] }))
  const heel = put(card({ id: 'heel-1', traits: ['Heel'] }))
  const doble = put(card({ id: 'doble-1', traits: ['Face', 'Heel'] }))
  const neutra = put(card({ id: 'neutra-2' }))
  const mix = [...Array(29).fill(neutra), face, ...Array(30).fill(neutra)]

  it('prohibe mezclar Face y Heel para cualquier Superstar salvo Kurt Angle', () => {
    const deck = [...mix, heel]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'face-heel')).toBe(true)
    expect(validateDeck(deck, 'edge', getCard, getSuperstar).issues.some((i) => i.code === 'face-heel')).toBe(true)
  })

  it('Kurt Angle sí puede mezclar Face y Heel (errata del FAQ)', () => {
    const deck = [...mix, heel]
    expect(validateDeck(deck, 'kurt-angle', getCard, getSuperstar).issues.some((i) => i.code === 'face-heel')).toBe(false)
  })

  it('una sola carta con los dos traits no es una mezcla', () => {
    const deck = [...Array(59).fill(neutra), doble]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'face-heel')).toBe(false)
  })

  it('canPackFaceAndHeel: solo Kurt (o habilidad que lo diga)', () => {
    expect(canPackFaceAndHeel({ id: 'kurt-angle' })).toBe(true)
    expect(canPackFaceAndHeel({ id: 'mankind' })).toBe(false)
    expect(canPackFaceAndHeel({ id: 'x', abilityText: 'You can pack both Face and Heel cards.' })).toBe(true)
  })
})

describe('validateDeck: Cheater y Fan Favorite!', () => {
  const cheater = put(card({ id: 'cheater-1', traits: ['Cheater'] }))
  const fan = put(card({ id: 'fan-1', traits: ['Fan Favorite!'] }))
  const neutra = put(card({ id: 'neutra-3' }))

  it('prohibe mezclar Cheater y Fan Favorite!', () => {
    const deck = [...Array(58).fill(neutra), cheater, fan]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'cheater-fan')).toBe(true)
  })

  it('permite una sola de las dos (y junto a Face/Heel)', () => {
    const deck = [...Array(58).fill(neutra), cheater, fan].filter((x) => x !== fan)
    const res = validateDeck([...deck, neutra], 'mankind', getCard, getSuperstar)
    expect(res.issues.some((i) => i.code === 'cheater-fan')).toBe(false)
  })
})

describe('getCopiesLimit y títulos Throwback', () => {
  it('Unique y Universally Unique = 1, incluso siendo Set-up', () => {
    expect(getCopiesLimit(card({ id: 'u1', traits: ['Unique'] }))).toBe(1)
    expect(getCopiesLimit(card({ id: 'u2', traits: ['Unique', 'Set-up'] }))).toBe(1)
    expect(getCopiesLimit(card({ id: 'u3', traits: ['Universally Unique'] }))).toBe(1)
    expect(getCopiesLimit(card({ id: 's1', traits: ['Set-up'] }))).toBe(Infinity)
    expect(getCopiesLimit(card({ id: 'n1' }))).toBe(3)
  })

  it('Throwback + original del mismo título: solo 1 si alguna es Unique', () => {
    const orig = put(card({ id: 'tb-orig', name: 'Figure Four Leg Lock', traits: ['Unique'] }))
    const throw_ = put(card({ id: 'tb-throw', name: 'Figure Four Leg Lock', traits: ['Unique', 'Throwback'] }))
    const deck = [...Array(58).fill(put(card({ id: 'neutra-4' }))), orig, throw_]
    const res = validateDeck(deck, 'mankind', getCard, getSuperstar)
    expect(res.issues.some((i) => i.code === 'unique-title')).toBe(true)
  })

  it('Throwback + original no Unique: hasta 3 en total por título', () => {
    const a = put(card({ id: 'nn-orig', name: 'Body Slam' }))
    const b = put(card({ id: 'nn-throw', name: 'Body Slam', traits: ['Throwback'] }))
    const neutras = Array.from({ length: 57 }, (_, i) => put(card({ id: `nn-n-${i}`, name: `Neutra ${i}` })))
    const res = validateDeck([...neutras, a, a, b], 'mankind', getCard, getSuperstar)
    expect(res.issues.some((i) => i.code === 'unique-title')).toBe(false)
    expect(res.issues.some((i) => i.code === 'max-copies')).toBe(false)
  })
})

describe('validateBacklashDeck', () => {
  const pre1 = put(card({ id: 'bk-pre-1', backlash: 'Pre-match' }))
  const mid1 = put(card({ id: 'bk-mid-1', backlash: 'Mid-match' }))
  const rawPre = put(card({ id: 'bk-pre-raw', backlash: 'Pre-match', traits: ['Raw'] }))
  const neutra = put(card({ id: 'bk-neutra' }))

  it('respeta los límites por Superstar (Kurt admite 12 Mid-match)', () => {
    const kurtOpts = {
      superstarId: 'kurt-angle',
      getSuperstar: () => ({ name: 'Kurt Angle', backlashLimit: { preMatch: 10, midMatch: 12 } }),
    }
    const ok = validateBacklashDeck([], Array(12).fill(mid1), getCard, kurtOpts)
    expect(ok.issues.some((i) => i.code === 'backlash-mid')).toBe(false)
    const malo = validateBacklashDeck([], Array(13).fill(mid1), getCard, kurtOpts)
    expect(malo.issues.some((i) => i.code === 'backlash-mid')).toBe(true)
  })

  it('aplica el límite de copias dentro del Backlash', () => {
    const res = validateBacklashDeck(Array(4).fill(pre1), [], getCard, {})
    expect(res.issues.some((i) => i.code === 'max-copies')).toBe(true)
  })

  it('prohibe Cheater + Fan Favorite! en el Backlash', () => {
    const cheater = put(card({ id: 'bk-cheater', backlash: 'Pre-match', traits: ['Cheater'] }))
    const fan = put(card({ id: 'bk-fan', backlash: 'Pre-match', traits: ['Fan Favorite!'] }))
    const res = validateBacklashDeck([cheater, fan], [], getCard, {})
    expect(res.issues.some((i) => i.code === 'cheater-fan')).toBe(true)
  })

  it('el Backlash debe corresponder al Arsenal en la marca', () => {
    // Arsenal solo SmackDown, Backlash con una carta Raw → mezcla.
    const sdArsenal = Array(60).fill(neutra).map((_, i) => put(card({ id: `sd-a-${i}`, traits: ['SmackDown'] })))
    const res = validateBacklashDeck([rawPre], [], getCard, {
      arsenal: sdArsenal,
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    })
    expect(res.issues.some((i) => i.code === 'brand')).toBe(true)
  })

  it('el Backlash debe corresponder al Arsenal en Face/Heel', () => {
    const faceArsenal = Array(60).fill(0).map((_, i) => put(card({ id: `face-a-${i}`, traits: ['Face'] })))
    const heelBack = put(card({ id: 'bk-heel', backlash: 'Mid-match', traits: ['Heel'] }))
    const res = validateBacklashDeck([], [heelBack], getCard, {
      arsenal: faceArsenal,
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    })
    expect(res.issues.some((i) => i.code === 'face-heel')).toBe(true)

    const kurt = validateBacklashDeck([], [heelBack], getCard, {
      arsenal: faceArsenal,
      superstarId: 'kurt-angle',
      getSuperstar: () => ({ name: 'Kurt Angle' }),
    })
    expect(kurt.issues.some((i) => i.code === 'face-heel')).toBe(false)
  })

  it('sin arsenal no rompe: valida el Backlash por sí mismo', () => {
    const res = validateBacklashDeck([pre1], [mid1], getCard, {})
    expect(res.issues).toEqual([])
  })

  it('no explota con Face+Heel combinados y sin Superstar elegido', () => {
    const face = put(card({ id: 'bk-face', backlash: 'Pre-match', traits: ['Face'] }))
    const heel = put(card({ id: 'bk-heel2', backlash: 'Mid-match', traits: ['Heel'] }))
    expect(() => validateBacklashDeck([face], [heel], getCard, {})).not.toThrow()
    // id desconocido: getSuperstar lanza en los datos reales, no debe romper acá
    expect(() =>
      validateBacklashDeck([face], [heel], getCard, {
        superstarId: 'no-existe',
        getSuperstar: () => {
          throw new Error('Superstar not found')
        },
      }),
    ).not.toThrow()
  })
})

describe('regla BASH (FAQ: con BASH no se packean genéricas Face/Heel/Raw/SmackDown!/Chain/Heat/Volley)', () => {
  const bash = put(card({ id: 'bash-x', traits: ['Multi', 'Bash'] }))
  const neutras = (n: number, prefix: string) =>
    Array.from({ length: n }, (_, i) => put(card({ id: `${prefix}-${i}`, name: `${prefix} ${i}` })))

  const ofensores: Array<[string, Partial<CardDef>]> = [
    ['face', { traits: ['Face'] }],
    ['heel', { traits: ['Heel'] }],
    ['chain', { traits: ['Chain'] }],
    ['heat', { traits: ['Heat'] }],
    ['volley', { traits: ['Volley'] }],
    ['raw', { traits: ['Raw'] }],
    ['sd', { traits: ['SmackDown'] }],
    ['brand-impreso', { brand: 'Raw' }],
  ]

  it.each(ofensores)('BASH + genérica %s → issue bash', (label, over) => {
    const gen = put(card({ id: `gen-${label}`, ...over }))
    const deck = [bash, gen, ...neutras(58, `nb-${label}`)]
    const res = validateDeck(deck, 'mankind', getCard, getSuperstar)
    const issue = res.issues.find((i) => i.code === 'bash')
    expect(issue).toBeTruthy()
    expect(issue!.message).toContain('BASH')
    expect(issue!.message).toContain(getCard(`gen-${label}`).name)
  })

  it('BASH + genérica sin traits prohibidos → sin issue bash', () => {
    const ok = put(card({ id: 'gen-ok', traits: ['Special'] }))
    const deck = [bash, ok, ...neutras(58, 'nb-ok')]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'bash')).toBe(false)
  })

  it('sin BASH en el mazo → las genéricas Chain/Heat no molestan', () => {
    const chain = put(card({ id: 'gen-chain-libre', traits: ['Chain'] }))
    const deck = [chain, ...neutras(59, 'nb-libre')]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'bash')).toBe(false)
  })

  it('BASH + carta específica (con logo) Chain → sin issue bash', () => {
    const esp = put(card({ id: 'gen-esp-chain', traits: ['Chain'], superstar: ['mankind'] }))
    const deck = [bash, esp, ...neutras(58, 'nb-esp')]
    expect(validateDeck(deck, 'mankind', getCard, getSuperstar).issues.some((i) => i.code === 'bash')).toBe(false)
  })

  it('el Backlash también: BASH en el Arsenal + genérica Heat en el Backlash', () => {
    const heat = put(card({ id: 'bk-heat-gen', backlash: 'Mid-match', traits: ['Heat'] }))
    const res = validateBacklashDeck([], [heat], getCard, {
      arsenal: [bash, ...Array(59).fill(put(card({ id: 'arsenal-neutro-bash', traits: ['Special'] })))],
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    })
    expect(res.issues.some((i) => i.code === 'bash')).toBe(true)
  })

  it('el Backlash: BASH en el Backlash + genérica Chain en el Arsenal', () => {
    const chain = put(card({ id: 'gen-chain-arsenal', traits: ['Chain'] }))
    const bkBash = put(card({ id: 'bk-bash', backlash: 'Pre-match', traits: ['Multi', 'Bash'] }))
    const res = validateBacklashDeck([bkBash], [], getCard, {
      arsenal: [chain, ...Array(59).fill(put(card({ id: 'arsenal-neutro-2', traits: ['Special'] })))],
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    })
    expect(res.issues.some((i) => i.code === 'bash')).toBe(true)
  })

  it('Backlash con carta específica (con logo) Heat → sin issue bash', () => {
    const esp = put(card({ id: 'bk-heat-esp', backlash: 'Mid-match', traits: ['Heat'], superstar: ['mankind'] }))
    const res = validateBacklashDeck([], [esp], getCard, {
      arsenal: [bash, ...Array(59).fill(put(card({ id: 'arsenal-neutro-3', traits: ['Special'] })))],
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    })
    expect(res.issues.some((i) => i.code === 'bash')).toBe(false)
  })
})

describe('bloqueo: si la notificación sale, la carta NO se agrega', () => {
  const neutras = (n: number, prefix: string) =>
    Array.from({ length: n }, (_, i) => put(card({ id: `${prefix}-${i}`, name: `${prefix} ${i}` })))

  it('Face→Heel: la Heel se bloquea con Mankind, con Kurt Angle pasa', () => {
    const face = put(card({ id: 'blk-face', traits: ['Face'] }))
    const heel = put(card({ id: 'blk-heel', traits: ['Heel'] }))
    const base = [face, ...neutras(59, 'blk-n')]

    expect(validateDeck(base, 'mankind', getCard, getSuperstar).issues).toEqual([])
    expect(motivoDeBloqueoArsenal(base, heel, 'mankind', getCard, getSuperstar)).toMatch(/mezclar cartas Face y Heel/)
    expect(motivoDeBloqueoArsenal(base, heel, 'kurt-angle', getCard, getSuperstar)).toBeNull()
  })

  it('mazo ya violado: otra Heel se bloquea, una carta neutral pasa', () => {
    const face = put(card({ id: 'blk-face-2', traits: ['Face'] }))
    const heel = put(card({ id: 'blk-heel-2', traits: ['Heel'] }))
    const otraHeel = put(card({ id: 'blk-heel-3', traits: ['Heel'] }))
    const neutral = put(card({ id: 'blk-neutral', traits: ['Special'] }))
    const base = [face, heel, ...neutras(58, 'blk-roto')]

    expect(validateDeck(base, 'mankind', getCard, getSuperstar).issues.map((i) => i.code)).toEqual(['face-heel'])
    // Otra Heel: participa en la violación → bloqueada.
    expect(motivoDeBloqueoArsenal(base, otraHeel, 'mankind', getCard, getSuperstar)).toMatch(/Face y Heel/)
    // La regla sigue rota, pero esta carta no participa → se puede agregar
    // mientras se arregla el mazo.
    expect(motivoDeBloqueoArsenal(base, neutral, 'mankind', getCard, getSuperstar)).toBeNull()
  })

  it('BASH: genérica Chain bloqueada, carta neutral pasa', () => {
    const bash = put(card({ id: 'blk-bash', traits: ['Multi', 'Bash'] }))
    const chainGen = put(card({ id: 'blk-chain-gen', traits: ['Chain'] }))
    const heatGen = put(card({ id: 'blk-heat-gen', traits: ['Heat'] }))
    const neutral = put(card({ id: 'blk-neutral-b', traits: ['Special'] }))
    const base = [bash, ...neutras(59, 'blk-b')]

    expect(validateDeck(base, 'mankind', getCard, getSuperstar).issues).toEqual([])
    expect(motivoDeBloqueoArsenal(base, chainGen, 'mankind', getCard, getSuperstar)).toMatch(/BASH/)
    expect(motivoDeBloqueoArsenal(base, neutral, 'mankind', getCard, getSuperstar)).toBeNull()

    // Ya violado (BASH + Chain): otra genérica se bloquea, la neutral pasa.
    const roto = [bash, chainGen, ...neutras(58, 'blk-br')]
    expect(validateDeck(roto, 'mankind', getCard, getSuperstar).issues.map((i) => i.code)).toEqual(['bash'])
    expect(motivoDeBloqueoArsenal(roto, heatGen, 'mankind', getCard, getSuperstar)).toMatch(/BASH/)
    expect(motivoDeBloqueoArsenal(roto, neutral, 'mankind', getCard, getSuperstar)).toBeNull()
  })

  it('logo de otro Superstar: bloqueado; el propio pasa', () => {
    const ajena = put(card({ id: 'blk-logo-ajena', superstar: ['edge'] }))
    const base = neutras(60, 'blk-logo-n')
    expect(motivoDeBloqueoArsenal(base, ajena, 'mankind', getCard, getSuperstar)).toMatch(/logo de un Superstar/)
    expect(motivoDeBloqueoArsenal(base, ajena, 'edge', getCard, getSuperstar)).toBeNull()
  })

  it('sin Superstar elegido: no se bloquea por reglas (ya avisa no-superstar)', () => {
    const heel = put(card({ id: 'blk-heel-ns', traits: ['Heel'] }))
    expect(motivoDeBloqueoArsenal([], heel, '', getCard, getSuperstar)).toBeNull()
  })

  it('límite de copias: la 4ª copia se bloquea, otra carta pasa', () => {
    const copia = put(card({ id: 'blk-copia', name: 'Copia Test' }))
    const otra = put(card({ id: 'blk-otra', name: 'Otra Test' }))
    const base = [copia, copia, copia, ...neutras(57, 'blk-c')]

    expect(motivoDeBloqueoArsenal(base, copia, 'mankind', getCard, getSuperstar)).toMatch(/límite es 3/)
    expect(motivoDeBloqueoArsenal(base, otra, 'mankind', getCard, getSuperstar)).toBeNull()
  })

  it('Cheater + Fan Favorite!: la segunda se bloquea', () => {
    const cheater = put(card({ id: 'blk-cheater', traits: ['Cheater'] }))
    const fan = put(card({ id: 'blk-fan', traits: ['Fan Favorite!'] }))
    const neutral = put(card({ id: 'blk-neutral-cf', traits: ['Special'] }))
    const base = [cheater, ...neutras(59, 'blk-ch')]

    expect(motivoDeBloqueoArsenal(base, fan, 'mankind', getCard, getSuperstar)).toMatch(/Cheater y Fan/)
    expect(motivoDeBloqueoArsenal(base, neutral, 'mankind', getCard, getSuperstar)).toBeNull()
  })

  it('Raw + SmackDown!: la segunda se bloquea', () => {
    const raw = put(card({ id: 'blk-raw', traits: ['Raw'] }))
    const sd = put(card({ id: 'blk-sd', traits: ['SmackDown'] }))
    const base = [raw, ...neutras(59, 'blk-m')]

    expect(motivoDeBloqueoArsenal(base, sd, 'mankind', getCard, getSuperstar)).toMatch(/Raw y SmackDown/)
  })

  it('Backlash: Heel sobre un Arsenal Face con Mankind se bloquea; neutral pasa', () => {
    const faceArsenal = Array.from({ length: 60 }, (_, i) => put(card({ id: `blk-fa-${i}`, traits: ['Face'] })))
    const heelBack = put(card({ id: 'blk-heel-bk', backlash: 'Mid-match', traits: ['Heel'] }))
    const neutraBack = put(card({ id: 'blk-neu-bk', backlash: 'Mid-match', traits: ['Special'] }))
    const opts = {
      arsenal: faceArsenal,
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    }

    expect(motivoDeBloqueoBacklash([], [heelBack], heelBack, getCard, opts)).toMatch(/Face y Heel/)
    expect(motivoDeBloqueoBacklash([], [neutraBack], neutraBack, getCard, opts)).toBeNull()
  })

  it('Backlash BASH: con el Arsenal ya violado, genérica bloqueada y neutral pasa', () => {
    const bash = put(card({ id: 'blk-bk-bash', traits: ['Multi', 'Bash'] }))
    const chainArsenal = put(card({ id: 'blk-bk-chain-a', traits: ['Chain'] }))
    const arsenal = [bash, chainArsenal, ...neutras(58, 'blk-bk-n')]
    const heatBack = put(card({ id: 'blk-bk-heat', backlash: 'Mid-match', traits: ['Heat'] }))
    const neutraBack = put(card({ id: 'blk-bk-neu', backlash: 'Mid-match', traits: ['Special'] }))
    const opts = {
      arsenal,
      superstarId: 'mankind',
      getSuperstar: () => ({ name: 'Mankind' }),
    }

    expect(motivoDeBloqueoBacklash([], [heatBack], heatBack, getCard, opts)).toMatch(/BASH/)
    expect(motivoDeBloqueoBacklash([], [neutraBack], neutraBack, getCard, opts)).toBeNull()
  })
})
