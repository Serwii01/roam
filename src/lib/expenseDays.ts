// Un gasto que se repite o se reparte en varios días seguidos (alquiler, pase de transporte): uno por día.
import type { NewExpense } from './api/types'
import { addDays } from './days'

export const MAX_DAYS = 60

/** `total`: el importe es de todos los días juntos (se reparte al céntimo); si no, es el de cada día. */
export function expensesPerDay(e: NewExpense, days: number, total: boolean): NewExpense[] {
  if (days < 2 || !e.spent_on) return [e]
  const cents = Math.round(e.amount * 100)
  const base = Math.floor(cents / days)
  const rest = cents - base * days
  return Array.from({ length: days }, (_, i) => ({
    ...e,
    // El ticket va solo en el primero: borrar otro día no se lo lleva.
    receipt_path: i === 0 ? e.receipt_path : undefined,
    amount: total ? (base + (i < rest ? 1 : 0)) / 100 : e.amount,
    spent_on: addDays(e.spent_on!, i),
    description: `${(e.description ?? '').slice(0, 148)} (${i + 1}/${days})`.trim(),
  }))
}
