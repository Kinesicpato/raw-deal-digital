import type { IncomingMessage, ServerResponse } from 'node:http'
import { del, list } from '@vercel/blob'
import { handleUpload } from '@vercel/blob/client'
import type { HandleUploadBody } from '@vercel/blob/client'

/**
 * Biblioteca de música compartida de todos los jugadores.
 *
 *  GET    → lista las canciones subidas (público: la ve todo el que abre la partida,
 *           sin importar desde qué equipo entre)
 *  POST   → emite el token que permite subir un archivo desde el navegador
 *           (también recibe los eventos internos de @vercel/blob/client)
 *  DELETE → borra una canción
 *
 * No hay PIN: sube y borra cualquiera. Por eso acá se validan los límites que
 * sí importan: que sea audio, que pese lo razonable y que vaya a la carpeta
 * "music/" del almacén.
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

async function listAllTracks(): Promise<Track[]> {
  const tracks: Track[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await list({ prefix: PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) })
    tracks.push(...page.blobs)
    if (!page.hasMore || !page.cursor) break
    cursor = page.cursor
  }
  // Las más recientes primero: lo último que subió alguien aparece arriba.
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
      const body = (req.body ?? {}) as { url?: unknown }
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
      if (typeof body.type !== 'string' || !body.type.startsWith('blob.')) {
        res.status(400).json({ error: 'Petición no válida' })
        return
      }

      // El SDK pide el token que permitirá subir un archivo concreto.
      const result = await handleUpload({
        request: req,
        body: body as unknown as HandleUploadBody,
        onBeforeGenerateToken: async (pathname) => {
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
