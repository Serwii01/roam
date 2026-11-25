import type { DocumentKind, LegDetail, Lodging, PackingItem, TripDocument } from '../db'
import type { Airport, AppNotification, Country, Expense, ExpenseChange, InvitePreview, Passport, Photo, Profile, PublicProfile, SharedTrip, Sight, Stop, Subdivision, Trip, TripBudget, TripInvite, TripMember, TripWithStops, Wish } from '../db'

export type NewStop = Pick<Stop, 'name' | 'country_code' | 'lat' | 'lon'> &
  Partial<Omit<Stop, 'id' | 'user_id' | 'trip_id' | 'position' | 'name' | 'country_code' | 'lat' | 'lon'>>

export type NewSight = Pick<Sight, 'name'> & Partial<Pick<Sight, 'lat' | 'lon' | 'wiki_url' | 'done' | 'position' | 'day' | 'time' | 'notes' | 'kind'>>

export type NewExpense = Pick<Expense, 'category' | 'amount' | 'currency'> &
  Partial<Pick<Expense, 'stop_id' | 'paid_by' | 'description' | 'rate' | 'spent_on' | 'payer_key' | 'split_mode' | 'split' | 'receipt_path' | 'payment_status' | 'transfer_kind'>>

export type NewLodging = Pick<Lodging, 'name'> & Partial<Omit<Lodging, 'id' | 'trip_id' | 'user_id' | 'created_at' | 'name'>>
export type LegPatch = Partial<Omit<LegDetail, 'stop_id' | 'trip_id' | 'updated_at'>>
export type NewPackingItem = Pick<PackingItem, 'label' | 'category'> & Partial<Pick<PackingItem, 'position'>>

export type TripFields = Partial<Omit<Trip, 'id' | 'user_id' | 'created_at' | 'updated_at'>>

export interface PushSubscriptionRow {
  endpoint: string
  p256dh: string
  auth: string
  user_agent?: string | null
}

/** Qué avisos quiere el usuario (todos activados mientras no diga lo contrario). */
export interface NotificationPrefs {
  travel: boolean
  lodging: boolean
  passport: boolean
  social: boolean
  memories: boolean
  expenses: boolean
  payments: boolean
  reminders: boolean
}
export const ALL_NOTIFICATIONS: NotificationPrefs = { travel: true, lodging: true, passport: true, social: true, memories: true, expenses: true, payments: true, reminders: true }

export interface Visited {
  countries: { code: string; source: 'trip' | 'manual' }[]
  subdivisions: { code: string; source: 'trip' | 'manual' }[]
}

/** Operaciones de datos de la app. Hay dos implementaciones: Supabase y demo (navegador). */
export interface Api {
  // Referencia
  listCountries(): Promise<Country[]>
  listSubdivisions(countryCode: string): Promise<Subdivision[]>
  getSubdivisions(codes: string[]): Promise<Subdivision[]>
  searchAirports(q: string, limit?: number): Promise<Airport[]>
  getAirports(codes: string[]): Promise<Airport[]>
  nearestAirport(lat: number, lon: number): Promise<string | undefined>

  // Perfil
  getProfile(userId: string): Promise<Profile>
  updateProfile(userId: string, patch: Partial<Omit<Profile, 'id' | 'created_at'>>): Promise<Profile>

  // Pasaportes
  listPassports(): Promise<Passport[]>
  savePassport(p: Partial<Passport> & Pick<Passport, 'country_code'>): Promise<Passport>
  deletePassport(id: string): Promise<void>

  // Viajes (los propios y los compartidos en los que participa)
  listTrips(userId: string): Promise<TripWithStops[]>
  getTrip(id: string): Promise<TripWithStops | null>
  createTrip(fields: TripFields & { title: string }): Promise<Trip>
  updateTrip(id: string, patch: TripFields): Promise<Trip>
  deleteTrip(id: string): Promise<void>

  // Viajes compartidos
  listTripMembers(tripId: string): Promise<TripMember[]>
  /** Expulsa a un compañero (el creador) o sale del viaje (uno mismo). */
  removeTripMember(tripId: string, userId: string): Promise<void>
  /** Enlaces de invitación vigentes del viaje (solo el creador). */
  listInvites(tripId: string): Promise<TripInvite[]>
  createInvite(tripId: string): Promise<TripInvite>
  revokeInvite(token: string): Promise<void>
  /** Vista previa de una invitación; null si el enlace no existe. Funciona sin sesión. */
  getInvite(token: string): Promise<InvitePreview | null>
  /** Se une al viaje y devuelve su id. */
  acceptInvite(token: string): Promise<string>

  // Paradas
  addStop(trip: TripWithStops, stop: NewStop): Promise<Stop>
  updateStop(id: string, patch: Partial<Stop>): Promise<Stop>
  deleteStop(id: string): Promise<void>
  reorderStops(stops: Stop[]): Promise<void>

  // Sitios de cada parada
  addSight(stopId: string, sight: NewSight): Promise<Sight>
  /** Cambiar `stop_id` mueve el sitio a otra parada (otro día en otra ciudad). */
  updateSight(id: string, patch: Partial<Pick<Sight, 'name' | 'done' | 'position' | 'day' | 'time' | 'notes' | 'stop_id' | 'lat' | 'lon' | 'wiki_url'>>): Promise<Sight>
  deleteSight(id: string): Promise<void>

  // Perfil público, enlaces y amigos
  /** Perfil por nombre de usuario (null si no existe o es privado y no es el tuyo). */
  getProfileByUsername(username: string): Promise<Profile | null>
  /** Crea (true) o quita (false) el enlace público de un viaje; devuelve el token o null. */
  setTripShare(tripId: string, enabled: boolean): Promise<string | null>
  getSharedTrip(token: string): Promise<SharedTrip | null>
  searchProfiles(q: string): Promise<PublicProfile[]>
  /** Ids de los viajeros que sigues. */
  listFollowing(): Promise<string[]>
  getProfiles(ids: string[]): Promise<PublicProfile[]>
  follow(userId: string): Promise<void>
  unfollow(userId: string): Promise<void>
  followCounts(userId: string): Promise<{ followers: number; following: number }>
  /** Últimos viajes hechos de los viajeros que sigues. */
  listFriendsTrips(userIds: string[]): Promise<TripWithStops[]>

  // Planificador (solo participantes)
  listPacking(tripId: string): Promise<PackingItem[]>
  /** Añade varios a la vez (los que ya están con el mismo nombre se ignoran). */
  addPackingItems(tripId: string, items: NewPackingItem[]): Promise<void>
  updatePackingItem(id: string, patch: Partial<Pick<PackingItem, 'packed' | 'label' | 'category'>>): Promise<PackingItem>
  deletePackingItem(id: string): Promise<void>
  // Alojamiento y transporte
  listLodgings(tripId: string): Promise<Lodging[]>
  addLodging(tripId: string, lodging: NewLodging): Promise<Lodging>
  updateLodging(id: string, patch: Partial<NewLodging>): Promise<Lodging>
  deleteLodging(id: string): Promise<void>
  listLegDetails(tripId: string): Promise<LegDetail[]>
  /** Crea o actualiza los detalles del tramo que llega a `stopId`. */
  saveLegDetail(tripId: string, stopId: string, patch: LegPatch): Promise<LegDetail>

  listDocuments(tripId: string): Promise<TripDocument[]>
  uploadDocument(tripId: string, file: File, kind: DocumentKind): Promise<TripDocument>
  deleteDocument(doc: TripDocument): Promise<void>
  /** Enlace temporal (unos minutos) para abrir el documento. */
  documentUrl(doc: TripDocument): Promise<string>

  // Presupuesto y gastos (solo participantes)
  getBudget(tripId: string): Promise<TripBudget | null>
  setBudget(tripId: string, budget: Pick<TripBudget, 'currency' | 'amount'>): Promise<TripBudget>
  /** Cierra las cuentas del viaje (los gastos quedan bloqueados) o las reabre. */
  setAccountsClosed(tripId: string, closed: boolean): Promise<void>
  /** Últimos cambios de los gastos, incluidos los borrados. */
  listExpenseHistory(tripId: string): Promise<ExpenseChange[]>
  listExpenses(tripId: string): Promise<Expense[]>
  addExpense(tripId: string, expense: NewExpense): Promise<Expense>
  updateExpense(id: string, patch: Partial<NewExpense>): Promise<Expense>
  deleteExpense(id: string): Promise<void>
  /** Sube la foto de un ticket a `path` (elegida en el navegador: así se puede apuntar en el gasto sin conexión). */
  uploadReceipt(tripId: string, file: File, path: string): Promise<string>
  deleteReceipt(path: string): Promise<void>
  /** Enlace temporal para ver el ticket. */
  receiptUrl(path: string): Promise<string>

  // Fotos
  /** `id`: el de la foto, elegido en el navegador; reenviarla con el mismo no la duplica. */
  uploadPhoto(tripId: string, file: File, stopId?: string | null, id?: string): Promise<Photo>
  deletePhoto(photo: Photo): Promise<void>
  photoUrl(path: string): string
  /** Versión pequeña (miniaturas y portadas de tarjeta); si no la hay, la foto entera. */
  photoThumbUrl(path: string): string
  /**
   * Vuelve a firmar los enlaces de esas fotos (caducados, rechazados o aún sin firmar, como una recién subida).
   * Las peticiones seguidas se juntan en una; avisa con photoLinksChanged().
   */
  refreshPhotos(paths: string[]): Promise<void>

  // Lugares
  getVisited(userId: string): Promise<Visited>
  setCountryMarked(code: string, marked: boolean): Promise<void>
  setSubdivisionMarked(code: string, marked: boolean): Promise<void>
  listWishlist(): Promise<Wish[]>
  setWish(code: string, wished: boolean, note?: string): Promise<void>

  // Avisos en el móvil (Web Push)
  /** Guarda (o actualiza) la suscripción de este móvil o navegador. */
  savePushSubscription(sub: PushSubscriptionRow): Promise<void>
  deletePushSubscription(endpoint: string): Promise<void>
  listNotifications(): Promise<AppNotification[]>
  markNotificationsRead(): Promise<void>
  /** Avisa de los cambios de los gastos, las cuentas y los avisos mientras la pantalla está abierta. Devuelve cómo parar. */
  watch(target: { tripId?: string; userId?: string }, onChange: () => void): () => void
  getNotificationPrefs(): Promise<NotificationPrefs>
  setNotificationPrefs(prefs: NotificationPrefs): Promise<void>

  // Suscripción al calendario (/cal/<token>.ics)
  /** Token del calendario de tus viajes, o null si no está activado. */
  getCalendarFeed(): Promise<string | null>
  /** Activa la suscripción o cambia el enlace (el anterior deja de funcionar). Devuelve el token nuevo. */
  renewCalendarFeed(): Promise<string>
  disableCalendarFeed(): Promise<void>

  // Derechos RGPD
  /** Todos los datos del usuario en un objeto serializable (derecho de acceso y portabilidad). */
  exportMyData(userId: string): Promise<Record<string, unknown>>
  /** Borra la cuenta, sus datos y sus fotos (derecho de supresión). */
  deleteMyAccount(userId: string): Promise<void>
}
