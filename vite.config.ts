import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Runs api/ai.ts during development, the way the host does once deployed. Its keys stay in this process. */
function api(): Plugin {
  return {
    name: 'assa-api',
    apply: 'serve',
    config(_, { mode }) {
      // loadEnv already prefers what the shell sets over the files.
      const env = loadEnv(mode, process.cwd(), ['VITE_SUPABASE_', 'GROQ_'])
      for (const [k, v] of Object.entries(env)) process.env[k] = v
    },
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res) => {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const { POST } = (await server.ssrLoadModule('/api/ai.ts')) as typeof import('./api/ai.ts')
        const r = await POST(
          new Request('http://localhost/api/ai', {
            method: req.method,
            headers: { authorization: req.headers.authorization ?? '' },
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
          }),
        )
        res.writeHead(r.status, { 'content-type': 'application/json' })
        res.end(await r.text())
      })
    },
  }
}

const AGENTS_PORT = Number(process.env.AGENTS_PORT ?? 8010)

/** Starts the Python agents next to the app, so one command runs both. They get the keys that api() loaded. */
function agents(): Plugin {
  return {
    name: 'own-agents',
    apply: 'serve',
    configureServer(server) {
      const log = server.config.logger
      if (server.config.server.middlewareMode) return
      if (!existsSync('.venv/bin/uvicorn')) {
        log.warn('The agents are not installed, so Coach will not answer. Run: npm run agents:setup')
        return
      }
      // When Vite restarts itself, the old agents must let go of the port first. They outlive this file, so they are kept globally.
      const kept = globalThis as { ownAgents?: ChildProcess }
      const running = (c?: ChildProcess) => c?.pid !== undefined && c.exitCode === null && c.signalCode === null
      const stop = () => void kept.ownAgents?.kill()
      server.httpServer?.once('listening', async () => {
        const old = kept.ownAgents
        if (old && running(old)) {
          const gone = once(old, 'exit')
          old.kill()
          await gone
        }
        const child = spawn('.venv/bin/uvicorn', ['agents.server:app', '--port', String(AGENTS_PORT), '--reload', '--reload-dir', 'agents'], { stdio: 'inherit' })
        child.on('error', (e) => log.error(`The agents did not start: ${e.message}`))
        kept.ownAgents = child
        process.once('exit', stop)
        server.httpServer?.once('close', () => {
          process.off('exit', stop)
          child.kill()
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), api(), agents()],
  server: {
    proxy: { '/api/coach': `http://127.0.0.1:${AGENTS_PORT}` },
    watch: { ignored: ['**/.venv/**', '**/agents/**'] },
  },
})
