// Pruebas de extremo a extremo en modo demo. En la CI usan el Chromium de Playwright; en Windows, el Edge instalado.
import { defineConfig } from '@playwright/test'

const PORT = 5190

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : 2,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 375, height: 812 },
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    serviceWorkers: 'block',
    ...(process.env.CI ? {} : { channel: 'msedge' }),
  },
  webServer: {
    command: `node node_modules/vite/bin/vite.js --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    env: { VITE_DEMO: '1' },
    reuseExistingServer: false,
  },
})
