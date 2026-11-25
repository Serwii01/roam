// Copia de «Tus datos»: entran todas las tablas con datos del usuario, por páginas y sin claves secretas. Supabase se simula.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const asked: { table: string; columns: string; eq: [string, unknown][] }[] = []
let failing = ''

const from = (table: string) => {
  const call = { table, columns: '', eq: [] as [string, unknown][] }
  asked.push(call)
  let slice: [number, number] | null = null
  const q = {
    select: (columns: string) => {
      call.columns = columns
      return q
    },
    eq: (column: string, value: unknown) => {
      call.eq.push([column, value])
      return q
    },
    order: () => q,
    single: () => q,
    maybeSingle: () => q,
    range: (a: number, b: number) => {
      slice = [a, b]
      return q
    },
    then: (done: (r: unknown) => unknown, fail: (e: unknown) => unknown) => {
      const rows = tables[table] ?? []
      const data = slice ? rows.slice(slice[0], slice[1] + 1) : rows
      return Promise.resolve(table === failing ? { data: null, error: { message: 'fallo' } } : { data, error: null }).then(done, fail)
    },
  }
  return q
}
vi.mock('../supabase', () => ({
  must: (r: { data: unknown; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  },
  supabase: { from, auth: { getUser: async () => ({ data: { user: { email: 'ana@roam.test', created_at: '2026-10-01' } }, error: null }) } },
}))
vi.mock('../push', () => ({ notifyJoin: () => {}, flushNotifications: () => {}, setSaveSubscription: () => {} }))
vi.mock('../images', () => ({ prepareImage: async (f: File) => f, THUMB_MAX: 640 }))

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  for (const k of Object.keys(tables)) delete tables[k]
  asked.length = 0
  failing = ''
})
const run = async () => (await import('./supabase')).supabaseApi.exportMyData('yo')

describe('exportMyData', () => {
  it('incluye el historial de gastos, los avisos y el resto de datos', async () => {
    tables.expense_history = [{ id: 1 }]
    tables.notifications = [{ id: 'n' }]
    const data = await run()
    expect(data).toMatchObject({ account: { email: 'ana@roam.test' }, expense_history: [{ id: 1 }], notifications: [{ id: 'n' }] })
    for (const k of ['lodgings', 'leg_details', 'packing', 'documents', 'following', 'notification_prefs', 'push_devices', 'calendar_feed', 'invites']) expect(data).toHaveProperty(k)
  })

  it('pide todas las páginas, no solo las 1.000 primeras filas', async () => {
    tables.expense_history = Array.from({ length: 2001 }, (_, id) => ({ id }))
    expect((await run()).expense_history).toHaveLength(2001)
  })

  it('no exporta claves ni enlaces secretos, y filtra por la persona lo que es solo suyo', async () => {
    await run()
    const of = (t: string) => asked.find((a) => a.table === t)!
    expect(of('push_subscriptions').columns).not.toMatch(/auth|p256dh|\*/)
    expect(of('calendar_feeds').columns).not.toMatch(/token|\*/)
    expect(of('trip_invites').columns).not.toMatch(/token|\*/)
    expect(of('follows').eq).toContainEqual(['follower', 'yo'])
    expect(of('notifications').eq).toContainEqual(['user_id', 'yo'])
  })

  it('falla si no se puede leer algo, en vez de dar una copia incompleta', async () => {
    failing = 'notifications'
    await expect(run()).rejects.toThrow('fallo')
  })
})
