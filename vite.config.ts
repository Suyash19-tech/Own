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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), api()],
})
