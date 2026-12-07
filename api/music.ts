import type { IncomingMessage, ServerResponse } from 'node:http'
import { del, list } from '@vercel/blob'
import { handleUpload } from '@vercel/blob/client'
import type { HandleUploadBody } from '@vercel/blob/client'

/**
 * Biblioteca de música compartida.
 *
 *  GET    → lista las canciones subidas (público: la ve todo el que abre la partida)
 *  POST   → valida el PIN y entrega un token para subir desde el navegador
 *           (también recibe los eventos internos de @vercel/blob/client)
 *  DELETE → borra una canción (solo con PIN)
 *
 * El PIN vive en MUSIC_PIN (variable de entorno de Vercel) y jamás llega al
 * navegador: solo se compara aquí, en el servidor.
 */

const PREFIX = 'music/'
const MAX_UPLOAD_BYTES = 80 * 1024 * 1024 // 80 MB por archivo
const AUDIO_EXT = /\.(mp3|m4a|mp4|ogg|oga|opus|wav|flac)$/i
const ALLOWED_CONTENT_TYPES = ['audio/*', 'video/mp4', 'application/octet-stream']

type MusicRequest = IncomingMessage & {
  method?: string
  body?: unknown
}

type MusicResponse = ServerResponse & {
  status(code: number): MusicResponse
  json(body: unknown): MusicResponse
}

type Track = {
  url: string
  pathname: string
  size: number
  uploadedAt: Date
}

/** Comparación en tiempo constante para no filtrar el PIN por tiempos de respuesta. */
function pinMatches(value: unknown): boolean {
  const expected = process.env.MUSIC_PIN
  if (!expected || typeof value !== 'string' || value.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ value.charCodeAt(i)
  }
  return diff === 0
}

async function listAllTracks(): Promise<Track[]> {
  const tracks: Track[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await list({ prefix: PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) })
    tracks.push(...page.blobs)
    if (!page.hasMore || !page.cursor) break
    cursor = page.cursor
  }
  // Las más recientes primero: lo último que subiste aparece arriba.
  return tracks.sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1))
}

export default async function handler(req: MusicRequest, res: MusicResponse): Promise<void> {
  try {
    if (req.method === 'GET') {
      const tracks = await listAllTracks()
      res.setHeader('Cache-Control', 'public, max-age=15')
      res.status(200).json({ tracks })
      return
    }

    if (req.method === 'DELETE') {
      const body = (req.body ?? {}) as { pin?: unknown; url?: unknown }
      if (!pinMatches(body.pin)) {
        res.status(401).json({ error: 'PIN incorrecto' })
        return
      }
      if (typeof body.url !== 'string' || !body.url.startsWith('https://')) {
        res.status(400).json({ error: 'Canción no válida' })
        return
      }
      await del(body.url)
      res.status(200).json({ ok: true })
      return
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>
      const isBlobEvent = typeof body.type === 'string' && body.type.startsWith('blob.')

      // 1) Comprobación de PIN antes de empezar a subir nada.
      if (!isBlobEvent) {
        if (!pinMatches(body.pin)) {
          res.status(401).json({ error: 'PIN incorrecto' })
          return
        }
        res.status(200).json({ ok: true })
        return
      }

      // 2) El SDK pide el token que permitirá subir un archivo concreto.
      const result = await handleUpload({
        request: req,
        body: body as unknown as HandleUploadBody,
        onBeforeGenerateToken: async (pathname, clientPayload) => {
          if (!pinMatches(clientPayload)) {
            throw new Error('PIN incorrecto')
          }
          if (!pathname.startsWith(PREFIX) || !AUDIO_EXT.test(pathname)) {
            throw new Error('Solo se pueden subir archivos de audio')
          }
          return {
            allowedContentTypes: ALLOWED_CONTENT_TYPES,
            maximumSizeInBytes: MAX_UPLOAD_BYTES,
            allowOverwrite: true,
            cacheControlMaxAge: 60 * 60 * 24 * 30,
          }
        },
      })
      res.status(200).json(result)
      return
    }

    res.setHeader('Allow', 'GET, POST, DELETE')
    res.status(405).json({ error: 'Método no permitido' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error interno'
    res.status(500).json({ error: message })
  }
}
