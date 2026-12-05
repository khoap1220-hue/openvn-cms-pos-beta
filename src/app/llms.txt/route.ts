import { NextRequest, NextResponse } from 'next/server'
import { GET as publicStorefrontGet } from '@/app/api/public/storefront/route'
import { generateLlmsTxt } from '@/lib/storefront-seo.mjs'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sfRes = await publicStorefrontGet(
    new NextRequest(new URL('/api/public/storefront', req.url))
  )
  const snapshot = (await sfRes.json().catch(() => ({}))) as Record<string, unknown>
  const body = generateLlmsTxt(snapshot, false)
  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
    },
  })
}
