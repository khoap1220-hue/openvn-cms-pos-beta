import { NextRequest, NextResponse } from 'next/server'
import { extractClientIp } from '@/lib/auth'
import { normalizeDomainHostname } from '@/lib/domain-routing'
import {
  DEFAULT_COUNTER_DEV_ID,
  DEFAULT_COUNTER_UTC_OFFSET,
  getStorefrontConfigForCurrentCms,
  sanitizeCounterDevId,
} from '@/lib/storefront-config'

export const dynamic = 'force-dynamic'

const STATIC_TRUSTED_HOSTS = new Set([
  'bomocdecor.vn',
  'www.bomocdecor.vn',
  'khoaphan.dev',
  'www.khoaphan.dev',
  'khoap1220-hue.github.io',
  'openvn-cms-pos-backend.onrender.com',
])

const BOT_OR_SYNTHETIC_UA_RE =
  /headlesschrome|phantomjs|playwright|puppeteer|selenium|webdriver|cypress|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|bot\b|crawler|spider|slurp|curl\/|wget\/|python-requests|aiohttp|httpx|powershell|go-http-client|node-fetch|undici|axios/i

const analyticsRateBucket = new Map<string, { count: number; resetAt: number }>()

function checkAnalyticsRateLimit(ip: string): boolean {
  const now = Date.now()
  if (analyticsRateBucket.size > 4_000) {
    for (const [k, v] of analyticsRateBucket.entries()) {
      if (v.resetAt <= now) analyticsRateBucket.delete(k)
    }
  }
  const key = ip || 'unknown'
  const cur = analyticsRateBucket.get(key)
  if (!cur || cur.resetAt <= now) {
    analyticsRateBucket.set(key, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (cur.count >= 30) return false
  cur.count += 1
  return true
}

function buildAnalyticsCorsHeaders(allowedOrigin: string | null): Record<string, string> {
  return {
    ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  }
}

function parseSafeHttpsOrigin(raw: string | null | undefined): {
  origin: string
  canonicalOrigin: string
  hostname: string
} | null {
  if (!raw || typeof raw !== 'string') return null
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    const hostname = normalizeDomainHostname(u.hostname)
    if (!hostname) return null
    const canonicalHost = hostname.startsWith('www.') ? hostname.slice(4) : hostname
    const canonicalOrigin = `${u.protocol}//${canonicalHost}${u.port ? `:${u.port}` : ''}`
    return {
      origin: u.origin,
      canonicalOrigin,
      hostname,
    }
  } catch {
    return null
  }
}

function isLoopbackAnalyticsHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.test')
  )
}

async function resolveAllowedAnalyticsContext(req: NextRequest): Promise<{
  allowed: boolean
  isLoopback: boolean
  clientOrigin: string | null
  canonicalSiteOrigin: string | null
  allowedCounterIds: Set<string>
  defaultUtcOffset: number
}> {
  const allowedHosts = new Set<string>(STATIC_TRUSTED_HOSTS)
  const allowedCounterIds = new Set<string>([DEFAULT_COUNTER_DEV_ID])
  let defaultUtcOffset = DEFAULT_COUNTER_UTC_OFFSET

  const envCounterId = sanitizeCounterDevId(process.env.NEXT_PUBLIC_COUNTER_DEV_ID)
  if (envCounterId) allowedCounterIds.add(envCounterId)

  const configuredBackend =
    process.env.NEXT_PUBLIC_CLOUD_BACKEND_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    ''
  const parsedBackend = parseSafeHttpsOrigin(configuredBackend)
  if (parsedBackend) allowedHosts.add(parsedBackend.hostname)

  try {
    const { config } = await getStorefrontConfigForCurrentCms()
    if (config.customDomain) {
      const cleanCustom = normalizeDomainHostname(config.customDomain)
      if (cleanCustom) {
        allowedHosts.add(cleanCustom)
        allowedHosts.add(`www.${cleanCustom.replace(/^www\./, '')}`)
      }
    }
    if (Array.isArray(config.additionalDomains)) {
      for (const dom of config.additionalDomains) {
        const cleanDom = normalizeDomainHostname(dom)
        if (cleanDom) {
          allowedHosts.add(cleanDom)
          allowedHosts.add(`www.${cleanDom.replace(/^www\./, '')}`)
        }
      }
    }
    const cfgCounter = sanitizeCounterDevId(config.counterDevId)
    if (cfgCounter) allowedCounterIds.add(cfgCounter)
    if (typeof config.counterUtcOffset === 'number' && Number.isFinite(config.counterUtcOffset)) {
      defaultUtcOffset = Math.max(-12, Math.min(14, Math.trunc(config.counterUtcOffset)))
    }
  } catch {
    // Fallback to static trusted hosts if DB is cold-booting
  }

  const rawOrigin = req.headers.get('origin') || req.headers.get('referer')
  const parsed = parseSafeHttpsOrigin(rawOrigin)
  if (!parsed) {
    return {
      allowed: false,
      isLoopback: false,
      clientOrigin: null,
      canonicalSiteOrigin: null,
      allowedCounterIds,
      defaultUtcOffset,
    }
  }

  if (isLoopbackAnalyticsHost(parsed.hostname)) {
    return {
      allowed: true,
      isLoopback: true,
      clientOrigin: parsed.origin,
      canonicalSiteOrigin: parsed.canonicalOrigin,
      allowedCounterIds,
      defaultUtcOffset,
    }
  }

  const isTrusted = parsed.origin.startsWith('https://') && allowedHosts.has(parsed.hostname)
  return {
    allowed: isTrusted,
    isLoopback: false,
    clientOrigin: isTrusted ? parsed.origin : null,
    canonicalSiteOrigin: isTrusted ? parsed.canonicalOrigin : null,
    allowedCounterIds,
    defaultUtcOffset,
  }
}

function sanitizePagePath(raw: unknown): string {
  if (typeof raw !== 'string') return '/'
  const trimmed = raw.trim().slice(0, 240)
  if (!trimmed) return '/'
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const u = new URL(trimmed)
      return (u.pathname || '/').slice(0, 200)
    }
  } catch {
    return '/'
  }
  const clean = trimmed.split(/[?#\r\n\0]/)[0]?.trim() || '/'
  return clean.startsWith('/') ? clean.slice(0, 200) : `/${clean.slice(0, 199)}`
}

function sanitizeScreenDim(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const m = raw.trim().match(/^(\d{2,5})x(\d{2,5})$/)
  if (!m) return ''
  const w = Number(m[1])
  const h = Number(m[2])
  if (w < 100 || w > 16_000 || h < 100 || h > 16_000) return ''
  return `${w}x${h}`
}

function sanitizeExternalReferrer(raw: unknown, canonicalSiteOrigin: string): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().slice(0, 500)
  if (!trimmed) return ''
  try {
    const u = new URL(trimmed)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    const refHost = normalizeDomainHostname(u.hostname).replace(/^www\./, '')
    const siteHost = normalizeDomainHostname(new URL(canonicalSiteOrigin).hostname).replace(
      /^www\./,
      ''
    )
    if (!refHost || refHost === siteHost || isLoopbackAnalyticsHost(refHost)) {
      return ''
    }
    return `${u.origin}${u.pathname}`.slice(0, 300)
  } catch {
    return ''
  }
}

function extractIsoCountryCode(req: NextRequest): string {
  const candidates = [
    req.headers.get('cf-ipcountry'),
    req.headers.get('x-vercel-ip-country'),
    req.headers.get('x-country-code'),
  ]
  for (const c of candidates) {
    const code = (c || '').trim().toUpperCase()
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') {
      return code
    }
  }
  return ''
}

export async function OPTIONS(req: NextRequest) {
  const ctx = await resolveAllowedAnalyticsContext(req)
  if (!ctx.allowed) {
    return new NextResponse(null, { status: 403, headers: { 'Cache-Control': 'no-store' } })
  }
  return new NextResponse(null, {
    status: 204,
    headers: buildAnalyticsCorsHeaders(ctx.clientOrigin),
  })
}

export async function POST(req: NextRequest) {
  const ctx = await resolveAllowedAnalyticsContext(req)
  const corsHeaders = buildAnalyticsCorsHeaders(ctx.clientOrigin)

  if (!ctx.allowed || !ctx.clientOrigin || !ctx.canonicalSiteOrigin) {
    return NextResponse.json(
      { ok: false, error: 'Origin is not authorized for storefront analytics relay.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const clientIp = extractClientIp(req.headers)
  if (!checkAnalyticsRateLimit(clientIp)) {
    return NextResponse.json(
      { ok: false, skipped: 'rate_limited' },
      { status: 429, headers: corsHeaders }
    )
  }

  let body: Record<string, unknown> = {}
  try {
    const rawText = (await req.text()).slice(0, 4_096)
    if (rawText.trim()) {
      const parsed = JSON.parse(rawText)
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>
      }
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid analytics payload.' },
      { status: 400, headers: corsHeaders }
    )
  }

  const requestedId = sanitizeCounterDevId(body.id ?? DEFAULT_COUNTER_DEV_ID)
  if (!requestedId || !ctx.allowedCounterIds.has(requestedId)) {
    return NextResponse.json(
      { ok: false, error: 'Counter ID is not permitted on this CMS instance.' },
      { status: 403, headers: corsHeaders }
    )
  }

  const rawUtc =
    body.utcoffset !== undefined && Number.isFinite(Number(body.utcoffset))
      ? Math.max(-12, Math.min(14, Math.trunc(Number(body.utcoffset))))
      : ctx.defaultUtcOffset

  const userAgent = (req.headers.get('user-agent') || '').trim().slice(0, 512)
  const acceptLanguage = (req.headers.get('accept-language') || '').trim().slice(0, 128)
  const eventType = body.type === 'pageview' ? 'pageview' : 'visit'
  const alsoPageview = Boolean(body.alsoPageview)
  const pagePath = sanitizePagePath(body.page)
  const screen = sanitizeScreenDim(body.screen)
  const externalReferrer = sanitizeExternalReferrer(body.referrer, ctx.canonicalSiteOrigin)
  const country = extractIsoCountryCode(req)
  const isDryRun = body.dryRun === true

  // Tuyệt đối không bắn lượt xem ảo từ môi trường localhost, trình duyệt tự động hoặc bot
  if (ctx.isLoopback || !userAgent || BOT_OR_SYNTHETIC_UA_RE.test(userAgent)) {
    return NextResponse.json(
      { ok: true, relayed: false, skipped: 'bot_or_loopback' },
      { status: 200, headers: corsHeaders }
    )
  }

  const forwardHeaders: Record<string, string> = {
    Origin: ctx.canonicalSiteOrigin,
    Referer: `${ctx.canonicalSiteOrigin}${pagePath}`,
    'User-Agent': userAgent,
    ...(acceptLanguage ? { 'Accept-Language': acceptLanguage } : {}),
  }

  if (isDryRun) {
    return NextResponse.json(
      {
        ok: true,
        relayed: false,
        dryRun: true,
        eventType,
        siteOrigin: ctx.canonicalSiteOrigin,
        pagePath,
        utcoffset: rawUtc,
      },
      { status: 200, headers: corsHeaders }
    )
  }

  try {
    if (eventType === 'visit') {
      const qs = new URLSearchParams({
        id: requestedId,
        utcoffset: String(rawUtc),
        referrer: externalReferrer,
        screen,
      })
      if (country) qs.set('country', country)

      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 5_000)
      let upstreamStatus = 0
      try {
        const trackRes = await fetch(`https://t.counter.dev/track?${qs.toString()}`, {
          method: 'GET',
          headers: forwardHeaders,
          signal: ctrl.signal,
          cache: 'no-store',
        })
        upstreamStatus = trackRes.status
        if (alsoPageview) {
          const pageParams = new URLSearchParams({
            id: requestedId,
            utcoffset: String(rawUtc),
            page: pagePath,
          })
          await fetch('https://t.counter.dev/trackpage', {
            method: 'POST',
            headers: {
              ...forwardHeaders,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: pageParams.toString(),
            signal: ctrl.signal,
            cache: 'no-store',
          }).catch(() => null)
        }
      } finally {
        clearTimeout(timer)
      }

      return NextResponse.json(
        { ok: upstreamStatus >= 200 && upstreamStatus < 300, relayed: true, eventType: 'visit' },
        { status: 200, headers: corsHeaders }
      )
    }

    const pageParams = new URLSearchParams({
      id: requestedId,
      utcoffset: String(rawUtc),
      page: pagePath,
    })
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5_000)
    let upstreamStatus = 0
    try {
      const pageRes = await fetch('https://t.counter.dev/trackpage', {
        method: 'POST',
        headers: {
          ...forwardHeaders,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: pageParams.toString(),
        signal: ctrl.signal,
        cache: 'no-store',
      })
      upstreamStatus = pageRes.status
    } finally {
      clearTimeout(timer)
    }

    return NextResponse.json(
      { ok: upstreamStatus >= 200 && upstreamStatus < 300, relayed: true, eventType: 'pageview' },
      { status: 200, headers: corsHeaders }
    )
  } catch {
    return NextResponse.json(
      { ok: false, relayed: false, skipped: 'upstream_unreachable' },
      { status: 202, headers: corsHeaders }
    )
  }
}
