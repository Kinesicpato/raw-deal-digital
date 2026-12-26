import { getCard, getSuperstar } from '../data/cards'
import type { CardDef } from '../data/types'
import { computeFortitude } from './rules'
import type { GameState, PlayerState } from './types'

/**
 * Control de reglas al jugar una carta o un Reversal.
 *
 * El juego sigue siendo manual: los efectos los aplican los jugadores. Por
 * eso este control distingue tres casos y nunca adivina:
 *   - `blocks`: la regla se puede comprobar y NO se cumple → se bloquea.
 *   - `notes`:  la carta pone una condición que el juego no puede comprobar
 *     → solo se recuerda.
 *   - nada: se cumple.
 * Quien tenga un efecto manual que lo permita puede forzar la jugada; queda
 * anotada en el resumen para que la vea el rival.
 */
export interface PlayCheck {
  blocks: string[]
  notes: string[]
}

type Mode = 'maneuver' | 'action' | 'reversal'
/** true / false = comprobado; null = el juego no lo puede saber. */
type Tri = boolean | null

interface Ctx {
  state: GameState
  me: PlayerState
  meIdx: number
  foes: PlayerState[]
  card: CardDef
  mode: Mode
}

// ── Utilidades ────────────────────────────────────────────────────────

const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()

/** Como getCard, pero tolera cartas ocultas del rival o retiradas. */
function known(id: string): CardDef | null {
  try {
    return getCard(id)
  } catch {
    return null
  }
}
const cardsOf = (ids: string[]): CardDef[] => ids.map(known).filter((c): c is CardDef => c !== null)
const inPlay = (p: PlayerState): CardDef[] => cardsOf([...p.ring, ...p.midmatchPlayed])
const fortitudeOf = (p: PlayerState): number =>
  computeFortitude([...p.midmatchPlayed, ...p.ring].filter((id) => known(id) !== null), getCard)

const or = (xs: Tri[]): Tri => (xs.includes(true) ? true : xs.includes(null) ? null : false)
const and = (xs: Tri[]): Tri => (xs.includes(false) ? false : xs.includes(null) ? null : true)
/** Contra varios rivales solo hay respuesta si es la misma para todos. */
const agree = (xs: boolean[]): Tri => (xs.length === 0 ? null : xs.every((x) => x === xs[0]) ? xs[0]! : null)

export function isReversalCard(c: CardDef): boolean {
  return c.type === 'Reversal' || c.extraTypes?.includes('Reversal') === true
}
const hasManeuver = (c: CardDef): boolean =>
  c.type === 'Maneuver' || c.extraTypes?.includes('Maneuver') === true || (c.subtypes?.length ?? 0) > 0
const hasAction = (c: CardDef): boolean =>
  c.type === 'Action' || c.extraTypes?.includes('Action') === true || (c.type === 'Hybrid' && !hasManeuver(c))

/** Formas en que una carta se puede jugar en el turno propio. */
function ownTurnModes(c: CardDef): Mode[] {
  const m: Mode[] = []
  // Un Reversal puro solo sirve en el turno propio si su texto lo dice
  // ("Reversal: Action" es lo que revierte, no otra forma de jugarlo).
  if (c.type !== 'Reversal') {
    if (hasManeuver(c)) m.push('maneuver')
    if (hasAction(c)) m.push('action')
  }
  if (/\bas an action\b/i.test(c.text) && !m.includes('action')) m.push('action')
  if (/\bas a maneuver\b/i.test(c.text) && !m.includes('maneuver')) m.push('maneuver')
  return m
}

const sentences = (text: string): string[] =>
  text
    .replace(/[“”]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/\b(Mr|Mrs|Ms|Dr|Jr|Sr|vs)\./g, '$1')
    .replace(/\b([A-Z])\.(?=[A-Z]\.|[A-Z]\b)/g, '$1')
    .split(/(?<=[.!;])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

/** Quita "As a maneuver," del comienzo y dice a qué forma de juego se refiere. */
function scope(s: string): { mode: Mode | null; rest: string } {
  const m = /^as an? (maneuver|action|reversal),?\s*(.*)$/i.exec(s)
  return m ? { mode: m[1]!.toLowerCase() as Mode, rest: m[2]! } : { mode: null, rest: s }
}

// ── Condiciones escritas en la carta ──────────────────────────────────

const SUB = '(?:Strike|Grapple|Submission|High Risk|Trademark Finisher)'

function titleList(s: string): string[] {
  return s
    .replace(/\bthe cards? titled\b/gi, '')
    .split(/,\s*(?:or|and)?\s*|\s+or\s+|\s+and\s+/i)
    .map(norm)
    .filter(Boolean)
}
function hasTitle(c: CardDef, raw: string): boolean {
  const name = norm(c.name)
  return norm(raw) === name || titleList(raw).includes(name)
}

/** La carta inmediatamente anterior de este turno, si la hubo. */
function previous(ctx: Ctx): CardDef | null {
  const id = ctx.me.playedThisTurn[ctx.me.playedThisTurn.length - 1]
  return id === undefined ? null : known(id)
}

/** "a successfully played 4D or greater Strike maneuver" contra la carta anterior. */
function afterCard(ctx: Ctx, what: string): Tri {
  if (ctx.mode === 'reversal') return null // Habla de la jugada del rival.
  const titled = /^(?:the )?cards? titled (.+)$/i.exec(what)
  const m = new RegExp(
    `^(?:an? |another )?(?:successful(?:ly played)? )?(?:(\\d+)D(?: or greater|\\+) )?(?:(${SUB}|Set-up|Chain)(?: or (${SUB}))? )?(card|maneuver)(?: with the word "([^"]+)" in the title)?$`,
    'i',
  ).exec(what)
  if (!titled && !m) return null
  const prev = previous(ctx)
  if (!prev) return ctx.me.playedThisTurn.length === 0 ? false : null
  if (titled) return hasTitle(prev, titled[1]!)
  const [, dmg, kindA, kindB, noun, word] = m!
  if (noun!.toLowerCase() === 'maneuver' && !hasManeuver(prev)) return false
  if (dmg && prev.damage < Number(dmg)) return false
  if (word && !norm(prev.name).includes(norm(word))) return false
  if (kindA) {
    const own = [...(prev.subtypes ?? []), ...(prev.traits ?? [])].map(norm)
    if (![kindA, kindB].some((k) => k !== undefined && own.includes(norm(k)))) return false
  }
  return true
}

function compare(op: string, a: number, b: number): boolean | null {
  const o = op.toLowerCase()
  if (/^(?:equal to or less|less than or equal|equal or less)/.test(o)) return a <= b
  if (/^(?:equal to or greater|greater than or equal)/.test(o)) return a >= b
  if (o.startsWith('less')) return a < b
  if (o.startsWith('greater')) return a > b
  return null
}

/** ¿Revirtió este jugador para terminar el turno anterior? Solo confirma el sí. */
function endedLastTurn(ctx: Ctx): Tri {
  const hit = (ctx.state.playLog ?? []).some(
    (e) => e.kind === 'reversal' && e.playerIdx === ctx.meIdx && e.turn === ctx.state.turnNumber - 1,
  )
  // Un Reversal volteado desde el Arsenal se aplica a mano y no queda anotado.
  return hit ? true : null
}

const superstarOf = (p: PlayerState) => {
  try {
    return getSuperstar(p.superstarId)
  } catch {
    return null
  }
}
function isSuperstar(p: PlayerState, raw: string): Tri {
  const s = superstarOf(p)
  if (!s) return null
  if (/female/i.test(raw)) return s.gender === 'female'
  const names = titleList(raw).map((n) => n.replace(/^the /, ''))
  return names.includes(norm(s.name).replace(/^the /, ''))
}

function atom(ctx: Ctx, raw: string): Tri {
  const { me, foes } = ctx
  const s = raw.trim().replace(/[.,;]+$/, '')
  let m: RegExpExecArray | null

  if ((m = /^after (.+)$/i.exec(s))) return afterCard(ctx, m[1]!)
  if (/^the cards? titled [^"]+$/i.test(s) && !/\bis in\b/i.test(s)) return afterCard(ctx, s)

  const c = s.replace(/^(?:if|when)\s+/i, '')
  if (/^(?:this is )?(?:the|your) first card (?:you )?played (?:of|on|this|in)\b/i.test(c)) {
    return ctx.mode === 'reversal' ? null : me.playedThisTurn.length === 0
  }
  if (/\byou reversed\b/i.test(c)) return endedLastTurn(ctx)
  if (/^you successfully played a maneuver this turn$/i.test(c)) return cardsOf(me.playedThisTurn).some(hasManeuver)

  if ((m = /^your Fortitude Rating is at least (\d+) less than (?:your opponent's|his)(?: Fortitude Rating)?$/i.exec(c))) {
    return agree(foes.map((f) => fortitudeOf(f) - fortitudeOf(me) >= Number(m![1])))
  }
  if ((m = /^your Fortitude Rating is (.+?than|equal to or less than) (?:your opponent's|his)(?: Fortitude Rating)?$/i.exec(c))) {
    const r = foes.map((f) => compare(m![1]!, fortitudeOf(me), fortitudeOf(f)))
    return r.includes(null) ? null : agree(r as boolean[])
  }
  if ((m = /^your Superstar Value is (\d+)$/i.exec(c))) {
    const v = superstarOf(me)?.value
    return v === undefined ? null : v === Number(m[1])
  }
  if ((m = /^your Superstar Value is (.+?than) (?:your opponent's|his)(?: Superstar Value)?$/i.exec(c))) {
    const mine = superstarOf(me)?.value
    const r = foes.map((f) => {
      const v = superstarOf(f)?.value
      return mine === undefined || v === undefined ? null : compare(m![1]!, mine, v)
    })
    return r.includes(null) ? null : agree(r as boolean[])
  }

  // La propia carta puede contarse o no: solo se responde si da igual.
  const withCard = me.hand.length
  const without = me.hand.includes(ctx.card.id) ? withCard - 1 : withCard
  if ((m = /^you have (\d+) or more cards in your hand$/i.exec(c))) {
    const n = Number(m[1])
    return without >= n ? true : withCard < n ? false : null
  }
  if (/^you have fewer cards in your hand than (?:your opponent|him)$/i.test(c)) {
    const r = foes.map((f): Tri => (withCard < f.hand.length ? true : without >= f.hand.length ? false : null))
    return r.every((x) => x === r[0]) ? (r[0] ?? null) : null
  }
  if ((m = /^you have (\d+) or more cards in your Backlash deck$/i.exec(c))) {
    return me.backlashPre.length + me.backlashMid.length >= Number(m[1])
  }

  // Cartas en las Ring areas.
  if ((m = /^(?:you have )?(?:a|an) card in your Ring area with the word "([^"]+)" in the title$/i.exec(c))) {
    return inPlay(me).some((x) => norm(x.name).includes(norm(m![1]!)))
  }
  if ((m = new RegExp(`^(?:you have |there is )?an? (${SUB}|Event|Venue|Feud|Stipulation|Manager)(?: card| maneuver)?(?: is)? in your Ring area$`, 'i').exec(c))) {
    const want = norm(m[1]!)
    return inPlay(me).some((x) => [...(x.subtypes ?? []), ...(x.traits ?? [])].some((t) => norm(t) === want))
  }
  if ((m = /^the cards? titled (.+?) (?:is|are) in (your|any(?: player's)?) Ring area$/i.exec(c))) {
    const pool = m[2]!.toLowerCase() === 'your' ? [me] : [me, ...foes]
    return pool.some((p) => inPlay(p).some((x) => hasTitle(x, m![1]!)))
  }

  // Quién juega y contra quién.
  if ((m = /^by (.+)$/i.exec(c))) return isSuperstar(me, m[1]!)
  if ((m = /^(?:against|your opponent is|your opponent's Superstar is) (.+)$/i.exec(c))) {
    const r = foes.map((f) => isSuperstar(f, m![1]!))
    return r.length === 0 || r.includes(null) ? null : agree(r as boolean[])
  }
  return null
}

function condition(ctx: Ctx, text: string): Tri {
  const s = text.trim().replace(/[.;]+$/, '')
  if (!s) return null
  return or(
    s
      .split(/,?\s+or\s+(?=(?:if|when|after|as|you)\b|the card titled)/i)
      .map((part) => and(part.split(/,?\s+and\s+(?=(?:if|when|you|this)\b)/i).map((a) => atom(ctx, a)))),
  )
}

/** Restricciones "can only be played…" / "cannot be played…" del texto. */
function textRules(ctx: Ctx, modes: Mode[], out: PlayCheck): void {
  for (const sentence of sentences(ctx.card.text)) {
    const { mode, rest } = scope(sentence)
    if (mode && !modes.includes(mode)) continue
    const m = /^(?:this card |it )?(?:(can only be played|may only be played|playable only)|(cannot be played|can not be played|may not be played))\s+(.+)$/i.exec(rest)
    if (!m) continue
    const only = m[1] !== undefined
    const result = condition(ctx, m[3]!)
    // Si también se puede jugar de otra forma, la condición no obliga.
    const optional = mode !== null && modes.length > 1
    if (result === null || (optional && result !== only)) out.notes.push(`Revisá esta condición: “${sentence}”`)
    else if (result !== only) out.blocks.push(`No se cumple: “${sentence}”`)
  }
}

// ── Fortitude ─────────────────────────────────────────────────────────

/** Fortitude que pide la carta, con las rebajas propias que se pueden comprobar. */
function requiredFortitude(ctx: Ctx, mode: Mode): number {
  let f = ctx.card.fortitude + (mode === 'reversal' ? 0 : (ctx.state.turnBonus?.fortitudeDelta ?? 0))
  for (const sentence of sentences(ctx.card.text)) {
    const { mode: only, rest } = scope(sentence)
    if (only && only !== mode) continue
    const m = /^(?:(?:when|if) ([^,]+), )?this (?:is )?card is (?:is )?([-+−–])\s?(\d+)F\b(.*)$/i.exec(rest)
    if (!m) continue
    const tail = m[4]!.trim()
    const cond = m[1] ?? /^(?:when|if) (.+)$/i.exec(tail)?.[1] ?? null
    if (cond === null && !/^(?:$|[.;,]|and\b)/i.test(tail)) continue // "for each…": lo calcula el jugador.
    const applies = cond === null ? true : condition(ctx, cond)
    const amount = Number(m[3]) * (m[2] === '+' ? 1 : -1)
    if (applies === true) f += amount
  }
  return Math.max(0, f)
}

const CHANGES_F = /[-+−–]\s?[\d#X]+\s?F\b|regardless of your Fortitude|as if you have your opponent's Fortitude/i

function fortitudeRule(ctx: Ctx, modes: Mode[], out: PlayCheck): void {
  const need = Math.min(...modes.map((m) => requiredFortitude(ctx, m)))
  const have = fortitudeOf(ctx.me)
  if (have >= need) return
  out.blocks.push(`Fortitude insuficiente: pide ${need}F y tenés ${have}F.`)
  const helpers = [ctx.card, ...inPlay(ctx.me), ...cardsOf(ctx.me.playedThisTurn), ...ctx.foes.flatMap(inPlay)]
    .filter((c) => CHANGES_F.test(c.text))
    .map((c) => c.name)
  const names = [...new Set(helpers)].slice(0, 4)
  if (names.length > 0) out.notes.push(`Puede cambiar la Fortitude pedida: ${names.join(', ')}. Leé su texto.`)
}

function context(state: GameState, meIdx: number, card: CardDef, mode: Mode): Ctx | null {
  const me = state.players[meIdx]
  if (!me) return null
  return { state, me, meIdx, card, mode, foes: state.players.filter((p, i) => i !== meIdx && !p.eliminated) }
}

// ── Entradas públicas ─────────────────────────────────────────────────

/** Jugar una carta en el turno propio (o en la fase Pre-match). */
export function checkPlay(state: GameState, playerIdx: number, cardId: string): PlayCheck {
  const out: PlayCheck = { blocks: [], notes: [] }
  const card = known(cardId)
  if (!card) return out
  const modes = ownTurnModes(card)
  if (modes.length === 0) {
    if (isReversalCard(card)) {
      out.blocks.push('Es un Reversal: solo se juega para revertir una carta del rival.')
      return out
    }
    modes.push('action')
  }
  const ctx = context(state, playerIdx, card, modes[0]!)
  if (!ctx) return out
  fortitudeRule(ctx, modes, out)
  textRules(ctx, modes, out)
  return out
}

/** ¿Dice el texto del Reversal que alcanza a esta carta? */
function textReverses(rev: CardDef, target: CardDef, asManeuver: boolean): Tri {
  const found: Tri[] = []
  for (const sentence of sentences(rev.text)) {
    if (/^when this card is in your Ring/i.test(sentence)) continue
    const { mode, rest } = scope(sentence)
    if (mode && mode !== 'reversal') continue
    for (const m of rest.matchAll(/\breverse (?:only )?((?:any|the|a|an)\b.*?)(?=,? and end\b|,? and you\b|\.?$)/gi)) {
      for (const part of m[1]!.split(/,?\s+or\s+(?:completely reverse\s+)?(?=(?:any|the cards?|an? maneuver)\b)/i)) {
        found.push(reachesTarget(part.trim(), target, asManeuver))
      }
    }
  }
  return found.length === 0 ? null : or(found)
}

function reachesTarget(what: string, t: CardDef, asManeuver: boolean): Tri {
  let m: RegExpExecArray | null
  if (/^any card$/i.test(what)) return true
  if ((m = /^(?:the )?cards? titled (.+)$/i.exec(what))) return hasTitle(t, m[1]!)
  if ((m = /^any (?:card|maneuver) with the word "([^"]+)"(?: or "([^"]+)")? in the title$/i.exec(what))) {
    return [m[1], m[2]].some((w) => w !== undefined && norm(t.name).includes(norm(w)))
  }
  if ((m = /^any (non-unique |non-Set-up )?Action(?: card)?$/i.exec(what))) {
    if (asManeuver) return false
    if (/unique/i.test(m[1] ?? '')) return !t.traits?.some((x) => x === 'Unique' || x === 'Universally Unique')
    if (/set-up/i.test(m[1] ?? '')) return !t.traits?.includes('Set-up')
    return true
  }
  if (/^any non-maneuver card$/i.test(what)) return !asManeuver
  if (/^any mid-match card$/i.test(what)) return t.backlash === 'Mid-match'
  if (/^any Foreign Object(?: card)?$/i.test(what)) return t.traits?.includes('Foreign Object') === true
  if (/^any multi card$/i.test(what)) return t.traits?.includes('Multi') === true

  const types = new RegExp(
    `^any (?:(\\d+)D or (greater|less) )?(non-unique |non-Trademark[- ]Finisher )?((?:${SUB})(?:(?:, | or |, or | and )(?:${SUB}))*)? ?maneuvers?(?: (?:of|that does) (\\d+)D or (less|greater)(?: damage)?)?$`,
    'i',
  ).exec(what)
  if (!types) return null
  if (!asManeuver) return false
  const [, n1, dir1, except, list, n2, dir2] = types
  const n = n1 ?? n2
  const dir = (dir1 ?? dir2 ?? '').toLowerCase()
  if (n && (dir === 'less' ? t.damage > Number(n) : t.damage < Number(n))) return false
  if (except && /unique/i.test(except) && t.traits?.some((x) => x === 'Unique' || x === 'Universally Unique')) return false
  if (except && /finisher/i.test(except) && t.subtypes?.includes('Trademark Finisher')) return false
  if (!list) return true
  const wanted = list.split(/,\s*(?:or )?| or | and /i).map(norm)
  // Una maniobra sin subtipo cargado no se puede comparar.
  if (!t.subtypes || t.subtypes.length === 0) return null
  return t.subtypes.some((s) => wanted.includes(norm(s)))
}

/** Lo mismo, con los datos cargados en la ficha. Solo confirma el sí. */
function dataReverses(rev: CardDef, t: CardDef, asManeuver: boolean): Tri {
  const r = rev.reverses
  if (!r) return null
  if (r.maxDamage !== undefined && t.damage > r.maxDamage) return null
  if (r.minDamage !== undefined && t.damage < r.minDamage) return null
  const kinds = r.cardKinds?.some((k) => (k === 'Action' ? !asManeuver : t.traits?.includes(k) === true)) === true
  const types =
    asManeuver && r.maneuverTypes?.some((k) => k === '*' || t.subtypes?.includes(k) === true) === true && !r.cardTitles
  const titles = r.cardTitles?.some((x) => norm(t.name).includes(norm(x))) === true
  return kinds || types || titles ? true : null
}

/** Revertir con una carta de la mano o del Backlash la jugada en curso. */
export function checkReversal(state: GameState, defenderIdx: number, cardId: string): PlayCheck {
  const out: PlayCheck = { blocks: [], notes: [] }
  const res = state.resolution
  const card = known(cardId)
  const target = res ? known(res.cardId) : null
  if (!res || !card || !target) return out
  if (!isReversalCard(card)) {
    out.blocks.push('No es un Reversal.')
    return out
  }
  const ctx = context(state, defenderIdx, card, 'reversal')
  if (!ctx) return out
  // Solo importa quien atacó, también con varios jugadores.
  const attacker = state.players[res.attacker]
  if (attacker) ctx.foes = [attacker]
  fortitudeRule(ctx, ['reversal'], out)
  textRules(ctx, ['reversal'], out)

  const asManeuver = hasManeuver(target) && target.type !== 'Action'
  const immune = sentences(target.text).some((s) => {
    const { mode, rest } = scope(s)
    if (mode && mode !== (asManeuver ? 'maneuver' : 'action')) return false
    return /^(?:this card |it )?cannot be reversed\.?$/i.test(rest)
  })
  if (immune && !/cannot be reversed/i.test(card.text)) out.blocks.push(`${target.name} no se puede revertir.`)

  const byText = textReverses(card, target, asManeuver)
  const reaches = byText ?? dataReverses(card, target, asManeuver)
  if (reaches === false) out.blocks.push(`${card.name} no revierte ${target.name}.`)
  else if (reaches === null) out.notes.push(`Leé el texto de ${card.name}: el juego no puede comprobar si revierte ${target.name}.`)
  return out
}

/** Une el control de varias cartas usadas juntas para revertir. */
export function checkReversals(state: GameState, defenderIdx: number, cardIds: string[]): PlayCheck {
  const many = cardIds.length > 1
  const all = cardIds.map((id) => ({ id, c: checkReversal(state, defenderIdx, id) }))
  const tag = (id: string, s: string) => (many ? `${known(id)?.name ?? id}: ${s}` : s)
  return {
    blocks: [...new Set(all.flatMap(({ id, c }) => c.blocks.map((s) => tag(id, s))))],
    notes: [...new Set(all.flatMap(({ id, c }) => c.notes.map((s) => tag(id, s))))],
  }
}
