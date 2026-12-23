import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { features } from './features'
import { tableVersion } from './table-version'

/**
 * Writes the service worker into the build, with the build's files to keep offline. Its version
 * comes from their hashed names, so each release that changes them replaces the cached copies.
 */
function serviceWorker(): Plugin {
  return {
    name: 'playlog-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      // Every file of the build is kept, every game with it, so the whole app plays without a connection.
      const files = Object.keys(bundle).filter(file => file !== 'index.html').map(file => `/${file}`).sort()
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const VERSION = '${version}'\nconst PRECACHE = ${JSON.stringify(['/', ...files])}\n\n`
          + readFileSync(path.resolve(__dirname, 'src/sw.js'), 'utf8'),
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), serviceWorker()],
  define: { ...features, __TABLE_VERSION__: JSON.stringify(tableVersion()) },
  build: {
    // A game's own files are not listed to preload beside it: the games' registry is on the first
    // page, and the list of every game's files grew with each game. The service worker keeps them all.
    modulePreload: { resolveDependencies: (_file, deps, { hostId }) => (/(^|\/)registry-[\w-]+\.js$/.test(hostId) ? [] : deps) },
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: id => !id.replaceAll('\\', '/').includes('/node_modules/@up-87/loglib/'),
      },
      output: {
        // A language's texts are named after its folder, e.g. de-<hash>.js, not all messages-<hash>.js,
        // and a part of them or a page after both, e.g. csvHelp-de-<hash>.js and help-de-<hash>.js.
        chunkFileNames: chunk => {
          const [, language, file, type] = chunk.facadeModuleId?.match(/\/src\/i18n\/([^/]+)\/([^/.]+)\.(json|md)/) ?? []
          const name = !language ? '[name]' : type === 'json' && file === 'messages' ? language : `${file}-${language}`
          return `assets/${name}-[hash].js`
        },
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    host: '0.0.0.0',
    // Away from the usual 5173, so PlayLog runs beside other apps on this machine.
    port: 5176,
    strictPort: true,
    proxy: {
      '/auth': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8083',
      '/api': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8083',
      '/public': process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:8083',
    },
  },
})
