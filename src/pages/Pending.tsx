import { useState } from 'react'
import { ask } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { Empty, ErrorNote } from '../components/ui'
import { discardPending, discardRejected, retryRejected, sync, useOutbox } from '../lib/outbox'
import { timeAgo } from '../lib/timeAgo'

/** /app/pendientes — lo que aún no ha llegado al servidor y lo que rechazó, con opción de reintentar o descartar. */
export function PendingPage() {
  const { online, syncing, list, rejected } = useOutbox()
  const [error, setError] = useState<unknown>(null)
  const run = (fn: () => Promise<unknown>) => {
    setError(null)
    fn().catch(setError)
  }
  const discard = async (label: string, fn: () => Promise<unknown>) => {
    if (await ask({ title: '¿Descartar este cambio?', body: `${label}. No se guardará; los cambios que dependan de él tampoco.`, confirm: 'Descartar', danger: true })) run(fn)
  }
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="display-hero">Cambios pendientes</h1>
      <p className="mt-3 text-ink-soft">Lo que apuntas sin conexión se guarda en este dispositivo y se envía solo al volver la red.</p>
      <ErrorNote error={error} />
      {!list.length && !rejected.length && (
        <div className="mt-6">
          <Empty icon="cloud_done" title="Todo está guardado">
            No queda nada por enviar.
          </Empty>
        </div>
      )}
      {rejected.length > 0 && (
        <section className="mt-6">
          <h2 className="headline-sm">No se pudieron guardar</h2>
          <ul className="mt-3 space-y-2">
            {rejected.map((x) => (
              <li key={x.id} className="card flex flex-wrap items-center gap-3 p-4">
                <Icon name="error" size={20} className="text-red-700" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{x.label}</div>
                  <div className="text-sm text-ink-soft">{x.error}</div>
                  <div className="text-xs text-ink-soft">{timeAgo(new Date(x.at).toISOString())}</div>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-ghost" onClick={() => discard(x.label, () => discardRejected(x.id))}>
                    Descartar
                  </button>
                  <button type="button" className="btn btn-dark" disabled={!online || syncing} onClick={() => run(() => retryRejected(x.id))}>
                    Reintentar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {list.length > 0 && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="headline-sm">Por enviar</h2>
            <button type="button" className="btn btn-dark" disabled={!online || syncing} onClick={() => run(sync)}>
              <Icon name="sync" size={18} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Enviando…' : 'Enviar ahora'}
            </button>
          </div>
          <ol className="mt-3 space-y-2">
            {list.map((x) => (
              <li key={x.id} className="card flex items-center gap-3 p-4">
                <Icon name="cloud_upload" size={20} className="text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{x.label}</div>
                  <div className="text-xs text-ink-soft">{timeAgo(new Date(x.at).toISOString())}</div>
                </div>
                <button type="button" className="btn btn-ghost" disabled={syncing} onClick={() => discard(x.label, () => discardPending(x.id))}>
                  Descartar
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
