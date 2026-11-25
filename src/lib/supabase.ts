import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** false si falta configurar `.env.local` (ver `.env.example`). */
export const supabaseConfigured = Boolean(url && key)

/**
 * Error con el que vuelve Google o Apple (has cancelado, la cuenta no se pudo enlazar…). Llega en la dirección
 * (/app?error=…#error=…) y se lee antes de crear el cliente, que la limpia; la pantalla de entrar lo enseña.
 */
export const oauthError: string | null = (() => {
  if (typeof location === 'undefined') return null
  const params = new URLSearchParams(location.hash.slice(1) || location.search)
  const code = params.get('error')
  if (!code) return null
  if (code === 'access_denied') return 'Has cancelado el inicio de sesión.'
  return `No se pudo entrar: ${params.get('error_description')?.replace(/\+/g, ' ') ?? code}`
})()

/**
 * Con mala cobertura una petición puede quedarse colgada minutos: se corta y cuenta como falta de red (la escritura pasa
 * a la cola). Los archivos tienen más margen.
 */
const fetchWithTimeout: typeof fetch = (input, init) => {
  // Safari anterior a 17.4: sin límite, como hasta ahora.
  if (typeof AbortSignal.any !== 'function') return fetch(input, init)
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const limit = AbortSignal.timeout(address.includes('/storage/v1/') ? 120_000 : 20_000)
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit })
}

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  // Sin los reintentos propios de PostgREST (1 + 2 + 4 s): con mala cobertura, cada lectura tardaba ~7 s en fallar y
  // el editor se quedaba esperando. Ya reintentan React Query (lecturas) y la cola de cambios sin conexión (escrituras).
  db: { retry: false },
  global: { fetch: fetchWithTimeout },
})

export const OFFLINE_MESSAGE = 'Sin conexión: esto necesita internet. Vuelve a intentarlo cuando tengas cobertura.'

/** Errores de la base de datos traducidos a algo que el usuario entienda. */
const FRIENDLY: [RegExp, string][] = [
  [/failed to fetch|load failed|networkerror|network request failed|fetch failed|TimeoutError|signal timed out/i, OFFLINE_MESSAGE],
  [/"trips_check"/, 'La fecha de vuelta no puede ser anterior a la de ida.'],
  [/"trips_title_check"/, 'El título debe tener entre 1 y 120 caracteres.'],
  [/(soundtrack|song)_url_check/, 'El enlace de música tiene que ser de Spotify (open.spotify.com).'],
  [/"stops_rating_check"/, 'La valoración va de 1 a 5 estrellas.'],
  [/row-level security|permission denied/i, 'No tienes permiso para guardar esto. Si tu sesión ha caducado, vuelve a entrar.'],
  [/JWT expired/i, 'Tu sesión ha caducado. Vuelve a entrar.'],
]

export function friendlyError(message: string): string {
  return FRIENDLY.find(([re]) => re.test(message))?.[1] ?? message
}

export const BUSY_MESSAGE = 'El servidor no responde ahora mismo. Vuelve a intentarlo en un rato.'
/** Caído, saturado o demasiadas peticiones: el cambio no tiene nada de malo y se puede reenviar tal cual. */
const isBusy = (status: unknown) => [408, 429, 502, 503, 504, 520, 521, 522, 523, 524, 544].includes(Number(status))

/** Error de Storage con un mensaje que distingue lo pasajero de lo que no se puede guardar. */
export function storageError(e: { message: string; status?: unknown; statusCode?: unknown }) {
  return new Error(isBusy(e.status) || isBusy(e.statusCode) ? BUSY_MESSAGE : friendlyError(e.message))
}

/** Lanza el error de Supabase si lo hay; si no, devuelve los datos. */
export function must<T>(res: { data: T | null; error: { message: string } | null; status?: number }): T {
  if (res.error && isBusy(res.status)) throw new Error(BUSY_MESSAGE)
  if (res.error) throw new Error(friendlyError(res.error.message))
  return res.data as T
}
