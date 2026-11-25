// Modo demo: misma interfaz que Supabase, con los datos del usuario en localStorage y la
// referencia (países, subdivisiones, aeropuertos) leída de /data/*.json, generados por `npm run data`.
import type { Airport, Country, Expense, ExpenseChange, InvitePreview, Photo, Sight, Stop, Subdivision, Trip, TripInvite, TripWithStops, LegDetail, Lodging } from '../db'
import { nearestAirportLocal, searchAirportsLocal } from '../airportIndex'
import { prepareImage } from '../images'
import { demoState, DEMO_USER_ID, type DemoState } from './demo-data'
import { DEMO_PEOPLE, demoPerson } from './demo-people'
import { ALL_NOTIFICATIONS, type Api } from './types'

const KEY = 'rumbo-demo-v1'

let state: DemoState = load()

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY)
    // Estados guardados por versiones anteriores no tienen compañeros ni invitaciones.
    if (raw) return { members: [], invites: [], sights: [], budgets: [], expenses: [], follows: [], packing: [], documents: [], lodgings: [], legs: [], receipts: {}, history: [], ...(JSON.parse(raw) as Partial<DemoState>) } as DemoState
  } catch {
    /* almacenamiento no disponible: se usa el estado inicial en memoria */
  }
  return demoState()
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* lleno o bloqueado: los cambios viven solo en esta pestaña */
  }
}

export function resetDemo() {
  state = demoState()
  save()
}

const delay = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60))
const uid = () => crypto.randomUUID()
/** Lo que en Supabase hacen los disparadores: estado de los pagos, historial y cuentas cerradas. */
function checkOpen(tripId: string) {
  if (state.budgets.find((b) => b.trip_id === tripId)?.closed_at) throw new Error('Las cuentas de este viaje están cerradas. Reábrelas para cambiar los gastos.')
}
function logChange(action: ExpenseChange['action'], before: Expense | null, after: Expense | null) {
  const e = (after ?? before)!
  state.history.unshift({ id: Date.now() + state.history.length, trip_id: e.trip_id, expense_id: e.id, actor_id: DEMO_USER_ID, action, before: structuredClone(before), after: structuredClone(after), created_at: now() })
  state.history = state.history.slice(0, 200)
}
const now = () => new Date().toISOString()

// ── Referencia ──

interface Table {
  cols: string[]
  rows: unknown[][]
}
const tables = new Map<string, Promise<Record<string, unknown>[]>>()
function table<T>(name: 'countries' | 'subdivisions' | 'airports'): Promise<T[]> {
  if (!tables.has(name)) {
    tables.set(
      name,
      fetch(`/data/${name}.json`)
        .then((r) => r.json() as Promise<Table>)
        .then((t) => t.rows.map((row) => Object.fromEntries(t.cols.map((c, i) => [c, row[i]])))),
    )
  }
  return tables.get(name) as Promise<T[]>
}


function withRelations(t: Trip): TripWithStops {
  return {
    ...t,
    stops: state.stops.filter((s) => s.trip_id === t.id).sort((a, b) => a.position - b.position),
    photos: state.photos.filter((p) => p.trip_id === t.id),
    sights: state.sights
      .filter((x) => x.trip_id === t.id)
      .sort((a, b) => (a.day ?? '').localeCompare(b.day ?? '') || (a.time ?? '99').localeCompare(b.time ?? '99') || a.position - b.position),
    member_count: state.members.filter((m) => m.trip_id === t.id).length,
  }
}

function invitePreview(i: TripInvite): InvitePreview | null {
  const t = state.trips.find((x) => x.id === i.trip_id)
  if (!t) return null
  const p = state.profile
  return {
    trip_id: t.id,
    title: t.title,
    start_date: t.start_date,
    end_date: t.end_date,
    stops: state.stops.filter((s) => s.trip_id === t.id).length,
    owner_id: p.id,
    owner_name: p.display_name || p.username,
    owner_username: p.username,
    owner_avatar: p.avatar_url,
    status: i.revoked ? 'revoked' : i.expires_at < now() ? 'expired' : i.max_uses != null && i.uses >= i.max_uses ? 'used_up' : 'valid',
    // En la demo todos los viajes son del usuario demo.
    already_member: true,
  }
}

/** Foto preparada (HEIC admitido, sin EXIF) como data URL pequeña para caber en localStorage. */
async function toDataUrl(file: File): Promise<string> {
  const jpeg = await prepareImage(file, 1200)
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = reject
    r.readAsDataURL(jpeg)
  })
}

export const demoApi: Api = {
  async listCountries() {
    return (await table<Country>('countries')).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  },
  async listSubdivisions(countryCode) {
    return (await table<Subdivision>('subdivisions')).filter((s) => s.country_code === countryCode)
  },
  async getSubdivisions(codes) {
    const set = new Set(codes)
    return (await table<Subdivision>('subdivisions')).filter((s) => set.has(s.code))
  },
  searchAirports: (q, limit) => searchAirportsLocal(q, limit),
  async getAirports(codes) {
    const set = new Set(codes)
    return (await table<Airport>('airports')).filter((a) => set.has(a.iata))
  },
  nearestAirport: (lat, lon) => nearestAirportLocal(lat, lon),

  async getProfile(userId) {
    return delay(demoPerson(userId)?.profile ?? state.profile)
  },
  async updateProfile(_id, patch) {
    state.profile = { ...state.profile, ...patch }
    save()
    return delay(state.profile)
  },

  async listPassports() {
    return delay(state.passports)
  },
  async savePassport(p) {
    const existing = p.id ? state.passports.find((x) => x.id === p.id) : undefined
    const saved = { issued_on: null, expires_on: null, ...existing, ...p, id: p.id ?? uid(), user_id: DEMO_USER_ID }
    state.passports = existing ? state.passports.map((x) => (x.id === saved.id ? saved : x)) : [...state.passports, saved]
    save()
    return delay(saved)
  },
  async deletePassport(id) {
    state.passports = state.passports.filter((p) => p.id !== id)
    save()
  },

  async listTrips(userId) {
    const other = demoPerson(userId)
    if (other) return delay(other.trips)
    const key = (t: Trip) => t.start_date ?? '9999'
    return delay([...state.trips].sort((a, b) => key(b).localeCompare(key(a))).map(withRelations))
  },
  async getTrip(id) {
    const t = state.trips.find((x) => x.id === id)
    const other = DEMO_PEOPLE.flatMap((p) => p.trips).find((x) => x.id === id)
    return delay(t ? withRelations(t) : (other ?? null))
  },
  async createTrip(fields) {
    const t: Trip = {
      id: uid(),
      user_id: DEMO_USER_ID,
      description: null,
      start_date: null,
      end_date: null,
      cover_url: null,
      status: 'done',
      style: null,
      solo: false,
      companions: [],
      soundtrack_url: null,
      created_at: now(),
      updated_at: now(),
      ...fields,
    }
    state.trips.push(t)
    save()
    return delay(t)
  },
  async updateTrip(id, patch) {
    state.trips = state.trips.map((t) => (t.id === id ? { ...t, ...patch, updated_at: now() } : t))
    save()
    return delay(state.trips.find((t) => t.id === id)!)
  },
  async deleteTrip(id) {
    state.trips = state.trips.filter((t) => t.id !== id)
    state.stops = state.stops.filter((s) => s.trip_id !== id)
    state.photos = state.photos.filter((p) => p.trip_id !== id)
    state.members = state.members.filter((m) => m.trip_id !== id)
    state.sights = state.sights.filter((x) => x.trip_id !== id)
    state.expenses = state.expenses.filter((x) => x.trip_id !== id)
    state.packing = state.packing.filter((x) => x.trip_id !== id)
    state.documents = state.documents.filter((x) => x.trip_id !== id)
    state.lodgings = state.lodgings.filter((x) => x.trip_id !== id)
    state.legs = state.legs.filter((x) => x.trip_id !== id)
    state.budgets = state.budgets.filter((x) => x.trip_id !== id)
    state.invites = state.invites.filter((i) => i.trip_id !== id)
    save()
  },

  async listTripMembers(tripId) {
    const t = state.trips.find((x) => x.id === tripId)
    if (!t) return []
    const p = state.profile
    const owner = { user_id: p.id, username: p.username, display_name: p.display_name, avatar_url: p.avatar_url, role: 'owner' as const, joined_at: t.created_at }
    return delay([owner, ...state.members.filter((m) => m.trip_id === tripId).map(({ trip_id: _, ...m }) => m)])
  },
  async removeTripMember(tripId, userId) {
    state.members = state.members.filter((m) => !(m.trip_id === tripId && m.user_id === userId))
    save()
  },
  async listInvites(tripId) {
    return delay(state.invites.filter((i) => i.trip_id === tripId && !i.revoked && i.expires_at > now()).reverse())
  },
  async createInvite(tripId) {
    const invite: TripInvite = {
      token: uid(),
      trip_id: tripId,
      expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      max_uses: 10,
      uses: 0,
      revoked: false,
      created_at: now(),
    }
    state.invites.push(invite)
    save()
    return delay(invite)
  },
  async revokeInvite(token) {
    state.invites = state.invites.map((i) => (i.token === token ? { ...i, revoked: true } : i))
    save()
  },
  async getInvite(token) {
    const i = state.invites.find((x) => x.token === token)
    return delay(i ? invitePreview(i) : null)
  },
  async acceptInvite(token) {
    const i = state.invites.find((x) => x.token === token)
    const preview = i && invitePreview(i)
    if (!preview) throw new Error('La invitación no existe')
    return preview.trip_id
  },

  async addStop(trip, stop) {
    const s: Stop = {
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
      ...stop,
      // El id viene del navegador (outbox.ts): lo que se edite después apunta al mismo registro.
      id: (stop as { id?: string }).id ?? uid(),
      trip_id: trip.id,
      user_id: DEMO_USER_ID,
      position: (trip.stops.at(-1)?.position ?? -1) + 1,
    }
    state.stops.push(s)
    save()
    return delay(s)
  },
  async updateStop(id, patch) {
    state.stops = state.stops.map((s) => (s.id === id ? { ...s, ...patch } : s))
    save()
    return delay(state.stops.find((s) => s.id === id)!)
  },
  async deleteStop(id) {
    state.stops = state.stops.filter((s) => s.id !== id)
    state.photos = state.photos.map((p) => (p.stop_id === id ? { ...p, stop_id: null } : p))
    state.sights = state.sights.filter((x) => x.stop_id !== id)
    save()
  },
  async reorderStops(stops) {
    const pos = new Map(stops.map((s, i) => [s.id, i]))
    state.stops = state.stops.map((s) => (pos.has(s.id) ? { ...s, position: pos.get(s.id)! } : s))
    save()
  },

  async addSight(stopId, input) {
    const stop = state.stops.find((x) => x.id === stopId)
    if (!stop) throw new Error('La parada no existe')
    const s: Sight = {
      id: uid(),
      trip_id: stop.trip_id,
      stop_id: stopId,
      user_id: DEMO_USER_ID,
      lat: null,
      lon: null,
      wiki_url: null,
      done: false,
      position: Date.now(),
      created_at: now(),
      ...input,
    }
    state.sights.push(s)
    save()
    return delay(s)
  },
  async updateSight(id, patch) {
    state.sights = state.sights.map((x) => (x.id === id ? { ...x, ...patch, trip_id: state.stops.find((st) => st.id === (patch.stop_id ?? x.stop_id))?.trip_id ?? x.trip_id } : x))
    save()
    return delay(state.sights.find((x) => x.id === id)!)
  },
  async deleteSight(id) {
    state.sights = state.sights.filter((x) => x.id !== id)
    save()
  },

  async getProfileByUsername(username) {
    const u = username.toLowerCase()
    if (u === state.profile.username) return delay(state.profile)
    return delay(demoPerson(u)?.profile ?? null)
  },
  async setTripShare(tripId, enabled) {
    const token = enabled ? uid() : null
    state.trips = state.trips.map((t) => (t.id === tripId ? { ...t, share_token: token } : t))
    save()
    return delay(token)
  },
  async getSharedTrip(token) {
    const t = state.trips.find((x) => x.share_token && x.share_token === token)
    if (!t) return delay(null)
    const p = state.profile
    return delay({ trip: { ...withRelations(t), share_token: null }, owner: { id: p.id, display_name: p.display_name || p.username, avatar_url: p.avatar_url, username: p.is_public ? p.username : null } })
  },
  async searchProfiles(q) {
    const s = q.trim().toLowerCase()
    if (s.length < 2) return []
    return delay(DEMO_PEOPLE.map((x) => x.profile).filter((p) => p.username.includes(s) || (p.display_name ?? '').toLowerCase().includes(s)))
  },
  async listFollowing() {
    return delay(state.follows)
  },
  async getProfiles(ids) {
    return delay(DEMO_PEOPLE.map((x) => x.profile).filter((p) => ids.includes(p.id)))
  },
  async follow(userId) {
    state.follows = [...new Set([...state.follows, userId])]
    save()
  },
  async unfollow(userId) {
    state.follows = state.follows.filter((x) => x !== userId)
    save()
  },
  async followCounts(userId) {
    if (userId === DEMO_USER_ID) return delay({ followers: 1, following: state.follows.length })
    return delay({ followers: state.follows.includes(userId) ? 1 : 0, following: 1 })
  },
  async listFriendsTrips(userIds) {
    return delay(DEMO_PEOPLE.filter((p) => userIds.includes(p.profile.id)).flatMap((p) => p.trips))
  },

  async listPacking(tripId) {
    return delay(state.packing.filter((i) => i.trip_id === tripId).sort((a, b) => a.position - b.position))
  },
  async addPackingItems(tripId, items) {
    const have = new Set(state.packing.filter((i) => i.trip_id === tripId).map((i) => i.label.toLowerCase()))
    for (const it of items) {
      if (have.has(it.label.toLowerCase())) continue
      have.add(it.label.toLowerCase())
      state.packing.push({ id: uid(), trip_id: tripId, packed: false, position: state.packing.length, user_id: DEMO_USER_ID, created_at: now(), ...it })
    }
    save()
  },
  async updatePackingItem(id, patch) {
    state.packing = state.packing.map((i) => (i.id === id ? { ...i, ...patch } : i))
    save()
    return delay(state.packing.find((i) => i.id === id)!)
  },
  async deletePackingItem(id) {
    state.packing = state.packing.filter((i) => i.id !== id)
    save()
  },
  async listDocuments(tripId) {
    return delay(state.documents.filter((d) => d.trip_id === tripId).map(({ dataUrl: _, ...d }) => d))
  },
  async uploadDocument(tripId, file, kind) {
    // La demo guarda en el navegador: solo archivos pequeños.
    if (file.size > 2 * 1024 * 1024) throw new Error('En la demo, los documentos pueden ocupar como mucho 2 MB.')
    const dataUrl = await new Promise<string>((ok, ko) => {
      const r = new FileReader()
      r.onload = () => ok(r.result as string)
      r.onerror = ko
      r.readAsDataURL(file)
    })
    const doc = { id: uid(), trip_id: tripId, user_id: DEMO_USER_ID, name: file.name, kind, path: `${tripId}/${uid()}`, mime: file.type || null, size: file.size, created_at: now(), dataUrl }
    state.documents.push(doc)
    save()
    const { dataUrl: _, ...rest } = doc
    return delay(rest)
  },
  async listLodgings(tripId) {
    return delay(state.lodgings.filter((l) => l.trip_id === tripId).sort((a, b) => (a.check_in ?? '').localeCompare(b.check_in ?? '')))
  },
  async addLodging(tripId, input) {
    const l: Lodging = { id: uid(), trip_id: tripId, stop_id: null, address: null, check_in: null, check_in_time: null, check_out: null, check_out_time: null, booking_ref: null, url: null, notes: null, user_id: DEMO_USER_ID, created_at: now(), ...input }
    state.lodgings.push(l)
    save()
    return delay(l)
  },
  async updateLodging(id, patch) {
    state.lodgings = state.lodgings.map((l) => (l.id === id ? { ...l, ...patch } : l))
    save()
    return delay(state.lodgings.find((l) => l.id === id)!)
  },
  async deleteLodging(id) {
    state.lodgings = state.lodgings.filter((l) => l.id !== id)
    save()
  },
  async listLegDetails(tripId) {
    return delay(state.legs.filter((l) => l.trip_id === tripId))
  },
  async saveLegDetail(tripId, stopId, patch) {
    const cur = state.legs.find((l) => l.stop_id === stopId)
    const next: LegDetail = { depart_on: null, depart_time: null, arrive_time: null, carrier: null, booking_ref: null, notes: null, ...cur, ...patch, stop_id: stopId, trip_id: tripId, updated_at: now() }
    state.legs = [...state.legs.filter((l) => l.stop_id !== stopId), next]
    save()
    return delay(next)
  },

  async deleteDocument(doc) {
    state.documents = state.documents.filter((d) => d.id !== doc.id)
    save()
  },
  async documentUrl(doc) {
    // Los navegadores no abren data: en una pestaña: se pasa a un enlace blob: local.
    const data = state.documents.find((d) => d.id === doc.id)?.dataUrl
    if (!data) throw new Error('El documento ya no está')
    return URL.createObjectURL(await (await fetch(data)).blob())
  },

  async getBudget(tripId) {
    return delay(state.budgets.find((b) => b.trip_id === tripId) ?? null)
  },
  async setBudget(tripId, budget) {
    const b = { ...state.budgets.find((x) => x.trip_id === tripId), trip_id: tripId, ...budget, updated_at: now() }
    state.budgets = [...state.budgets.filter((x) => x.trip_id !== tripId), b]
    save()
    return delay(b)
  },
  async setAccountsClosed(tripId, closed) {
    state.budgets = state.budgets.map((b) => (b.trip_id === tripId ? { ...b, closed_at: closed ? now() : null, closed_by: closed ? DEMO_USER_ID : null } : b))
    save()
  },
  async listExpenseHistory(tripId) {
    return delay(state.history.filter((h) => h.trip_id === tripId))
  },
  async listExpenses(tripId) {
    const key = (e: Expense) => `${e.spent_on ?? '9999'}${e.created_at}`
    return delay(state.expenses.filter((e) => e.trip_id === tripId).sort((a, b) => key(a).localeCompare(key(b))))
  },
  async addExpense(tripId, input) {
    checkOpen(tripId)
    const e: Expense = { id: uid(), trip_id: tripId, user_id: DEMO_USER_ID, stop_id: null, paid_by: null, description: null, rate: 1, spent_on: null, created_at: now(), ...input }
    if (e.category === 'settlement') {
      const to = e.split?.[0]?.k
      e.payment_status = !to?.startsWith('u:') || to === `u:${DEMO_USER_ID}` ? 'confirmed' : 'pending'
      e.transfer_kind ??= 'payment'
    }
    state.expenses.push(e)
    logChange('insert', null, e)
    save()
    return delay(e)
  },
  async updateExpense(id, patch) {
    const before = state.expenses.find((e) => e.id === id)!
    if (Object.keys(patch).join() !== 'payment_status') checkOpen(before.trip_id)
    const after = { ...before, ...patch }
    state.expenses = state.expenses.map((e) => (e.id === id ? after : e))
    logChange('update', before, after)
    save()
    return delay(after)
  },
  async deleteExpense(id) {
    const gone = state.expenses.find((e) => e.id === id)
    if (!gone) return
    checkOpen(gone.trip_id)
    logChange('delete', gone, null)
    const path = gone.receipt_path
    if (path) delete state.receipts[path]
    state.expenses = state.expenses.filter((e) => e.id !== id)
    save()
  },
  async uploadReceipt(_tripId, file, path) {
    state.receipts[path] = await toDataUrl(file)
    save()
    return delay(path)
  },
  async deleteReceipt(path) {
    delete state.receipts[path]
    save()
  },
  async receiptUrl(path) {
    const data = state.receipts[path]
    if (!data) throw new Error('El ticket ya no está')
    return URL.createObjectURL(await (await fetch(data)).blob())
  },

  async uploadPhoto(tripId, file, stopId, id = uid()) {
    const photo: Photo = {
      id,
      user_id: DEMO_USER_ID,
      trip_id: tripId,
      stop_id: stopId ?? null,
      path: await toDataUrl(file),
      caption: null,
      created_at: now(),
    }
    state.photos.push(photo)
    save()
    return delay(photo)
  },
  async deletePhoto(photo) {
    state.photos = state.photos.filter((p) => p.id !== photo.id)
    save()
  },
  photoUrl(path) {
    return path
  },
  photoThumbUrl(path) {
    return path
  },
  // En el navegador las fotos van como data: URL y no caducan.
  async refreshPhotos() {},

  async getVisited(userId) {
    const other = demoPerson(userId)
    if (other) {
      const cs = [...new Set(other.trips.flatMap((t) => t.stops.map((s) => s.country_code)))]
      return delay({ countries: cs.map((code) => ({ code, source: 'trip' as const })), subdivisions: [] })
    }
    const countries = new Map<string, 'trip' | 'manual'>()
    const subs = new Map<string, 'trip' | 'manual'>()
    const done = new Set(state.trips.filter((t) => t.status === 'done').map((t) => t.id))
    for (const s of state.stops) {
      if (!done.has(s.trip_id)) continue
      countries.set(s.country_code, 'trip')
      if (s.region_code) subs.set(s.region_code, 'trip')
      if (s.province_code) subs.set(s.province_code, 'trip')
    }
    for (const c of state.userCountries) if (!countries.has(c)) countries.set(c, 'manual')
    for (const c of state.userSubdivisions) if (!subs.has(c)) subs.set(c, 'manual')
    return delay({
      countries: [...countries].map(([code, source]) => ({ code, source })),
      subdivisions: [...subs].map(([code, source]) => ({ code, source })),
    })
  },
  async setCountryMarked(code, marked) {
    state.userCountries = marked ? [...new Set([...state.userCountries, code])] : state.userCountries.filter((c) => c !== code)
    save()
  },
  async setSubdivisionMarked(code, marked) {
    state.userSubdivisions = marked
      ? [...new Set([...state.userSubdivisions, code])]
      : state.userSubdivisions.filter((c) => c !== code)
    save()
  },
  async listWishlist() {
    return delay(state.wishlist)
  },
  // Los avisos los envía el servidor: en el modo demo no hay a quién mandarlos.
  async savePushSubscription() {
    throw new Error('Los avisos necesitan una cuenta: en el modo demo no hay servidor que los envíe.')
  },
  async deletePushSubscription() {},
  async getNotificationPrefs() {
    return ALL_NOTIFICATIONS
  },
  // Sin servidor no hay avisos ni cambios de otros.
  async listNotifications() {
    return []
  },
  async markNotificationsRead() {},
  watch() {
    return () => {}
  },
  async setNotificationPrefs() {},
  // El calendario se sirve desde el servidor: en el modo demo (todo en el navegador) no hay de dónde leerlo.
  async getCalendarFeed() {
    return null
  },
  async renewCalendarFeed(): Promise<string> {
    throw new Error('La suscripción al calendario necesita una cuenta: en el modo demo los viajes solo están en este navegador.')
  },
  async disableCalendarFeed() {},
  async exportMyData() {
    return structuredClone(state) as unknown as Record<string, unknown>
  },
  async deleteMyAccount() {
    resetDemo()
  },
  async setWish(code, wished, note) {
    state.wishlist = state.wishlist.filter((w) => w.country_code !== code)
    if (wished) state.wishlist.push({ user_id: DEMO_USER_ID, country_code: code, note: note ?? null, created_at: now() })
    save()
  },
}
