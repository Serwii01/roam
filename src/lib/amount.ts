// Importes escritos a mano y fecha de hoy, para los formularios de gastos.
import { localDate } from './today'

/** «1.500» son mil quinientos, pero «0.500» es medio: el punto de los miles nunca va detrás de un cero inicial. */
const plain = (s: string) => {
  const t = s.replace(/\s/g, '')
  return (/^[1-9]\d{0,2}(\.\d{3})+(,|$)/.test(t) ? t.replace(/\./g, '') : t).replace(',', '.')
}
export const parseAmount = (s: string) => {
  const n = Number(plain(s))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}
// La fecha del móvil: en UTC, un gasto de madrugada en Estambul salía con el día anterior.
export const today = () => localDate()
/** Tipo de cambio escrito a mano: con todos sus decimales (1 JPY = 0,0062 €). El punto es siempre decimal. */
export const parseRate = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}
export const parseNum = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : null
}
export const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
