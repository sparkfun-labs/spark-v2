/**
 * Cloudflare Pages Function: GET /api/img?u=<image url>
 * Serves a token or card image from the hosts the Wrapped shows them from, with CORS, so the page can draw a
 * slide with its pictures into a PNG ("Copy image"). Those hosts send no Access-Control-Allow-Origin of their own.
 * Only images, only from these hosts, at most 5 MB.
 */
const HOSTS = [
  'static.datapi.jup.ag',
  'cdn.helius-rpc.com',
  'gateway.irys.xyz',
  'arweave.net',
  'images.ripcars.io',
  'ipfs.io',
  'nftstorage.link',
  'ipfs.w3s.link',
  'cf-ipfs.com',
]
const MAX_BYTES = 5 * 1024 * 1024

const allowed = (host: string) => HOSTS.some((h) => host === h || host.endsWith(`.${h}`))

export async function proxyImage(raw: string | null): Promise<Response> {
  let url: URL
  try {
    url = new URL(raw ?? '')
  } catch {
    return new Response('Bad url', { status: 400 })
  }
  if (url.protocol !== 'https:' || !allowed(url.hostname)) return new Response('Host not allowed', { status: 403 })
  const res = await fetch(url.toString(), { headers: { Accept: 'image/*' } }).catch(() => null)
  const type = res?.headers.get('content-type') ?? ''
  if (!res?.ok || !type.startsWith('image/')) return new Response('Not an image', { status: 502 })
  const body = await res.arrayBuffer()
  if (body.byteLength > MAX_BYTES) return new Response('Too large', { status: 413 })
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}

export const onRequestGet = ({ request }: { request: Request }) => proxyImage(new URL(request.url).searchParams.get('u'))
