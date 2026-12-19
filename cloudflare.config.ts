import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'bike-geometry-studio',
    compatibilityDate: '2026-12-19',
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
})
