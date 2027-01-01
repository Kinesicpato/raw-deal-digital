import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CardDef } from '../data/types'
import { getCard, getSuperstar } from '../data/cards'
import {
  newGame,
  playCard,
  playPrematchCard,
  passPrematch,
  endTurn,
  activateRingCard,
  applyDecision,
  manualRingToArsenal,
  manualShuffleArsenal,
  manualReorderArsenal,
  manualRevealHand,
  manualRemoveFromZone,
  manualZoneToArsenal,
  manualDrawFromArsenal,
  manualOverturn,
  manualMoveCards,
  flipOverturnCard,
  stopOverturnCard,
  undoReversal,
  type NewGameConfig,
  type ArsenalPosition,
} from '../engine/game'
import type { GameState } from '../engine/types'
import type { ManualZone } from '../engine/game'
import { deckProfileFromPlayer } from '../engine/deckProfile'
import { buildDefaultDeck } from '../data/defaultDeck'
import {
  broadcastState,
  clientSend,
  clientSendIntent,
  hostSendError,
  hostSetSuperstar,
  hostSetHandSize,
  hostSetBelt,
  hostSetPLE,
  hostShareDecks,
  hostApproveJoin,
  hostRejectJoin,
  hostSetGameStarted,
  isMatchLive,
  randomCode,
  startClient,
  startHost,
  stopOnline,
  onlineRole,
  isOnline,
} from '../online/network'
import {
  decisionOwner,
  type IntentName,
  type JoinRequest,
  type RosterEntry,
  type SharedDeck,
  type GameMode,
} from '../online/types'
import { saveGameResult } from '../online/stats'
import { recordGameForPLE } from '../online/ple'

export interface DeckDraft {
  name: string
  superstarId: string
  arsenal: string[]
  backlashPre: string[]
  backlashMid: string[]
}

export type View = 'menu' | 'setup' | 'deck' | 'game' | 'lobby' | 'stats' | 'ple'

interface OnlineInfo {
  role: 'host' | 'client' | null
  code: string | null
  myIdx: number | null
  roster: RosterEntry[]
  sharedDecks: SharedDeck[]
  connected: boolean
  isSpectator?: boolean
  gameMode: GameMode
  beltId: string | null
  /** Champion's answer for the belt in play: null = still unanswered. */
  beltDefending: boolean | null
  /** Host side: join requests waiting for an answer. */
  joinRequests: JoinRequest[]
  /** Client side: our join request is queued, waiting for the host's answer. */
  pendingApproval: boolean
  /** PLE event this room feeds (null = friendly, results never recorded). */
  pleId: string | null
  /** Bracket match chosen for the next game (host side); null = not recording. */
  pleMatchId: string | null
}

interface AppState {
  view: View
  decks: DeckDraft[]
  activeDeckId: string | null
  game: GameState | null
  lastError: string | null
  online: OnlineInfo
  /** superstar id of each belt's current holder (loaded from stats). */
  beltOwners: Record<string, string>

  pendingArsenalMove: { playerIdx: number; from: ManualZone; cardIds: string[] } | null
  setPendingArsenalMove: (pending: { playerIdx: number; from: ManualZone; cardIds: string[] } | null) => void

  setView: (v: View) => void
  /**
   * Evento PLE preseleccionado al tocar "Crear sala de este PLE" desde la
   * página PLE: el lobby lo usa como valor inicial del selector y lo limpia.
   */
  pleDraft: string | null
  setPLEDraft: (pleId: string | null) => void
  saveDeck: (deck: DeckDraft) => string | null
  deleteDeck: (id: string) => void
  setActiveDeck: (id: string | null) => void
  updateDeck: (patch: Partial<DeckDraft>) => void

  startGame: (cfg: NewGameConfig) => boolean
  /** `force`: play even if the rules check blocks it (a manual effect allows it). */
  playCardAction: (cardId: string, source?: 'hand' | 'midmatch' | 'prematch', force?: boolean) => void
  /** Pre-match phase: put a Pre-match card from your Backlash into the Ring. */
  playPrematchAction: (cardId: string, force?: boolean) => void
  /** Pre-match phase: pass on the current stage (the next player then acts). */
  passPrematchAction: () => void
  endTurnAction: () => void
  activateRingAction: (cardId: string) => void
  resolvePending: (payload: unknown) => void
  resolveReversal: (payload: { cardIds: string[]; force?: boolean } | null) => void
  undoReversalAction: (defenderIdx: number, reversalCardIds: string[]) => void
  flipOverturn: () => void
  stopOverturn: () => void
  newGameAgain: () => void
  clearError: () => void
  manualRingToArsenal: (playerIdx: number, cardIds: string[]) => string | null
  manualShuffleArsenal: (playerIdx: number) => void
  manualReorderArsenal: (playerIdx: number, orderedIds: string[]) => string | null
  manualRevealHand: (playerIdx: number, targetIdx: number | null) => void
  manualRemove: (playerIdx: number, zone: 'hand' | 'ring' | 'ringside', cardIds: string[]) => string | null
  manualZoneToArsenal: (playerIdx: number, zone: 'hand' | 'ring' | 'ringside', cardIds: string[]) => string | null
  manualDrawFromArsenal: (playerIdx: number, count: number) => string | null
  manualOverturn: (playerIdx: number, count: number) => string | null
  manualMove: (playerIdx: number, from: ManualZone, to: ManualZone, cardIds: string[], position?: ArsenalPosition) => string | null
  showCardToOpponent: (fromPlayer: number, cardId: string, toPlayer: number, zone: ManualZone) => void
  clearShownCard: () => void
  setLastError: (msg: string | null) => void

  reshareDecks: () => void
  createRoom: (name: string, seats: number, pleId?: string | null) => void
  joinRoom: (code: string, name: string) => void
  leaveOnline: () => void
  /** Host: choose (or clear) the PLE event this room feeds. */
  setPLE: (pleId: string | null) => void
  /** Host: choose (or clear) the bracket match the next game will record. */
  setPLEMatch: (matchId: string | null) => void
  onlineSetRoster: (roster: RosterEntry[]) => void
  onlineSetMyIdx: (idx: number) => void
  setOnlineRole: (role: 'player' | 'spectator') => void
  onlinePickSuperstar: (superstarId: string, deck?: { name: string | null; arsenal: string[]; backlashPre: string[]; backlashMid: string[] } | null, handSize?: number | null) => void
  onlineSetHandSize: (handSize: number) => void
  setGameMode: (mode: GameMode) => void
  setBeltId: (beltId: string | null) => void
  setBeltOwners: (owners: Record<string, string>) => void
  answerBeltDefense: (defending: boolean) => void
  startOnlineGame: (skipPrematch?: boolean) => void
  applyRemoteState: (game: GameState) => void
  /** Host: admit a client that asked to join (creates the seat if needed). */
  approveJoin: (senderId: string) => void
  /** Host: turn down a join request. */
  rejectJoin: (senderId: string) => void
}

function cloneGame(g: GameState): GameState {
  // Deep clone (not a shallow { ...g }) so successive online snapshots never
  // share nested references (players, resolution) that could be mutated
  // independently on the host and a peer, causing desynced views.
  return JSON.parse(JSON.stringify(g))
}

const defaultOnline: OnlineInfo = {
  role: null,
  code: null,
  myIdx: null,
  roster: [],
  sharedDecks: [],
  connected: false,
  gameMode: 'rumble',
  beltId: null,
  beltDefending: null,
  joinRequests: [],
  pendingApproval: false,
  pleId: null,
  pleMatchId: null,
}

/** Which superstar holds the belt in play and which seat (if any) plays it. */
function beltContext(
  o: OnlineInfo,
  owners: Record<string, string>,
): { owner: string | null; championIdx: number | null } {
  if (!o.beltId) return { owner: null, championIdx: null }
  const owner = owners[o.beltId]
  if (!owner) return { owner: null, championIdx: null }
  const seat = o.roster.find((r) => r.connected && !r.spectator && r.superstarId === owner)
  return { owner, championIdx: seat ? seat.idx : null }
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      function isClient(): boolean {
        return get().online.role === 'client'
      }

      function route(action: IntentName, args: unknown[]): boolean {
        if (isClient()) {
          clientSendIntent(action, args)
          return true
        }
        return false
      }

      return {
        view: 'menu',
        pleDraft: null,
        decks: [],
        activeDeckId: null,
        game: null,
        lastError: null,
        online: defaultOnline,
        beltOwners: {},
        pendingArsenalMove: null,

        setPendingArsenalMove: (pending) => set({ pendingArsenalMove: pending }),

        setView: (v) => set({ view: v }),
        setPLEDraft: (pleId) => set({ pleDraft: pleId }),

        saveDeck: (deck) => {
          const s = get()
          const existing = s.decks.find((d) => d.name === deck.name)
          if (!existing && s.decks.length >= 10) return 'Guardá max 10 mazos. Borrá uno antes de crear otro.'
          set((st) => {
            const decks = existing
              ? st.decks.map((d) => (d.name === deck.name ? { ...d, ...deck } : d))
              : [...st.decks, deck]
            return { decks }
          })
          return null
        },

        deleteDeck: (id) =>
          set((s) => ({
            decks: s.decks.filter((d) => d.name !== id),
            activeDeckId: s.activeDeckId === id ? null : s.activeDeckId,
          })),

        setActiveDeck: (id) => set({ activeDeckId: id }),

        updateDeck: (patch) =>
          set((s) => {
            const id = s.activeDeckId
            if (!id) return {}
            return {
              decks: s.decks.map((d) => (d.name === id ? { ...d, ...patch } : d)),
            }
          }),

        startGame: (cfg) => {
          // The room owns this `game` slot: a local match must never replace
          // (nor leak into) an open online room — from here is where the
          // room's match gets broadcast.
          if (get().online.role !== null) {
            set({ lastError: 'Salí de la sala online para empezar una partida local.', view: 'lobby' })
            return false
          }
          const game = newGame(cfg)
          set({ game, lastError: null })
          return true
        },

        playCardAction: (cardId, source = 'hand', force = false) => {
          // During the Pre-match phase a card from the Pre-match pile is its
          // own action (not a Main Segment play), so it goes through the
          // Pre-match rules — on the wire it is a `playPrematchAction`.
          if (source === 'prematch' && get().game?.phase === 'prematch') {
            get().playPrematchAction(cardId, force)
            return
          }
          if (route('playCardAction', [cardId, source, force])) return
          const s = get()
          if (!s.game) return
          const err = playCard(s.game, s.game.activeIndex, cardId, source, force)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        playPrematchAction: (cardId, force = false) => {
          if (route('playPrematchAction', [cardId, force])) return
          const s = get()
          if (!s.game) return
          const err = playPrematchCard(s.game, s.game.activeIndex, cardId, force)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        passPrematchAction: () => {
          if (route('passPrematchAction', [])) return
          const s = get()
          if (!s.game) return
          passPrematch(s.game)
          refreshGame(set, get)
        },

        endTurnAction: () => {
          if (route('endTurnAction', [])) return
          const s = get()
          if (!s.game) return
          endTurn(s.game)
          refreshGame(set, get)
        },

        activateRingAction: (cardId) => {
          if (route('activateRingAction', [cardId])) return
          const s = get()
          if (!s.game) return
          const err = activateRingCard(s.game, s.game.activeIndex, cardId)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        resolvePending: (payload) => {
          if (route('resolvePending', [payload])) return
          const s = get()
          if (!s.game) return
          const d = s.game.pendingDecision
          if (!d) return
          const err = applyDecision(s.game, d, payload)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        resolveReversal: (payload) => {
          if (route('resolveReversal', [payload])) return
          const s = get()
          if (!s.game) return
          const d = s.game.pendingDecision
          if (!d || d.type !== 'reversalChoice') return
          const err = applyDecision(
            s.game,
            d,
            payload,
          )
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        undoReversalAction: (defenderIdx, reversalCardIds) => {
          if (route('undoReversalAction', [defenderIdx, reversalCardIds])) return
          const s = get()
          if (!s.game) return
          const d = s.game.pendingDecision
          if (!d || d.type !== 'reversalPlayed') return
          const err = undoReversal(s.game, defenderIdx, reversalCardIds)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        flipOverturn: () => {
          if (route('flipOverturn', [])) return
          const s = get()
          if (!s.game) return
          const d = s.game.pendingDecision
          if (!d || d.type !== 'overturnCards') return
          const err = flipOverturnCard(s.game, d.playerIdx)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        stopOverturn: () => {
          if (route('stopOverturn', [])) return
          const s = get()
          if (!s.game) return
          const d = s.game.pendingDecision
          if (!d || d.type !== 'overturnCards') return
          const err = stopOverturnCard(s.game, d.playerIdx)
          if (err) {
            set({ lastError: err })
            return
          }
          refreshGame(set, get)
        },

        newGameAgain: () => {
          const s = get()
          if (!s.game) return
          set({ view: 'menu', game: null, lastError: null })
        },

        clearError: () => set({ lastError: null }),

        setLastError: (msg) => set({ lastError: msg }),

        manualRingToArsenal: (playerIdx, cardIds) => {
          const s = get()
          if (!s.game) return null
          if (route('manualRingToArsenal', [playerIdx, cardIds])) return null
          const err = manualRingToArsenal(s.game, playerIdx, cardIds)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualShuffleArsenal: (playerIdx) => {
          const s = get()
          if (!s.game) return
          if (route('manualShuffleArsenal', [playerIdx])) return
          manualShuffleArsenal(s.game, playerIdx)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
        },

        manualReorderArsenal: (playerIdx, orderedIds) => {
          const s = get()
          if (!s.game) return null
          if (route('manualReorderArsenal', [playerIdx, orderedIds])) return null
          const err = manualReorderArsenal(s.game, playerIdx, orderedIds)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualRevealHand: (playerIdx, targetIdx) => {
          const s = get()
          if (!s.game) return
          if (route('manualRevealHand', [playerIdx, targetIdx])) return
          manualRevealHand(s.game, playerIdx, targetIdx)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
        },

        showCardToOpponent: (fromPlayer, cardId, toPlayer, zone) => {
          const s = get()
          if (!s.game) return
          if (cardId === '__hidden__') return // never "show" a placeholder
          if (route('showCardToOpponent', [fromPlayer, cardId, toPlayer, zone])) return
          const prev = s.game._shownCard
          if (prev && prev.from === fromPlayer && prev.to === toPlayer && prev.zone === zone) {
            if (prev.cardIds.includes(cardId)) return // already showing this exact card
            s.game._shownCard = { cardIds: [...prev.cardIds, cardId], from: fromPlayer, to: toPlayer, zone }
          } else {
            s.game._shownCard = { cardIds: [cardId], from: fromPlayer, to: toPlayer, zone }
          }
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
        },

        clearShownCard: () => {
          const s = get()
          if (!s.game) return
          if (route('clearShownCard', [])) return
          s.game._shownCard = null
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
        },

        manualRemove: (playerIdx, zone, cardIds) => {
          const s = get()
          if (!s.game) return null
          if (route('manualRemove', [playerIdx, zone, cardIds])) return null
          const err = manualRemoveFromZone(s.game, playerIdx, cardIds, zone)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualZoneToArsenal: (playerIdx, zone, cardIds) => {
          const s = get()
          if (!s.game) return null
          if (route('manualZoneToArsenal', [playerIdx, zone, cardIds])) return null
          const err = manualZoneToArsenal(s.game, playerIdx, zone, cardIds)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualDrawFromArsenal: (playerIdx, count) => {
          const s = get()
          if (!s.game) return null
          if (route('manualDrawFromArsenal', [playerIdx, count])) return null
          const err = manualDrawFromArsenal(s.game, playerIdx, count)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualOverturn: (playerIdx, count) => {
          const s = get()
          if (!s.game) return null
          if (route('manualOverturn', [playerIdx, count])) return null
          const err = manualOverturn(s.game, playerIdx, count)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        manualMove: (playerIdx, from, to, cardIds, position = 'end') => {
          const s = get()
          if (!s.game) return null
          if (route('manualMove', [playerIdx, from, to, cardIds, position])) return null
          const err = manualMoveCards(s.game, playerIdx, from, to, cardIds, position)
          set((st) => ({ game: st.game ? { ...st.game } : null }))
          if (s.online.role === 'host' && s.game && isMatchLive()) broadcastState(s.game)
          return err
        },

        // -------------------------------------------------------------------
        // ONLINE
        // -------------------------------------------------------------------

        reshareDecks: () => {
          const s = get()
          if (s.online.role !== 'host') return
          const decks = get().decks.map((d) => ({ ...d }))
          set({ online: { ...s.online, sharedDecks: decks } })
          hostShareDecks(decks)
        },

        createRoom: async (name, seats, pleId = null) => {
          stopOnline()
          const code = randomCode()
          const prevMode = get().online.gameMode
          const prevBelt = get().online.beltId
          const roster: RosterEntry[] = Array.from({ length: Math.max(2, seats) }, (_, i) => ({
            idx: i,
            name: i === 0 ? name : '',
            superstarId: null,
            handSize: null,
            deck: null,
            connected: i === 0,
          }))
          set({
            online: { role: 'host', code, myIdx: 0, roster, sharedDecks: get().decks.map((d) => ({ ...d })), connected: false, gameMode: prevMode, beltId: prevBelt, beltDefending: null, joinRequests: [], pendingApproval: false, pleId, pleMatchId: null },
            view: 'lobby',
            lastError: null,
          })
          try {
            await startHost(code, seats, name, {
              onOpen: () => {
                const st = get()
                set({ online: { ...st.online, connected: true } })
              },
              onRoster: (r) => {
                const st = get()
                let online = { ...st.online, roster: r }
                // The belt can only be played while its champion is in the room.
                const { championIdx } = beltContext(online, st.beltOwners)
                if (online.beltId && st.beltOwners[online.beltId] && championIdx === null) {
                  online = { ...online, beltId: null, beltDefending: null }
                  hostSetBelt(null, null)
                }
                set({ online })
              },
              onIntent: (idx, action, args) => applyRemoteIntent(get, idx, action, args),
              onPeerClosed: () => {
                /* roster already updated via onRoster */
              },
              onBeltDefense: (idx, defending) => {
                const st = get()
                const o = st.online
                const { owner, championIdx } = beltContext(o, st.beltOwners)
                if (o.role !== 'host' || !owner || championIdx !== idx) return
                set({ online: { ...o, beltDefending: defending } })
                hostSetBelt(o.beltId, defending)
              },
              onJoinRequest: (req) => {
                set((s) => ({
                  online: { ...s.online, joinRequests: [...s.online.joinRequests.filter((r) => r.senderId !== req.senderId), req] },
                }))
              },
              onJoinLeave: (senderId) => {
                set((s) => ({
                  online: { ...s.online, joinRequests: s.online.joinRequests.filter((r) => r.senderId !== senderId) },
                }))
              },
              onAdmitted: () => {
                // A (re)admitted client needs the running game right away.
                // isMatchLive() guards against broadcasting a persisted game
                // from a previous session into a fresh lobby.
                const st = get()
                if (st.game && isMatchLive()) broadcastState(st.game)
              },
              onError: (message) => set({ lastError: message }),
            })
          } catch (err) {
            stopOnline()
            set({
              online: defaultOnline,
              lastError: err instanceof Error ? err.message : 'No pude crear la sala. Intentá de nuevo.',
            })
            return
          }
          // startHost() clears the module-level room state first, so the belt
          // and the shared decks have to be announced after that call.
          hostSetBelt(prevBelt, null)
          hostSetPLE(pleId)
          hostShareDecks(get().decks.map((d) => ({ ...d })))
        },

        joinRoom: async (code, name) => {
          stopOnline()
          set({
            online: { role: 'client', code: code.toUpperCase(), myIdx: null, roster: [], sharedDecks: [], connected: false, gameMode: 'rumble', beltId: null, beltDefending: null, joinRequests: [], pendingApproval: false, pleId: null, pleMatchId: null },
            view: 'lobby',
            lastError: null,
          })
          try {
            await startClient(code, name, {
              onOpen: () => {
                const st = get()
                set({ online: { ...st.online, connected: true } })
              },
              onWelcome: (idx, roster) => {
                const st = get()
                // Mid-game approvals arrive already flagged as spectators in
                // the roster: mirror that locally so the UI never offers controls.
                // An explicit non-spectator flag (a reconnecting PLAYER) must
                // likewise clear any stale spectator state from a past session.
                const me = roster.find((r) => r.idx === idx)
                const isSpectator =
                  me?.spectator === true ? true : me?.spectator === false ? false : st.online.isSpectator
                set({ online: { ...st.online, myIdx: idx, roster, pendingApproval: false, isSpectator } })
              },
              onRoster: (roster) => {
                const st = get()
                set({ online: { ...st.online, roster } })
              },
              onDecks: (decks) => {
                const st = get()
                set({ online: { ...st.online, sharedDecks: decks } })
              },
              onBelt: (beltId, defending) => {
                const st = get()
                set({ online: { ...st.online, beltId, beltDefending: defending } })
              },
              onPLE: (pleId) => {
                const st = get()
                set({ online: { ...st.online, pleId } })
              },
              onState: (game) => {
                const st = get()
                set({ online: st.online, game, view: 'game', lastError: null })
              },
              onError: (message) => set({ lastError: message }),
              onJoinPending: () => {
                set((s) => ({ online: { ...s.online, pendingApproval: true } }))
              },
              onJoinDenied: (reason) => {
                stopOnline()
                set({
                  online: defaultOnline,
                  view: 'lobby',
                  lastError: reason ?? 'El anfitrión no autorizó tu ingreso a la sala.',
                })
              },
              onClosed: () => {
                set({ lastError: 'La sala se cerró (el anfitrión se desconectó).', view: 'menu', game: null })
                stopOnline()
              },
            })
          } catch (err) {
            stopOnline()
            set({
              online: defaultOnline,
              lastError: err instanceof Error ? err.message : 'No pude unirme a la sala. Intentá de nuevo.',
            })
          }
        },

        leaveOnline: () => {
          stopOnline()
          set({ online: defaultOnline, view: 'menu', game: null, lastError: null })
        },

        onlineSetRoster: (roster) => {
          const st = get()
          set({ online: { ...st.online, roster } })
        },

        onlineSetMyIdx: (idx) => {
          const st = get()
          set({ online: { ...st.online, myIdx: idx } })
        },

        setOnlineRole: (role) => {
          const st = get()
          const isSpectator = role === 'spectator'
          if (st.online.role === 'client') {
            clientSend({ type: 'setRole', role })
          } else if (st.online.role === 'host' && st.online.myIdx !== null) {
            const roster = st.online.roster.map((r) =>
              r.idx === st.online.myIdx ? { ...r, spectator: isSpectator } : r,
            )
            set({ online: { ...st.online, roster, isSpectator } })
            return
          }
          set({ online: { ...st.online, isSpectator } })
        },

        onlinePickSuperstar: (superstarId, deck = null, handSize = null) => {
          const st = get()
          const d = buildDefaultDeck(superstarId)
          const pick = deck ?? { name: null, arsenal: d.arsenal, backlashPre: d.pre, backlashMid: d.mid }
          const hs =
            handSize ??
            st.online.roster[st.online.myIdx ?? -1]?.handSize ??
            getSuperstar(superstarId).handSize
          if (st.online.role === 'host' && st.online.myIdx !== null) {
            hostSetSuperstar(st.online.myIdx, superstarId, pick)
            const roster = st.online.roster.map((r) =>
              r.idx === st.online.myIdx ? { ...r, superstarId, handSize: hs, deck: pick } : r,
            )
            set({ online: { ...st.online, roster } })
          } else if (st.online.role === 'client') {
            clientSend({ type: 'pick', superstarId, handSize: hs, deck: pick })
            const roster = st.online.roster.map((r) =>
              r.idx === st.online.myIdx ? { ...r, superstarId, handSize: hs, deck: pick } : r,
            )
            set({ online: { ...st.online, roster } })
          }
        },

        onlineSetHandSize: (handSize) => {
          const st = get()
          const clamped = Math.max(1, Math.min(12, Math.round(handSize)))
          if (st.online.myIdx === null) return
          const roster = st.online.roster.map((r) =>
            r.idx === st.online.myIdx ? { ...r, handSize: clamped } : r,
          )
          set({ online: { ...st.online, roster } })
          if (st.online.role === 'host') {
            hostSetHandSize(st.online.myIdx, clamped)
          } else if (st.online.role === 'client') {
            clientSend({
              type: 'pick',
              superstarId: roster[st.online.myIdx]?.superstarId ?? '',
              handSize: clamped,
              deck: roster[st.online.myIdx]?.deck ?? null,
            })
          }
        },

        setGameMode: (mode) => {
          const st = get()
          set({ online: { ...st.online, gameMode: mode } })
        },

        setBeltId: (beltId) => {
          const st = get()
          set({ online: { ...st.online, beltId, beltDefending: null } })
          if (st.online.role === 'host') hostSetBelt(beltId, null)
        },

        setPLE: (pleId) => {
          const st = get()
          if (st.online.role !== 'host') return
          set({ online: { ...st.online, pleId, pleMatchId: null } })
          hostSetPLE(pleId)
        },

        setPLEMatch: (matchId) => {
          const st = get()
          if (st.online.role !== 'host') return
          set({ online: { ...st.online, pleMatchId: matchId } })
        },

        setBeltOwners: (owners) => {
          const st = get()
          set({ beltOwners: owners })
          const o = st.online
          if (o.role !== 'host' || !o.beltId || !owners[o.beltId]) return
          if (beltContext(o, owners).championIdx === null) {
            set({ online: { ...o, beltId: null, beltDefending: null } })
            hostSetBelt(null, null)
          }
        },

        answerBeltDefense: (defending) => {
          const st = get()
          const o = st.online
          const { owner, championIdx } = beltContext(o, st.beltOwners)
          if (!owner || championIdx === null || championIdx !== o.myIdx) return
          if (o.role === 'host') {
            set({ online: { ...o, beltDefending: defending } })
            hostSetBelt(o.beltId, defending)
          } else if (o.role === 'client') {
            set({ online: { ...o, beltDefending: defending } })
            clientSend({ type: 'beltDefense', defending })
          }
        },

        startOnlineGame: (skipPrematch) => {
          const st = get()
          if (st.online.role !== 'host' || !st.online.roster.length) return
          const players = st.online.roster
            .filter((r) => r.connected && !r.spectator && r.superstarId)
            .sort((a, b) => a.idx - b.idx)
          if (players.length < 2) {
            set({ lastError: 'Se necesitan al menos 2 jugadores con Superestrella elegida.' })
            return
          }
          const { owner, championIdx } = beltContext(st.online, st.beltOwners)
          if (st.online.beltId && owner && championIdx === null) {
            set({ lastError: 'El campeón del cinturón no está en la sala. Sacá el cinturón o esperá a que entre.' })
            return
          }
          if (championIdx !== null && st.online.beltDefending === null) {
            set({ lastError: 'El campeón tiene que responder si defiende el cinturón.' })
            return
          }
          const cfg: NewGameConfig = {
            players: players.map((r) => {
              const dd = buildDefaultDeck(r.superstarId!)
              // A picked deck is used exactly as designed: if the player saved
              // it without Pre-match / Mid-match (Backlash) cards, those stay
              // empty instead of silently falling back to the default deck.
              return {
                name: r.name,
                superstarId: r.superstarId!,
                handSize: r.handSize ?? undefined,
                seat: r.idx,
                arsenal: r.deck ? r.deck.arsenal : dd.arsenal,
                backlashPre: r.deck ? r.deck.backlashPre : dd.pre,
                backlashMid: r.deck ? r.deck.backlashMid : dd.mid,
              }
            }),
            gameMode: st.online.gameMode,
            beltId: st.online.beltId ?? null,
            beltChampionId: owner,
            beltDefending: owner ? st.online.beltDefending : null,
            skipPrematch,
          }
          const game = newGame(cfg)
          hostSetGameStarted(true)
          set({ game, lastError: null, view: 'game' })
          broadcastState(game)
        },

        applyRemoteState: (game) => {
          const st = get()
          set({ online: st.online, game, view: 'game', lastError: null })
        },

        approveJoin: (senderId) => {
          const st = get()
          if (st.online.role !== 'host') return
          const admitted = hostApproveJoin(senderId)
          set((s) => ({
            online: { ...s.online, joinRequests: s.online.joinRequests.filter((r) => r.senderId !== senderId) },
          }))
          if (!admitted) {
            set({ lastError: 'No pude darle lugar (la sala llegó al máximo).' })
            return
          }
          // A mid-game approval has to reach the newcomer right away: they are
          // not in the roster yet when the last broadcast happened.
          // isMatchLive() keeps a stale persisted game out of a fresh lobby.
          if (st.game && isMatchLive()) broadcastState(st.game)
        },

        rejectJoin: (senderId) => {
          const st = get()
          if (st.online.role !== 'host') return
          hostRejectJoin(senderId)
          set((s) => ({
            online: { ...s.online, joinRequests: s.online.joinRequests.filter((r) => r.senderId !== senderId) },
          }))
        },
      }
    },
    {
      name: 'rawdeal-store',
      partialize: (s) => ({
        decks: s.decks,
        activeDeckId: s.activeDeckId,
        view: s.view === 'game' ? 'menu' : s.view === 'lobby' ? 'menu' : s.view === 'stats' ? 'menu' : s.view,
        game: s.game,
      }),
      version: 2,
      migrate: (persisted) => {
        // v1 → v2: el perfil de construcción no existía o solo se calculaba
        // con el Arsenal (sin el Backlash). Se recalcula con todas las zonas
        // de cada jugador de la partida guardada.
        const p = persisted as { game?: GameState | null } | null | undefined
        if (p?.game) {
          for (const pl of p.game.players) {
            try {
              pl.deckProfile = deckProfileFromPlayer(pl, getCard)
            } catch {
              /* cartas desconocidas: se queda sin perfil recalculado */
            }
          }
        }
        return persisted
      },
    },
  ),
)

/**
 * After any engine mutation, re-render the game state. There is no AI
 * anymore: every player is controlled by a human.
 */
let statsSavedForGame = false
let pleSavedForGame = false

function refreshGame(
  set: (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void,
  get: () => AppState,
): void {
  set((s) => ({ game: s.game ? cloneGame(s.game) : null }))
  const st = get()
  if (st.online.role === 'host' && st.game && isMatchLive()) broadcastState(st.game)

  if (st.online.role === 'host' && st.game && st.game.phase === 'gameover' && !statsSavedForGame) {
    statsSavedForGame = true
    saveGameResult(st.game).catch(() => {})
    // Salas ligadas a un PLE: registrar la lucha elegida. Las salas amistosas
    // (pleId null) y las partidas locales nunca escriben en la llave.
    const { pleId, pleMatchId, code } = st.online
    if (pleId && pleMatchId && !pleSavedForGame) {
      pleSavedForGame = true
      recordGameForPLE(st.game, pleId, pleMatchId, code)
        .then((outcome) => {
          if (outcome === 'invalid') {
            set({ lastError: 'El resultado no coincide con la lucha del PLE elegida: no se registró.' })
          }
        })
        .catch(() => set({ lastError: 'No pude registrar el resultado del PLE. Revisá la conexión.' }))
    }
  }
  if (st.game && st.game.phase !== 'gameover') {
    statsSavedForGame = false
    pleSavedForGame = false
  }
}

/** Which player index a given intent action requires (host-side). */
export function actorFor(game: GameState | null, action: IntentName): number | null {
  if (!game) return null
  switch (action) {
    case 'resolveReversal':
      if (game.pendingDecision?.type === 'reversalChoice') {
        if (game.pendingDecision.reversedPlayers && game.players.length > 2) return null
        return game.pendingDecision.defenderIdx
      }
      return null
    case 'undoReversalAction':
      if (game.pendingDecision?.type === 'reversalPlayed') {
        return game.resolution?.target ?? null
      }
      return null
    case 'resolvePending':
      return decisionOwner(game)
    case 'flipOverturn':
    case 'stopOverturn':
      if (game.pendingDecision?.type === 'overturnCards') return game.pendingDecision.playerIdx
      return null
    default:
      return game.activeIndex
  }
}

const MANUAL_INTENTS: IntentName[] = [
  'manualMove',
  'manualRingToArsenal',
  'manualZoneToArsenal',
  'manualRemove',
  'manualDrawFromArsenal',
  'manualOverturn',
  'manualShuffleArsenal',
  'manualReorderArsenal',
  'manualRevealHand',
  'showCardToOpponent',
  'clearShownCard',
]

/** Host handles a remote client intent, validating it's that player's move. */
export function applyRemoteIntent(
  get: () => AppState,
  idx: number,
  action: IntentName,
  args: unknown[],
): void {
  const s = get()
  // Intents act only on the room's LIVE match — never on a stale persisted
  // game from a previous session sitting in this store.
  if (!s.game || !isMatchLive()) {
    hostSendError(idx, 'La partida de la sala todavía no empezó.')
    return
  }
  try {
    if (MANUAL_INTENTS.includes(action)) {
      if (action === 'manualRevealHand') {
        // A player may show their own hand to anyone, or reveal a specific
        // opponent's hand to themselves (and hide either reveal they made).
        const [player, target] = args as [number, number | null]
        const valid =
          player === idx ||
          (target !== null && target === idx) ||
          (target === null && s.game?.players[player]?.handRevealedTo === idx)
        if (!valid) {
          hostSendError(idx, 'Solo podés revelar tu mano o la de un oponente para vos mismo.')
          return
        }
      } else if (action === 'showCardToOpponent') {
        const [fromPlayer] = args as [number, string, number, string]
        if (fromPlayer !== idx) {
          hostSendError(idx, 'Solo podés mostrar tus propias cartas.')
          return
        }
      } else if (action === 'clearShownCard') {
        // The player who granted the reveal — or the one it was granted to —
        // may take it back.
        const sc = s.game._shownCard
        if (!sc || (idx !== sc.from && idx !== sc.to)) {
          hostSendError(idx, 'No hay ninguna muestra de cartas para ocultar.')
          return
        }
      } else if (action !== 'undoReversalAction' && (args.length === 0 || args[0] !== idx)) {
        hostSendError(idx, 'Solo podés mover tus propias cartas.')
        return
      }
      const fn = (s as unknown as Record<string, (...args: unknown[]) => void>)[action]
      if (typeof fn === 'function') fn(...args)
      return
    }
    const allowed = actorFor(s.game, action)
    // reversalPlayed is an announcement — any player may dismiss it.
    const isReversalAnnouncement =
      action === 'resolvePending' && s.game?.pendingDecision?.type === 'reversalPlayed'
    // undoReversalAction is allowed for the defender (the one who chose the reversal).
    const isUndoReversal =
      action === 'undoReversalAction' && s.game?.pendingDecision?.type === 'reversalPlayed'
    // In multiplayer, any non-attacker player may reverse (actorFor returns null for this case).
    const isMultiReversal =
      action === 'resolveReversal' &&
      s.game?.pendingDecision?.type === 'reversalChoice' &&
      s.game?.pendingDecision?.reversedPlayers &&
      s.game?.players.length > 2
    if (isMultiReversal) {
      const attacker = s.game!.resolution?.attacker
      if (idx === attacker) {
        hostSendError(idx, 'No es tu turno o la jugada no es válida.')
        return
      }
      const d = s.game!.pendingDecision
      if (d && d.type === 'reversalChoice' && d.reversedPlayers!.includes(idx)) {
        hostSendError(idx, 'Ya tomaste una decisión de reversal.')
        return
      }
    } else if (allowed === null || (allowed !== idx && !isReversalAnnouncement && !isUndoReversal)) {
      hostSendError(idx, 'No es tu turno o la jugada no es válida.')
      return
    }
    const fn = (s as unknown as Record<string, (...args: unknown[]) => void>)[action]
    if (typeof fn === 'function') {
      // An error in a guest's play belongs on the guest's screen, not here.
      const mine = get().lastError
      s.setLastError(null)
      fn(...args)
      const theirs = get().lastError
      s.setLastError(mine)
      if (theirs) hostSendError(idx, theirs)
    }
  } catch (err) {
    console.error('[host] Error processing intent', action, 'from player', idx, err)
    hostSendError(idx, 'Ocurrió un error procesando tu acción. Intentá de nuevo.')
    // Ensure clients still get the latest (possibly partially mutated) state
    // even after an error, so the game doesn't freeze on a stale snapshot.
    try {
      const st = get()
      if (st.game && isMatchLive()) broadcastState(st.game)
    } catch {
      // Broadcast best-effort; nothing more we can do.
    }
  }
}

export function getCardSafe(id: string): CardDef {
  try {
    return getCard(id)
  } catch {
    return {
      id,
      name: `Unknown (${id})`,
      type: 'Action',
      fortitude: 0,
      damage: 0,
      text: 'Card data missing.',
    }
  }
}

export { onlineRole, isOnline }