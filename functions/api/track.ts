import { EVENTS, recordEvent, type StatsEnv } from '../stats'

/**
 * POST /api/track {event, wallet?}: counts a click in the Wrapped (see EVENTS in ../stats). Sent with
 * navigator.sendBeacon as text/plain, so the body is read as text. Answers 204 whether or not D1 is bound.
 */
interface Env extends StatsEnv {
  ALLOWED_ORIGINS?: string
}

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const onRequestPost = async ({ request, env, waitUntil }: { request: Request; env: Env; waitUntil: (p: Promise<unknown>) => void }) => {
  const origin = request.headers.get('Origin')
  const allowed = [new URL(request.url).origin, ...(env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim())]
  if (!origin || !allowed.includes(origin)) return new Response(null, { status: 403 })

  let body: { event?: unknown; wallet?: unknown }
  try {
    body = JSON.parse(await request.text())
  } catch {
    return new Response(null, { status: 400 })
  }
  const event = typeof body.event === 'string' ? body.event : ''
  if (!EVENTS.has(event)) return new Response(null, { status: 400 })
  const wallet = typeof body.wallet === 'string' && ADDRESS.test(body.wallet) ? body.wallet : null

  waitUntil(recordEvent(env, event, wallet).catch(() => {}))
  return new Response(null, { status: 204 })
}
