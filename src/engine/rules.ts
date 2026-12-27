import type { CardDef, CardTrait, ManeuverSubtype } from '../data/types'
import type { PlayerState } from './types'

/**
 * Fortitude Rating = sum of the printed Damage (the "D" box) of the cards in a
 * player's Ring area plus their Mid-match/Pre-match cards played during the
 * match (values verified against readytofight.cl when the card name matches).
 */
export function computeFortitude(ids: string[], getCard: (id: string) => CardDef): number {
  let total = 0
  for (const id of ids) {
    total += getCard(id).damage
  }
  return total
}

export function countTrait(ids: string[], trait: CardTrait, getCard: (id: string) => CardDef): number {
  return ids.filter((id) => getCard(id).traits?.includes(trait)).length
}

export function countSubtype(ids: string[], subtype: ManeuverSubtype, getCard: (id: string) => CardDef): number {
  return ids.filter((id) => getCard(id).subtypes?.includes(subtype) === true).length
}

export function isChainCard(c: CardDef): boolean {
  return c.traits?.includes('Chain') === true
}

/**
 * Deck construction rules — rulebook v17 + FAQ omnifaq (ver `validateDeck`
 * y `validateBacklashDeck` para el detalle de cada regla).
 */
export interface ValidationIssue {
  code: string
  message: string
}

/**
 * Códigos que NO se bloquean ni se avisan: ya se ven en los contadores del
 * panel (tamaño del mazo, falta de Superstar, límites del Backlash).
 */
export const IGNORAR_AVISOS = new Set(['deck-size', 'no-superstar', 'backlash-size', 'backlash-pre', 'backlash-mid'])

/**
 * Copies limit (rulebook + FAQ omnifaq):
 *   - Unique / Universally Unique → 1 por Arsenal (aunque sean Set-up)
 *   - Set-up → sin límite
 *   - el resto → copias impresas o 3
 */
export function getCopiesLimit(card: CardDef): number {
  const traits = card.traits ?? []
  if (traits.includes('Unique') || traits.includes('Universally Unique')) return 1
  if (traits.includes('Set-up')) return Infinity
  return card.copiesLimit ?? 3
}

/**
 * Marca de una carta: la impresa en `brand` o la que declara su trait
 * (Raw / SmackDown). Casi ninguna carta trae `brand`, así que el trait es la
 * fuente real en el catálogo.
 */
export function cardBrand(c: CardDef): 'Raw' | 'SmackDown' | null {
  if (c.brand) return c.brand
  const traits = (c.traits ?? []).map((t) => t.toLowerCase())
  if (traits.includes('raw')) return 'Raw'
  if (traits.includes('smackdown')) return 'SmackDown'
  return null
}

/**
 * ¿Puede este Superstar mezclar cartas Face y Heel? El FAQ omnifaq solo lo
 * permite con la errata de Kurt Angle: "You can pack both Face and Heel cards"
 * (y afecta también al Backlash deck). Ningún otro Superstar puede.
 */
const FACE_HEEL_EXCEPTIONS = new Set(['kurt-angle'])

export function canPackFaceAndHeel(s: { id?: string; abilityText?: string }): boolean {
  if (s.abilityText && /both\s+Face\s+and\s+Heel/i.test(s.abilityText)) return true
  return s.id !== undefined && FACE_HEEL_EXCEPTIONS.has(s.id)
}

/** ¿La carta tiene el trait `face`/`heel` sin el opuesto? */
function hasOnlyTrait(c: CardDef, trait: 'Face' | 'Heel'): boolean {
  const traits = c.traits ?? []
  const other = trait === 'Face' ? 'Heel' : 'Face'
  return traits.includes(trait) && !traits.includes(other)
}

interface DeckMix {
  face: boolean
  heel: boolean
  cheater: boolean
  fan: boolean
  bash: boolean
  brands: Set<string>
}

function emptyMix(): DeckMix {
  return { face: false, heel: false, cheater: false, fan: false, bash: false, brands: new Set() }
}

function accumulateMix(mix: DeckMix, c: CardDef): void {
  const traits = c.traits ?? []
  // Una carta con Face y Heel a la vez no es, por sí sola, una mezcla.
  if (hasOnlyTrait(c, 'Face')) mix.face = true
  if (hasOnlyTrait(c, 'Heel')) mix.heel = true
  if (traits.includes('Cheater')) mix.cheater = true
  if (traits.includes('Fan Favorite!')) mix.fan = true
  if (traits.includes('Bash')) mix.bash = true
  const b = cardBrand(c)
  if (b) mix.brands.add(b)
}

/**
 * Traits prohibidos en cartas genéricas cuando se packean cartas BASH
 * (FAQ, entrada "BASH"): Face, Heel, Raw, SmackDown!, Chain, Heat o Volley.
 */
const BASH_BANNED_TRAITS = ['Face', 'Heel', 'Chain', 'Heat', 'Volley'] as const

/**
 * ¿Es una carta genérica (sin logo de Superstar) con un trait prohibido para
 * mazos con BASH? Las Superstar-specifics (con logo) siempre están permitidas,
 * por eso un Superstar brandeado puede packear BASH.
 */
function isGenericBashBanned(c: CardDef): boolean {
  if ((c.superstar ?? []).length > 0) return false
  const traits = c.traits ?? []
  if (BASH_BANNED_TRAITS.some((t) => traits.includes(t))) return true
  return cardBrand(c) !== null // Raw o SmackDown! (impresa o por trait)
}

/** Mensaje de la regla BASH con las cartas ofensoras (máx. 4 + contador). */
function bashIssueMessage(ofensivas: string[], zona: string): string {
  const shown = ofensivas.slice(0, 4).map((n) => `"${n}"`).join(', ')
  const extra = ofensivas.length > 4 ? ` (+${ofensivas.length - 4} más)` : ''
  return (
    `Con cartas BASH en ${zona} no podés incluir cartas genéricas (sin logo) que sean ` +
    `Face, Heel, Raw, SmackDown!, Chain, Heat o Volley: ${shown}${extra}.`
  )
}

/**
 * Deck construction rules (rulebook v17 + FAQ omnifaq):
 *   - 60 cartas
 *   - max 3 copias de una carta (Set-up sin límite, Unique/UU = 1)
 *   - Throwback y original del mismo título comparten el límite de Unique
 *   - Face y Heel no se mezclan (solo Kurt Angle puede, por errata del FAQ)
 *   - Raw y SmackDown! no se mezclan (marca impresa o trait)
 *   - Cheater y Fan Favorite! no se mezclan
 *   - Superstar femenina: sin cartas que prohíban Female
 *   - solo cartas con tu logo de Superstar
 */
export function validateDeck(
  ids: string[],
  superstarId: string,
  getCard: (id: string) => CardDef,
  getSuperstar: (id: string) => {
    name: string
    alignment: 'Face' | 'Heel' | 'Both'
    gender: string
    brand: string | null
    abilityText?: string
  },
): { valid: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const superstar = getSuperstar(superstarId)

  if (ids.length !== 60) {
    issues.push({
      code: 'deck-size',
      message: `El Arsenal debe tener exactamente 60 cartas (actualmente ${ids.length}).`,
    })
  }

  const counts = new Map<string, number>()
  const titles = new Map<string, { name: string; n: number; ids: Set<string>; unique: boolean }>()
  const mix = emptyMix()

  for (const id of ids) {
    const c = getCard(id)
    counts.set(id, (counts.get(id) ?? 0) + 1)
    accumulateMix(mix, c)

    // Throwback + original: mismo título comparten el límite de Unique.
    const key = c.name.trim().toLowerCase()
    const t = titles.get(key) ?? { name: c.name, n: 0, ids: new Set<string>(), unique: false }
    t.n += 1
    t.ids.add(id)
    t.unique = t.unique || (c.traits ?? []).includes('Unique') || (c.traits ?? []).includes('Universally Unique')
    titles.set(key, t)
  }

  for (const [id, n] of counts) {
    const c = getCard(id)
    const limit = getCopiesLimit(c)
    if (n > limit) {
      issues.push({
        code: 'max-copies',
        message: `Tenés ${n} copias de "${c.name}"; el límite es ${limit === Infinity ? 'sin límite' : limit}.`,
      })
    }
    if (c.packRestrictions?.female === 'forbidden' && superstar.gender === 'female') {
      issues.push({ code: 'female-forbidden', message: `"${c.name}" no puede ser incluida por Superstars femeninas.` })
    }
    if (c.superstar && c.superstar.length > 0 && !c.superstar.includes(superstarId)) {
      issues.push({ code: 'logo', message: `"${c.name}" tiene el logo de un Superstar que no estás jugando.` })
    }
  }

  // Si alguna versión del título es Unique, solo cabe 1 copia en total
  // (regla de Throwback: comparten título para la construcción).
  for (const t of titles.values()) {
    if (t.unique && t.ids.size > 1 && t.n > 1) {
      issues.push({
        code: 'unique-title',
        message: `Solo podés tener 1 copia de "${t.name}": las versiones Throwback y original cuentan como la misma carta.`,
      })
    }
  }

  if (mix.face && mix.heel && !canPackFaceAndHeel({ id: superstarId, abilityText: superstar.abilityText })) {
    issues.push({
      code: 'face-heel',
      message: `${superstar.name} no puede mezclar cartas Face y Heel en el mismo mazo (solo Kurt Angle puede, por la errata del FAQ).`,
    })
  }

  if (mix.brands.size > 1) {
    issues.push({ code: 'brand', message: 'No podés mezclar cartas Raw y SmackDown! en el mismo mazo.' })
  }

  if (mix.cheater && mix.fan) {
    issues.push({
      code: 'cheater-fan',
      message: 'No podés mezclar cartas Cheater y Fan Favorite! en el mismo mazo.',
    })
  }

  // BASH (FAQ): con cartas BASH no se pueden packear cartas genéricas
  // (sin logo) que sean Face, Heel, Raw, SmackDown!, Chain, Heat o Volley.
  if (mix.bash) {
    const ofensivas = [...new Set(ids.filter((id) => isGenericBashBanned(getCard(id))).map((id) => getCard(id).name))]
    if (ofensivas.length > 0) {
      issues.push({ code: 'bash', message: bashIssueMessage(ofensivas, 'el Arsenal') })
    }
  }

  return { valid: issues.length === 0 && ids.length === 60, issues }
}

/** Opciones extra de `validateBacklashDeck` (correspondencia con el Arsenal). */
export interface BacklashValidationOptions {
  /** Arsenal completo: el Backlash debe corresponderle (marca y Face/Heel). */
  arsenal?: string[]
  superstarId?: string
  getSuperstar?: (id: string) => {
    name?: string
    abilityText?: string
    backlashLimit?: { preMatch: number; midMatch: number }
  }
}

/**
 * Backlash deck rules (rulebook v17 + FAQ omnifaq): max 20 cards, max 10
 * Pre-match, max 10 Mid-match (o lo que diga el Superstar), solo cartas
 * Pre-match/Mid-match, límite de copias, y las mismas reglas de construcción
 * que el Arsenal — además de corresponder a tu Arsenal (misma marca, misma
 * alineación Face/Heel).
 */
export function validateBacklashDeck(
  pre: string[],
  mid: string[],
  getCard: (id: string) => CardDef,
  opts: BacklashValidationOptions = {},
): { valid: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const all = [...pre, ...mid]

  // Lookup defensivo: un id vacío o desconocido no debe romper la validación.
  let sOpts: { name?: string; abilityText?: string; backlashLimit?: { preMatch: number; midMatch: number } } | null = null
  if (opts.superstarId && opts.getSuperstar) {
    try {
      sOpts = opts.getSuperstar(opts.superstarId)
    } catch {
      sOpts = null
    }
  }

  let preMax = 10
  let midMax = 10
  if (sOpts) {
    preMax = sOpts.backlashLimit?.preMatch ?? 10
    midMax = sOpts.backlashLimit?.midMatch ?? 10
  }

  if (all.length > 20) {
    issues.push({ code: 'backlash-size', message: 'Tu Backlash deck puede tener como máximo 20 cartas.' })
  }
  if (pre.length > preMax) {
    issues.push({
      code: 'backlash-pre',
      message: `Solo podés tener hasta ${preMax} cartas Pre-match en el Backlash (actualmente ${pre.length}).`,
    })
  }
  if (mid.length > midMax) {
    issues.push({
      code: 'backlash-mid',
      message: `Solo podés tener hasta ${midMax} cartas Mid-match en el Backlash (actualmente ${mid.length}).`,
    })
  }

  const counts = new Map<string, number>()
  const mix = emptyMix()
  for (const id of all) {
    const c = getCard(id)
    counts.set(id, (counts.get(id) ?? 0) + 1)
    if (c.backlash !== 'Pre-match' && c.backlash !== 'Mid-match') {
      issues.push({ code: 'backlash-type', message: `"${c.name}" no es una carta Pre-match ni Mid-match.` })
    }
    accumulateMix(mix, c)
  }

  for (const [id, n] of counts) {
    const c = getCard(id)
    const limit = getCopiesLimit(c)
    if (n > limit) {
      issues.push({
        code: 'max-copies',
        message: `Tenés ${n} copias de "${c.name}" en el Backlash; el límite es ${limit === Infinity ? 'sin límite' : limit}.`,
      })
    }
  }

  if (mix.cheater && mix.fan) {
    issues.push({
      code: 'cheater-fan',
      message: 'No podés mezclar cartas Cheater y Fan Favorite! en el mismo Backlash deck.',
    })
  }

  // Marca y Face/Heel: el Backlash completo (Arsenal + Backlash) debe ser
  // legal por sí mismo y corresponder al Arsenal.
  const combined = emptyMix()
  const arsenalCards = (opts.arsenal ?? []).map(getCard)
  for (const c of arsenalCards) accumulateMix(combined, c)
  for (const id of all) accumulateMix(combined, getCard(id))

  if (combined.brands.size > 1) {
    issues.push({
      code: 'brand',
      message: 'No podés mezclar cartas Raw y SmackDown!: tu Backlash deck debe corresponder a tu Arsenal.',
    })
  }

  if (
    combined.face &&
    combined.heel &&
    !canPackFaceAndHeel({ id: opts.superstarId, abilityText: sOpts?.abilityText })
  ) {
    const name = sOpts?.name || 'Tu Superstar'
    issues.push({
      code: 'face-heel',
      message: `${name} no puede mezclar cartas Face y Heel en el Arsenal ni en el Backlash (solo Kurt Angle puede, por la errata del FAQ).`,
    })
  }

  // BASH (FAQ): la restricción aplica a lo que packeás en el Arsenal y en el
  // Backlash deck por igual.
  if (combined.bash) {
    const idsCombined = [...(opts.arsenal ?? []), ...all]
    const ofensivas = [
      ...new Set(idsCombined.filter((id) => isGenericBashBanned(getCard(id))).map((id) => getCard(id).name)),
    ]
    if (ofensivas.length > 0) {
      issues.push({ code: 'bash', message: bashIssueMessage(ofensivas, 'tu Arsenal ni tu Backlash') })
    }
  }

  return { valid: issues.length === 0, issues }
}

/**
 * ¿La carta `id` PARTICIPA en la violación `i`? Se usa para BLOQUEAR el
 * agregado: si la carta forma parte de una regla rota (nueva o ya existente),
 * no se agrega y se devuelve el motivo. Las cartas que no participan siguen
 * pudiendo agregarse mientras se arregla la violación (p. ej. una carta
 * neutral en un mazo que ya mezcla Face/Heel).
 */
function participaEnViolacion(
  i: ValidationIssue,
  ids: string[],
  id: string,
  getCard: (id: string) => CardDef,
  superstarId?: string,
): boolean {
  const c = getCard(id)
  switch (i.code) {
    case 'logo': {
      const logos = c.superstar ?? []
      return logos.length > 0 && !!superstarId && !logos.includes(superstarId)
    }
    case 'female-forbidden':
      return c.packRestrictions?.female === 'forbidden'
    case 'max-copies':
      return ids.filter((x) => x === id).length > getCopiesLimit(c)
    case 'unique-title': {
      const key = c.name.trim().toLowerCase()
      const grupo = ids.filter((x) => getCard(x).name.trim().toLowerCase() === key)
      const esUnique = grupo.some((x) => {
        const t = getCard(x).traits ?? []
        return t.includes('Unique') || t.includes('Universally Unique')
      })
      return esUnique && grupo.length > 1
    }
    case 'face-heel':
      return hasOnlyTrait(c, 'Face') || hasOnlyTrait(c, 'Heel')
    case 'brand':
      return cardBrand(c) !== null
    case 'cheater-fan':
      return (c.traits ?? []).includes('Cheater') || (c.traits ?? []).includes('Fan Favorite!')
    case 'bash':
      return (c.traits ?? []).includes('Bash') || isGenericBashBanned(c)
    case 'backlash-type':
      return c.backlash !== 'Pre-match' && c.backlash !== 'Mid-match'
    default:
      return true
  }
}

/**
 * Motivo por el que NO se puede agregar `id` al Arsenal, o null si se puede.
 * Corre la validación completa con la carta ya incluida y devuelve el mensaje
 * de la primera regla en la que la carta PARTICIPA (nueva o preexistente):
 * notificar ⟺ bloquear.
 */
export function motivoDeBloqueoArsenal(
  arsenal: string[],
  id: string,
  superstarId: string,
  getCard: (id: string) => CardDef,
  getSuperstar: (id: string) => {
    name: string
    alignment: 'Face' | 'Heel' | 'Both'
    gender: string
    brand: string | null
    abilityText?: string
  },
): string | null {
  if (!superstarId) return null // sin Superstar: ya lo avisa `no-superstar`
  const ids = [...arsenal, id]
  let issues: ValidationIssue[]
  try {
    issues = validateDeck(ids, superstarId, getCard, getSuperstar).issues
  } catch {
    return null
  }
  for (const i of issues) {
    if (IGNORAR_AVISOS.has(i.code)) continue
    if (participaEnViolacion(i, ids, id, getCard, superstarId)) return i.message
  }
  return null
}

/**
 * Igual que `motivoDeBloqueoArsenal`, pero para el Backlash deck: `pre` y
 * `mid` deben incluir ya la carta `id` (la lista completa con la candidata).
 */
export function motivoDeBloqueoBacklash(
  pre: string[],
  mid: string[],
  id: string,
  getCard: (id: string) => CardDef,
  opts: BacklashValidationOptions = {},
): string | null {
  const ids = [...pre, ...mid]
  let issues: ValidationIssue[]
  try {
    issues = validateBacklashDeck(pre, mid, getCard, opts).issues
  } catch {
    return null
  }
  for (const i of issues) {
    if (IGNORAR_AVISOS.has(i.code)) continue
    if (participaEnViolacion(i, ids, id, getCard, opts.superstarId)) return i.message
  }
  return null
}

export function removeCard(list: string[], idx: number): string[] {
  const next = [...list]
  next.splice(idx, 1)
  return next
}

export function shuffled<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = a[i] as T
    a[i] = a[j] as T
    a[j] = t
  }
  return a
}

export function drawCards(p: PlayerState, count: number, getCard: (id: string) => CardDef): number {
  let drawn = 0
  while (count > 0 && p.arsenal.length > 0) {
    const c = p.arsenal.shift()
    if (c) {
      p.hand.push(c)
      drawn++
    }
    count--
  }
  void getCard
  return drawn
}

export function dealDamage(p: PlayerState, amount: number): string[] {
  const overturned: string[] = []
  let remaining = amount
  while (remaining > 0 && p.arsenal.length > 0) {
    const c = p.arsenal.shift()
    if (c) {
      p.ringside.push(c)
      overturned.push(c)
    }
    remaining--
  }
  return overturned
}