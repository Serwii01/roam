// Duplicar un viaje, gastos en varios días, volver tras entrar y limpieza del registro de errores.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NewExpense } from './api/types'
import type { TripWithStops } from './db'

vi.mock('./api', () => ({ api: {} }))
vi.mock('./supabase', () => ({ supabase: {}, OFFLINE_MESSAGE: '' }))
vi.mock('./outbox', () => ({ isNetworkError: () => false }))

const { tripCopy } = await import('./duplicateTrip')
const { expensesPerDay } = await import('./expenseDays')
const { tripDays } = await import('./days')
const { isOwnPath, saveReturn, takeReturn } = await import('./returnTo')
const { scrub, screenOf } = await import('./errorLog')

const trip = {
  id: 't', title: 'Japón', style: null, solo: false, description: null, start_date: '2025-04-01', end_date: '2025-04-10', companions: ['Leo'],
  stops: [{ id: 's', name: 'Tokio', arrived_on: '2025-04-02', notes: 'privado', rating: 5, flight_no: 'IB1', transport_in: 'plane' }],
  sights: [{ id: 'v', stop_id: 's', name: 'Senso-ji', day: '2025-04-03', time: '10:00', done: true, position: 0 }],
  photos: [{ id: 'p' }],
} as unknown as TripWithStops

describe('duplicar un viaje', () => {
  it('mueve las fechas y no copia lo de aquel viaje', () => {
    const c = tripCopy(trip, 'Otra vez', '2027-02-26')
    expect(c.trip).toMatchObject({ status: 'planned', start_date: '2027-02-26', end_date: '2027-03-07', companions: [] })
    expect(c.stops[0].fields.arrived_on).toBe('2027-02-27')
    expect(c.stops[0].fields).not.toHaveProperty('notes')
    expect(c.stops[0].fields).not.toHaveProperty('flight_no')
    expect(c.stops[0].sights[0]).toMatchObject({ day: '2027-02-28', time: '10:00', done: false })
  })
  it('sin fecha de salida queda sin fechas', () => {
    const c = tripCopy(trip, 'x', null)
    expect([c.trip.end_date, c.stops[0].fields.arrived_on, c.stops[0].sights[0].day, c.stops[0].sights[0].time]).toEqual([null, null, null, null])
  })
})

describe('gasto en varios días', () => {
  const e = { category: 'lodging', amount: 100, currency: 'EUR', spent_on: '2026-02-27', description: 'Piso', receipt_path: 'r' } as NewExpense
  it('reparte el total al céntimo, con fechas seguidas y el ticket solo en el primero', () => {
    const l = expensesPerDay(e, 3, true)
    expect(l.map((x) => x.amount)).toEqual([33.34, 33.33, 33.33])
    expect(l.map((x) => x.spent_on)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01'])
    expect(l.map((x) => x.receipt_path)).toEqual(['r', undefined, undefined])
    expect(l[1].description).toBe('Piso (2/3)')
  })
  it('por día repite el importe; un día no cambia nada', () => {
    expect(expensesPerDay(e, 2, false).map((x) => x.amount)).toEqual([100, 100])
    expect(expensesPerDay(e, 1, true)).toEqual([e])
  })
})

it('un viaje largo tiene todos sus días', () => {
  expect(tripDays({ ...trip, start_date: '2026-01-01', end_date: '2026-06-30' })).toHaveLength(181)
})

describe('volver tras entrar', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
  })
  it('se usa una vez', () => {
    saveReturn('/app/viajes/x?tab=gastos')
    expect(takeReturn()).toBe('/app/viajes/x?tab=gastos')
    expect(takeReturn()).toBeNull()
  })
  it('solo direcciones propias', () => {
    for (const p of ['//malo.com', 'https://malo.com', '/app\malo', '/application', '/otra']) expect(isOwnPath(p)).toBe(false)
    expect(isOwnPath('/invitacion/abc')).toBe(true)
  })
})

describe('registro de errores', () => {
  it('quita lo que identifica', () => {
    const s = scrub('Fallo de ana@x.com en https://a.b/c?t=1 con 00000000-0000-4000-8000-00000000000a «Cena con Leo» 123456')
    for (const x of ['ana', 'a.b', '0000', 'Leo', '1234']) expect(s).not.toContain(x)
  })
  it('la pantalla va sin ids', () => expect(screenOf('/app/viajes/3f2a/editar')).toBe('/app/viajes/:x/editar'))
})
