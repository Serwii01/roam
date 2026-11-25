import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { DateField } from '../DatePicker'
import { ErrorNote } from '../ui'
import type { TripWithStops } from '../../lib/db'
import { duplicateTrip } from '../../lib/duplicateTrip'
import { useInvalidateTravel } from '../../lib/hooks'

/** Nombre y día de salida de la copia de un viaje. */
export function DuplicateDialog({ trip, onClose }: { trip: TripWithStops; onClose: () => void }) {
  const navigate = useNavigate()
  const invalidate = useInvalidateTravel()
  const [title, setTitle] = useState(`${trip.title} (copia)`.slice(0, 120))
  const [start, setStart] = useState<string | null>(null)
  const copy = useMutation({
    mutationFn: () => duplicateTrip(trip, title.trim(), start),
    onSuccess: async (id) => {
      await invalidate()
      onClose()
      navigate(`/app/viajes/${id}`)
    },
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !copy.isPending && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [copy.isPending, onClose])
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-4 sm:items-center">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-title"
        className="w-full max-w-md rounded-md bg-card p-5 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim() && !copy.isPending) copy.mutate()
        }}
      >
        <h2 id="duplicate-title" className="headline-sm">
          Duplicar el viaje
        </h2>
        <p className="mt-1 text-sm text-ink-soft">Se copian la ruta, el día a día y el equipaje como un viaje planificado. No se copian fotos, gastos, reservas, documentos ni compañeros.</p>
        <label className="mt-4 block">
          <span className="label-code mb-2 block">Nombre</span>
          <input className="field" maxLength={120} required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="mt-4">
          <span className="label-code mb-2 block">Día de salida (opcional)</span>
          <DateField value={start} onChange={setStart} placeholder="Sin fechas" label="Día de salida" />
        </div>
        <ErrorNote error={copy.error} />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" disabled={copy.isPending} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-accent" disabled={!title.trim() || copy.isPending}>
            {copy.isPending ? 'Duplicando…' : 'Duplicar'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
