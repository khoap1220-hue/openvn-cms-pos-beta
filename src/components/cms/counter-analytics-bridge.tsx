'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

interface CounterAnalyticsBridgeProps {
  counterDevId: string
  utcOffset: number
  backendOrigin?: string
}

declare global {
  interface Window {
    __cdFetchWrapped?: boolean
    __cdTrackDelivered?: boolean
    __cdRelayVisit?: (alsoPageview: boolean) => void
  }
}

const SYNTHETIC_VISITOR_UA_RE =
  /headlesschrome|phantomjs|playwright|puppeteer|selenium|webdriver|cypress|lighthouse/i

function isRealBrowserVisitor(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  try {
    if (navigator.webdriver) return false
    const ua = navigator.userAgent || ''
    if (!ua || SYNTHETIC_VISITOR_UA_RE.test(ua)) return false
    const host = (window.location?.hostname || '').toLowerCase()
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.test')
    ) {
      return false
    }
    if (window.localStorage?.getItem('doNotTrack')) return false
    return true
  } catch {
    return false
  }
}

function resolveAnalyticsRelayUrl(backendOrigin?: string): string {
  const cleanBackend = (backendOrigin || 'https://openvn-cms-pos-backend.onrender.com').replace(
    /\/+$/,
    ''
  )
  if (typeof window === 'undefined') return `${cleanBackend}/api/public/analytics`
  const host = (window.location?.hostname || '').toLowerCase()
  if (host === 'khoaphan.dev' || host === 'www.khoaphan.dev' || host.endsWith('.github.io')) {
    return `${cleanBackend}/api/public/analytics`
  }
  return '/api/public/analytics'
}

function didCounterScriptLoad(): boolean {
  try {
    if (typeof performance === 'undefined' || !performance.getEntriesByName) return false
    const entries = performance.getEntriesByName('https://cdn.counter.dev/script.js')
    return Array.isArray(entries) && entries.length > 0
  } catch {
    return false
  }
}

export function CounterAnalyticsBridge({
  counterDevId,
  utcOffset,
  backendOrigin,
}: CounterAnalyticsBridgeProps) {
  const pathname = usePathname()
  const initialPathHandledRef = useRef(false)
  const mountedAtRef = useRef<number>(0)

  useEffect(() => {
    if (!counterDevId || !isRealBrowserVisitor()) return
    mountedAtRef.current = Date.now()
    const relayUrl = resolveAnalyticsRelayUrl(backendOrigin)

    const buildVisitPayload = (alsoPageview: boolean) => ({
      type: 'visit',
      alsoPageview,
      id: counterDevId,
      utcoffset: utcOffset,
      page: window.location.pathname || '/',
      referrer: document.referrer || '',
      screen:
        window.screen?.width && window.screen?.height
          ? `${window.screen.width}x${window.screen.height}`
          : '',
    })

    const sendRelayPayload = (payload: Record<string, unknown>, preferBeacon = false) => {
      const body = JSON.stringify(payload)
      try {
        if (preferBeacon && typeof navigator.sendBeacon === 'function') {
          const queued = navigator.sendBeacon(relayUrl, body)
          if (queued) return
        }
      } catch {
        // Fallback to fetch keepalive
      }
      fetch(relayUrl, {
        method: 'POST',
        body,
        keepalive: true,
        cache: 'no-store',
      }).catch(() => null)
    }

    window.__cdRelayVisit = (alsoPageview: boolean) => {
      sendRelayPayload(buildVisitPayload(alsoPageview), false)
    }

    if (!window.__cdFetchWrapped && typeof window.fetch === 'function') {
      const origFetch = window.fetch.bind(window)
      window.__cdFetchWrapped = true
      window.fetch = function wrappedCounterFetch(
        input: RequestInfo | URL,
        init?: RequestInit
      ): Promise<Response> {
        const rawUrl =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : typeof input?.url === 'string'
                ? input.url
                : ''
        if (rawUrl.startsWith('https://t.counter.dev/track')) {
          return origFetch(input, init)
            .then((res) => {
              window.__cdTrackDelivered = true
              return res
            })
            .catch((err) => {
              if (!window.__cdTrackDelivered) {
                window.__cdTrackDelivered = true
                window.__cdRelayVisit?.(true)
              }
              throw err
            })
        }
        return origFetch(input, init)
      }
    }

    const fallbackTimer = window.setTimeout(() => {
      try {
        const swaSet = window.sessionStorage?.getItem('_swa')
        if (!window.__cdTrackDelivered && !swaSet) {
          window.sessionStorage?.setItem('_swa', '1')
          window.__cdTrackDelivered = true
          sendRelayPayload(buildVisitPayload(!didCounterScriptLoad()), false)
        }
      } catch {
        // Ignore sessionStorage restrictions in private mode
      }
    }, 5_200)

    const onEarlyLeave = () => {
      try {
        if (Date.now() - mountedAtRef.current < 600) return
        const swaSet = window.sessionStorage?.getItem('_swa')
        if (!window.__cdTrackDelivered && !swaSet) {
          window.sessionStorage?.setItem('_swa', '1')
          window.__cdTrackDelivered = true
          sendRelayPayload(buildVisitPayload(!didCounterScriptLoad()), true)
        }
      } catch {
        // Ignore storage errors
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') onEarlyLeave()
    }

    window.addEventListener('pagehide', onEarlyLeave)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.clearTimeout(fallbackTimer)
      window.removeEventListener('pagehide', onEarlyLeave)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [counterDevId, utcOffset, backendOrigin])

  useEffect(() => {
    if (!counterDevId || !pathname || !isRealBrowserVisitor()) return
    if (!initialPathHandledRef.current) {
      initialPathHandledRef.current = true
      return
    }
    const relayUrl = resolveAnalyticsRelayUrl(backendOrigin)
    if (didCounterScriptLoad() && typeof navigator.sendBeacon === 'function') {
      try {
        const ok = navigator.sendBeacon(
          'https://t.counter.dev/trackpage',
          new URLSearchParams({
            id: counterDevId,
            utcoffset: String(utcOffset),
            page: pathname,
          })
        )
        if (ok) return
      } catch {
        // Fall through to first-party relay
      }
    }
    fetch(relayUrl, {
      method: 'POST',
      body: JSON.stringify({
        type: 'pageview',
        id: counterDevId,
        utcoffset: utcOffset,
        page: pathname,
      }),
      keepalive: true,
      cache: 'no-store',
    }).catch(() => null)
  }, [pathname, counterDevId, utcOffset, backendOrigin])

  return null
}
