// Copia de un viaje como plantilla: ruta, plan y equipaje con las fechas movidas. No copia lo que es de aquel viaje:
// fotos, notas y valoraciones de las paradas, gastos, reservas, documentos, vuelos concretos ni compañeros.
import { api } from './api'
import type { TripWithStops } from './db'
import { addDays, tripDays } from './days'
import { daysUntil } from './today'

/** Primer día del viaje original, del que se cuentan los días a mover. */
export const firstDay = (t: TripWithStops) => tripDays(t)[0] ?? null

/** Lo que se va a crear, sin tocar nada (las fechas, movidas para empezar en `start`). */
export function tripCopy(t: TripWithStops, title: string, start: string | null) {
  const first = firstDay(t)
  const move = (d: string | null | undefined) => (d && first && start ? addDays(d, daysUntil(first, start)) : null)
  return {
    trip: { title, status: 'planned' as const, style: t.style, solo: t.solo, description: t.description, start_date: start, end_date: t.end_date ? move(t.end_date) : null, companions: [] },
    stops: t.stops.map((s) => ({
      from: s.id,
      fields: {
        name: s.name,
        country_code: s.country_code,
        region_code: s.region_code,
        province_code: s.province_code,
        lat: s.lat,
        lon: s.lon,
        arrived_on: move(s.arrived_on),
        transport_in: s.transport_in,
        from_airport: s.from_airport,
        to_airport: s.to_airport,
      },
      sights: t.sights
        .filter((x) => x.stop_id === s.id)
        .map((x) => ({ name: x.name, lat: x.lat, lon: x.lon, wiki_url: x.wiki_url, kind: x.kind ?? 'place', position: x.position, day: move(x.day), time: start ? (x.time ?? null) : null, notes: x.notes ?? null, done: false })),
    })),
  }
}

/** Crea la copia y devuelve su id. Si algo falla a medias, borra lo creado: no queda un viaje incompleto. */
export async function duplicateTrip(t: TripWithStops, title: string, start: string | null): Promise<string> {
  const copy = tripCopy(t, title, start)
  const packing = await api.listPacking(t.id).catch(() => [])
  const created = await api.createTrip(copy.trip)
  try {
    const full: TripWithStops = { ...created, stops: [], photos: [], sights: [], member_count: 0 }
    for (const { fields, sights } of copy.stops) {
      const stop = await api.addStop(full, fields)
      full.stops.push(stop)
      for (const x of sights) await api.addSight(stop.id, x)
    }
    if (packing.length) await api.addPackingItems(created.id, packing.map(({ label, category, position }) => ({ label, category, position })))
  } catch (e) {
    await api.deleteTrip(created.id).catch(() => {})
    throw e
  }
  return created.id
}
