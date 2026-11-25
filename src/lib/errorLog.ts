// Registro de errores propio y sin datos personales: mensaje limpio, pantalla (sin ids) y versión. Sin usuario, sin
// dirección completa y sin traza. Los repetidos del mismo día se cuentan juntos (log_error(), en Supabase).
import { isNetworkError } from './outbox'
import { supabase } from './supabase'

const MAX_PER_SESSION = 10
const seen = new Set<string>()
let enabled = false

/** Quita lo que pueda identificar a alguien o algo: correos, enlaces, ids, textos entre comillas y números largos. */
export function scrub(text: string) {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<correo>')
    .replace(/\b(?:https?|blob|data|wss?):\S+/gi, '<enlace>')
    .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, '<id>')
    .replace(/eyJ[\w.-]+/g, '<clave>')
    .replace(/(["'«“`]).*?["'»”`]/g, '<texto>')
    .replace(/\d{3,}/g, '<n>')
    .slice(0, 200)
}

/** /app/viajes/3f2… → /app/viajes/:x. Solo quedan las palabras de las rutas de la app. */
const WORDS = new Set('app bitacora avisos gasto hoy viajes nuevo editar plan importar amigos pasaporte paises deseos ajustes pendientes entrar registro privacidad aviso-legal terminos creditos'.split(' '))
export const screenOf = (path: string) => path.split('/').map((p) => (!p || WORDS.has(p) ? p : ':x')).join('/').slice(0, 80)

export function reportError(e: unknown) {
  if (!enabled || isNetworkError(e)) return
  // Solo fallos de la app: los Error normales son avisos para el usuario («El archivo pasa de 10 MB»).
  const message = scrub(e instanceof Error ? `${e.name}: ${e.message}` : String(e))
  const screen = screenOf(location.pathname)
  const key = `${message}|${screen}`
  if (seen.has(key) || seen.size >= MAX_PER_SESSION) return
  seen.add(key)
  void supabase.rpc('log_error', { message, screen, version: __APP_VERSION__ }).then(
    () => {},
    () => {},
  )
}

/** Empieza a registrar (no en modo demo ni en desarrollo). */
export function startErrorLog() {
  if (enabled) return
  enabled = true
  window.addEventListener('error', (e) => e.error && reportError(e.error))
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
}
