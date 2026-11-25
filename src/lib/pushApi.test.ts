// La función de Vercel /api/push con Supabase y el envío simulados.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendNotification = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}))
vi.mock('web-push', () => ({ default: { setVapidDetails: () => {}, sendNotification } }))
Object.assign(process.env, { VITE_SUPABASE_URL: 'https://sb.test', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x', VITE_VAPID_PUBLIC_KEY: 'p', VAPID_PRIVATE_KEY: 'k', CRON_SECRET: 'secreto' })
// @ts-expect-error función de Vercel en JavaScript, sin tipos
const { default: handler } = (await import('../../api/push.js')) as { default: (req: unknown, res: unknown) => Promise<unknown> }

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const T = '00000000-0000-4000-8000-0000000000ff'
let calls: { path: string; method: string; body: unknown }[] = []
let pending: unknown[] = []
let user: unknown = { id: A }
let trips: unknown[] = []
let members: unknown[] = []

beforeEach(() => {
  calls = []
  user = { id: A }
  trips = []
  members = []
  sendNotification.mockClear()
  pending = [{ user_id: B, trip_id: T, kind: 'expenses', title: 'Ana ha apuntado Cena · 30,00 €', body: 'Tu parte: 15,00 €', url: '/app/x', tag: 'exp-1' }]
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://sb.test', '')
    const body = init.body ? JSON.parse(String(init.body)) : null
    calls.push({ path, method: init.method ?? 'GET', body })
    const ok = (data: unknown, status = 200) => new Response(status === 204 ? null : data === undefined ? '' : JSON.stringify(data), { status })
    if (path === '/auth/v1/user') return user ? ok(user) : ok({}, 401)
    if (path.includes('rpc/claim_notifications')) return ok(pending.splice(0, 500))
    if (path.includes('rpc/daily_notifications')) return ok([{ user_id: B, kind: 'travel', title: 'Mañana: vuelo a Sevilla', body: 'IST → SVQ', url: `/app/viajes/${T}`, tag: 'leg-1' }])
    if (path.includes('push_subscriptions')) return ok([{ id: 's', user_id: B, endpoint: 'https://push.test/b', p256dh: 'k', auth: 'a' }])
    if (path.includes('/trips?')) return ok(trips)
    if (path.includes('/trip_members?')) return ok(members)
    if (init.method === 'POST') return ok(undefined, 201)
    if (init.method === 'DELETE') return ok(undefined, 204)
    return ok([])
  })
})
const call = async (query: Record<string, string>, headers: Record<string, string> = {}, method = 'POST', body: unknown = {}) => {
  const out = { status: 0, body: null as unknown }
  const res = {
    status(n: number) {
      out.status = n
      return res
    },
    json(b: unknown) {
      out.body = b
      return res
    },
  }
  await handler({ method, query, headers, body }, res)
  return out
}

describe('/api/push', () => {
  it('flush envía solo lo que provocó quien llama', async () => {
    const r = await call({ action: 'flush' }, { authorization: 'Bearer token' })
    expect(r).toMatchObject({ status: 200, body: { sent: 1 } })
    expect(calls.find((c) => c.path.includes('claim'))?.body).toEqual({ actor: A })
    expect(JSON.parse(String(sendNotification.mock.calls[0][1])).title).toContain('Cena')
  })
  it('flush sin sesión no envía nada', async () => {
    user = null
    expect((await call({ action: 'flush' }, { authorization: 'Bearer falso' })).status).toBe(401)
    expect(sendNotification).not.toHaveBeenCalled()
  })
  it('el cron exige su secreto', async () => {
    expect((await call({ action: 'daily' }, { authorization: 'Bearer otro' }, 'GET')).status).toBe(401)
  })
  it('el cron guarda los avisos del día (con el check-in), sin repetirlos, y los envía', async () => {
    const r = await call({ action: 'daily', today: '2026-11-21' }, { authorization: 'Bearer secreto' }, 'GET')
    expect(r.status).toBe(200)
    const insert = calls.find((c) => c.path.startsWith('/rest/v1/notifications?on_conflict=dedupe'))!
    expect(insert.body).toMatchObject([{ user_id: B, trip_id: T, kind: 'travel', dedupe: `2026-11-21:${B}:leg-1` }])
    expect((insert.body as { body: string }[])[0].body).toMatch(/check-in/)
    expect(calls.find((c) => c.path.includes('claim'))?.body).toEqual({})
    expect(sendNotification).toHaveBeenCalledOnce()
  })

  it('reclama todos los lotes y lee las suscripciones de una vez', async () => {
    pending = Array.from({ length: 501 }, (_, i) => ({ user_id: B, trip_id: T, kind: 'payments', title: `Pago ${i}`, body: '', url: '/app', tag: `pay-${i}` }))
    expect(await call({ action: 'flush' }, { authorization: 'Bearer token' })).toMatchObject({ body: { sent: 501 } })
    expect(calls.filter((c) => c.path.includes('claim'))).toHaveLength(2)
    expect(calls.filter((c) => c.path.includes('push_subscriptions'))).toHaveLength(1)
  })
  it('pide todas las páginas de los avisos del día', async () => {
    const real = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const offset = /rpc\/daily_notifications.*offset=(\d+)/.exec(url)?.[1]
      if (offset === undefined) return real(url, init)
      const left = Math.min(500, 501 - Number(offset))
      return new Response(JSON.stringify(Array.from({ length: left }, (_, i) => ({ user_id: B, kind: 'travel', title: 'Mañana: tren a Sevilla', body: '', url: '/app', tag: `leg-${Number(offset) + i}` }))))
    })
    expect(await call({ action: 'daily', today: '2026-11-21' }, { authorization: 'Bearer secreto' }, 'GET')).toMatchObject({ status: 200, body: { due: 501 } })
    expect(calls.filter((c) => c.path.startsWith('/rest/v1/notifications?on_conflict')).map((c) => (c.body as unknown[]).length)).toEqual([500, 1])
  })

  const stored = () => calls.find((c) => c.path.startsWith('/rest/v1/notifications?on_conflict=dedupe'))
  const auth = { authorization: 'Bearer token' }
  it('al unirse alguien, el aviso va a la bandeja del resto y se envía por la cola', async () => {
    trips = [{ id: T, title: 'Roma', user_id: B, status: 'planned' }]
    members = [{ user_id: A }]
    expect((await call({ action: 'join' }, auth, 'POST', { tripId: T })).status).toBe(200)
    expect(stored()?.body).toMatchObject([{ user_id: B, actor_id: A, trip_id: T, kind: 'social', tag: `join-${T}-${A}` }])
    expect((stored()!.body as { dedupe: string }[])[0].dedupe).toMatch(new RegExp(`^[0-9-]{10}:${B}:join-`))
    // El envío respeta las preferencias: solo sale lo que devuelve la cola.
    expect(calls.find((c) => c.path.includes('claim'))?.body).toEqual({ actor: A })
  })
  it('quien no participa no puede avisar de que se ha unido', async () => {
    trips = [{ id: T, title: 'Roma', user_id: B, status: 'planned' }]
    expect((await call({ action: 'join' }, auth, 'POST', { tripId: T })).status).toBe(403)
    expect(stored()).toBeUndefined()
  })
  it('al pasar a realizado, el aviso va a la bandeja de los compañeros; solo lo manda el creador', async () => {
    trips = [{ id: T, title: 'Roma', user_id: A, status: 'done' }]
    members = [{ user_id: B }]
    expect((await call({ action: 'done' }, auth, 'POST', { tripId: T })).status).toBe(200)
    expect(stored()?.body).toMatchObject([{ user_id: B, actor_id: A, kind: 'social', tag: `done-${T}` }])
    calls = []
    trips = [{ id: T, title: 'Roma', user_id: B, status: 'done' }]
    expect((await call({ action: 'done' }, auth, 'POST', { tripId: T })).status).toBe(403)
    expect(stored()).toBeUndefined()
  })
})
