import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { IDEAS } from './src/data/ideas.ts'

/**
 * Local dev only: answers POST /api/wrapped with the same code as the Pages Function (functions/api/wrapped.ts),
 * which Vite doesn't run. Keys come from .env.local and stay on this machine.
 */
function wrappedDevApi(env: Record<string, string>): Plugin {
  return {
    name: 'wrapped-dev-api',
    configureServer(server) {
      // Mirrors functions/api/img.ts: the image proxy "Copy image" draws pictures through
      server.middlewares.use('/api/img', async (req, res) => {
        const mod = await server.ssrLoadModule('/functions/api/img.ts')
        const out: Response = await mod.proxyImage(new URL(req.url ?? '', 'http://localhost').searchParams.get('u'))
        res.statusCode = out.status
        out.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(Buffer.from(await out.arrayBuffer()))
      })
      // functions/api/track.ts records clicks in D1, which dev doesn't have: they are only logged here
      server.middlewares.use('/api/track', async (req, res) => {
        let raw = ''
        for await (const chunk of req) raw += chunk
        server.config.logger.info(`[track] ${raw}`)
        res.statusCode = 204
        res.end()
      })
      server.middlewares.use('/api/wrapped', async (req, res) => {
        let raw = ''
        for await (const chunk of req) raw += chunk
        res.setHeader('Content-Type', 'application/json')
        try {
          const wallet = String(JSON.parse(raw || '{}').wallet ?? '')
          if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) {
            res.statusCode = 400
            return res.end(JSON.stringify({ error: 'Enter a valid Solana address' }))
          }
          const mod = await server.ssrLoadModule('/functions/api/wrapped.ts')
          const data = await mod.computeWrapped({ HELIUS_RPC_URL: env.HELIUS_RPC_URL, RESOLVED_API_KEY: env.RESOLVED_API_KEY, COINGECKO_API_KEY: env.COINGECKO_API_KEY, FAIRSCALE_API_KEY: env.FAIRSCALE_API_KEY }, wallet)
          res.end(JSON.stringify(data))
        } catch (e) {
          res.statusCode = 502
          res.end(JSON.stringify({ error: 'Could not read this wallet right now. Try again in a minute.', detail: (e as Error).message }))
        }
      })
    },
  }
}

/**
 * Writes sitemap.xml at build time from the public idea list, so a new idea is listed without editing a file.
 * Hidden ideas (HIDDEN_IDEAS) and /design-system stay out: they are reachable by URL only.
 */
function sitemap(): Plugin {
  const SITE = 'https://justspark.fun'
  const paths = ['/', '/ideas', ...IDEAS.map((i) => `/ideas/${i.slug}`), '/how-it-works', '/wrapped']
  return {
    name: 'sitemap',
    apply: 'build',
    generateBundle() {
      const urls = paths.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // HELIUS_RPC_URL has no VITE_ prefix, so it is only read here and never bundled into the client.
  const env = loadEnv(mode, process.cwd(), '')
  const rpc = new URL(env.HELIUS_RPC_URL || 'https://solana-rpc.publicnode.com')

  return {
    plugins: [react(), tailwindcss(), nodePolyfills({ globals: { Buffer: true, process: true } }), wrappedDevApi(env), sitemap()],
    server: {
      // Mirrors the Cloudflare Pages Function in functions/api/rpc.ts during local dev.
      proxy: {
        '/api/rpc': {
          target: rpc.origin,
          changeOrigin: true,
          rewrite: () => `${rpc.pathname}${rpc.search}`,
        },
      },
    },
  }
})
