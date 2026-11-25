import { describe, expect, it } from 'vitest'
import { parseAmount, parseRate } from './amount'
import { currencyForCountry, CURRENCIES } from './money'

describe('importes', () => {
  it.each([
    ['12,50', 12.5],
    ['1.500', 1500],
    ['1.234.567,89', 1234567.89],
    ['0.500', 0.5],
    ['12.5', 12.5],
    ['1 500', 1500],
  ])('%s', (s, n) => expect(parseAmount(s)).toBe(n))
  it('rechaza lo que no es un importe', () => {
    for (const s of ['', '0', '-3', 'abc']) expect(parseAmount(s)).toBeNull()
  })
})

describe('tipo de cambio a mano', () => {
  it('conserva los decimales pequeños', () => {
    expect(parseRate('0,0062')).toBe(0.0062)
    expect(parseRate('0.006')).toBe(0.006)
    expect(parseRate('1.125')).toBe(1.125)
    expect(parseRate('0')).toBeNull()
  })
})

it('Bulgaria usa el euro, y la leva sigue disponible para viajes antiguos', () => {
  expect(currencyForCountry('BG')).toBe('EUR')
  expect(CURRENCIES).toContain('BGN')
})
