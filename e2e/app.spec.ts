// Recorridos completos en modo demo (datos en el navegador, sin Supabase). Uso: npm run test:e2e
import { expect, test, type Page } from '@playwright/test'

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  // Los servicios externos (mapas, Wikipedia, el tiempo…) no se llaman: la prueba no depende de ellos.
  await page.route((url) => url.hostname !== 'localhost', (r) => r.abort())
  await page.addInitScript(() => localStorage.setItem('rumbo-demo-session', 'prueba@roam.test'))
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const addExpense = async (page: Page, amount: string, what: string) => {
  await page.getByLabel('Importe', { exact: true }).fill(amount)
  await page.getByLabel('Descripción').fill(what)
}

test('las pantallas cargan sin errores ni desborde', async ({ page }) => {
  test.slow()
  for (const path of ['', 'bitacora', 'avisos', 'pendientes', 'gasto', 'hoy', 'viajes/nuevo', 'importar', 'amigos', 'pasaporte', 'paises', 'deseos', 'ajustes', 'viajes/kioto', 'viajes/kioto?tab=dias', 'viajes/kioto?tab=gastos', 'viajes/kioto?tab=fotos', 'viajes/kioto/editar?paso=ruta']) {
    await page.goto(`/app/${path}`)
    await expect(page.locator('#contenido')).toBeVisible()
    await expect(page.getByText('Algo ha fallado')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
  }
})

test('sin sesión se vuelve a la página pedida, con su pestaña', async ({ page }) => {
  await page.goto('/app')
  await page.evaluate(() => localStorage.removeItem('rumbo-demo-session'))
  await page.addInitScript(() => localStorage.removeItem('rumbo-demo-session'))
  await page.goto('/app/viajes/kioto?tab=gastos')
  await page.getByLabel('Email').fill('prueba@roam.test')
  await page.locator('input[type=password]').fill('prueba-demo-1')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/viajes\/kioto\?tab=gastos/)
})

test('sin conexión se apunta un gasto, se ve pendiente y se envía al volver', async ({ page, context }) => {
  await page.goto('/app/viajes/kioto?tab=gastos&nuevo=1')
  await expect(page.getByLabel('Importe', { exact: true })).toBeVisible()
  await addExpense(page, '12,50', 'Prueba sin red')
  // La moneda de la parada necesitaría el tipo de cambio: se usa la del viaje.
  await page.getByLabel('Moneda del gasto').selectOption('EUR')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(page.getByText('Prueba sin red').first()).toBeVisible()
  await page.getByRole('button', { name: /sin conexión|1/i }).first().click()
  await page.getByRole('link', { name: 'Ver los cambios' }).click()
  await expect(page.getByText('Añadir un gasto (Prueba sin red)')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Todo está guardado')).toBeVisible()
  await page.goto('/app/viajes/kioto?tab=gastos')
  await expect(page.getByText('Prueba sin red').first()).toBeVisible()
})

test('un gasto de varios días crea uno por día', async ({ page }) => {
  await page.goto('/app/viajes/kioto?tab=gastos&nuevo=1')
  await addExpense(page, '100', 'Pase de prueba')
  await page.getByLabel('Moneda del gasto').selectOption('EUR')
  await page.getByRole('button', { name: /Cambiar/ }).click()
  await page.getByLabel('Número de días').fill('3')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  for (const n of [1, 2, 3]) await expect(page.getByText(`Pase de prueba (${n}/3)`).first()).toBeVisible()
})

test('duplicar un viaje', async ({ page }) => {
  await page.goto('/app/viajes/kioto')
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByRole('menuitem', { name: 'Duplicar viaje' }).click()
  await page.getByRole('dialog').getByLabel('Nombre').fill('Copia de prueba')
  await page.getByRole('dialog').getByRole('button', { name: 'Duplicar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Copia de prueba/ })).toBeVisible()
  expect(page.url()).not.toContain('/kioto')
})

test('un viaje de meses se enseña por tramos', async ({ page }) => {
  await page.goto('/app/viajes/kioto')
  // Cualquier cambio guarda los datos de ejemplo en el navegador; después se alarga el viaje.
  await page.getByRole('button', { name: 'Más opciones' }).click()
  await page.getByRole('menuitem', { name: 'Duplicar viaje' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Duplicar', exact: true }).click()
  await expect(page).not.toHaveURL(/\/kioto/)
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('rumbo-demo-v1')!)
    const t = state.trips.find((x: { id: string }) => x.id === 'kioto')
    t.end_date = new Date(Date.parse(t.start_date) + 120 * 86_400_000).toISOString().slice(0, 10)
    localStorage.setItem('rumbo-demo-v1', JSON.stringify(state))
  })
  await page.goto('/app/viajes/kioto?tab=dias')
  await page.getByLabel('Tramo de días').selectOption({ index: 4 })
  await expect(page.getByRole('button', { name: /^Día 121/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Día 1$/ })).toHaveCount(0)
})
