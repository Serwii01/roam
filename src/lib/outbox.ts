// Cambios sin conexión. Las escrituras de un viaje (paradas, sitios, gastos, equipaje, fotos, países…) se intentan
// enviar a Supabase; si no hay red, se guardan en una cola en IndexedDB, se aplican al momento en la caché de la app
// (lo que ves ya está cambiado) y se envían en orden en cuanto vuelve la conexión.
// Los registros nuevos llevan su id desde el navegador: así un cambio posterior (editar la parada recién creada)
// apunta al mismo registro, y reenviar una alta que ya llegó no la duplica.
import { useSyncExternalStore } from 'react'
import { createStore, get, update } from 'idb-keyval'
import type { Expense, LegDetail, Lodging, PackingItem, Photo, Sight, Stop, Trip, TripBudget, TripWithStops, Wish } from './db'
import type { Api, Visited } from './api/types'
import { uid } from './id'
import { OFFLINE_MESSAGE } from './supabase'
import { queryClient as qc } from './queryClient'

type Method = keyof Api
interface Op {
  id: string
  userId: string
  method: Method
  args: unknown[]
  /** Qué era, para avisar si al final no se pudo guardar. */
  label: string
  at: number
  /** Ruta provisional ('local:…') de una foto aún sin subir. */
  localPhoto?: string
}

/** Lo que se enseña de un cambio en la pantalla de pendientes. */
export interface PendingChange {
  id: string
  label: string
  at: number
}
/** Un cambio que el servidor rechazó: se guarda para poder reintentarlo o descartarlo. */
interface Rejected extends Op {
  error: string
}

export interface OutboxState {
  online: boolean
  pending: number
  syncing: boolean
  list: PendingChange[]
  /** Cambios que el servidor rechazó al enviarlos (se avisa una vez; siguen en «Cambios pendientes»). */
  failed: string[]
  rejected: (PendingChange & { error: string })[]
}

const store = typeof indexedDB === 'undefined' ? undefined : createStore('roam-outbox', 'ops')
let ops: Op[] = []
let userId: string | null = null
let raw: Api
let state: OutboxState = { online: typeof navigator === 'undefined' || navigator.onLine, pending: 0, list: [], syncing: false, failed: [], rejected: [] }
const listeners = new Set<() => void>()
const emit = (patch: Partial<OutboxState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const mine = () => ops.filter((o) => o.userId === userId)
let rejected: Rejected[] = []
const brief = ({ id, label, at }: Op): PendingChange => ({ id, label, at })
/** Pone en pantalla lo que hay en cola y lo rechazado de quien tiene la sesión. */
const show = () => {
  const list = mine().map(brief)
  emit({ pending: list.length, list, rejected: rejected.filter((o) => o.userId === userId).map((o) => ({ ...brief(o), error: o.error })) })
}
const changeRejected = async (fn: (list: Rejected[]) => Rejected[]) => {
  rejected = fn(rejected)
  show()
  if (store) await update<Rejected[]>('rejected', (saved) => fn(saved ?? []), store).catch(() => {})
}
/** Cambios que no se han podido guardar en el móvil (sin espacio): solo viven en esta pestaña. */
const unsaved = new Set<string>()
/** Cambia la cola aquí y en IndexedDB, sin pisar lo que haya apuntado otra pestaña. */
const change = async (fn: (list: Op[]) => Op[]) => {
  const before = new Set(ops.map((o) => o.id))
  ops = fn(ops)
  show()
  if (!store) return
  try {
    await update<Op[]>('ops', (saved) => fn(saved ?? []), store)
  } catch (e) {
    for (const o of ops) if (!before.has(o.id)) unsaved.add(o.id)
    throw e
  }
}
/** Lee lo que haya en IndexedDB: otra pestaña puede haber enviado o apuntado cambios. */
const reload = async () => {
  if (!store) return
  const saved = await get<Op[]>('ops', store).catch(() => null)
  if (saved) ops = [...saved, ...ops.filter((o) => unsaved.has(o.id) && !saved.some((s) => s.id === o.id))]
  show()
}

/** Fotos aún sin subir: se enseñan desde el propio móvil. */
const localUrls = new Map<string, string>()

const loaded = (async () => {
  if (!store) return
  try {
    ops = (await get<Op[]>('ops', store)) ?? []
    rejected = (await get<Rejected[]>('rejected', store)) ?? []
  } catch {
    ops = []
  }
  for (const o of ops) if (o.localPhoto && o.args[1] instanceof Blob) localUrls.set(o.localPhoto, URL.createObjectURL(o.args[1]))
})()

/** Error de red (sin cobertura, modo avión, servidor inalcanzable), no un error de los datos. */
export function isNetworkError(e: unknown) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /sin conexión|failed to fetch|load failed|networkerror|network request failed|fetch failed|AuthRetryableFetchError|TimeoutError|signal timed out|servidor no responde/i.test(msg)
}

/** Sesión caducada: el cambio no tiene nada de malo, así que espera en la cola a que se renueve o se vuelva a entrar. */
const isSessionError = (e: unknown) => /JWT expired|sesión ha caducado.|^Sin sesión/i.test(e instanceof Error ? e.message : String(e))
/** Permiso denegado: con la sesión perdida espera; con ella vigente (te han quitado del viaje) es un rechazo de verdad. */
const isDenied = (e: unknown) => /^No tienes permiso/i.test(e instanceof Error ? e.message : String(e))
let hasSession: () => Promise<boolean> = async () => false
/** La pone auth.tsx. Sin ella se da por hecho que la sesión se ha perdido, para no descartar nada. */
export const setSessionCheck = (fn: typeof hasSession) => {
  hasSession = fn
}
const mustWait = async (e: unknown) => {
  if (isNetworkError(e)) return true
  if (isDenied(e)) return !(await hasSession().catch(() => false))
  return isSessionError(e)
}

// ── Caché de React Query ──

function mapTrips(fn: (t: TripWithStops) => TripWithStops | null) {
  qc.setQueriesData<TripWithStops[]>({ queryKey: ['trips'] }, (list) => list?.map(fn).filter((t): t is TripWithStops => !!t))
  for (const [key, t] of qc.getQueriesData<TripWithStops | null>({ queryKey: ['trip'] })) if (t) qc.setQueryData(key, fn(t))
}
function cachedTrips(): TripWithStops[] {
  const all = [...qc.getQueriesData<TripWithStops | null>({ queryKey: ['trip'] }).map(([, t]) => t), ...qc.getQueriesData<TripWithStops[]>({ queryKey: ['trips'] }).flatMap(([, l]) => l ?? [])]
  return all.filter((t): t is TripWithStops => !!t)
}
const tripById = (id: string) => cachedTrips().find((t) => t.id === id)
const tripOfStop = (stopId: string) => cachedTrips().find((t) => t.stops.some((s) => s.id === stopId))
const stopById = (id: string) => cachedTrips().flatMap((t) => t.stops).find((s) => s.id === id)
const sightById = (id: string) => cachedTrips().flatMap((t) => t.sights).find((s) => s.id === id)
const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position

/** Listas por viaje: ['expenses', tripId], ['packing', tripId], ['lodgings', tripId]… */
function mapList<T>(root: string, fn: (list: T[]) => T[], tripId?: string) {
  qc.setQueriesData<T[]>({ queryKey: tripId ? [root, tripId] : [root] }, (l) => (l ? fn(l) : l))
}
const findIn = <T extends { id: string }>(root: string, id: string) =>
  qc
    .getQueriesData<T[]>({ queryKey: [root] })
    .flatMap(([, l]) => l ?? [])
    .find((x) => x.id === id)
const upsertById = <T extends { id: string }>(item: T) => (l: T[]) => (l.some((x) => x.id === item.id) ? l.map((x) => (x.id === item.id ? item : x)) : [...l, item])
const withoutId = (id: string) => <T extends { id: string }>(l: T[]) => l.filter((x) => x.id !== id)

function mapVisited(fn: (v: Visited) => Visited) {
  qc.setQueriesData<Visited>({ queryKey: ['visited', userId] }, (v) => (v ? fn(v) : v))
}
const toggleManual = (list: Visited['countries'], code: string, on: boolean) =>
  on ? (list.some((x) => x.code === code) ? list : [...list, { code, source: 'manual' as const }]) : list.filter((x) => !(x.code === code && x.source === 'manual'))

// ── Escrituras ──

let chain: Promise<unknown> = Promise.resolve()
/** Las escrituras se deciden y encolan de una en una, para que la cola respete el orden en que se hicieron. */
const serial = <R>(fn: () => Promise<R>): Promise<R> => {
  const next = chain.then(fn, fn)
  chain = next.catch(() => {})
  return next
}

async function write<R>(method: Method, args: unknown[], label: string, optimistic: () => R, extra?: Partial<Op>): Promise<R> {
  await loaded
  return serial(async () => {
    // Con cambios aún en cola, lo nuevo va detrás: si no, podría llegar antes que la parada que edita.
    if (navigator.onLine && !mine().length) {
      try {
        return await (raw[method] as (...a: unknown[]) => Promise<R>)(...args)
      } catch (e) {
        if (!isNetworkError(e)) throw e
      }
    }
    if (!userId) throw new Error(OFFLINE_MESSAGE)
    const result = optimistic()
    const op: Op = { id: uid(), userId, method, args, label, at: Date.now(), ...extra }
    await change((list) => [...list, op])
    void sync()
    return result
  })
}

const now = () => new Date().toISOString()

/** Envuelve la API de Supabase: mismas operaciones, pero las escrituras de viaje funcionan sin conexión. */
export function withOffline(api: Api): Api {
  raw = api
  return {
    ...api,

    // Lecturas que el editor usa al añadir una parada: sin red se sigue adelante sin región ni aeropuerto.
    async getSubdivisions(codes) {
      try {
        return await api.getSubdivisions(codes)
      } catch (e) {
        if (isNetworkError(e)) return []
        throw e
      }
    },
    async getAirports(codes) {
      try {
        return await api.getAirports(codes)
      } catch (e) {
        if (isNetworkError(e)) return []
        throw e
      }
    },

    createTrip(fields) {
      const f = { ...fields, id: (fields as { id?: string }).id ?? uid() }
      return write('createTrip', [f], `Crear el viaje «${f.title}»`, () => {
        const trip: Trip = {
          user_id: userId!,
          description: null,
          start_date: null,
          end_date: null,
          cover_url: null,
          status: 'done',
          style: null,
          solo: false,
          companions: [],
          soundtrack_url: null,
          share_token: null,
          created_at: now(),
          updated_at: now(),
          ...f,
        }
        qc.setQueriesData<TripWithStops[]>({ queryKey: ['trips', userId] }, (l) => [{ ...trip, stops: [], photos: [], sights: [], member_count: 0 }, ...(l ?? [])])
        return trip
      })
    },
    updateTrip(id, patch) {
      return write('updateTrip', [id, patch], 'Guardar los datos del viaje', () => {
        mapTrips((t) => (t.id === id ? { ...t, ...patch, updated_at: now() } : t))
        const t = tripById(id)
        return { ...(t as Trip), ...patch }
      })
    },
    deleteTrip(id) {
      return write('deleteTrip', [id], 'Borrar un viaje', () => {
        mapTrips((t) => (t.id === id ? null : t))
      })
    },

    addStop(trip, stop) {
      const s = { ...stop, id: (stop as { id?: string }).id ?? uid() }
      return write('addStop', [trip, s], `Añadir la parada ${stop.name}`, () => {
        const full: Stop = {
          trip_id: trip.id,
          user_id: userId,
          position: (trip.stops.at(-1)?.position ?? -1) + 1,
          region_code: null,
          province_code: null,
          arrived_on: null,
          notes: null,
          rating: null,
          tags: [],
          song_url: null,
          transport_in: null,
          from_airport: null,
          to_airport: null,
          flight_no: null,
          ...s,
        }
        mapTrips((t) => (t.id === trip.id ? { ...t, stops: [...t.stops.filter((x) => x.id !== full.id), full].sort(byPosition) } : t))
        return full
      })
    },
    updateStop(id, patch) {
      return write('updateStop', [id, patch], 'Guardar una parada', () => {
        mapTrips((t) => (t.stops.some((s) => s.id === id) ? { ...t, stops: t.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort(byPosition) } : t))
        return { ...(stopById(id) as Stop), ...patch }
      })
    },
    deleteStop(id) {
      return write('deleteStop', [id], 'Quitar una parada', () => {
        mapTrips((t) => (t.stops.some((s) => s.id === id) ? { ...t, stops: t.stops.filter((s) => s.id !== id), sights: t.sights.filter((x) => x.stop_id !== id) } : t))
      })
    },
    reorderStops(stops) {
      return write('reorderStops', [stops], 'Ordenar las paradas', () => {
        const pos = new Map(stops.map((s, i) => [s.id, i]))
        mapTrips((t) => (t.stops.some((s) => pos.has(s.id)) ? { ...t, stops: t.stops.map((s) => ({ ...s, position: pos.get(s.id) ?? s.position })).sort(byPosition) } : t))
      })
    },

    addSight(stopId, sight) {
      const s = { ...sight, id: (sight as { id?: string }).id ?? uid() }
      return write('addSight', [stopId, s], `Añadir ${sight.name}`, () => {
        const trip = tripOfStop(stopId)
        const full: Sight = { kind: 'place', trip_id: trip?.id ?? '', stop_id: stopId, user_id: userId, lat: null, lon: null, wiki_url: null, done: false, position: 0, day: null, time: null, notes: null, created_at: now(), ...s }
        mapTrips((t) => (t.id === full.trip_id ? { ...t, sights: [...t.sights, full] } : t))
        return full
      })
    },
    updateSight(id, patch) {
      return write('updateSight', [id, patch], 'Guardar un sitio', () => {
        mapTrips((t) => (t.sights.some((s) => s.id === id) ? { ...t, sights: t.sights.map((s) => (s.id === id ? { ...s, ...patch } : s)) } : t))
        return { ...(sightById(id) as Sight), ...patch }
      })
    },
    deleteSight(id) {
      return write('deleteSight', [id], 'Quitar un sitio', () => {
        mapTrips((t) => (t.sights.some((s) => s.id === id) ? { ...t, sights: t.sights.filter((s) => s.id !== id) } : t))
      })
    },

    addPackingItems(tripId, items) {
      const withIds = items.map((i) => ({ ...i, id: (i as { id?: string }).id ?? uid() }))
      return write('addPackingItems', [tripId, withIds], 'Añadir cosas al equipaje', () => {
        mapList<PackingItem>(
          'packing',
          (l) => [
            ...l,
            ...withIds
              .filter((i) => !l.some((x) => x.label === i.label))
              .map((i, n) => ({ trip_id: tripId, packed: false, position: l.length + n, user_id: userId, created_at: now(), ...i })),
          ],
          tripId,
        )
      })
    },
    updatePackingItem(id, patch) {
      return write('updatePackingItem', [id, patch], 'Guardar el equipaje', () => {
        mapList<PackingItem>('packing', (l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
        return { ...(findIn<PackingItem>('packing', id) as PackingItem), ...patch }
      })
    },
    deletePackingItem(id) {
      return write('deletePackingItem', [id], 'Quitar algo del equipaje', () => mapList<PackingItem>('packing', withoutId(id)))
    },

    addLodging(tripId, lodging) {
      const l = { ...lodging, id: (lodging as { id?: string }).id ?? uid() }
      return write('addLodging', [tripId, l], `Añadir el alojamiento ${lodging.name}`, () => {
        const full: Lodging = {
          trip_id: tripId,
          stop_id: null,
          address: null,
          check_in: null,
          check_in_time: null,
          check_out: null,
          check_out_time: null,
          booking_ref: null,
          url: null,
          notes: null,
          user_id: userId,
          created_at: now(),
          ...l,
        }
        mapList<Lodging>('lodgings', upsertById(full), tripId)
        return full
      })
    },
    updateLodging(id, patch) {
      return write('updateLodging', [id, patch], 'Guardar un alojamiento', () => {
        mapList<Lodging>('lodgings', (l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
        return { ...(findIn<Lodging>('lodgings', id) as Lodging), ...patch }
      })
    },
    deleteLodging(id) {
      return write('deleteLodging', [id], 'Quitar un alojamiento', () => mapList<Lodging>('lodgings', withoutId(id)))
    },
    saveLegDetail(tripId, stopId, patch) {
      return write('saveLegDetail', [tripId, stopId, patch], 'Guardar los datos de un trayecto', () => {
        let full: LegDetail = { stop_id: stopId, trip_id: tripId, depart_on: null, depart_time: null, arrive_time: null, carrier: null, booking_ref: null, notes: null, updated_at: now() }
        mapList<LegDetail>(
          'legs',
          (l) => {
            full = { ...full, ...l.find((x) => x.stop_id === stopId), ...patch, updated_at: now() }
            return [...l.filter((x) => x.stop_id !== stopId), full]
          },
          tripId,
        )
        return full
      })
    },

    setBudget(tripId, budget) {
      return write('setBudget', [tripId, budget], 'Guardar el presupuesto', () => {
        // Se conserva lo demás (si las cuentas están cerradas).
        const full: TripBudget = { ...qc.getQueryData<TripBudget | null>(['budget', tripId]), trip_id: tripId, ...budget, updated_at: now() }
        qc.setQueryData(['budget', tripId], full)
        return full
      })
    },
    setAccountsClosed(tripId, closed) {
      return write('setAccountsClosed', [tripId, closed], closed ? 'Cerrar las cuentas' : 'Reabrir las cuentas', () => {
        qc.setQueryData<TripBudget | null>(['budget', tripId], (b) => (b ? { ...b, closed_at: closed ? now() : null } : b))
      })
    },
    addExpense(tripId, expense) {
      const e = { ...expense, id: (expense as { id?: string }).id ?? uid() }
      return write('addExpense', [tripId, e], `Añadir un gasto${expense.description ? ` (${expense.description})` : ''}`, () => {
        const full: Expense = {
          trip_id: tripId,
          stop_id: null,
          user_id: userId,
          paid_by: null,
          description: null,
          rate: 1,
          spent_on: null,
          payer_key: null,
          split_mode: 'equal',
          split: null,
          created_at: now(),
          ...e,
        }
        // Como hará el servidor: el pago queda a la espera de quien lo recibe.
        const to = full.split?.[0]?.k
        if (full.category === 'settlement') full.payment_status = to?.startsWith('u:') && to !== `u:${userId}` ? 'pending' : 'confirmed'
        mapList<Expense>('expenses', upsertById(full), tripId)
        return full
      })
    },
    updateExpense(id, patch) {
      return write('updateExpense', [id, patch], 'Guardar un gasto', () => {
        mapList<Expense>('expenses', (l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
        return { ...(findIn<Expense>('expenses', id) as Expense), ...patch }
      })
    },
    deleteExpense(id) {
      return write('deleteExpense', [id], 'Borrar un gasto', () => mapList<Expense>('expenses', withoutId(id)))
    },
    uploadReceipt(tripId, file, path) {
      return write(
        'uploadReceipt',
        [tripId, file, path],
        'Subir la foto de un ticket',
        () => {
          localUrls.set(path, URL.createObjectURL(file))
          return path
        },
        { localPhoto: path },
      )
    },
    deleteReceipt(path) {
      return write('deleteReceipt', [path], 'Borrar la foto de un ticket', () => undefined)
    },
    async receiptUrl(path) {
      return localUrls.get(path) ?? api.receiptUrl(path)
    },

    uploadPhoto(tripId, file, stopId) {
      const id = uid()
      const path = `local:${id}`
      return write(
        'uploadPhoto',
        [tripId, file, stopId ?? null, id],
        `Subir la foto ${file.name}`,
        () => {
          localUrls.set(path, URL.createObjectURL(file))
          const photo: Photo = { id, user_id: userId!, trip_id: tripId, stop_id: stopId ?? null, path, caption: null, created_at: now() }
          mapTrips((t) => (t.id === tripId ? { ...t, photos: [...t.photos, photo] } : t))
          return photo
        },
        { localPhoto: path },
      )
    },
    async deletePhoto(photo) {
      // Una foto que aún no se ha subido se quita de la cola y ya está.
      if (photo.path.startsWith('local:')) {
        await loaded
        await change((list) => list.filter((o) => o.localPhoto !== photo.path))
        const url = localUrls.get(photo.path)
        if (url) URL.revokeObjectURL(url)
        localUrls.delete(photo.path)
        mapTrips((t) => (t.id === photo.trip_id ? { ...t, photos: t.photos.filter((p) => p.id !== photo.id) } : t))
        return
      }
      return write('deletePhoto', [photo], 'Borrar una foto', () => {
        mapTrips((t) => (t.id === photo.trip_id ? { ...t, photos: t.photos.filter((p) => p.id !== photo.id) } : t))
      })
    },
    photoUrl(path) {
      return localUrls.get(path) ?? (path.startsWith('local:') ? '' : api.photoUrl(path))
    },
    photoThumbUrl(path) {
      return localUrls.get(path) ?? (path.startsWith('local:') ? '' : api.photoThumbUrl(path))
    },

    setCountryMarked(code, marked) {
      return write('setCountryMarked', [code, marked], marked ? `Marcar ${code} como visitado` : `Desmarcar ${code}`, () =>
        mapVisited((v) => ({ ...v, countries: toggleManual(v.countries, code, marked) })),
      )
    },
    setSubdivisionMarked(code, marked) {
      return write('setSubdivisionMarked', [code, marked], marked ? `Marcar ${code} como visitada` : `Desmarcar ${code}`, () =>
        mapVisited((v) => ({ ...v, subdivisions: toggleManual(v.subdivisions, code, marked) })),
      )
    },
    setWish(code, wished, note) {
      return write('setWish', [code, wished, note], wished ? `Añadir ${code} a deseos` : `Quitar ${code} de deseos`, () => {
        qc.setQueryData<Wish[]>(['wishlist'], (l) =>
          wished
            ? [...(l ?? []).filter((w) => w.country_code !== code), { user_id: userId!, country_code: code, note: note ?? null, created_at: now() }]
            : (l ?? []).filter((w) => w.country_code !== code),
        )
      })
    },
  }
}

// ── Envío de la cola ──

/** Suelta la copia local de una foto que ya no está en cola. */
function freeLocal(op: Op | undefined) {
  if (!op?.localPhoto) return
  const url = localUrls.get(op.localPhoto)
  if (url) URL.revokeObjectURL(url)
  localUrls.delete(op.localPhoto)
}

let syncing: Promise<void> | null = null

/** Envía en orden los cambios pendientes del usuario. Si se corta la red, para y lo intenta más tarde. */
export function sync(): Promise<void> {
  syncing ??= (async () => {
    await loaded
    if (!userId || !navigator.onLine) return
    // Una pestaña cada vez: dos a la vez enviarían lo mismo.
    if (navigator.locks) await navigator.locks.request('roam-outbox', { ifAvailable: true }, (lock) => (lock ? send() : undefined))
    else await send()
  })().finally(() => {
    syncing = null
  })
  return syncing
}

async function send(): Promise<void> {
  await reload()
  if (!mine().length) return
  emit({ syncing: true })
  let sent = 0
  const failed: string[] = []
  let cut = false
  try {
    // En bucle: lo que se apunta mientras se envía la cola sale en esta misma pasada.
    while (!cut && mine().length) {
      for (const op of mine()) {
        try {
          await (raw[op.method] as (...a: unknown[]) => Promise<unknown>)(...op.args)
        } catch (e) {
          if (await mustWait(e)) {
            cut = true
            break
          }
          // Ya estaba guardado (se perdió la respuesta la otra vez): no es un fallo.
          if (!/duplicate key/i.test(String(e))) {
            const error = e instanceof Error ? e.message : String(e)
            failed.push(`${op.label}: ${error}`)
            await changeRejected((list) => [...list.filter((o) => o.id !== op.id), { ...op, error }])
          }
        }
        freeLocal(op)
        sent++
        await change((list) => list.filter((o) => o.id !== op.id))
      }
    }
  } finally {
    emit({ syncing: false, failed: failed.length ? [...state.failed, ...failed] : state.failed })
  }
  // Se recarga lo del servidor (ids reales de las fotos, posiciones, lugares visitados calculados…).
  if (sent) await qc.invalidateQueries()
}

/** Lo llama AuthProvider: la cola es de cada usuario y solo se envía con su sesión. */
export function setOutboxUser(id: string | null) {
  userId = id
  void loaded.then(() => {
    show()
    void sync()
  })
}

export const dismissFailed = () => emit({ failed: [] })

/** Quita un cambio de la cola sin enviarlo. La pantalla vuelve a lo que haya en el servidor en cuanto hay red. */
export async function discardPending(id: string) {
  await loaded
  // Con otro envío en marcha, ese cambio puede estar saliendo ya: se espera.
  await syncing?.catch(() => {})
  const op = ops.find((o) => o.id === id)
  await change((list) => list.filter((o) => o.id !== id))
  freeLocal(op)
  await qc.invalidateQueries()
}

/** Vuelve a poner en cola un cambio rechazado. */
export async function retryRejected(id: string) {
  await loaded
  const found = rejected.find((o) => o.id === id)
  if (!found) return
  const { error: _, ...op } = found
  await change((list) => [...list, op])
  await changeRejected((list) => list.filter((o) => o.id !== id))
  await sync()
}

export async function discardRejected(id: string) {
  await loaded
  await changeRejected((list) => list.filter((o) => o.id !== id))
}

/** Estado actual de la cola, fuera de React (tests). */
export const outboxState = () => state

export function useOutbox() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/**
 * Al volver a la app se recarga lo que cambian los demás (gastos, cuentas, avisos y el viaje abierto), después de enviar
 * lo pendiente. Sin cambios en cola: si los hay, la pantalla ya enseña lo local y el servidor aún no lo sabe.
 */
let lastReturn = 0
function refreshOnReturn() {
  if (!navigator.onLine || mine().length || Date.now() - lastReturn < 10_000) return
  lastReturn = Date.now()
  const shared = new Set(['expenses', 'budget', 'expense-history', 'notifications', 'trip', 'members'])
  void qc.invalidateQueries({ predicate: (q) => shared.has(String(q.queryKey[0])) })
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    emit({ online: true })
    // Primero lo pendiente y después se refresca lo que está en pantalla (refetchOnReconnect está desactivado).
    void sync().then(() => qc.invalidateQueries())
  })
  window.addEventListener('offline', () => emit({ online: false }))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void sync().then(refreshOnReturn))
  // Por si el móvil dice que hay red pero no llega nada (cobertura mala): se reintenta cada medio minuto.
  setInterval(() => state.pending && void sync(), 30_000)
}
