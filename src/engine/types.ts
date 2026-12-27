import type { DeckProfile } from './deckProfile'

export type Phase =
  | 'opening'
  | 'prematch'
  | 'start'
  | 'draw'
  | 'main'
  | 'reversalWindow'
  | 'overturning'
  | 'end'
  | 'gameover'

/** Zones the manual house-rule tools can move cards between. */
export type ManualZone = 'hand' | 'arsenal' | 'ring' | 'ringside' | 'midmatch' | 'backlashMid' | 'out'

export interface PlayerState {
  id: string
  name: string
  superstarId: string
  isAI: boolean
  aiLevel?: 1 | 2 | 3
  hand: string[]
  /** Opening hand size this player was dealt (defaults to their superstar's). */
  handSize?: number
  /**
   * Perfil de construcción del Arsenal con el que se armó el mazo (marca,
   * alineación, Cheater/Fan/BASH, Unique, Set-up). Se calcula al crear la
   * partida y lo ven todos los jugadores en la pantalla de juego.
   */
  deckProfile?: DeckProfile
  /**
   * Entry order in the room (0 = creator). Tie-breaker for who starts when
   * Superstar Values are equal. Offline games default to their slot order.
   */
  seat?: number
  arsenal: string[]
  ringside: string[]
  ring: string[]
  outOfGame: string[]
  /** Remaining Pre-match cards available from the Backlash deck. */
  backlashPre: string[]
  /** Remaining Mid-match cards available from the Backlash deck. */
  backlashMid: string[]
  /** Mid-match (and Pre-match) cards played during the match, sitting in the Mid-match zone. */
  midmatchPlayed: string[]
  fortitude: number
  eliminated: boolean
  eliminatedReason: string | null
  /** True if this player reversed a maneuver to end the opponent's last turn. */
  reversedLastTurn: boolean
  lastSuccessfullyPlayed: { cardId: string; damage: number } | null
  playedThisTurn: string[]
  /** If set, only this opponent (player index) may see your hand. null = hidden. */
  handRevealedTo: number | null
  hasUsedHeat: boolean
  /** Index of the player who last attacked this player (for multiplayer win attribution). */
  lastAttackerIdx: number | null
  /** Per-type card play counters, tracked across all turns for end-of-game stats. */
  cardPlays: {
    reversals: number
    strikes: number
    grapples: number
    submissions: number
    highRisk: number
    actions: number
    midmatch: number
  }
}

export interface Resolution {
  attacker: number
  target: number
  cardId: string
  /** 'maneuver' | 'action' — how it was played. */
  mode: 'maneuver' | 'action'
  /** Where the card came from ('hand' vs a Backlash pile). */
  source: 'hand' | 'midmatch' | 'prematch'
  /** Number of reversals required to stop it (2 for Multi). */
  reversalHitsNeeded: number
  reversalHits: number
  /** Computed damage after bonuses (may be reduced by partial overturn). */
  damageToDeal: number
  damageDealt: number
  /** True while the defender is choosing whether to reverse from hand. */
  waitingHandReversal: boolean
  /** True once damage is being overturned and reversals may be revealed. */
  overturning: boolean
  /** Reverse from hand already accepted but Multi needs a second hit. */
  partialReversal: boolean
  ended: boolean
}

export type PendingDecision =
  | { type: 'chooseTarget'; playerIdx: number; cardId: string }
  | { type: 'reversalChoice'; defenderIdx: number; cardId: string; reversedPlayers?: number[]; playerChoices?: Record<number, string[] | null> }
  | { type: 'reversalPlayed'; attackerIdx: number; reversalCardIds: string[] }
  | { type: 'overturnCards'; playerIdx: number; cardId: string; damageToDeal: number; overturned: number; purpose: 'damage' | 'reversal'; voluntary: boolean }
  | { type: 'chooseCardsFromHand'; playerIdx: number; count: number; purpose: 'discard' | 'switch' }
  | { type: 'chooseArsenalCards'; playerIdx: number; count: number }
  | { type: 'chooseRingsideCards'; playerIdx: number; count: number; to: 'hand' }
  | { type: 'reorderOpponentArsenal'; playerIdx: number; amount: number }
  | { type: 'chooseOpponentHandCard'; playerIdx: number }
  | { type: 'searchArsenal'; playerIdx: number; count: number }
  | { type: 'concedeChoice'; playerIdx: number; reason: 'pin' | 'countout' }

export interface TurnBonus {
  damageDelta: number
  fortitudeDelta: number
  cannotBeReversed: boolean
  cannotBeTitled?: string
  countAsSetUp: boolean
}

export interface PendingEffects {
  sourcePlayer: number
  sourceCard: string
  effects: import('../data/types').CardEffect[]
  index: number
}

/**
 * One line of the play-by-play summary box, in the syntax
 * "Jugador 1 jugó [Carta], F:5, D:10". Written by the engine when a card is
 * actually played (a reversal logs its own line too).
 *
 * `prematch` / `midmatch` say WHICH Backlash pile the card came from; the
 * other kinds say how it was played.
 */
export type PlayKind = 'maneuver' | 'action' | 'reversal' | 'prematch' | 'midmatch'

export interface PlayLogEntry {
  /** Monotonic id, so React keys stay unique for the whole match. */
  id: number
  /** Seat of the player who played (or moved) the cards. */
  playerIdx: number
  /**
   * The card that was played. Absent on movement lines (`kind: 'move'`):
   * those deliberately never name a card, so the opponent only learns that
   * a move happened — not what moved.
   */
  cardId?: string
  /** How the card was played; `'move'` for a zone-to-zone movement, `'pass'` for a passed Pre-match stage. */
  kind: PlayKind | 'move' | 'pass'
  /** The card's own Fortitude box (absent on movement lines). */
  fortitude?: number
  /** The card's own Damage box (absent on movement lines). */
  damage?: number
  /** Turn in which the play happened. */
  turn: number
  /** Set only on `kind: 'move'`: how many cards went from where to where. */
  move?: { count: number; from: ManualZone; to: ManualZone }
  /**
   * Set only when the player forced a play the rules check had blocked
   * (some manual effect allowed it): the rules it skipped, for the rival.
   */
  forced?: string[]
  /** Set only on `kind: 'pass'`: which Pre-match stage was passed. */
  stage?: string
}

export interface GameState {
  players: PlayerState[]
  activeIndex: number
  turnNumber: number
  phase: Phase
  prematchStage: number
  resolution: Resolution | null
  pendingDecision: PendingDecision | null
  pendingEffects: PendingEffects | null
  turnBonus: TurnBonus | null
  /** Player whose "chain cards cannot be reversed from arsenal" this turn. */
  chainSafeIndex: number | null
  winner: number[] | null
  winType: 'pin' | 'countout' | 'draw' | null
  gameMode: 'rumble' | 'winner-takes-all'
  beltId: string | null
  /** Did the reigning champion agree to defend the belt in this match? */
  beltDefending: boolean | null
  /** Superstar that held the belt before this match started (null = no champion). */
  beltChampionId: string | null
  /** Cards offered to the current player by a pending search. */
  _searchPool?: string[]
  /** Players who already acted in the current Pre-match stage. */
  _prematchActed: number[]
  /** Players who already chose (kept) their opening hand. */
  _openingKept: number[]
  /**
   * Play-by-play summary, oldest first (the box shows it reversed). Optional
   * so states built before this field existed still load.
   */
  playLog?: PlayLogEntry[]
  /**
   * Manual house-rule: card(s) being shown to a specific opponent, from a
   * specific zone. In the viewer's snapshot the granted cards stay face-up,
   * in place, inside that zone's list (the rest shows as card backs).
   */
  _shownCard?: { cardIds: string[]; from: number; to: number; zone?: ManualZone } | null
}
