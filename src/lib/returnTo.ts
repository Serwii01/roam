// Página a la que volver tras entrar con Google: la sesión llega siempre por /app y el estado del router se pierde.
const KEY = 'roam.return'
const TTL = 10 * 60_000

/** Solo direcciones de la propia app. */
export const isOwnPath = (p: unknown): p is string => typeof p === 'string' && /^\/(app|invitacion)(\/|\?|#|$)/.test(p) && !p.includes('\\')

export function saveReturn(path: string) {
  try {
    if (isOwnPath(path) && path !== '/app') sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }))
    else sessionStorage.removeItem(KEY)
  } catch {
    /* sin almacenamiento: se queda en el inicio */
  }
}

export function takeReturn(): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { path?: unknown; at?: number } | null
    sessionStorage.removeItem(KEY)
    return saved && isOwnPath(saved.path) && Date.now() - (saved.at ?? 0) < TTL ? saved.path : null
  } catch {
    return null
  }
}
