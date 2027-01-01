/**
 * Datos crudos de un evento PLE (torneo de lujo).
 *
 * La estructura vive en el código para que todos la vean igual tras cada
 * deploy; `results` es un fallback offline. Los resultados reales de las
 * salas se guardan en Supabase (`ple_match_results`) y la página PLE hace
 * merge de ambos (los remotos mandan). Cuando llega una imagen nueva de la
 * llave, se agrega una versión de imagen (v2, v3…).
 */

export type PLESide = 'left' | 'right'

export interface PLEParticipant {
  superstarId: string
  side: PLESide
  /** Posición en la columna inicial (1 = arriba … 6 = abajo). */
  slot: number
  /** Pase libre: avanza sin luchar directo a la ronda 2. */
  bye: boolean
}

/** De dónde sale un luchador: una posición inicial o el ganador de otra lucha. */
export type PLESource =
  | { kind: 'seed'; side: PLESide; slot: number }
  | { kind: 'winner'; match: string }

export interface PLEMatch {
  id: string
  round: 1 | 2 | 3 | 4
  /** Lado de la llave; null en la final. */
  side: PLESide | null
  sources: [PLESource, PLESource]
}

export interface PLEEvent {
  id: string
  name: string
  /** Fecha o ciudad del evento, para el encabezado. */
  date: string
  /** Logo del evento (banner). */
  logo: string
  /** Imagen de la llave, versionada para caché (v1, v2…). */
  bracket: string
  participants: PLEParticipant[]
  matches: PLEMatch[]
  /** Ganador por lucha jugada: matchId -> superstarId. */
  results: Record<string, string>
  /** Maletín / premio del evento (opcional hasta que llegue la imagen). */
  prize?: { image?: string; text: string }
}
