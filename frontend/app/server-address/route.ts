/* Tells our own API which address this website calls it from, so that it never slows its own website down. The address is no secret. */
export const dynamic = 'force-dynamic'
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
export async function GET() { try { const r = await fetch(`${API}/v1/my-address`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); return Response.json({ ip: r.ok ? (await r.json()).ip : null }, { headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } }) } catch { return Response.json({ ip: null }, { status: 503 }) } }
