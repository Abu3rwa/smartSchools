import path from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { isIconModule, splitIcons } from './scripts/vite/splitIcons.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const isAnalyze = process.env.ANALYZE === 'true'

const CORE_LIBRARIES = /node_modules\/(react|react-dom|react-is|scheduler|react-icons|react-redux|@reduxjs\/toolkit|redux|redux-thunk|reselect|immer|use-sync-external-store|clsx)\//

// Every module the entry imports without a dynamic import().
let startIds = null
const startModules = (getModuleInfo) => {
  if (startIds) return startIds
  startIds = new Set()
  const queue = [path.resolve(__dirname, 'index.html')]
  while (queue.length > 0) {
    const id = queue.pop()
    if (startIds.has(id)) continue
    startIds.add(id)
    queue.push(...(getModuleInfo(id)?.importedIds || []))
  }
  return startIds
}

// https://vite.dev/config/
export default defineConfig(async () => {
  const plugins = [splitIcons({ root: __dirname }), react()]
  if (isAnalyze) {
    const { visualizer } = await import('rollup-plugin-visualizer')
    plugins.push(visualizer({
      open: true,
      filename: 'dist/bundle-stats.html',
      gzipSize: true,
    }))
  }

  return {
    plugins,
    build: {
      rollupOptions: {
        output: {
          manualChunks(id, { getModuleInfo }) {
            // Icons used by several lazy pages share one chunk; an icon of the
            // first screen or of a single page stays with the code using it.
            if (isIconModule(id)) {
              if (startModules(getModuleInfo).has(id)) return undefined
              return getModuleInfo(id).importers.length > 1 ? 'vendor-icons' : undefined
            }
            if (!id.includes('node_modules')) return undefined

            // Rollup moves the dependencies of a manual chunk into it unless
            // they are named. Redux is a dependency of recharts, so without this
            // the first screen downloaded the whole charts chunk to get Redux.
            if (CORE_LIBRARIES.test(id)) return 'vendor-core'

            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts'
            }
            if (id.includes('react-simple-wysiwyg') || id.includes('dompurify') || id.includes('isomorphic-dompurify')) {
              return 'vendor-editor'
            }

            return undefined
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      proxy: {
        '/api': 'http://localhost:5000',
      },
    },
  }
})
