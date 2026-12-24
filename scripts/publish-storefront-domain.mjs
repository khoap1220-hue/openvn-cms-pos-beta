#!/usr/bin/env node
/**
 * ============================================================================
 * MULTI-CMS INDEPENDENT CUSTOM DOMAIN STOREFRONT PUBLISHER
 * Xuất bản Website Khách hàng (Sản phẩm · Bảng Giá Sỉ · Liên hệ · Đặt hàng · Tra cứu)
 * ra Tên miền Riêng (Custom Domain CDN 24/7 + Live API Sync về đúng CMS độc lập).
 *
 * Cách dùng cho từng CMS độc lập:
 *   node scripts/publish-storefront-domain.mjs
 *   node scripts/publish-storefront-domain.mjs --domain=bomocdecor.vn --repo=khoap1220-hue/bomocdecor-vn --backend=https://openvn-cms-pos-backend.onrender.com
 *   node scripts/publish-storefront-domain.mjs --dry-run --out-dir=/path/to/temp
 * ============================================================================
 */

import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import {
  buildMerchantOfferSubgraph,
  buildProductSeoSlug,
  buildStorefrontFaqEntries,
  generateArticlesIndexPageHtml,
  generateArticleSeoPageHtml,
  generateCollectionSeoPageHtml,
  generateContactSeoPageHtml,
  generateLlmsTxt,
  generateProductSeoPageHtml,
  generateStorefrontRobotsTxt,
  generateStorefrontSitemapXml,
  generateWholesaleSeoPageHtml,
  resolveSeoCategoryHubs,
} from '../src/lib/storefront-seo.mjs'
import {
  generateCustomerShowcasePageHtml,
  generateDiyLotusCandlePageHtml,
  generateIdeaLibraryPageHtml,
  generateLotusShowcasePageHtml,
  generateMaterialsHubPageHtml,
} from '../src/lib/storefront-v7-pages.mjs'

export {
  buildProductSeoSlug,
  generateArticlesIndexPageHtml,
  generateArticleSeoPageHtml,
  generateCollectionSeoPageHtml,
  generateContactSeoPageHtml,
  generateCustomerShowcasePageHtml,
  generateDiyLotusCandlePageHtml,
  generateIdeaLibraryPageHtml,
  generateLlmsTxt,
  generateLotusShowcasePageHtml,
  generateMaterialsHubPageHtml,
  generateProductSeoPageHtml,
  generateStorefrontRobotsTxt,
  generateStorefrontSitemapXml,
  generateWholesaleSeoPageHtml,
  resolveSeoCategoryHubs,
}

let _prisma = null
function getPrisma() {
  if (!_prisma) _prisma = new PrismaClient()
  return _prisma
}

function parseArg(flag) {
  const pref = `--${flag}=`
  const hit = process.argv.find((a) => a.startsWith(pref))
  return hit ? hit.slice(pref.length).trim() : ''
}

const isDryRun = process.argv.includes('--dry-run')

function computeWholesaleUnitPrice(retailPrice, discountPercent) {
  const cleanRetail = Math.max(0, Math.round(Number(retailPrice) || 0))
  const clampedPct = Math.min(90, Math.max(0, Number(discountPercent) || 0))
  const keepBps = 10_000 - Math.round(clampedPct * 100)
  return Math.floor((cleanRetail * keepBps + 5_000) / 10_000)
}

function splitTitle(fullName) {
  const marker = '— Phân loại:'
  const idx = String(fullName || '').indexOf(marker)
  if (idx > 0) {
    return {
      cleanTitle: fullName.slice(0, idx).trim(),
      variantLabel: fullName.slice(idx + marker.length).trim() || null,
    }
  }
  return { cleanTitle: String(fullName || '').trim(), variantLabel: null }
}

const PLACEHOLDER_PHONE_SET = new Set(['0909686868', '84909686868'])
const PLACEHOLDER_EMAIL_SET = new Set(['lienhe@bomocdecor.vn'])

function isPlaceholderPhoneMjs(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  return Boolean(digits && PLACEHOLDER_PHONE_SET.has(digits))
}

function isPlaceholderEmailMjs(raw) {
  const lower = String(raw || '').trim().toLowerCase()
  return Boolean(lower && PLACEHOLDER_EMAIL_SET.has(lower))
}

export function formatCustomerBrandNameMjs(rawBrandName, customDomain) {
  const dom = String(customDomain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
  let raw = String(rawBrandName || '').trim()
  if (!raw || raw.toUpperCase() === 'OPENVN') {
    return dom.startsWith('bomoc') ? 'Bơ Mộc Decor' : 'Cửa Hàng Trực Tuyến'
  }
  if (/^OPENVN\s*[·•|-]\s*/i.test(raw)) {
    if (dom.startsWith('bomoc')) return 'Bơ Mộc Decor'
    raw = raw.replace(/^OPENVN\s*[·•|-]\s*/i, '').trim()
  }
  const stripped = raw
    .replace(/\s*[·•|-]\s*(Showroom|POS|CMS|Admin|Quản\s*trị|Hệ\s*thống)\s*$/i, '')
    .trim()
  const cleaned = stripped || raw
  if (cleaned.toLowerCase() === 'bơ mộc' && dom.includes('bomocdecor')) {
    return 'Bơ Mộc Decor'
  }
  return cleaned
}

export function resolveHeaderSubtitleMjs(opts) {
  const sub = String(opts?.brandSubtitle || '').trim()
  const badge = String(opts?.heroBadge || '').trim()
  const workshop = String(opts?.workshopName || '').trim()
  const brand = String(opts?.brandName || '').trim()
  const isInternal = !sub || /quản lý bán hàng|agent autopilot|offline-first|pos/i.test(sub)
  if (!isInternal && sub.toLowerCase() !== badge.toLowerCase()) {
    return sub
  }
  if (
    workshop &&
    !/quản lý bán hàng/i.test(workshop) &&
    workshop.toLowerCase() !== badge.toLowerCase() &&
    workshop.toLowerCase() !== brand.toLowerCase()
  ) {
    return workshop
  }
  return 'Cửa hàng trực tuyến chính thức'
}

const COLOR_PHRASE_MJS =
  '(?:Trắng(?:\\s+Mộc)?|Kem(?:\\s+Bơ)?|Vàng(?:\\s+Bơ)?|Cam(?:\\s+Đất)?|Xanh(?:\\s+Sage|\\s+Rêu|\\s+Ngọc)?|Đen|Be|Nâu(?:\\s+Đất)?|Xám|Hồng(?:\\s+Phấn)?)'
const MULTI_COLOR_RE_MJS = new RegExp(
  `\\s+${COLOR_PHRASE_MJS}(?:\\s*[,/]\\s*${COLOR_PHRASE_MJS})+`,
  'gi'
)

export function formatDisplayTitleMjs(rawNameOrCleanTitle, variantLabel) {
  let base = String(rawNameOrCleanTitle || '')
    .split('— Phân loại:')[0]
    .trim()
  if (!base) return ''
  const vLabel = String(variantLabel || '').trim()
  const hasVariant = vLabel.length > 0

  if (hasVariant) {
    base = base.replace(/\s*\((?:Hộp|Set|Bộ|Combo)\s+\d+\s*[-–/]\s*\d+[^)]*\)\s*$/i, '').trim()
  }
  base = base.replace(/\s*\(Tặng\s+Kèm[^)]*\)/gi, '').trim()

  const dashParts = base.split(/\s+[-–|]\s+/)
  if (dashParts[0] && dashParts[0].trim().length >= 8) {
    base = dashParts[0].trim()
  }

  if (hasVariant) {
    const colonIdx = base.indexOf(':')
    if (colonIdx >= 10) {
      base = base.slice(0, colonIdx).trim()
    }
    base = base.replace(MULTI_COLOR_RE_MJS, '').replace(/\s{2,}/g, ' ').trim()
    const isShapeOnly = /hoa\s*sen|chum|trái\s*tim|\bcm\b/i.test(vLabel)
    if (!isShapeOnly) {
      base = base.replace(/\s+\bTrắng\s+Mộc\b/gi, '').replace(/\s{2,}/g, ' ').trim()
    }
  }

  if (base.length > 34) {
    const trimmedSeo = base
      .replace(
        /\s*(?:,\s*)?(?:Chịu\s+Nhiệt|Kháng\s+Dầu|Đế\s+Lót|Đựng\s+(?:Nến|Đồ|Trang\s+Sức|Phụ\s+Kiện|Nụ)|Đổ\s+Nến(?:\s+Thơm|\s+Bơ)?|Lót\s+Nến|Cắm\s+Bút|Cúng\s+Phật)(?:\s|$|[,.-]).*$/i,
        ''
      )
      .trim()
    if (trimmedSeo.length >= 14) {
      base = trimmedSeo
    }
  }

  return base.replace(/[,.;:]+$/, '').trim()
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function sanitizeBannerUrlMjs(raw) {
  if (typeof raw !== 'string') return ''
  const t = raw.trim().slice(0, 400)
  if (!t || /[\s<>"'`\u0000-\u001f]/.test(t)) return ''
  if (/^[a-z]{2}-\d{5,12}-[a-z0-9]{3,16}-[a-z0-9_-]{6,80}$/i.test(t)) {
    return `https://down-vn.img.susercontent.com/file/${t}`
  }
  if (t.startsWith('/') && !t.startsWith('//')) return t
  if (t.toLowerCase().startsWith('https://')) {
    try {
      const u = new URL(t)
      if (u.protocol === 'https:') return u.toString()
    } catch {
      return ''
    }
  }
  return ''
}

export function clampSafeAspectRatioMjs(raw, fallback) {
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0.5 && n <= 5 ? Math.round(n * 1000) / 1000 : fallback
}

export function normalizeSnapshotBanners(rawBanners, isEnabled) {
  const b = rawBanners && typeof rawBanners === 'object' ? rawBanners : {}
  const shopLogoUrl = sanitizeBannerUrlMjs(b.shopLogoUrl)
  if (!isEnabled) {
    return {
      enabled: false,
      shopLogoUrl,
      coverBannerUrl: '',
      mobileCoverBannerUrl: '',
      carouselBanners: [],
      spotlightBanners: [],
      collectionBanners: [],
      sourceShopId: '',
      sourceShopUsername: '',
      sourceDraftId: '',
      syncedAt: null,
    }
  }
  const coverBannerUrl = sanitizeBannerUrlMjs(b.coverBannerUrl)
  const mobileCoverBannerUrl = sanitizeBannerUrlMjs(b.mobileCoverBannerUrl) || coverBannerUrl
  const carouselBanners = Array.isArray(b.carouselBanners)
    ? b.carouselBanners
        .slice(0, 10)
        .map((c, idx) => {
          const imageUrl = sanitizeBannerUrlMjs(c?.imageUrl)
          if (!imageUrl) return null
          return {
            id: String(c?.id || `carousel_${idx + 1}`).slice(0, 48),
            imageUrl,
            mobileImageUrl: sanitizeBannerUrlMjs(c?.mobileImageUrl) || imageUrl,
            title: String(c?.title || '').trim().slice(0, 120),
            subtitle: String(c?.subtitle || '').trim().slice(0, 160),
            aspectRatio: clampSafeAspectRatioMjs(c?.aspectRatio, 2),
            shopeeProductId: String(c?.shopeeProductId || '').replace(/[^\d]/g, ''),
            targetSku: String(c?.targetSku || '').trim().slice(0, 64),
            filterKeyword: String(c?.filterKeyword || '').trim().slice(0, 80),
            linkUrl: sanitizeBannerUrlMjs(c?.linkUrl),
          }
        })
        .filter(Boolean)
    : []
  const spotlightBanners = Array.isArray(b.spotlightBanners)
    ? b.spotlightBanners
        .slice(0, 6)
        .map((s, idx) => {
          const imageUrl = sanitizeBannerUrlMjs(s?.imageUrl)
          if (!imageUrl) return null
          const hotspots = Array.isArray(s?.hotspots)
            ? s.hotspots
                .slice(0, 12)
                .map((hs, hIdx) => {
                  const rawX = Number(hs?.x)
                  const rawY = Number(hs?.y)
                  const rawW = Number(hs?.w)
                  const rawH = Number(hs?.h)
                  if (!Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW <= 0 || rawH <= 0) {
                    return null
                  }
                  const x = Math.min(99, Math.max(0, Number.isFinite(rawX) ? rawX : 0))
                  const y = Math.min(99, Math.max(0, Number.isFinite(rawY) ? rawY : 0))
                  const w = Math.min(100 - x, Math.max(1, rawW))
                  const h = Math.min(100 - y, Math.max(1, rawH))
                  return {
                    id: String(hs?.id || `hs_${hIdx + 1}`).slice(0, 48),
                    x: Math.round(x * 100) / 100,
                    y: Math.round(y * 100) / 100,
                    w: Math.round(w * 100) / 100,
                    h: Math.round(h * 100) / 100,
                    shopeeProductId: String(hs?.shopeeProductId || '').replace(/[^\d]/g, ''),
                    targetSku: String(hs?.targetSku || '').trim().slice(0, 64),
                    label: String(hs?.label || '').trim().slice(0, 140),
                    linkUrl: sanitizeBannerUrlMjs(hs?.linkUrl),
                  }
                })
                .filter(Boolean)
            : []
          return {
            id: String(s?.id || `spotlight_${idx + 1}`).slice(0, 48),
            imageUrl,
            mobileImageUrl: sanitizeBannerUrlMjs(s?.mobileImageUrl) || imageUrl,
            title: String(s?.title || '').trim().slice(0, 120),
            aspectRatio: clampSafeAspectRatioMjs(s?.aspectRatio, 1.796),
            hotspots,
          }
        })
        .filter(Boolean)
    : []
  const collectionBanners = Array.isArray(b.collectionBanners)
    ? b.collectionBanners
        .map((col, idx) => {
          const imageUrl = sanitizeBannerUrlMjs(col?.imageUrl)
          const name = String(col?.name || '').trim().slice(0, 80)
          if (!imageUrl || !name) return null
          return {
            id: String(col?.id || `col_${idx + 1}`).slice(0, 48),
            collectionId: String(col?.collectionId || idx + 1).slice(0, 40),
            name,
            imageUrl,
            productCount: Math.max(0, Math.floor(Number(col?.productCount) || 0)),
            filterKeyword: String(col?.filterKeyword || '').trim().slice(0, 100),
            shopeeUrl: sanitizeBannerUrlMjs(col?.shopeeUrl),
          }
        })
        .filter(Boolean)
    : []

  return {
    enabled: b.enabled !== false,
    shopLogoUrl,
    coverBannerUrl,
    mobileCoverBannerUrl,
    carouselBanners,
    spotlightBanners,
    collectionBanners,
    sourceShopId: String(b.sourceShopId || '').replace(/[^\d]/g, ''),
    sourceShopUsername: String(b.sourceShopUsername || '').trim().slice(0, 64),
    sourceDraftId: String(b.sourceDraftId || '').trim().slice(0, 64),
    syncedAt: typeof b.syncedAt === 'string' ? b.syncedAt : null,
  }
}

async function buildCmsStorefrontSnapshot() {
  const prisma = getPrisma()
  const [webCred, shopeeCred, settingsRows, categories, webChannel, rawProducts, publishedPosts] =
    await Promise.all([
      prisma.integrationCredential.findUnique({ where: { provider: 'WEBSITE' } }),
      prisma.integrationCredential.findUnique({ where: { provider: 'SHOPEE' } }),
      prisma.appSetting.findMany({
        where: {
          key: {
            in: [
              'brand_name',
              'brand_short_name',
              'brand_badge',
              'brand_subtitle',
              'brand_footer_tagline',
              'shop_default_workshop',
              'shop_storefront_url',
              'company_name',
              'company_phone',
              'company_address',
              'invoice_bank_code',
              'invoice_bank_name',
              'invoice_bank_account',
              'invoice_bank_holder',
            ],
          },
        },
      }),
      prisma.category.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
      }),
      prisma.channel.findUnique({ where: { key: 'WEBSITE' }, select: { id: true } }),
      prisma.product.findMany({
        where: { status: 'ACTIVE' },
        orderBy: [{ sellPrice: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          sku: true,
          name: true,
          description: true,
          categoryId: true,
          sellPrice: true,
          stock: true,
          unit: true,
          type: true,
          fragile: true,
          image: true,
          attributes: true,
          category: { select: { id: true, name: true, slug: true } },
          listings: {
            select: { channelId: true, price: true, status: true, description: true },
          },
        },
      }),
      prisma.socialPost
        .findMany({
          where: { channel: 'WEBSITE', status: 'PUBLISHED' },
          orderBy: { publishedAt: 'desc' },
          take: 30,
          select: {
            id: true,
            title: true,
            slug: true,
            excerpt: true,
            content: true,
            mediaUrls: true,
            publishedAt: true,
            updatedAt: true,
          },
        })
        .catch(() => []),
    ])

  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]))
  let webCfgObj = {}
  try {
    webCfgObj = JSON.parse(webCred?.config || '{}')
  } catch {
    webCfgObj = {}
  }

  let shopeeShopId = ''
  let shopeeUsername = ''
  try {
    const sObj = JSON.parse(shopeeCred?.config || '{}')
    const rawSid = sObj?.__vault_v1?.shopId ?? sObj?.shopId ?? ''
    if (rawSid && /^\d+$/.test(String(rawSid).trim())) {
      shopeeShopId = String(rawSid).trim()
    }
    if (sObj?.__vault_v1?.username) shopeeUsername = String(sObj.__vault_v1.username).trim()
    else if (sObj?.username && sObj.username !== 'thaimy1605') {
      shopeeUsername = String(sObj.username).trim()
    } else if (shopeeShopId === '197195817') {
      shopeeUsername = 'bomocdecor'
    }
  } catch {
    // ignore
  }

  const savedSf = webCfgObj.__storefront_v1 || webCfgObj.storefrontConfigV1 || {}
  const customDomain = (
    parseArg('domain') ||
    savedSf.customDomain ||
    'bomocdecor.vn'
  )
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase()

  const cmsBackendOrigin = (
    parseArg('backend') ||
    savedSf.cmsBackendOrigin ||
    process.env.NEXT_PUBLIC_CLOUD_BACKEND_URL ||
    'https://openvn-cms-pos-backend.onrender.com'
  ).replace(/\/+$/, '')

  const wholesaleTiers =
    Array.isArray(savedSf.wholesaleTiers) && savedSf.wholesaleTiers.length > 0
      ? savedSf.wholesaleTiers
      : [
          {
            id: 'tier_10',
            minQty: 10,
            discountPercent: 15,
            label: 'Sỉ Khởi Nghiệp (Từ 10 SP)',
            badge: '-15%',
            description: 'Áp dụng đơn gộp từ 10 sản phẩm bất kỳ · Hỗ trợ Shop Decor, Phòng trà, Homestay.',
          },
          {
            id: 'tier_30',
            minQty: 30,
            discountPercent: 25,
            label: 'Sỉ Đại Lý / Spa (Từ 30 SP)',
            badge: '-25%',
            description: 'Chiết khấu sâu 25% tại xưởng · Hỗ trợ hình ảnh/video gốc & ưu tiên xuất kho.',
          },
          {
            id: 'tier_100',
            minQty: 100,
            discountPercent: 35,
            label: 'Nhà Phân Phối / Quà Tặng DN (100+ SP)',
            badge: '-35%',
            description: 'Giá xuất xưởng tốt nhất · Hỗ trợ phối màu riêng & in/khắc logo hộp quà doanh nghiệp (OEM).',
          },
        ]

  const rawCompanyPhone = String(settings.company_phone || '').trim()
  const companyHasSamplePhone = isPlaceholderPhoneMjs(rawCompanyPhone)
  const effectiveCompanyPhone = rawCompanyPhone && !companyHasSamplePhone ? rawCompanyPhone : ''
  const effectiveCompanyDigits = effectiveCompanyPhone.replace(/\D/g, '')

  const rawSavedHotline = String(savedSf.contact?.hotline || '').trim()
  const rawSavedZaloPhone = String(savedSf.contact?.zaloPhone || '').trim()
  const rawSavedZaloUrl = String(savedSf.contact?.zaloUrl || '').trim()
  const rawSavedEmail = String(savedSf.contact?.email || '').trim()

  const resolvedHotline =
    !companyHasSamplePhone && isPlaceholderPhoneMjs(rawSavedHotline)
      ? effectiveCompanyPhone
      : rawSavedHotline || effectiveCompanyPhone
  const resolvedZaloPhone =
    !companyHasSamplePhone && isPlaceholderPhoneMjs(rawSavedZaloPhone)
      ? effectiveCompanyDigits
      : rawSavedZaloPhone || resolvedHotline.replace(/\D/g, '')
  const resolvedZaloUrl =
    !companyHasSamplePhone && isPlaceholderPhoneMjs(rawSavedZaloUrl)
      ? effectiveCompanyDigits
        ? `https://zalo.me/${effectiveCompanyDigits}`
        : ''
      : rawSavedZaloUrl || (resolvedZaloPhone ? `https://zalo.me/${resolvedZaloPhone}` : '')
  const resolvedEmail =
    !companyHasSamplePhone && isPlaceholderEmailMjs(rawSavedEmail) ? '' : rawSavedEmail

  const contact = {
    hotline: resolvedHotline,
    zaloPhone: resolvedZaloPhone,
    zaloUrl: resolvedZaloUrl,
    email: resolvedEmail,
    address:
      savedSf.contact?.address ||
      settings.company_address ||
      'Xưởng Đúc Thủ Công & Showroom Chính Hãng — TP. Hồ Chí Minh',
    workingHours: savedSf.contact?.workingHours || '08:30 – 21:00 (Thứ 2 – Chủ Nhật)',
    shopeeUrl: savedSf.contact?.shopeeUrl || (shopeeUsername ? `https://shopee.vn/${shopeeUsername}` : ''),
    facebookUrl: savedSf.contact?.facebookUrl || '',
    tiktokUrl: savedSf.contact?.tiktokUrl || '',
  }

  const rawBrandName = settings.brand_name?.trim() || 'Bơ Mộc Decor'
  const brandName = formatCustomerBrandNameMjs(rawBrandName, customDomain)
  const brandShortName = settings.brand_short_name?.trim() || 'BƠ MỘC'

  // Đồng bộ công thức cmsInstanceId với getStorefrontConfigForCurrentCms() để dùng chung bộ nhớ giỏ hàng
  const cmsInstanceId = `cms_${crypto
    .createHash('sha256')
    .update(`${webCred?.id || 'local-cms'}:${brandShortName}`)
    .digest('hex')
    .slice(0, 12)}`

  const allowPreorder = savedSf.allowPreorderWhenOutOfStock !== false
  const isEnabled = savedSf.enabled !== false
  const wholesaleEnabled = savedSf.wholesaleEnabled !== false

  const webChannelId = webChannel?.id || ''
  const products = !isEnabled
    ? []
    : rawProducts
        .filter((prod) => {
          if (!webChannelId) return true
          const wl = prod.listings.find((l) => l.channelId === webChannelId)
          return !wl || wl.status !== 'INACTIVE'
        })
        .map((prod) => {
          const wl = webChannelId
            ? prod.listings.find((l) => l.channelId === webChannelId)
            : null
          const retailPrice = wl?.price && wl.price > 0 ? wl.price : prod.sellPrice
          let shopeeItemId = null
          let parentSku = null
          let tierVariationName = null
          let weightGram = null
          let dimensionsLabel = null
          let daysToShip = null
          const rawImgCandidates = [prod.image]
          if (prod.attributes) {
            try {
              const attr = JSON.parse(prod.attributes)
              if (attr.shopeeItemId) shopeeItemId = String(attr.shopeeItemId).trim() || null
              if (attr.parentSku) parentSku = String(attr.parentSku).trim() || null
              if (attr.tierVariationName) {
                tierVariationName = String(attr.tierVariationName).trim() || null
              }
              const wNum = Number(attr.weightGram)
              if (Number.isFinite(wNum) && wNum > 0) weightGram = Math.round(wNum)
              if (attr.dimensionCm && typeof attr.dimensionCm === 'object') {
                const l = Number(attr.dimensionCm.length)
                const w = Number(attr.dimensionCm.width)
                const h = Number(attr.dimensionCm.height)
                if (l > 0 && w > 0 && h > 0) dimensionsLabel = `${l} × ${w} × ${h} cm`
              }
              if (attr.preOrderInfo && typeof attr.preOrderInfo === 'object') {
                const d = Number(attr.preOrderInfo.days_to_ship)
                if (Number.isFinite(d) && d > 0 && d <= 30) daysToShip = Math.round(d)
              }
              rawImgCandidates.push(attr.variantImage)
              if (Array.isArray(attr.gallery)) rawImgCandidates.push(...attr.gallery)
              if (Array.isArray(attr.images)) rawImgCandidates.push(...attr.images)
              rawImgCandidates.push(attr.coverImage)
              rawImgCandidates.push(attr.lastSyncedShopeeImage)
            } catch {
              // ignore
            }
          }
          const seenImgs = new Set()
          const images = []
          for (const u of rawImgCandidates) {
            if (typeof u !== 'string') continue
            const cleanU = u.trim()
            if (!cleanU || (!cleanU.startsWith('http://') && !cleanU.startsWith('https://') && !cleanU.startsWith('/'))) continue
            if (seenImgs.has(cleanU)) continue
            seenImgs.add(cleanU)
            images.push(cleanU)
            if (images.length >= 8) break
          }
          const { cleanTitle: rawClean, variantLabel } = splitTitle(prod.name)
          const cleanTitle = formatDisplayTitleMjs(rawClean, variantLabel) || rawClean
          const wholesalePrices = wholesaleEnabled
            ? wholesaleTiers.map((t) => ({
                tierId: t.id,
                minQty: t.minQty,
                label: t.label,
                badge: t.badge,
                discountPercent: t.discountPercent,
                unitPrice: computeWholesaleUnitPrice(retailPrice, t.discountPercent),
              }))
            : []
          const unitVal = prod.unit || 'sp'

          return {
            id: prod.id,
            sku: prod.sku,
            parentSku,
            tierVariationName,
            name: prod.name,
            cleanTitle,
            variantLabel,
            description: wl?.description || prod.description || '',
            categoryId: prod.categoryId,
            categoryName: prod.category?.name || 'Bộ sưu tập Thủ công',
            retailPrice,
            wholesalePrices,
            unit: unitVal,
            type: prod.type || 'SIMPLE',
            fragile: Boolean(prod.fragile),
            weightGram,
            dimensionsLabel,
            daysToShip,
            image: prod.image || images[0] || null,
            images,
            inStock: prod.stock > 0,
            availableToOrder: prod.stock > 0 || allowPreorder,
            stockLabel:
              prod.stock > 0
                ? `Sẵn hàng (${prod.stock} ${unitVal})`
                : allowPreorder
                  ? `Đặt chế tác tại xưởng (Giao ${daysToShip || 2} ngày)`
                  : 'Tạm hết hàng',
            shopeeUrl:
              shopeeItemId && shopeeShopId
                ? `https://shopee.vn/product/${shopeeShopId}/${shopeeItemId}`
                : contact.shopeeUrl,
          }
        })

  const savedBank =
    savedSf.bankTransfer &&
    typeof savedSf.bankTransfer === 'object' &&
    savedSf.bankTransfer.bankCode &&
    savedSf.bankTransfer.bankAccount
      ? {
          bankCode: String(savedSf.bankTransfer.bankCode).trim(),
          bankName:
            String(savedSf.bankTransfer.bankName || '').trim() ||
            String(savedSf.bankTransfer.bankCode).trim(),
          bankAccount: String(savedSf.bankTransfer.bankAccount).trim(),
          bankHolder: String(savedSf.bankTransfer.bankHolder || '').trim(),
        }
      : null

  const resolvedBankTransfer =
    savedBank ||
    (settings.invoice_bank_code && settings.invoice_bank_account
      ? {
          bankCode: settings.invoice_bank_code,
          bankName: settings.invoice_bank_name || settings.invoice_bank_code,
          bankAccount: settings.invoice_bank_account,
          bankHolder: settings.invoice_bank_holder || '',
        }
      : null)

  const heroBadgeText =
    savedSf.heroBadge || 'Xưởng Thủ Công Chính Hãng · Sỉ & Lẻ Toàn Quốc'
  const workshopName = settings.shop_default_workshop || 'Xưởng Đúc Thủ Công Bơ Mộc'
  const customerBrandSubtitle = resolveHeaderSubtitleMjs({
    brandSubtitle: settings.brand_subtitle,
    workshopName,
    heroBadge: heroBadgeText,
    brandName,
  })

  return {
    ok: true,
    storefrontClosed: !isEnabled,
    cmsInstanceId,
    generatedAt: new Date().toISOString(),
    brand: {
      brandName,
      brandShortName,
      brandBadge: settings.brand_badge || 'CRAFT',
      brandSubtitle: customerBrandSubtitle,
      footerTagline:
        settings.brand_footer_tagline ||
        'Xưởng Đúc Thạch Cao Thủ Công & Nến Bơ Thực Vật Thuần Chay · Sỉ & Lẻ Toàn Quốc',
      workshopName,
      companyName: formatCustomerBrandNameMjs(settings.company_name || brandName, customDomain),
    },
    config: {
      enabled: isEnabled,
      customDomain,
      additionalDomains: customDomain ? [`www.${customDomain}`] : [],
      cmsBackendOrigin,
      heroBadge: heroBadgeText,
      heroTitle:
        savedSf.heroTitle ||
        'Nến Bơ Tự Nhiên & Thạch Cao Decor Thủ Công Tinh Tế',
      heroSubtitle:
        savedSf.heroSubtitle ||
        'Chế tác tỉ mỉ từng khay, hũ nến thạch cao kháng dầu chịu nhiệt và nến bơ thực vật thuần chay không khói cho góc thiền, bàn trà, spa & quà tặng doanh nghiệp.',
      announcementBar:
        savedSf.announcementBar ||
        'Miễn phí vận chuyển toàn quốc đơn lẻ từ 500.000 ₫ · Chiết khấu Giá Sỉ tận xưởng từ 10 sản phẩm (-15% đến -35%)',
      wholesaleEnabled,
      wholesaleTiers,
      wholesalePolicyNote:
        savedSf.wholesalePolicyNote ||
        'Được gộp tự do nhiều mẫu/phân loại trong cùng đơn sỉ để đạt mốc số lượng 10 · 30 · 100 sản phẩm. Đóng gói chống sốc chuyên dụng bảo hành bể vỡ 1 đổi 1 toàn quốc.',
      oemCustomNote:
        savedSf.oemCustomNote ||
        'Nhận gia công OEM theo màu sắc riêng, đổ nến bơ/sáp thực vật theo mùi hương yêu cầu & thiết kế hộp quà tặng sự kiện, lễ Tết cho doanh nghiệp, spa, thiền viện.',
      freeShipThreshold:
        savedSf.freeShipThreshold !== undefined &&
        savedSf.freeShipThreshold !== null &&
        savedSf.freeShipThreshold !== '' &&
        Number.isFinite(Number(savedSf.freeShipThreshold)) &&
        Number(savedSf.freeShipThreshold) > 0
          ? Number(savedSf.freeShipThreshold)
          : 500_000,
      baseShippingFee:
        savedSf.baseShippingFee !== undefined &&
        savedSf.baseShippingFee !== null &&
        savedSf.baseShippingFee !== '' &&
        Number.isFinite(Number(savedSf.baseShippingFee)) &&
        Number(savedSf.baseShippingFee) >= 0
          ? Number(savedSf.baseShippingFee)
          : 30_000,
      returnDays:
        savedSf.returnDays !== undefined &&
        savedSf.returnDays !== null &&
        savedSf.returnDays !== '' &&
        Number.isFinite(Number(savedSf.returnDays)) &&
        Number(savedSf.returnDays) > 0
          ? Number(savedSf.returnDays)
          : 7,
      allowPreorderWhenOutOfStock: allowPreorder,
      contact,
      bankTransfer: savedBank,
      banners: normalizeSnapshotBanners(savedSf.banners, isEnabled),
      counterDevId:
        savedSf.counterDevId === ''
          ? ''
          : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                String(savedSf.counterDevId || process.env.NEXT_PUBLIC_COUNTER_DEV_ID || '').trim()
              )
            ? String(savedSf.counterDevId || process.env.NEXT_PUBLIC_COUNTER_DEV_ID)
                .trim()
                .toLowerCase()
            : customDomain === 'bomocdecor.vn' || customDomain.endsWith('.bomocdecor.vn')
              ? '3b1708c7-4d79-4e25-ae15-eb63a3c45224'
              : '',
      counterUtcOffset:
        savedSf.counterUtcOffset !== undefined && Number.isFinite(Number(savedSf.counterUtcOffset))
          ? Math.max(-12, Math.min(14, Math.trunc(Number(savedSf.counterUtcOffset))))
          : 7,
    },
    bankTransfer: resolvedBankTransfer,
    categories,
    products,
    articles: (publishedPosts || [])
      .filter((post) => {
        const t = String(post.title || '').trim()
        const s = String(post.slug || '').trim()
        return Boolean(t) && !/^(__|smoke|test\b)/i.test(t) && !/^(__|smoke|test-)/i.test(s)
      })
      .map((post) => {
        let coverImage = ''
        try {
          const parsedUrls = post.mediaUrls ? JSON.parse(post.mediaUrls) : []
          const first = Array.isArray(parsedUrls) ? String(parsedUrls[0] || '').trim() : ''
          if (/^https:\/\//i.test(first)) coverImage = first
        } catch {
          coverImage = ''
        }
        return {
          id: post.id,
          title: String(post.title || '').trim(),
          slug: String(post.slug || '').trim(),
          excerpt: String(post.excerpt || '').trim(),
          content: String(post.content || '').trim(),
          coverImage,
          publishedAt: (post.publishedAt || post.updatedAt || new Date()).toISOString(),
        }
      }),
  }
}

const SVG_ICON_FLAME =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>'
const SVG_ICON_SPARKLES =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/></svg>'
const SVG_ICON_BADGE_PCT =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/></svg>'
const SVG_ICON_TRUCK =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>'
const SVG_ICON_EYE_SM =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>'
const SVG_ICON_TRASH_SM =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>'

function formatHeroShortLabelMjs(cleanTitleOrName, maxChars = 26) {
  const limit = Math.max(12, Math.min(48, Math.floor(Number(maxChars) || 26)))
  const raw = String(cleanTitleOrName || '')
    .split('— Phân loại:')[0]
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim()
  if (!raw) return 'Sản phẩm tiêu biểu'
  const firstPart = raw.split(/\s+[-–—|/]\s+|:\s+/)[0]?.trim() || raw
  const base = firstPart.length >= 6 ? firstPart : raw
  if (base.length <= limit) return base
  const stopRx = /^(có|không|trắng|kem|xanh|đen|vàng|cam|be|đựng|cúng|lót|cắm|đặt|xi|dùng|phối)$/i
  const danglingRx = /^(nắp|thạch|xi|màu|size|cỡ|dùng|đựng|cho|kèm|và|với|tặng|loại|mẫu|bộ|set)$/i
  const kept = []
  for (const w of base.split(/\s+/).filter(Boolean)) {
    const cw = w.replace(/[,.;:!?]+$/g, '')
    if (!cw) continue
    const curLen = kept.join(' ').length
    if (curLen >= 14 && stopRx.test(cw)) break
    const nextLen = curLen === 0 ? cw.length : curLen + 1 + cw.length
    if (kept.length >= 2 && nextLen > limit) break
    kept.push(cw)
    if (nextLen >= limit) break
  }
  while (kept.length > 2 && danglingRx.test(kept[kept.length - 1])) {
    kept.pop()
  }
  return kept.length >= 2 ? kept.join(' ') : base.slice(0, limit).trim()
}

function formatWholesaleSummaryMjs(tiers, oemCustomNote) {
  const oemText = typeof oemCustomNote === 'string' ? oemCustomNote.trim() : ''
  const hasOem = typeof oemCustomNote === 'boolean' ? oemCustomNote : oemText.length > 0
  const mentionsGiftBox =
    typeof oemCustomNote === 'boolean'
      ? oemCustomNote
      : /hộp quà|khắc|in logo|oem/i.test(oemText)
  const oemSuffix = !hasOem
    ? '.'
    : mentionsGiftBox
      ? ' + Khắc/in hộp quà OEM.'
      : ' + Hỗ trợ gia công theo yêu cầu.'
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return hasOem
      ? `Chiết khấu trực tiếp theo mốc số lượng sỉ${oemSuffix}`
      : 'Chiết khấu trực tiếp theo mốc số lượng đặt sỉ.'
  }
  const sorted = [...tiers]
    .filter((t) => Number(t?.minQty) > 0 && Number(t?.discountPercent) > 0)
    .sort((a, b) => a.minQty - b.minQty)
    .slice(0, 4)
  if (!sorted.length) return 'Chiết khấu trực tiếp theo mốc số lượng đặt sỉ.'
  const parts = sorted.map(
    (t) => `Từ ${Math.floor(t.minQty)} SP giảm ${Math.round(t.discountPercent * 10) / 10}%`
  )
  return `${parts.join(' · ')}${oemSuffix}`
}

function resolveHeroCopyMjs(ctx) {
  const dom = String(ctx.customDomain || '').trim().toLowerCase()
  const corpus = [
    ctx.brandName || '',
    ctx.heroBadge || '',
    ctx.heroTitle || '',
    ctx.heroSubtitle || '',
    ...(ctx.sampleTexts || []).slice(0, 6),
  ]
    .join(' ')
    .toLowerCase()
  const isCandleAtelier =
    dom.startsWith('bomoc') || /nến\s*bơ|sáp\s*bơ|thạch\s*cao|bơ\s*mộc|tealight/i.test(corpus)
  const returnDays =
    typeof ctx.returnDays === 'number' && Number.isFinite(ctx.returnDays)
      ? Math.max(0, Math.floor(ctx.returnDays))
      : 7
  const brandClean = String(ctx.brandName || 'Cửa hàng Chính hãng').trim() || 'Cửa hàng Chính hãng'
  const rawWorkshop = String(ctx.workshopName || '').trim()
  const hasCustomWorkshop =
    Boolean(rawWorkshop) &&
    !/xưởng đúc thủ công|bơ mộc/i.test(rawWorkshop) &&
    rawWorkshop.toLowerCase() !== brandClean.toLowerCase()

  const highlight3 = ctx.isStorefrontClosed
    ? 'Hỗ trợ tra cứu đơn & CSKH trực tuyến'
    : ctx.isWholesaleAllowed
      ? `Sỉ gộp mẫu tự do từ ${Math.max(1, Math.floor(ctx.minWholesaleQty || 10))} SP`
      : `Freeship đơn từ ${ctx.freeShipFormatted}`

  const rawAnnounce = String(ctx.announcementBar || '').trim()
  const isDefaultWsAnnounce =
    !rawAnnounce ||
    (rawAnnounce.startsWith('Miễn phí vận chuyển toàn quốc đơn lẻ từ 500.000') &&
      rawAnnounce.includes('Chiết khấu Giá Sỉ'))
  let effectiveAnnouncementBar = rawAnnounce
  if (ctx.isStorefrontClosed && isDefaultWsAnnounce) {
    effectiveAnnouncementBar = `Thông báo: ${brandClean} hiện tạm ngưng nhận đơn trực tuyến để cập nhật danh mục · Hỗ trợ tra cứu đơn đã đặt & tư vấn trực tiếp.`
  } else if (!ctx.isWholesaleAllowed && isDefaultWsAnnounce) {
    effectiveAnnouncementBar =
      returnDays > 0
        ? `Miễn phí vận chuyển toàn quốc đơn từ ${ctx.freeShipFormatted} · Kiểm hàng & đổi mới miễn phí trong ${returnDays} ngày`
        : `Miễn phí vận chuyển toàn quốc đơn từ ${ctx.freeShipFormatted} · Đồng kiểm sản phẩm trước khi thanh toán`
  } else if (!effectiveAnnouncementBar) {
    effectiveAnnouncementBar = `Miễn phí vận chuyển toàn quốc đơn từ ${ctx.freeShipFormatted} · Chiết khấu Giá Sỉ từ ${Math.max(1, Math.floor(ctx.minWholesaleQty || 10))} sản phẩm`
  }

  const totalCount = Math.max(0, Math.floor(Number(ctx.totalProductsCount) || 0))
  if (isCandleAtelier) {
    return {
      isCandleAtelier: true,
      effectiveAnnouncementBar,
      highlight1: '100% Sáp bơ thực vật không khói',
      highlight2: 'Cốt thạch cao khoáng kháng dầu',
      highlight3,
      showcaseHeading: 'Tác phẩm tiêu biểu tại xưởng',
      showcaseActionLabel: `Xem trọn bộ ${totalCount} mẫu →`,
      craftIcon: 'FLAME',
      craftPromiseTitle: 'Đúc Thủ Công & Sáp Bơ Thực Vật Thuần Chay',
      craftPromiseDesc:
        'Không khói đen, an toàn cho phòng thiền, bàn trà, spa; bề mặt thạch cao kháng dầu mịn đẹp.',
      wsPromiseTitle: ctx.isWholesaleAllowed
        ? 'Chiết Khấu Giá Sỉ Tận Xưởng (Gộp Mẫu Tự Do)'
        : 'Ưu Đãi Vận Chuyển Toàn Quốc',
      safePromiseTitle:
        returnDays > 0
          ? 'Đóng Gói Chống Sốc — Bảo Hành Bể Vỡ 1 Đổi 1'
          : 'Đóng Gói Chống Sốc Nhiều Lớp Chuyên Dụng',
      safePromiseDesc:
        returnDays > 0
          ? `Xốp định hình nhiều lớp chuyên dụng, kiểm hàng và đổi mới miễn phí trong ${returnDays} ngày.`
          : 'Xốp định hình nhiều lớp chuyên dụng, hỗ trợ kiểm tra sản phẩm ngay khi nhận hàng.',
    }
  }
  return {
    isCandleAtelier: false,
    effectiveAnnouncementBar,
    highlight1: 'Sản phẩm chính hãng tuyển chọn',
    highlight2:
      returnDays > 0
        ? `Đồng kiểm & đổi trả trong ${returnDays} ngày`
        : 'Đồng kiểm hàng trước khi nhận',
    highlight3,
    showcaseHeading: 'Sản phẩm tiêu biểu',
    showcaseActionLabel: `Xem tất cả ${totalCount} SP →`,
    craftIcon: 'SPARKLES',
    craftPromiseTitle: hasCustomWorkshop
      ? `${rawWorkshop} — Cam Kết Chất Lượng`
      : `${brandClean} — Tuyển Chọn Chính Hãng`,
    craftPromiseDesc:
      'Kiểm định chất lượng kỹ lưỡng từng sản phẩm trước khi xuất kho, hình ảnh và thông số minh bạch.',
    wsPromiseTitle: ctx.isWholesaleAllowed
      ? 'Chính Sách Chiết Khấu Sỉ Linh Hoạt (Gộp Mẫu)'
      : 'Ưu Đãi Vận Chuyển Toàn Quốc',
    safePromiseTitle:
      returnDays > 0
        ? `Đóng Gói Chuẩn — Đổi Trả Trong ${returnDays} Ngày`
        : 'Đóng Gói An Toàn — Đồng Kiểm Khi Nhận',
    safePromiseDesc:
      returnDays > 0
        ? `Đóng gói tiêu chuẩn giao toàn quốc, kiểm hàng khi nhận và hỗ trợ đổi mới trong ${returnDays} ngày.`
        : 'Đóng gói tiêu chuẩn giao toàn quốc, quý khách được kiểm tra sản phẩm trước khi thanh toán.',
  }
}

function resolveHeroStageMjs(opts) {
  if (opts.isClosed) {
    return {
      hasStageImage: false,
      imageUrl: '',
      mobileImageUrl: '',
      alt: '',
      isProductFallback: false,
      stageProduct: null,
      stripProducts: [],
    }
  }
  const coverUrl = opts.showBanners ? String(opts.banners?.coverBannerUrl || '').trim() : ''
  if (coverUrl) {
    return {
      hasStageImage: true,
      imageUrl: coverUrl,
      mobileImageUrl: String(opts.banners?.mobileCoverBannerUrl || '').trim(),
      alt: `${opts.brandName} — Không gian trưng bày chính thức`,
      isProductFallback: false,
      stageProduct: null,
      stripProducts: opts.showcaseProducts,
    }
  }
  const firstCar = opts.showBanners ? opts.banners?.carouselBanners?.[0] : null
  const carUrl = firstCar ? String(firstCar.imageUrl || '').trim() : ''
  if (carUrl) {
    return {
      hasStageImage: true,
      imageUrl: carUrl,
      mobileImageUrl: String(firstCar.mobileImageUrl || '').trim(),
      alt: firstCar.title || `${opts.brandName} — Bộ sưu tập nổi bật`,
      isProductFallback: false,
      stageProduct: null,
      stripProducts: opts.showcaseProducts,
    }
  }
  const lead = opts.showcaseProducts[0] || null
  const leadImg = lead && typeof lead.image === 'string' ? lead.image.trim() : ''
  if (lead && leadImg) {
    return {
      hasStageImage: true,
      imageUrl: leadImg,
      mobileImageUrl: '',
      alt: lead.cleanTitle || lead.name,
      isProductFallback: true,
      stageProduct: lead,
      stripProducts: opts.showcaseProducts.length >= 2 ? opts.showcaseProducts : [],
    }
  }
  return {
    hasStageImage: false,
    imageUrl: '',
    mobileImageUrl: '',
    alt: '',
    isProductFallback: false,
    stageProduct: null,
    stripProducts: opts.showcaseProducts,
  }
}

function selectHeroProductsMjs(products, maxItems = 3) {
  if (!Array.isArray(products) || maxItems <= 0) return []
  const withImg = products.filter((p) => Boolean(p && typeof p.image === 'string' && p.image.trim()))
  if (!withImg.length) return []
  const orderable = withImg.filter((p) => p.availableToOrder !== false)
  const pool = orderable.length ? orderable : withImg

  const byTitle = new Map()
  for (const prod of pool) {
    const key = String(prod.cleanTitle || prod.name || prod.sku)
      .split('— Phân loại:')[0]
      .trim()
      .toLowerCase()
    const prev = byTitle.get(key)
    if (!prev || (!prev.inStock && Boolean(prod.inStock))) {
      byTitle.set(key, prod)
    }
  }
  const distinct = Array.from(byTitle.values())
  const selected = []
  const used = new Set()
  const familyChecks = [
    (lead) => lead.startsWith('hũ ') || lead.startsWith('cốc '),
    (lead) => lead.startsWith('nến ') || lead.includes('nến bơ') || lead.includes('tealight'),
    (lead) => lead.startsWith('khay ') || lead.includes('đế nến') || lead.includes('chân nến'),
  ]
  for (const fn of familyChecks) {
    if (selected.length >= maxItems) break
    const hit = distinct.find(
      (p) => !used.has(p.id) && fn(String(p.cleanTitle || p.name || '').trim().slice(0, 32).toLowerCase())
    )
    if (hit) {
      selected.push(hit)
      used.add(hit.id)
    }
  }
  for (const p of distinct) {
    if (selected.length >= maxItems) break
    if (!used.has(p.id)) {
      selected.push(p)
      used.add(p.id)
    }
  }
  for (const p of pool) {
    if (selected.length >= maxItems) break
    if (!used.has(p.id)) {
      selected.push(p)
      used.add(p.id)
    }
  }
  return selected
}

export function generateStandaloneStorefrontHtml(snapshot) {
  const cleanedBrandStr = formatCustomerBrandNameMjs(
    snapshot.brand?.brandName,
    snapshot.config?.customDomain
  )
  const brandName = escapeHtml(cleanedBrandStr)
  const headerSub = escapeHtml(
    resolveHeaderSubtitleMjs({
      brandSubtitle: snapshot.brand?.brandSubtitle,
      workshopName: snapshot.brand?.workshopName,
      heroBadge: snapshot.config?.heroBadge,
      brandName: cleanedBrandStr,
    })
  )
  const rawShort = String(snapshot.brand?.brandShortName || cleanedBrandStr || 'BM')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .trim()
  const shortWords = rawShort.split(/[^A-Z0-9]+/).filter(Boolean)
  const logoInitials = escapeHtml(
    shortWords.length >= 2
      ? shortWords
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
      : (shortWords[0] || 'BM').slice(0, 2)
  )
  const domain = escapeHtml(snapshot.config.customDomain)
  const heroTitle = escapeHtml(snapshot.config.heroTitle)
  const heroSub = escapeHtml(snapshot.config.heroSubtitle)
  const shopLogoUrl = escapeHtml(snapshot.config.banners?.shopLogoUrl || '')
  const ogBannerImg = escapeHtml(
    snapshot.config.banners?.coverBannerUrl ||
      snapshot.config.banners?.carouselBanners?.[0]?.imageUrl ||
      snapshot.products[0]?.image ||
      ''
  )

  const sanitizedBootstrapSnapshot = {
    ...snapshot,
    brand: {
      ...snapshot.brand,
      brandName: cleanedBrandStr,
      brandSubtitle: resolveHeaderSubtitleMjs({
        brandSubtitle: snapshot.brand?.brandSubtitle,
        workshopName: snapshot.brand?.workshopName,
        heroBadge: snapshot.config?.heroBadge,
        brandName: cleanedBrandStr,
      }),
    },
    products: (snapshot.products || []).map((p) => {
      const displayClean =
        formatDisplayTitleMjs(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name
      return {
        ...p,
        cleanTitle: displayClean,
        seoSlug: buildProductSeoSlug({ ...p, cleanTitle: displayClean }),
      }
    }),
  }
  const jsonBootstrap = JSON.stringify(sanitizedBootstrapSnapshot).replace(/<\//g, '<\\/')
  const tiers = snapshot.config.wholesaleTiers || []
  const wsRangeLabel =
    tiers.length >= 2
      ? `(${escapeHtml(tiers[0].badge)} → ${escapeHtml(tiers[tiers.length - 1].badge)})`
      : tiers.length === 1
        ? `(${escapeHtml(tiers[0].badge)})`
        : ''
  const isClosedInit = Boolean(snapshot.storefrontClosed || snapshot.config.enabled === false)
  const wsAllowedInit = !isClosedInit && snapshot.config.wholesaleEnabled !== false
  const minWsQtyInit =
    tiers.length > 0
      ? Math.min(...tiers.map((t) => Math.max(1, Math.floor(Number(t.minQty) || 10))))
      : 10
  const freeShipInitFmt = `${Math.max(0, Math.round(Number(snapshot.config.freeShipThreshold) || 500_000)).toLocaleString('vi-VN')} ₫`
  const wsSummaryInit = escapeHtml(formatWholesaleSummaryMjs(tiers, snapshot.config.oemCustomNote))
  const heroCopyInit = resolveHeroCopyMjs({
    brandName: cleanedBrandStr,
    workshopName: snapshot.brand.workshopName,
    customDomain: snapshot.config.customDomain,
    heroBadge: snapshot.config.heroBadge,
    heroTitle: snapshot.config.heroTitle,
    heroSubtitle: snapshot.config.heroSubtitle,
    announcementBar: snapshot.config.announcementBar,
    returnDays: snapshot.config.returnDays,
    freeShipFormatted: freeShipInitFmt,
    minWholesaleQty: minWsQtyInit,
    isWholesaleAllowed: wsAllowedInit,
    isStorefrontClosed: isClosedInit,
    totalProductsCount: (snapshot.products || []).length,
    sampleTexts: (snapshot.products || []).slice(0, 6).map((p) => p.cleanTitle || p.name),
  })
  const showBannersInit = Boolean(!isClosedInit && snapshot.config.banners?.enabled !== false)
  const heroShowcaseInit = isClosedInit
    ? []
    : selectHeroProductsMjs(sanitizedBootstrapSnapshot.products || [], 3)
  const heroStageInit = resolveHeroStageMjs({
    isClosed: isClosedInit,
    showBanners: showBannersInit,
    brandName: cleanedBrandStr || 'Cửa hàng',
    banners: snapshot.config.banners,
    showcaseProducts: heroShowcaseInit,
  })
  const hasHeroVisualInit =
    heroStageInit.hasStageImage || heroStageInit.stripProducts.length > 0
  const stageCaptionHtml =
    heroStageInit.isProductFallback && heroStageInit.stageProduct
      ? `<span class="hero-stage-caption fallback"><span class="hero-stage-cap-name">${escapeHtml(
          formatHeroShortLabelMjs(
            heroStageInit.stageProduct.cleanTitle || heroStageInit.stageProduct.name,
            36
          )
        )}</span><span class="hero-stage-cap-price">${Math.max(
          0,
          Math.round(Number(heroStageInit.stageProduct.retailPrice) || 0)
        ).toLocaleString('vi-VN')} ₫ · Xem →</span></span>`
      : `<span class="hero-stage-caption">Khám phá bộ sưu tập ›</span>`
  const heroCoverMediaHtml = heroStageInit.hasStageImage
    ? `<button type="button" class="hero-cover-media" onclick="onHeroStageClick()" aria-label="${escapeHtml(heroStageInit.alt)}"><picture>${
        heroStageInit.mobileImageUrl
          ? `<source media="(max-width: 640px)" srcset="${escapeHtml(heroStageInit.mobileImageUrl)}" />`
          : ''
      }<img src="${escapeHtml(heroStageInit.imageUrl)}" alt="${escapeHtml(heroStageInit.alt)}" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" /></picture>${stageCaptionHtml}</button>`
    : ''
  const stripColsInit = Math.min(3, Math.max(1, heroStageInit.stripProducts.length || 3))
  const heroFeaturedStripHtml =
    heroStageInit.stripProducts.length > 0
      ? `<div class="hero-featured-strip${heroStageInit.hasStageImage ? ' with-cover' : ''}">` +
        `<div class="hero-featured-head"><span id="heroShowcaseHeading">${escapeHtml(heroCopyInit.showcaseHeading)}</span><button type="button" class="hero-featured-more" onclick="scrollToCatalog()">${escapeHtml(heroCopyInit.showcaseActionLabel)}</button></div>` +
        `<div class="hero-featured-grid cols-${stripColsInit}">` +
        heroStageInit.stripProducts
          .map(
            (item, idx) =>
              `<button type="button" class="hero-mini-item" onclick="openHeroShowcaseIdx(${idx})">` +
              (item.image
                ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.cleanTitle || item.name)}" referrerpolicy="no-referrer" loading="lazy" />`
                : '') +
              `<div class="hero-mini-meta"><div class="hero-mini-name">${escapeHtml(formatHeroShortLabelMjs(item.cleanTitle || item.name))}</div><div class="hero-mini-price">${Math.max(0, Math.round(Number(item.retailPrice) || 0)).toLocaleString('vi-VN')} ₫</div></div>` +
              `</button>`
          )
          .join('') +
        `</div></div>`
      : ''

  const sameAsLinks = [
    snapshot.config.contact?.zaloUrl,
    snapshot.config.contact?.shopeeUrl,
    snapshot.config.contact?.facebookUrl,
    snapshot.config.contact?.tiktokUrl,
  ].filter((u) => typeof u === 'string' && /^https:\/\//i.test(u.trim()))
  const safeInitZaloUrl = /^https:\/\//i.test(String(snapshot.config.contact?.zaloUrl || '').trim())
    ? String(snapshot.config.contact.zaloUrl).trim()
    : ''
  const initZaloQrMatch = safeInitZaloUrl.match(
    /^https:\/\/zaloapp\.com\/qr\/([A-Za-z0-9/_-]{4,48})$/i
  )
  const initZaloAppScheme = initZaloQrMatch ? `zalo://qr/${initZaloQrMatch[1]}` : ''

  const productListElements =
    !snapshot.storefrontClosed && Array.isArray(sanitizedBootstrapSnapshot.products)
      ? sanitizedBootstrapSnapshot.products.slice(0, 60).map((p, idx) => {
          const cleanLdDesc = String(p.description || p.cleanTitle || p.name)
            .split('\n')
            .filter((ln) => !/^#[A-Za-z0-9_\u00C0-\u024F]+/.test(ln.trim()))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 280)
          const ldImages =
            Array.isArray(p.images) && p.images.length > 0
              ? p.images
              : p.image
                ? [p.image]
                : undefined
          return {
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'Product',
              sku: p.sku,
              name: p.variantLabel ? `${p.cleanTitle || p.name} (${p.variantLabel})` : p.cleanTitle || p.name,
              description: cleanLdDesc,
              mpn: p.sku,
              brand: {
                '@type': 'Brand',
                name: cleanedBrandStr,
              },
              ...(p.weightGram > 0
                ? {
                    weight: {
                      '@type': 'QuantitativeValue',
                      value: p.weightGram,
                      unitCode: 'GRM',
                    },
                  }
                : {}),
              ...(ldImages ? { image: ldImages } : {}),
              offers: buildMerchantOfferSubgraph(
                snapshot.config,
                snapshot.config.customDomain,
                p.retailPrice,
                p.availableToOrder !== false
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
                `https://${snapshot.config.customDomain}/san-pham/${p.seoSlug || buildProductSeoSlug(p)}/`
              ),
            },
          }
        })
      : []

  const cleanHotlineLd = String(snapshot.config.contact?.hotline || '').trim()
  const cleanEmailLd = String(snapshot.config.contact?.email || '').trim()

  const seoCategoryHubs = resolveSeoCategoryHubs(sanitizedBootstrapSnapshot)
  const seoFaqEntries = buildStorefrontFaqEntries(sanitizedBootstrapSnapshot)

  const structuredData = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Store',
        '@id': `https://${snapshot.config.customDomain}/#store`,
        name: cleanedBrandStr,
        url: `https://${snapshot.config.customDomain}/`,
        description: snapshot.config.heroSubtitle,
        ...(snapshot.config.banners?.shopLogoUrl
          ? { logo: snapshot.config.banners.shopLogoUrl }
          : {}),
        ...(ogBannerImg ? { image: ogBannerImg } : {}),
        ...(cleanHotlineLd ? { telephone: cleanHotlineLd } : {}),
        ...(cleanEmailLd ? { email: cleanEmailLd } : {}),
        address: {
          '@type': 'PostalAddress',
          streetAddress: snapshot.config.contact.address,
          addressCountry: 'VN',
        },
        ...(sameAsLinks.length > 0 ? { sameAs: sameAsLinks } : {}),
      },
      {
        '@type': 'WebSite',
        '@id': `https://${snapshot.config.customDomain}/#website`,
        name: cleanedBrandStr,
        url: `https://${snapshot.config.customDomain}/`,
        inLanguage: 'vi-VN',
        publisher: { '@id': `https://${snapshot.config.customDomain}/#store` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `https://${snapshot.config.customDomain}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      ...(productListElements.length > 0
        ? [
            {
              '@type': 'ItemList',
              name: `Danh mục sản phẩm ${cleanedBrandStr}`,
              numberOfItems: productListElements.length,
              itemListElement: productListElements,
            },
          ]
        : []),
      ...(seoFaqEntries.length > 0
        ? [
            {
              '@type': 'FAQPage',
              mainEntity: seoFaqEntries.map((f) => ({
                '@type': 'Question',
                name: f.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: f.answer,
                },
              })),
            },
          ]
        : []),
    ],
  }).replace(/<\//g, '<\\/')

  const ssrProductCardsHtml = !isClosedInit
    ? (sanitizedBootstrapSnapshot.products || [])
        .map((p, idx) => {
          const wsList = wsAllowedInit ? p.wholesalePrices || [] : []
          const firstWs = wsList[0]
          const bestWs = wsList[wsList.length - 1]
          const cardTitle = p.cleanTitle || p.name
          const slugPath = `/san-pham/${escapeHtml(p.seoSlug || buildProductSeoSlug(p))}/`
          const retailVnd = `${Math.max(0, Math.round(Number(p.retailPrice) || 0)).toLocaleString('vi-VN')} ₫`
          return (
            `<article class="prod-card">` +
            `<a href="${slugPath}" class="prod-img-wrap" aria-label="Xem nhanh ${escapeHtml(cardTitle)}" onclick="return openProdIdx(event,${idx})">` +
            (p.image
              ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(cardTitle)}" width="360" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
              : '') +
            (p.variantLabel ? `<span class="badge-var">${escapeHtml(p.variantLabel)}</span>` : '') +
            (bestWs
              ? `<span class="badge-ws">Sỉ từ ${Math.round(bestWs.unitPrice).toLocaleString('vi-VN')} ₫</span>`
              : '') +
            `</a>` +
            `<div class="prod-body">` +
            `<div>` +
            `<div class="sku-line"><span class="stock-ok">${escapeHtml(p.stockLabel || 'Sẵn sàng đặt')}</span></div>` +
            `<h3 class="prod-title"><a href="${slugPath}" class="prod-title-btn" onclick="return openProdIdx(event,${idx})">${escapeHtml(cardTitle)}</a></h3>` +
            (p.variantLabel
              ? `<div class="prod-var-txt">Phân loại: ${escapeHtml(p.variantLabel)}</div>`
              : '') +
            `</div>` +
            `<div class="price-area">` +
            `<div><span class="retail-price">${retailVnd}</span> <small style="color:#57534e">/ ${escapeHtml(p.unit || 'SP')}</small></div>` +
            (firstWs
              ? `<div class="ws-hint">Giá sỉ từ ${firstWs.minQty} SP: <strong class="money">${Math.round(firstWs.unitPrice).toLocaleString('vi-VN')} ₫</strong></div>`
              : '') +
            `<div class="card-actions">` +
            `<a href="${slugPath}" class="btn-sm-out" onclick="return openProdIdx(event,${idx})">Chi tiết</a>` +
            (p.availableToOrder !== false
              ? `<button type="button" class="btn-sm-buy" onclick="addProdIdxToCart(${idx},1)">+ Chọn mua</button>`
              : `<button type="button" class="btn-sm-out" disabled style="opacity:0.55;cursor:not-allowed;">Tạm hết hàng</button>`) +
            `</div>` +
            `</div>` +
            `</div>` +
            `</article>`
          )
        })
        .join('')
    : ''

  const seoHubLinksHtml =
    !isClosedInit && seoCategoryHubs.length > 0
      ? `<nav class="seo-hub-nav" aria-label="Chuyên mục sản phẩm nổi bật"><span class="seo-hub-lbl">Chuyên mục chính:</span>${seoCategoryHubs
          .map(
            (h) =>
              `<a class="seo-hub-pill" href="/danh-muc/${escapeHtml(h.slug)}/">${escapeHtml(h.title)} (${h.products.length})</a>`
          )
          .join('')}${
          wsAllowedInit
            ? `<a class="seo-hub-pill ws" href="/bang-gia-si/" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();switchTab('WHOLESALE');}">Bảng giá sỉ &amp; Gia công OEM</a>`
            : ''
        }</nav>`
      : ''

  const seoFaqSectionHtml =
    !isClosedInit && seoFaqEntries.length > 0
      ? `<section id="seoFaqSection" class="seo-faq-wrap" aria-label="Câu hỏi thường gặp"><h2>Câu Hỏi Thường Gặp &amp; Chính Sách Tại ${brandName}</h2><div class="seo-faq-list">${seoFaqEntries
          .map(
            (f, idx) =>
              `<details class="seo-faq-item"${idx === 0 ? ' open' : ''}><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`
          )
          .join('')}</div></section>`
      : ''

  const footerHotlineHtml = cleanHotlineLd
    ? `<p id="footerHotline">Hotline / Zalo: ${escapeHtml(cleanHotlineLd)}</p>`
    : `<p id="footerHotline"><button type="button" class="link-btn" onclick="switchTab('CONTACT')">Gửi tin nhắn tư vấn →</button></p>`

  const sfCfg = snapshot.config || {}
  const rawCounterId =
    sfCfg.counterDevId === ''
      ? ''
      : typeof sfCfg.counterDevId === 'string' && sfCfg.counterDevId.trim()
        ? sfCfg.counterDevId.trim()
        : domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
          ? '3b1708c7-4d79-4e25-ae15-eb63a3c45224'
          : ''
  const safeCounterDevId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawCounterId
  )
    ? rawCounterId.toLowerCase()
    : ''
  const safeCounterUtcOffset =
    sfCfg.counterUtcOffset !== undefined && Number.isFinite(Number(sfCfg.counterUtcOffset))
      ? Math.max(-12, Math.min(14, Math.trunc(Number(sfCfg.counterUtcOffset))))
      : 7
  const counterDevHeadScript = safeCounterDevId
    ? `<script src="https://cdn.counter.dev/script.js" data-id="${safeCounterDevId}" data-utcoffset="${safeCounterUtcOffset}"></script>`
    : ''
  const rawGscVerify =
    typeof sfCfg.googleSiteVerification === 'string' && sfCfg.googleSiteVerification.trim()
      ? sfCfg.googleSiteVerification.trim()
      : domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
        ? 'kNGpEvU0OrXsIAp-9D85sWamm-Eo7MfiAXthflRXAco'
        : ''
  const safeGscMetaTag = /^[A-Za-z0-9_-]{16,128}$/.test(rawGscVerify)
    ? `<meta name="google-site-verification" content="${rawGscVerify}" />`
    : ''

  const isBomocV7 = domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
  const v7BrandMarkSvg = isBomocV7
    ? `<svg class="v7-mark" xmlns="http://www.w3.org/2000/svg" viewBox="10 15 333 321" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M176.67 36.65 C174.94 47.78 183.59 68.01 195.56 81.02 C205.07 91.19 211.17 104.52 211.17 119.54 C211.17 142.16 198.37 158.40 176.56 170.04 C153.44 160.50 138.35 143.94 138.35 118.76 C138.35 87.21 162.33 48.28 176.67 36.65Z M176.5 75.7 C163.9 89.3 154.2 108.9 154.2 125.2 C154.2 140.5 162.5 151.5 176 157 C189.1 150 197.3 139.1 197.3 124.5 C197.3 106.4 186.8 88.5 176.5 75.7Z M28.03 207.74 C29.96 200.63 47.54 195.54 74.46 195.54 C108.47 195.54 152.22 201.81 188.79 207.9 C239.42 216.23 295.09 215.78 325.08 195.57 C310.89 265.89 255.01 314.03 181.21 314.03 C117.72 314.03 52.30 278.47 28.03 207.74Z M41.54 211.95 C48.64 207.39 60.37 206.02 75.35 206.02 C104.77 206.02 156.06 213.31 187.48 219.21 C225.05 225.67 282.46 226.45 305.67 215.72 C291.68 270.09 239.76 302.62 178.66 302.62 C155.29 302.62 116.76 292.08 92.17 275.34 C69.31 259.37 55.60 240.96 41.54 211.95Z"/></svg>`
    : ''
  const v7FontPreload = isBomocV7
    ? `<link rel="preload" as="image" href="/sf-v7/img/hero-sen-khay.jpg" fetchpriority="high" />`
    : heroStageInit.hasStageImage && heroStageInit.imageUrl
      ? `<link rel="preload" as="image" href="${escapeHtml(heroStageInit.imageUrl)}" fetchpriority="high" />`
      : ''
  const v7FontCss = isBomocV7
    ? `
    @font-face { font-family: "Lora"; src: url("/sf-v7/fonts/Lora-VariableFont_wght.ttf") format("truetype"); font-weight: 400 700; font-display: swap; }
    @font-face { font-family: "Lora"; src: url("/sf-v7/fonts/Lora-Italic-VariableFont_wght.ttf") format("truetype"); font-weight: 400 700; font-style: italic; font-display: swap; }
    @font-face { font-family: "Be Vietnam Pro"; src: url("/sf-v7/fonts/BeVietnamPro-Regular.ttf") format("truetype"); font-weight: 400; font-display: swap; }
    @font-face { font-family: "Be Vietnam Pro"; src: url("/sf-v7/fonts/BeVietnamPro-Medium.ttf") format("truetype"); font-weight: 500; font-display: swap; }
    @font-face { font-family: "Be Vietnam Pro"; src: url("/sf-v7/fonts/BeVietnamPro-SemiBold.ttf") format("truetype"); font-weight: 600; font-display: swap; }
    @font-face { font-family: "Be Vietnam Pro"; src: url("/sf-v7/fonts/BeVietnamPro-Bold.ttf") format("truetype"); font-weight: 700; font-display: swap; }`
    : ''
  const allProdsInit = sanitizedBootstrapSnapshot.products || []
  const hotJarIdx = allProdsInit.findIndex((p) => /SEN-TRANG/i.test(String(p.sku || '')))
  const hotTrayIdx = allProdsInit.findIndex((p) => /OVAL-(TRANG|BE)/i.test(String(p.sku || '')))
  const hotJarProd = hotJarIdx >= 0 ? allProdsInit[hotJarIdx] : allProdsInit[0]
  const hotTrayProd = hotTrayIdx >= 0 ? allProdsInit[hotTrayIdx] : allProdsInit[1]
  const hotJarPrice = hotJarProd
    ? `${Math.max(0, Math.round(Number(hotJarProd.retailPrice) || 0)).toLocaleString('vi-VN')} ₫`
    : ''
  const hotTrayPrice = hotTrayProd
    ? `${Math.max(0, Math.round(Number(hotTrayProd.retailPrice) || 0)).toLocaleString('vi-VN')} ₫`
    : ''
  const v7SprigSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 20Q6 14 15 9M6 16C3 7 14 6 21 3c-1 11-6 18-15 13ZM7 14l.4-4M10 12l5 .5"/></svg>`
  const v7ArrSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 12h18M14 5l7 7-7 7"/></svg>`
  const v7StageHtml =
    isBomocV7 && !isClosedInit
      ? `<div class="v7-stage" id="v7Stage" aria-label="Bộ sưu tập nổi bật" onmouseenter="STATE.v7Paused=true" onmouseleave="STATE.v7Paused=false">
      <div class="v7-scene v7-s1" data-v7-slide="0">
        <img class="v7-photo" src="/sf-v7/img/hero-sen-khay.jpg" alt="Hũ Búp Sen trên khay oval dưới bóng lá sen" fetchpriority="high" />
        <div class="v7-copy">
          <div class="v7-eyebrow">${v7SprigSvg}<span>${escapeHtml(snapshot.brand.workshopName || 'Xưởng thủ công Bơ Mộc')}</span></div>
          <h1 id="v7HeroH1">Quà thủ công,<br /><em>đậm chất riêng</em></h1>
          <p>Chọn hũ, khay và nến làm sẵn hoặc tự tay<br class="v7-wide" /> phối món quà mang màu sắc của bạn.</p>
          <div class="v7-cta-row">
            <button type="button" class="v7-pill" onclick="scrollToCatalog()">Xem sản phẩm ${v7ArrSvg}</button>
            <a class="v7-quiet" href="/huong-dan-lam-nen-sen/">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM10 8.5l5.5 3.5-5.5 3.5Z"/></svg>
              <span>Học làm nến</span>
            </a>
          </div>
        </div>
        ${
          hotJarProd
            ? `<button type="button" class="v7-hot v7-hot-jar" aria-label="Xem ${escapeHtml(hotJarProd.cleanTitle || hotJarProd.name)}" onclick="openProdIdx(event,${hotJarIdx >= 0 ? hotJarIdx : 0})"><span class="v7-hot-dot">+</span><span class="v7-hot-tip"><strong>${escapeHtml(hotJarProd.cleanTitle || hotJarProd.name)}</strong><small>${hotJarPrice} ↗</small></span></button>`
            : ''
        }
        ${
          hotTrayProd
            ? `<button type="button" class="v7-hot v7-hot-tray" aria-label="Xem ${escapeHtml(hotTrayProd.cleanTitle || hotTrayProd.name)}" onclick="openProdIdx(event,${hotTrayIdx >= 0 ? hotTrayIdx : 1})"><span class="v7-hot-dot">+</span><span class="v7-hot-tip"><strong>${escapeHtml(hotTrayProd.cleanTitle || hotTrayProd.name)}</strong><small>${hotTrayPrice} ↗</small></span></button>`
            : ''
        }
      </div>
      <div class="v7-scene v7-s2 hidden" data-v7-slide="1">
        <div class="v7-photo pour" role="img" aria-label="Minh họa rót sáp vào khuôn hoa sen"></div>
        <div class="v7-copy">
          <div class="v7-eyebrow">${v7SprigSvg}<span>Cùng làm tại nhà</span></div>
          <h2>Nến hoa sen,<br /><em>tự tay bạn làm</em></h2>
          <p>Xem bốn bước làm nến hoa sen, chọn cả bộ<br class="v7-wide" /> hoặc chỉ lấy những món còn thiếu.</p>
          <div class="v7-cta-row">
            <a class="v7-pill" href="/huong-dan-lam-nen-sen/"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM10 8.5l5.5 3.5-5.5 3.5Z"/></svg> Xem hướng dẫn</a>
            <a class="v7-quiet" href="/nguyen-lieu/">Chọn nguyên liệu ${v7ArrSvg}</a>
          </div>
        </div>
      </div>
      <div class="v7-scene v7-s3 hidden" data-v7-slide="2">
        <img class="v7-photo side" src="/sf-v7/img/hero-doi-hu.jpg" alt="Bộ hũ cam đất và trắng mộc trên bàn" loading="lazy" />
        <div class="v7-copy">
          <div class="v7-eyebrow">${v7SprigSvg}<span>Góc phối quà</span></div>
          <h2>Hai sắc màu,<br /><em>một bộ quà</em></h2>
          <p>Phối màu hũ với khay trực tiếp, xem chi phí cho<br class="v7-wide" /> một bộ hay nhiều phần quà (10–500 phần).</p>
          <div class="v7-cta-row">
            <button type="button" class="v7-pill" onclick="openGiftStudio('PAIR')">Thử phối màu ${v7ArrSvg}</button>
            <button type="button" class="v7-quiet" onclick="openGiftStudio('BUDGET')">Tìm theo ngân sách</button>
          </div>
        </div>
      </div>
      <div class="v7-stage-nav">
        <div class="v7-page"><span id="v7PageNum">01</span><div class="v7-bar"><i id="v7BarFill"></i></div>03</div>
        <div class="v7-arrows">
          <button type="button" aria-label="Ảnh trước" onclick="stepV7Slide(-1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M21 12H3M10 5l-7 7 7 7"/></svg></button>
          <button type="button" aria-label="Ảnh sau" onclick="stepV7Slide(1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 12h18M14 5l7 7-7 7"/></svg></button>
        </div>
      </div>
    </div>`
      : ''
  const v7CatsHtml =
    isBomocV7 && !isClosedInit
      ? `<nav class="v7-cats" aria-label="Danh mục nhanh">
      <button type="button" onclick="quickFilterKeyword('hũ|cốc')"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 23c1 4-7 5-7 14 0 10 7 17 12 17h22c6 0 12-8 12-17 0-8-7-11-7-14M14 23q2-6 13-6m10 0q11 0 13 6H14ZM32 17q-8-4 0-12 8 8 0 12ZM23 28q-10 12-2 23m7-23q-5 12-2 23m6-23v23m5-23q5 12 2 23m3-23q9 12 1 23"/><path stroke="#ae7446" d="M19 57h26M20 21h24"/></svg><span>Hũ &amp; cốc</span></button>
      <button type="button" onclick="quickFilterKeyword('khay|đế|chân nến')"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 37c2-5 22-22 33-24s24 4 21 13-22 24-31 26S2 49 5 37ZM5 37q-3 15 14 19 13 4 29-11 12-10 11-20M10 38c3-6 25-25 35-21s12 6 7 12S29 49 21 48 7 43 10 38Z"/><path stroke="#ae7446" d="M21 35l14-11M30 34l9-7"/></svg><span>Khay &amp; đế</span></button>
      <button type="button" onclick="quickFilterKeyword('nến')"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 27c0-7 40-7 40 0s-40 7-40 0Zm0 0v23c0 9 40 9 40 0V27M32 26v-7M32 20c-11-3-3-8-1-16 1 4 12 13 1 16ZM19 37v10"/><path stroke="#ae7446" d="M34 49q-8-6-2-12 6 6 2 12Zm0 0q-7 1-10-7l5 1m5 6q7 1 10-7l-6 1"/></svg><span>Nến thủ công</span></button>
      <a href="/nguyen-lieu/"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 15h29v7l6 12v17a4 4 0 0 1-4 4H10c-2 0-3-2-3-4V34l6-12ZM14 22h27M8 36q8-6 19-2t20-1M46 28 55 8q2-3 5 0L48 34"/><path stroke="#ae7446" d="M15 41h3m4-2h2m4 4h3m-13 4h4m13-7h3m0 8h2M17 10q5-7 10 0m5-1q3-4 7 0"/></svg><span>Nguyên liệu</span></a>
      <button type="button" onclick="openGiftStudio('BUDGET')"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 30h44v25H10zM6 21h52v9H6zM28 21v34m8 0V21M32 21C21-7-4 17 32 21Zm0 0c11-28 36-4 0 0Z"/><path stroke="#ae7446" d="M34 20q-12 3-15 14m12-14q12 3 14 14M16 50h6"/></svg><span>Bộ quà tặng</span></button>
    </nav>`
      : ''

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#fdfbf6" />
  <title>${brandName} — ${wsAllowedInit ? 'Sản phẩm Thủ công, Bảng Giá Sỉ &amp; Liên hệ Chính thức' : 'Sản phẩm Thủ công &amp; Liên hệ Chính thức'} (${domain})</title>
  <meta name="description" content="${heroSub}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  ${safeGscMetaTag}
  <link rel="canonical" href="https://${domain}/" />
  <link rel="alternate" type="text/plain" href="https://${domain}/llms.txt" title="${brandName} — AI &amp; LLM Catalog" />
  <link rel="preconnect" href="https://down-vn.img.susercontent.com" crossorigin />
  <link rel="dns-prefetch" href="${escapeHtml(snapshot.config.cmsBackendOrigin)}" />
  ${v7FontPreload}
  ${shopLogoUrl ? `<link rel="icon" href="${shopLogoUrl}" />` : ''}
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:site_name" content="${brandName}" />
  <meta property="og:title" content="${brandName} — ${heroTitle}" />
  <meta property="og:description" content="${heroSub}" />
  <meta property="og:url" content="https://${domain}/" />
  ${ogBannerImg ? `<meta property="og:image" content="${ogBannerImg}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${brandName} — ${heroTitle}" />
  <meta name="twitter:description" content="${heroSub}" />
  ${ogBannerImg ? `<meta name="twitter:image" content="${ogBannerImg}" />` : ''}
  <script type="application/ld+json">${structuredData}</script>
  ${counterDevHeadScript}
  <style>${v7FontCss}
    :root {
      --bg: #fdfbf6;
      --mist: #f4f2e9;
      --card: #ffffff;
      --text: #24372d;
      --muted: #556157;
      --line: #e1dfd2;
      --brand: #233f32;
      --brand-dark: #192e24;
      --brand-soft: #eef2ec;
      --accent: #8c4f1e;
      --accent-dark: #6f3d15;
      --ok: #233f32;
      --ok-soft: #eef2ec;
      --lora: "Lora", Georgia, "Times New Roman", serif;
      --radius: 16px;
      --shadow: 0 8px 26px rgba(35, 63, 50, 0.06);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.56;
      -webkit-font-smoothing: antialiased;
    }
    .hero h1, .v7-copy h1, .v7-copy h2, .panel h2, .seo-faq-wrap h2, .gs-head h2 { font-family: var(--lora); letter-spacing: -0.02em; }
    /* Editorial v7.1 — 1:1 Reference Fidelity (scoped to body.v7-mode) */
    .v7-skip { position: fixed; top: -80px; left: 12px; z-index: 999; background: var(--brand); color: #fff; padding: 10px 16px; border-radius: 999px; font-size: 13px; font-weight: 600; transition: top 0.15s; }
    .v7-skip:focus { top: 12px; }
    .v7-stage {
      position: relative; isolation: isolate; overflow: hidden;
      height: clamp(460px, 38vw, 560px); background: #38402a; color: #fffbef;
    }
    .v7-scene {
      position: absolute; inset: 0; display: flex; align-items: center;
      animation: v7Fade 0.52s ease both;
    }
    .v7-scene.hidden { display: none; }
    @keyframes v7Fade { from { opacity: 0.52; } to { opacity: 1; } }
    .v7-photo {
      position: absolute; inset: 0; width: 100%; height: 100%;
      object-fit: cover; object-position: right center; z-index: -2;
    }
    .v7-photo.pour {
      width: 65%; left: auto; right: 0; height: 100%;
      background: url("/sf-v7/img/hero-duc-sen.jpg") left 86% / 202% auto no-repeat;
      mask-image: linear-gradient(90deg, transparent, #000 28%);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 28%);
    }
    @media (max-width: 720px) {
      .v7-photo.pour {
        width: 100%; height: 55%; inset: 0 0 auto 0;
        background-position: 0% 90%; background-size: 204% auto;
        mask-image: linear-gradient(#000 66%, transparent 100%);
        -webkit-mask-image: linear-gradient(#000 66%, transparent 100%);
      }
    }
    footer .footer-brand-row .v7-mark { color: #fff9eb !important; }
    .v7-photo.side {
      width: 65%; left: auto; right: 0; object-position: 50% 48%;
      mask-image: linear-gradient(90deg, transparent, #000 27%);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 27%);
    }
    .v7-s1::after {
      content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
      background: linear-gradient(90deg, rgba(24,39,21,0.68) 0%, rgba(34,45,28,0.38) 38%, rgba(35,45,22,0) 64%), linear-gradient(0deg, rgba(28,33,21,0.26), transparent 22%);
    }
    .v7-s2 { background: #4c3224; }
    .v7-s3 { background: #893f23; }
    .v7-s2::after, .v7-s3::after {
      content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
      background: linear-gradient(90deg, rgba(28,18,10,0.52), rgba(45,28,16,0.26) 44%, transparent 76%);
    }
    .v7-copy {
      max-width: 640px; margin-left: clamp(32px, 8vw, 150px); margin-right: 24px; padding-bottom: 34px;
    }
    .v7-eyebrow {
      display: inline-flex; align-items: center; gap: 10px;
      font-size: clamp(11px, 0.88vw, 14px); font-weight: 500; text-transform: uppercase; letter-spacing: 0.18em;
      color: #f6e3b7; margin-bottom: clamp(14px, 1.4vw, 24px);
    }
    .hero .v7-copy h1, .hero .v7-copy h2, .v7-copy h1, .v7-copy h2 {
      font-size: clamp(40px, 5vw, 84px); font-weight: 450; line-height: 1.09;
      letter-spacing: -0.042em; color: #fffbef; margin: 0;
    }
    .v7-copy em { font-style: italic; font-weight: 400; color: #fff1d3; letter-spacing: -0.015em; }
    .v7-copy p {
      margin: clamp(14px, 1.4vw, 26px) 0 clamp(22px, 2vw, 36px); max-width: 44ch;
      font-size: clamp(14px, 1.18vw, 19px); line-height: 1.66; color: #fffcf5; font-weight: 400;
    }
    .v7-cta-row { display: flex; flex-wrap: wrap; align-items: center; gap: clamp(14px, 1.8vw, 30px); }
    .v7-pill {
      display: inline-flex; align-items: center; gap: 12px; min-height: clamp(46px, 3.6vw, 58px);
      padding: 0 clamp(22px, 1.9vw, 34px); border-radius: 999px; border: none;
      background: #fff9e9; color: #233c2c; font-size: clamp(14px, 1vw, 17px); font-weight: 500;
      cursor: pointer; transition: transform 0.2s, background 0.2s;
    }
    .v7-pill:hover { background: #fff; transform: translateY(-2px); }
    .v7-quiet {
      display: inline-flex; align-items: center; gap: 9px; min-height: 44px;
      border: none; background: transparent; color: #fffaf1; font-size: clamp(14px, 1vw, 17px);
      font-weight: 500; cursor: pointer; padding: 4px 2px;
    }
    .v7-quiet:hover { text-decoration: underline; text-underline-offset: 6px; }
    .v7-hot {
      position: absolute; z-index: 4; width: 48px; height: 48px; border: none; background: transparent;
      display: grid; place-items: center; cursor: pointer; transform: translate(-50%, -50%);
    }
    .v7-hot-jar { right: 16%; top: 49%; }
    .v7-hot-tray { right: 34.5%; top: 77%; }
    .v7-hot-dot {
      width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
      background: #fffdf6; color: var(--brand); font-size: 22px; font-weight: 400; line-height: 1;
      box-shadow: 0 0 0 6px rgba(255,255,255,0.42), 0 4px 18px rgba(45,26,21,0.32); transition: box-shadow 0.2s;
    }
    .v7-hot-tip {
      position: absolute; bottom: 52px; right: -24px; white-space: nowrap; pointer-events: none;
      background: var(--bg); color: var(--brand); border-radius: 11px; padding: 9px 14px;
      font-size: 13px; box-shadow: 0 6px 20px rgba(56,35,18,0.18); opacity: 0; transition: opacity 0.18s; text-align: left;
    }
    .v7-hot-tip strong { display: block; font-size: 13px; font-weight: 600; }
    .v7-hot-tip small { color: var(--accent); font-weight: 500; }
    .v7-hot:hover .v7-hot-dot, .v7-hot:focus-visible .v7-hot-dot { box-shadow: 0 0 0 9px rgba(255,255,255,0.48); }
    .v7-hot:hover .v7-hot-tip, .v7-hot:focus-visible .v7-hot-tip { opacity: 1; }
    .v7-stage-nav {
      position: absolute; left: clamp(32px, 8vw, 150px); right: clamp(24px, 5vw, 92px); bottom: 26px;
      display: flex; align-items: center; justify-content: space-between; pointer-events: none; z-index: 5;
    }
    .v7-page { display: flex; align-items: center; gap: 12px; font-size: 12px; color: #edead9; font-variant-numeric: tabular-nums; letter-spacing: 0.08em; }
    .v7-page span { font-weight: 600; color: #fff; }
    .v7-bar { width: clamp(76px, 6.8vw, 128px); height: 2px; background: rgba(255,255,255,0.34); overflow: hidden; }
    .v7-bar i { display: block; height: 100%; width: 33.333%; background: #fff8ea; transition: transform 0.3s ease; }
    .v7-arrows { display: flex; gap: 9px; pointer-events: auto; }
    .v7-arrows button {
      width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.68);
      background: rgba(24,27,20,0.2); color: #fff; cursor: pointer;
      display: grid; place-items: center; backdrop-filter: blur(8px); transition: background 0.18s, color 0.18s;
    }
    .v7-arrows button:hover { background: #fff; color: var(--brand); }
    .v7-wide { display: inline; }
    @media (max-width: 720px) {
      .v7-stage { height: clamp(500px, 128vw, 590px); background: #30442e; }
      .v7-photo { height: 55%; object-position: right 50%; mask-image: linear-gradient(#000 66%, transparent 100%); -webkit-mask-image: linear-gradient(#000 66%, transparent 100%); }
      .v7-photo.side { width: 100%; height: 55%; inset: 0 0 auto 0; mask-image: linear-gradient(#000 66%, transparent 100%); -webkit-mask-image: linear-gradient(#000 66%, transparent 100%); }
      .v7-s1::after, .v7-s2::after, .v7-s3::after { background: none; }
      .v7-scene { align-items: flex-end; }
      .v7-eyebrow { display: none; }
      .v7-wide { display: none; }
      .v7-copy { margin: 0 18px 66px; padding: 0; max-width: none; width: calc(100% - 36px); }
      .hero .v7-copy h1, .hero .v7-copy h2, .v7-copy h1, .v7-copy h2 { font-size: clamp(35px, 9.6vw, 48px); }
      .v7-copy p { font-size: 13.5px; margin: 12px 0 18px; }
      .v7-hot-jar { left: 74%; top: 26%; right: auto; }
      .v7-hot-tray { left: 44%; top: 39%; right: auto; }
      .v7-stage-nav { left: 18px; right: 18px; bottom: 14px; }
      .v7-arrows button { width: 40px; height: 40px; }
    }
    .v7-cats {
      display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
      background: #f8f5ec; border-bottom: 1px solid var(--line); padding: clamp(20px, 2.2vw, 38px) clamp(14px, 5vw, 96px);
    }
    .v7-cats button, .v7-cats a {
      border: none; background: transparent; color: var(--brand); cursor: pointer;
      display: flex; align-items: center; justify-content: center; gap: clamp(10px, 1vw, 18px);
      padding: 6px 8px; font-size: clamp(13px, 1.05vw, 18px); font-weight: 500; transition: color 0.16s;
    }
    .v7-cats > * + * { border-left: 1px solid #d8d6c9; }
    .v7-cats svg { width: clamp(38px, 3.3vw, 58px); height: auto; flex-shrink: 0; transition: transform 0.25s; }
    .v7-cats button:hover, .v7-cats a:hover { color: var(--accent); }
    .v7-cats button:hover svg, .v7-cats a:hover svg { transform: translateY(-4px); }
    @media (max-width: 720px) {
      .v7-cats { padding: 14px 4px; }
      .v7-cats button, .v7-cats a { flex-direction: column; gap: 5px; font-size: 11px; padding: 4px 2px; white-space: nowrap; letter-spacing: -0.02em; }
      .v7-cats svg { width: 32px; }
    }
    /* v7.1 Header */
    body.v7-mode header { background: var(--bg); border-bottom: 1px solid rgba(26,56,44,0.1); }
    body.v7-mode .nav-wrap {
      max-width: 1480px; padding: 0 clamp(18px, 5vw, 96px); height: clamp(68px, 5.8vw, 88px);
      flex-wrap: nowrap; gap: 18px; position: relative;
    }
    body.v7-mode .brand-box { gap: 9px; flex: 0 0 auto; }
    .v7-brand-txt { display: flex; flex-direction: column; align-items: center; line-height: 1; font-family: var(--lora); font-weight: 500; font-size: clamp(22px, 1.9vw, 31px); letter-spacing: -0.03em; color: var(--brand); }
    .v7-brand-txt small { font-family: "Be Vietnam Pro", sans-serif; font-size: 9px; font-weight: 500; letter-spacing: 0.42em; padding-left: 0.42em; margin-top: 5px; color: var(--brand); }
    body.v7-mode .v7-mark { width: clamp(38px, 3vw, 48px); height: auto; color: var(--brand); }
    body.v7-mode header .domain-pill, body.v7-mode header .brand-sub, body.v7-mode .v7-cnt-hide { display: none !important; }
    body.v7-mode .nav-tabs {
      order: 2; width: auto; flex: 1; justify-content: center; gap: clamp(14px, 1.85vw, 30px); overflow: visible;
    }
    body.v7-mode .tab-btn, body.v7-mode .v7-nav-link {
      padding: 12px 0; min-height: 0; border-radius: 0; border: none; background: transparent !important;
      color: #273930; font-size: clamp(13px, 0.94vw, 15.5px); font-weight: 500; position: relative;
      display: inline-flex; align-items: center; white-space: nowrap; flex-shrink: 0;
    }
    body.v7-mode .tab-btn::after, body.v7-mode .v7-nav-link::after {
      content: ""; position: absolute; left: 0; right: 0; bottom: 4px; height: 1.5px;
      background: var(--brand); transform: scaleX(0); transition: transform 0.2s ease;
    }
    body.v7-mode .tab-btn:hover, body.v7-mode .v7-nav-link:hover { color: var(--accent); }
    body.v7-mode .tab-btn.active { color: var(--brand); }
    body.v7-mode .tab-btn.active::after, body.v7-mode .tab-btn:hover::after, body.v7-mode .v7-nav-link:hover::after { transform: scaleX(1); }
    .v7-likes.has-pins svg { fill: #993f2c; stroke: #993f2c; }
    body.v7-mode .header-actions { order: 3; gap: clamp(6px, 0.9vw, 16px); }
    .v7-hdr-icon {
      position: relative; width: 38px; height: 42px; border: none; background: transparent;
      color: var(--brand); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0;
    }
    .v7-hdr-icon:hover { color: var(--accent); }
    .v7-bag-badge {
      position: absolute; top: 3px; right: 0; min-width: 17px; height: 17px; padding: 0 4px;
      border-radius: 999px; background: var(--brand); color: #fffefa; font-size: 10px; font-weight: 600;
      display: grid; place-items: center; font-variant-numeric: tabular-nums;
    }
    .v7-menu-btn { display: none; border: none; background: transparent; color: var(--brand); width: 38px; height: 42px; align-items: center; justify-content: flex-start; cursor: pointer; padding: 0; }
    @media (max-width: 900px) {
      body.v7-mode .v7-menu-btn { display: inline-flex; order: 0; }
      body.v7-mode .brand-box { position: absolute; left: 50%; transform: translateX(-50%); }
      body.v7-mode .nav-tabs {
        display: none; position: absolute; left: 0; right: 0; top: 100%; background: var(--bg);
        flex-direction: column; align-items: flex-start; gap: 0; padding: 10px 20px 18px;
        border-bottom: 1px solid var(--line); box-shadow: 0 14px 28px rgba(30,36,20,0.12); z-index: 50;
      }
      body.v7-mode .nav-tabs.v7-open { display: flex; }
      body.v7-mode .nav-tabs .tab-btn, body.v7-mode .nav-tabs .v7-nav-link { width: 100%; padding: 12px 0; text-align: left; justify-content: flex-start; border-bottom: 1px solid #ece9dd; }
      body.v7-mode .nav-tabs .tab-btn::after, body.v7-mode .nav-tabs .v7-nav-link::after { display: none; }
      body.v7-mode .nav-tabs .tab-btn.active { color: var(--accent); font-weight: 600; }
      body.v7-mode .v7-hide-mob { display: none !important; }
      body.v7-mode #search7Btn { position: absolute; left: 52px; top: 50%; transform: translateY(-50%); }
      body.v7-mode .header-actions { margin-left: auto; }
    }
    /* v7.1 Hide cluttered SaaS blocks on default editorial homepage */
    body.v7-mode .hero-promise-grid,
    body.v7-mode #shopeeBannerShowcase,
    body.v7-mode .seo-hub-nav,
    body.v7-mode #seoFaqSection { display: none !important; }
    body.v7-mode #catalogToolbar.v7-collapsed { display: none !important; }
    body.v7-mode #mainContent { max-width: none; padding: 0; }
    body.v7-mode #sec-GIFT_STUDIO,
    body.v7-mode #sec-WHOLESALE,
    body.v7-mode #sec-CONTACT,
    body.v7-mode #sec-TRACKING { max-width: 1280px; margin: 28px auto; padding: 0 clamp(14px, 4vw, 32px); }
    /* v7.1 Editorial Sections */
    .v7-sec-pad { padding: clamp(34px, 3.6vw, 68px) clamp(18px, 5.5vw, 112px); }
    .v7-over { display: inline-flex; align-items: center; gap: 12px; font-size: clamp(11px, 0.85vw, 13px); font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: #8a4a2f; margin-bottom: 10px; }
    .v7-over::before { content: ""; width: 32px; height: 1px; background: currentColor; }
    .v7-cat-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: clamp(24px, 2.2vw, 42px); }
    .v7-cat-head h2 { font-family: var(--lora); font-size: clamp(30px, 3.1vw, 54px); font-weight: 500; color: var(--brand); letter-spacing: -0.035em; line-height: 1.15; }
    .v7-types { display: flex; flex-wrap: wrap; gap: clamp(16px, 2vw, 30px); max-width: 100%; }
    @media (max-width: 640px) {
      .v7-types { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; gap: 18px; padding-bottom: 4px; width: 100%; }
      .v7-types::-webkit-scrollbar { display: none; }
      .v7-types button { flex: 0 0 auto; white-space: nowrap; }
    }
    .v7-types button {
      border: none; background: transparent; padding: 8px 0; min-height: 40px; cursor: pointer;
      font-size: clamp(13.5px, 0.98vw, 16px); font-weight: 500; color: #556157;
      border-bottom: 1.5px solid transparent; transition: color 0.16s, border-color 0.16s;
    }
    .v7-types button:hover { color: var(--accent); }
    .v7-types button.active { color: var(--accent); border-bottom-color: var(--accent); font-weight: 600; }
    .v7-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: clamp(24px, 2.8vw, 42px) clamp(14px, 1.7vw, 26px); }
    @media (max-width: 960px) { .v7-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 26px 14px; } }
    .v7-item { display: flex; flex-direction: column; min-width: 0; }
    .v7-cardpic { display: block; overflow: hidden; border-radius: 12px; background: #f2eee4; aspect-ratio: 1 / 1; }
    .v7-cardpic img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.45s ease; }
    .v7-cardpic.is-raw { background: #f8f5ef; padding: 6px; }
    .v7-cardpic.is-raw img { object-fit: contain; }
    .prod-img-wrap.is-raw { background: #f8f5ef; padding: 6px; }
    .prod-img-wrap.is-raw img { object-fit: contain; }
    .gs-stage-card img.is-raw, .gs-b-imgs img.is-raw { object-fit: contain; background: #f8f5ef; padding: 4px; }
    .gs-summary { margin-bottom: 18px; }
    #sec-GIFT_STUDIO .panel { padding-bottom: 76px; }
    .v7-cardpic:hover img { transform: scale(1.04); }
    .v7-item h3 { font-family: var(--lora); font-size: clamp(17px, 1.38vw, 23px); font-weight: 500; color: var(--brand); letter-spacing: -0.02em; margin: 14px 0 4px; line-height: 1.3; }
    .v7-item h3 a:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
    .v7-item-sub { font-size: 13px; color: #675f54; margin-bottom: 6px; }
    .v7-swatches { display: flex; align-items: center; gap: 6px; min-height: 30px; flex-wrap: wrap; margin-bottom: 4px; }
    .v7-sw { width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid transparent; padding: 2px; background: transparent; cursor: pointer; display: grid; place-items: center; }
    .v7-sw i { display: block; width: 100%; height: 100%; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.16); }
    .v7-sw.active { border-color: var(--brand); }
    .v7-sw-lbl { font-size: 12px; color: #635e55; margin-left: 2px; }
    .v7-cardend { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 6px; }
    .v7-cardend b { font-size: clamp(15px, 1.15vw, 18px); font-weight: 500; color: #8a4a2f; font-variant-numeric: tabular-nums; }
    .v7-plus-btn {
      width: 40px; height: 40px; border-radius: 50%; border: none; background: #eef0e7; color: var(--brand);
      cursor: pointer; display: grid; place-items: center; font-size: 22px; font-weight: 400; line-height: 1;
      transition: background 0.2s, color 0.2s;
    }
    .v7-plus-btn:hover { background: var(--brand); color: #fff; }
    .v7-more-btn {
      display: inline-flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 26px;
      border-radius: 999px; border: 1px solid var(--brand); background: transparent; color: var(--brand);
      font-size: 14.5px; font-weight: 500; cursor: pointer; transition: background 0.2s, color 0.2s;
    }
    .v7-more-btn:hover { background: var(--brand); color: #fff; }
    /* Dark Forest Editorial Block */
    .v7-editor {
      margin: 0 clamp(16px, 5.5vw, 112px) clamp(44px, 5vw, 88px);
      display: grid; grid-template-columns: 1.05fr 1fr; border-radius: 18px; overflow: hidden;
      background: #203629 url("/sf-v7/img/bg-sen-xanh.jpg") right center / cover no-repeat; color: #fffcf1;
    }
    .v7-making {
      position: relative; display: grid; place-items: center; min-height: clamp(280px, 31vw, 480px);
      background: url("/sf-v7/img/hero-duc-sen.jpg") left 86% / 202% auto no-repeat; cursor: pointer; border: none;
    }
    .v7-making::before { content: ""; position: absolute; inset: 0; background: rgba(40,22,8,0.12); }
    .v7-play-ring {
      position: relative; width: 68px; height: 68px; border-radius: 50%; display: grid; place-items: center;
      border: 1px solid rgba(255,252,240,0.7); background: rgba(255,254,250,0.28); backdrop-filter: blur(10px); color: #fff;
    }
    .v7-making-badge {
      position: absolute; left: 20px; bottom: 18px; z-index: 2;
      background: rgba(35,40,35,0.78); color: #fff; border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 500;
    }
    /* Home Idea Library Strip ("Một phút cùng Bơ Mộc") */
    .v7-lib-sec {
      padding: clamp(40px, 4.4vw, 84px) clamp(18px, 5.5vw, 112px);
      border-bottom: 1px solid var(--line);
    }
    .v7-lib-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px; margin-bottom: clamp(22px, 2.2vw, 38px); }
    .v7-lib-head h2 { font-family: var(--lora); font-size: clamp(28px, 3vw, 50px); font-weight: 500; color: var(--brand); letter-spacing: -0.03em; line-height: 1.15; }
    .v7-lib-links { display: flex; flex-wrap: wrap; gap: 18px; font-size: clamp(13.5px, 0.98vw, 16px); font-weight: 500; color: #8a4a2f; }
    .v7-lib-links a:hover { text-decoration: underline; text-underline-offset: 4px; }
    .v7-lib-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: clamp(14px, 1.6vw, 24px); }
    .v7-lib-tile { display: block; }
    .v7-lib-cover { position: relative; border-radius: 13px; overflow: hidden; aspect-ratio: 3 / 4; background: #ecece3; }
    .v7-lib-cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.35s ease; }
    .v7-lib-tile:hover .v7-lib-cover img { transform: scale(1.045); }
    .v7-lib-time {
      position: absolute; left: 12px; top: 12px; background: rgba(255,253,245,0.94); color: #272b21;
      border-radius: 999px; padding: 4px 10px; font-size: 11.5px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;
    }
    .v7-lib-tile > span { display: block; font-family: var(--lora); font-size: clamp(16px, 1.35vw, 22px); font-weight: 500; color: var(--brand); letter-spacing: -0.02em; margin-top: 11px; line-height: 1.35; }
    .v7-lib-tile:hover > span { color: var(--accent); text-decoration: underline; text-underline-offset: 4px; }
    @media (max-width: 760px) { .v7-lib-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 12px; } }
    .v7-story { background: rgba(21,41,29,0.72); padding: clamp(32px, 4.6vw, 72px) clamp(26px, 4.2vw, 66px); display: flex; flex-direction: column; justify-content: center; }
    .v7-story .v7-over { color: #ebce99; }
    .v7-story h2 { font-family: var(--lora); font-size: clamp(32px, 3.6vw, 64px); font-weight: 450; line-height: 1.12; color: #fffcf1; letter-spacing: -0.03em; }
    .v7-story h2 em { font-style: italic; font-weight: 400; color: #fff1d3; }
    .v7-story p { margin: 18px 0 26px; max-width: 38ch; font-size: clamp(14.5px, 1.08vw, 18px); line-height: 1.7; color: #f2efe3; }
    .v7-story-link { margin-top: 16px; font-size: 14px; font-weight: 500; color: #f6e3b7; background: none; border: none; cursor: pointer; padding: 0; text-align: left; }
    .v7-story-link:hover { text-decoration: underline; text-underline-offset: 4px; }
    @media (max-width: 760px) { .v7-editor { grid-template-columns: 1fr; margin: 0 16px 36px; } .v7-making { min-height: 240px; } }
    /* Split Feature Block (Góc phối quà) */
    .v7-feature {
      display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: clamp(28px, 6vw, 90px);
      background: #f6f0e5; padding: clamp(44px, 5vw, 88px) clamp(18px, 5.5vw, 112px);
    }
    .v7-still { display: flex; align-items: center; gap: 14px; }
    .v7-still img { width: 52%; aspect-ratio: 4/5; object-fit: cover; border-radius: 8px; }
    .v7-still img + img { width: 42%; margin-top: 44px; border-radius: 999px 999px 6px 6px; }
    .v7-feature h2 { font-family: var(--lora); font-size: clamp(28px, 3vw, 52px); font-weight: 500; color: var(--brand); letter-spacing: -0.03em; line-height: 1.18; }
    .v7-feature p { margin: 16px 0 24px; max-width: 44ch; font-size: clamp(14.5px, 1.05vw, 17px); line-height: 1.72; color: #5e5b50; }
    .v7-feature-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 18px; }
    .v7-feature-link { border: none; border-bottom: 1px solid #996f4d; background: transparent; color: #79462c; font-size: 14.5px; font-weight: 500; padding: 4px 0; cursor: pointer; }
    @media (max-width: 760px) { .v7-feature { grid-template-columns: 1fr; } .v7-still img + img { margin-top: 28px; } }
    /* Minimal 3-Column Promise Strip (right above footer) */
    .v7-promise-band {
      background: #f7f5ee; border-top: 1px solid var(--line);
      display: grid; grid-template-columns: repeat(3, 1fr); padding: clamp(22px, 2.2vw, 34px) clamp(18px, 5.5vw, 112px);
    }
    .v7-promise-band button, .v7-promise-band a {
      border: none; background: transparent; cursor: pointer; color: var(--brand);
      display: flex; align-items: center; justify-content: center; gap: 14px; padding: 10px 16px; text-align: left; text-decoration: none;
    }
    .v7-promise-band > * + * { border-left: 1px solid #d6d7c8; }
    .v7-promise-band svg { width: 30px; height: 30px; color: #8a4a2f; flex-shrink: 0; }
    .v7-promise-band strong { display: block; font-size: 15px; font-weight: 600; color: var(--brand); }
    .v7-promise-band small { display: block; font-size: 13px; color: #625d52; }
    @media (max-width: 720px) {
      .v7-promise-band { grid-template-columns: 1fr; padding: 14px 20px; }
      .v7-promise-band button, .v7-promise-band a { justify-content: flex-start; padding: 12px 0; }
      .v7-promise-band > * + * { border-left: none; border-top: 1px solid #d6d7c8; }
    }
    /* Footer bottom hairline bar */
    .v7-end {
      grid-column: 1 / -1; border-top: 1px solid rgba(255,255,255,0.16); padding-top: 20px; margin-top: 10px;
      display: flex; flex-wrap: wrap; align-items: center; gap: 14px 26px; font-size: 13.5px; color: #d6dfcf;
    }
    .v7-end a { white-space: nowrap; }
    .v7-end .v7-end-brand { margin-right: auto; font-weight: 500; color: #fff9eb; }
    @media (min-width: 901px) { body.v7-mode .v7-hide-desk { display: none !important; } }
    body.v7-mode .footer-grid { grid-template-columns: 1.45fr 1fr 1fr 1fr; }
    @media (max-width: 820px) { body.v7-mode .footer-grid { grid-template-columns: 1fr 1fr; } body.v7-mode .footer-grid > div:first-child { grid-column: 1 / -1; } }
    .v7-mark { width: 36px; height: 36px; color: var(--brand); flex-shrink: 0; }
    .v7-icon-btn {
      width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--line);
      background: #fff; color: var(--brand); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; transition: all 0.16s;
    }
    .v7-icon-btn:hover { background: var(--brand-soft); border-color: var(--brand); }
    .v7-s7-input-wrap {
      display: flex; align-items: center; gap: 10px; border: 1px solid #b9c2b4;
      background: #fff; border-radius: 11px; padding: 0 13px; margin: 14px 0 12px;
    }
    .v7-s7-input-wrap input {
      width: 100%; min-height: 46px; border: none; outline: none; background: transparent; font-size: 15px; color: var(--text);
    }
    .v7-s7-results { display: grid; gap: 6px; max-height: 55vh; overflow-y: auto; }
    .v7-s7-row {
      display: flex; align-items: center; gap: 12px; padding: 9px 10px; border-radius: 11px;
      border: 1px solid var(--line); background: #fdfbf6; text-align: left; cursor: pointer; width: 100%;
    }
    .v7-s7-row:hover { border-color: var(--brand); background: var(--brand-soft); }
    .v7-s7-row img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: #eee; }
    /* Stage 2: Gift Studio & Budget Finder */
    .gs-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 14px; margin-bottom: 18px; }
    .gs-head h2 { font-size: clamp(24px, 3vw, 34px); font-weight: 500; color: var(--brand); line-height: 1.18; }
    .gs-head p { color: var(--muted); font-size: 14px; margin-top: 4px; }
    .gs-switch { display: inline-flex; background: var(--mist); padding: 4px; border-radius: 12px; border: 1px solid var(--line); gap: 4px; }
    .gs-switch button {
      border: none; background: transparent; min-height: 38px; padding: 0 14px; border-radius: 9px;
      font-size: 13px; font-weight: 650; color: var(--muted); cursor: pointer;
    }
    .gs-switch button.active { background: var(--brand); color: #fff; }
    .gs-pair-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 22px; align-items: start; }
    @media (max-width: 860px) { .gs-pair-grid { grid-template-columns: 1fr; } }
    .gs-stage { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .gs-stage-card { background: #fff; border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
    .gs-stage-card img { width: 100%; aspect-ratio: 1/1; object-fit: cover; display: block; background: var(--mist); }
    .gs-stage-meta { padding: 10px 12px; }
    .gs-stage-meta small { display: block; font-size: 11px; color: var(--muted); font-weight: 600; }
    .gs-stage-meta strong { display: block; font-size: 13.5px; color: var(--text); margin-top: 2px; line-height: 1.32; }
    .gs-stage-meta span { font-size: 13px; font-weight: 700; color: var(--accent); font-variant-numeric: tabular-nums; }
    .gs-pills { display: flex; flex-wrap: wrap; gap: 7px; margin: 8px 0 14px; }
    .gs-pill {
      min-height: 34px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line);
      background: #fff; font-size: 12.5px; font-weight: 600; color: var(--text); cursor: pointer;
    }
    .gs-pill.active { background: var(--brand); border-color: var(--brand); color: #fff; }
    .gs-summary { background: var(--mist); border: 1px solid var(--line); border-radius: 14px; padding: 14px; margin: 14px 0; display: grid; gap: 6px; font-size: 13.5px; }
    .gs-summary-row { display: flex; justify-content: space-between; gap: 8px; font-variant-numeric: tabular-nums; }
    .gs-summary-total { border-top: 1px solid var(--line); padding-top: 8px; font-size: 15.5px; font-weight: 800; color: var(--brand); }
    .gs-budget-bar { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 18px; align-items: end; }
    .gs-budget-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; }
    .gs-b-card { background: #fff; border: 1px solid var(--line); border-radius: 15px; overflow: hidden; display: flex; flex-direction: column; }
    .gs-b-imgs { display: grid; grid-template-columns: 1fr; aspect-ratio: 4/3; background: var(--mist); overflow: hidden; }
    .gs-b-imgs.pair { grid-template-columns: 1fr 1fr; }
    .gs-b-imgs img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .gs-b-body { padding: 12px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
    .gs-b-body h3 { font-size: 14px; font-weight: 700; color: var(--text); line-height: 1.32; }
    .gs-b-body small { font-size: 12px; color: var(--muted); }
    .gs-b-price { font-size: 16px; font-weight: 800; color: var(--accent); margin-top: auto; font-variant-numeric: tabular-nums; }
    body.has-mobile-bar { padding-bottom: 86px; }
    @media (min-width: 641px) { body.has-mobile-bar { padding-bottom: 0; } }
    .seo-hub-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 16px; }
    .seo-hub-lbl { font-size: 12px; font-weight: 750; color: var(--muted); }
    .seo-hub-pill { display: inline-flex; align-items: center; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: #fff; font-size: 12px; font-weight: 700; color: var(--text); transition: border-color 0.15s, background 0.15s; }
    .seo-hub-pill:hover { border-color: var(--brand); background: var(--brand-soft); color: var(--brand-dark); }
    .seo-hub-pill.ws { border-color: #efd6b8; background: var(--brand-soft); color: var(--brand-dark); }
    .seo-faq-wrap { margin-top: 32px; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; box-shadow: var(--shadow); }
    .seo-faq-wrap h2 { font-size: 17px; margin-bottom: 12px; }
    .seo-faq-list { display: grid; gap: 9px; }
    .seo-faq-item { border: 1px solid var(--line); border-radius: 12px; padding: 11px 14px; background: #faf8f5; }
    .seo-faq-item summary { font-size: 13.5px; font-weight: 750; cursor: pointer; color: var(--text); }
    .seo-faq-item p { margin-top: 7px; font-size: 13px; color: var(--muted); line-height: 1.58; }
    a { color: inherit; text-decoration: none; }
    button, input, select, textarea { font: inherit; }
    a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
    }
    .money, td.num, th.num, .retail-price, .hero-mini-price, .hero-stage-cap-price {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .container { max-width: 1280px; margin: 0 auto; padding: 0 24px; }
    @media (max-width: 640px) { .container { padding: 0 14px; } }
    .topbar {
      background: var(--brand);
      border-bottom: 1px solid rgba(255,255,255,0.12);
      font-size: 12.5px;
      font-weight: 500;
      text-align: center;
      padding: 7px 12px;
      color: #fff8e6;
      letter-spacing: 0.015em;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(253, 251, 246, 0.96);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid rgba(35, 63, 50, 0.1);
    }
    .nav-wrap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 10px;
      padding: 5px 0;
    }
    @media (min-width: 641px) {
      .nav-wrap { padding: 10px 0; gap: 10px 14px; }
    }
    .brand-box {
      order: 1;
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      min-width: 0;
      border: none;
      background: transparent;
      text-align: left;
      padding: 1px 0;
    }
    .brand-box > span.brand-meta { min-width: 0; display: block; }
    .brand-logo {
      width: 38px; height: 38px; border-radius: 12px;
      background: linear-gradient(135deg, #8c4f1e, #3f2e21);
      color: #fff; font-weight: 800; font-size: 15px;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 12px rgba(140, 79, 30, 0.22);
      flex-shrink: 0;
    }
    .brand-logo-img {
      width: 38px; height: 38px; border-radius: 50%; object-fit: cover;
      border: 1px solid var(--line); box-shadow: 0 2px 8px rgba(0,0,0,0.08); flex-shrink: 0;
      display: block;
    }
    @media (max-width: 640px) {
      .brand-box { flex: 1; }
      .brand-logo, .brand-logo-img { width: 32px; height: 32px; font-size: 13px; }
      header .domain-pill, header .brand-sub { display: none !important; }
    }
    .brand-title {
      font-size: 17px; font-weight: 800; letter-spacing: -0.02em;
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--text);
    }
    @media (max-width: 640px) {
      .brand-title { font-size: 15.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    }
    .domain-pill {
      font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
      background: var(--brand-soft); color: var(--brand-dark); border: 1px solid #f0d5b8;
    }
    .closed-store-panel {
      grid-column: 1 / -1; text-align: center; padding: 42px;
      border-color: #f0d5b8; background: #fffbf5; color: var(--fg);
    }
    .brand-sub { font-size: 11.5px; color: var(--muted); display: block; }
    .header-actions { order: 2; display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .nav-tabs {
      order: 3;
      width: 100%;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 4px;
      overflow-x: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
      padding-bottom: 0;
    }
    .nav-tabs::-webkit-scrollbar { display: none; }
    @media (min-width: 641px) {
      .nav-tabs { order: 2; width: auto; flex-wrap: wrap; overflow-x: visible; gap: 6px; padding-bottom: 0; }
      .header-actions { order: 3; }
    }
    .tab-btn {
      min-height: 34px; padding: 0 10px; border-radius: 10px; border: 1px solid transparent;
      background: transparent; color: var(--text); font-size: 12px; font-weight: 650;
      cursor: pointer; transition: all 0.16s ease; display: inline-flex; align-items: center; gap: 5px;
      white-space: nowrap; flex-shrink: 0;
    }
    @media (max-width: 640px) {
      .nav-tabs { flex-wrap: wrap; overflow-x: visible; gap: 4px; }
      .tab-btn { min-height: 32px; padding: 0 9px; font-size: 11.5px; }
    }
    @media (min-width: 641px) {
      .tab-btn { min-height: 38px; padding: 0 13px; font-size: 13px; }
    }
    .tab-btn:hover { background: var(--mist); color: var(--brand); }
    .tab-btn.active { background: var(--brand); color: #fff; }
    .tab-btn.wholesale.active { background: var(--brand); color: #fff; }
    .cart-btn {
      min-height: 36px; padding: 0 13px; border-radius: 999px; border: none;
      background: var(--brand); color: #fff; font-size: 12.5px; font-weight: 650;
      cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    @media (min-width: 641px) {
      .cart-btn { min-height: 38px; padding: 0 15px; font-size: 13px; }
    }
    .cart-btn:hover { background: var(--brand-dark); }
    .hero {
      padding: ${isBomocV7 && !isClosedInit ? '0' : '32px 0 26px'};
      background: ${isBomocV7 && !isClosedInit ? 'var(--bg)' : 'radial-gradient(circle at 0% 0%, rgba(245, 213, 172, 0.3), transparent 48%), radial-gradient(circle at 100% 100%, rgba(167, 214, 193, 0.22), transparent 46%), linear-gradient(135deg, #fbf9f5 0%, #f7f1e7 52%, #f2f6f3 100%)'};
      border-bottom: 1px solid var(--line);
    }
    @media (max-width: 640px) { .hero { padding: ${isBomocV7 && !isClosedInit ? '0' : '16px 0 14px'}; } }
    .hero-grid {
      display: grid; gap: 32px; grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); align-items: center;
    }
    .hero-grid > * { min-width: 0; }
    .hero-grid.single { grid-template-columns: minmax(0, 1fr); max-width: 760px; }
    @media (max-width: 960px) { .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 18px; } }
    .hero-badge {
      display: inline-flex; align-items: center; gap: 7px; max-width: 100%;
      padding: 5px 13px; border-radius: 999px; background: rgba(255,255,255,0.92);
      border: 1px solid #e4cbb0; color: #783f12; font-size: 12px; font-weight: 700;
      box-shadow: 0 2px 8px rgba(140, 79, 30, 0.06); margin-bottom: 11px;
    }
    .hero-badge svg { flex-shrink: 0; color: #8c4f1e; }
    .hero-badge span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .hero #heroMainGrid h1 {
      font-size: clamp(23px, 3vw, 38px); font-weight: 850; line-height: 1.18;
      letter-spacing: -0.022em; margin-bottom: 10px; color: #1c1917;
    }
    .hero-sub { color: #57534e; font-size: 15px; line-height: 1.62; max-width: 580px; margin-bottom: 14px; }
    @media (max-width: 640px) { .hero-sub { font-size: 13.5px; line-height: 1.54; margin-bottom: 10px; } }
    .hero-highlights {
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px 13px;
      margin-bottom: 15px; font-size: 12px; font-weight: 650; color: #3f3a36;
    }
    @media (max-width: 640px) { .hero-highlights { margin-bottom: 12px; gap: 4px 10px; } }
    .hero-hl-item { display: inline-flex; align-items: center; gap: 5px; }
    .hero-hl-item svg { flex-shrink: 0; }
    .hero-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .btn-primary {
      min-height: 42px; padding: 0 18px; border-radius: 999px; border: none; max-width: 100%;
      background: var(--brand); color: #fff; font-weight: 650; font-size: 13px; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      box-shadow: 0 8px 20px -8px rgba(35, 63, 50, 0.35); transition: background 0.18s ease, transform 0.18s ease;
    }
    .btn-primary:hover { background: var(--brand-dark); transform: translateY(-1px); }
    .btn-ws {
      min-height: 42px; padding: 0 15px; border-radius: 12px; max-width: 100%;
      border: 1.5px solid #d59b62; background: #fff8ee; color: #6f3d15;
      font-weight: 750; font-size: 12.5px; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
    }
    .btn-ws > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn-ws:hover { background: #fdefdc; border-color: #c28144; transform: translateY(-1px); }
    .btn-outline {
      min-height: 42px; padding: 0 14px; border-radius: 12px; max-width: 100%;
      border: 1px solid #dfd7cc; background: rgba(255,255,255,0.92); color: #292524;
      font-weight: 650; font-size: 12.5px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer;
      transition: background 0.18s ease, border-color 0.18s ease;
    }
    .btn-outline:hover { background: #fff; border-color: #c8bdb0; }
    .w-full { width: 100%; }
    .hero-showcase-card {
      border-radius: 20px; padding: 10px; border: 1px solid #e5ddd1;
      background: rgba(255, 255, 255, 0.92);
      box-shadow: 0 20px 44px -20px rgba(45, 33, 20, 0.18), 0 2px 8px rgba(28, 25, 23, 0.04);
    }
    .hero-cover-media {
      position: relative; display: block; width: 100%; padding: 0; text-align: left; cursor: pointer;
      border-radius: 14px; overflow: hidden; border: 1px solid rgba(28, 25, 23, 0.07);
      background: #efeae2;
    }
    .hero-cover-media img {
      width: 100%; aspect-ratio: 1196 / 518; object-fit: cover; display: block;
      transition: transform 0.45s ease;
    }
    .hero-cover-media:hover img { transform: scale(1.018); }
    .hero-stage-caption {
      position: absolute; right: 10px; bottom: 10px; padding: 4px 10px; border-radius: 999px;
      background: rgba(28, 25, 23, 0.76); color: #fff; font-size: 10.5px; font-weight: 700;
      backdrop-filter: blur(4px); pointer-events: none; transition: background 0.18s ease;
    }
    .hero-cover-media:hover .hero-stage-caption { background: #6f3d15; }
    .hero-stage-caption.fallback {
      left: 10px; border-radius: 11px; padding: 6px 12px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px;
    }
    .hero-stage-cap-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 750; }
    .hero-stage-cap-price { flex-shrink: 0; color: #fcd34d; font-weight: 800; }
    .hero-featured-strip.with-cover { margin-top: 8px; }
    .hero-featured-head {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 0 3px 4px; font-size: 11.5px; color: var(--muted);
    }
    .hero-featured-head span { font-weight: 750; color: #3f3a36; }
    .hero-featured-more {
      border: none; background: transparent; min-height: 32px; padding: 4px 8px; border-radius: 8px;
      font-size: 11.5px; font-weight: 700; color: #8c4f1e; cursor: pointer;
      display: inline-flex; align-items: center;
    }
    .hero-featured-more:hover { text-decoration: underline; background: #fbf4eb; color: #693811; }
    .hero-featured-grid {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
    }
    .hero-featured-grid.cols-1 { grid-template-columns: minmax(0, 1fr); }
    .hero-featured-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .hero-featured-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .hero-mini-item {
      min-height: 54px; padding: 6px 8px; border-radius: 12px;
      border: 1px solid #e8e0d5; background: #faf8f4; text-align: left; cursor: pointer;
      display: flex; align-items: center; gap: 7px; transition: all 0.18s ease;
    }
    .hero-mini-item:hover {
      background: #fff; border-color: #d59b62; transform: translateY(-1px);
      box-shadow: 0 6px 14px rgba(28, 25, 23, 0.06);
    }
    .hero-mini-item img {
      width: 40px; height: 40px; border-radius: 8px; object-fit: cover;
      flex-shrink: 0; border: 1px solid rgba(28, 25, 23, 0.07);
    }
    .hero-mini-meta { min-width: 0; flex: 1; }
    .hero-mini-name {
      font-size: 11px; font-weight: 750; color: #1c1917; line-height: 1.24;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
      overflow: hidden; white-space: normal;
    }
    .hero-mini-price { font-size: 11px; font-weight: 800; color: #8c4f1e; margin-top: 2px; }
    @media (max-width: 420px) {
      .hero-featured-grid.cols-3 { gap: 5px; }
      .hero-mini-item { padding: 5px; gap: 5px; }
      .hero-mini-item img { width: 32px; height: 32px; }
      .hero-mini-name { font-size: 10px; }
      .hero-mini-price { font-size: 10px; }
    }
    .hero-promise-grid {
      margin-top: 20px; padding-top: 16px; border-top: 1px solid rgba(214, 203, 188, 0.78);
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
    }
    @media (max-width: 860px) {
      .hero-promise-grid { grid-template-columns: 1fr; gap: 8px; margin-top: 14px; padding-top: 12px; }
    }
    .promise-card {
      background: rgba(255, 255, 255, 0.84); border: 1px solid #e6ddd0;
      border-radius: 14px; padding: 12px 14px; display: flex; gap: 10px; align-items: flex-start;
      transition: background 0.18s ease, border-color 0.18s ease;
    }
    @media (max-width: 640px) {
      .promise-card { padding: 9px 11px; }
      .promise-card p { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
    }
    .promise-card:hover { background: rgba(255, 255, 255, 0.96); border-color: #dacbb8; }
    .promise-icon {
      width: 34px; height: 34px; border-radius: 10px;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .promise-icon.craft { background: #fbf0df; color: #8c4f1e; }
    .promise-icon.ws { background: #e9f5ee; color: #1b6b50; }
    .promise-icon.safe { background: #edf3f8; color: #235784; }
    h2 { font-size: 18px; font-weight: 800; color: #1c1917; line-height: 1.3; }
    h3 { font-size: 14.5px; font-weight: 750; color: #1c1917; line-height: 1.35; }
    .promise-card h3 { font-size: 14.5px; margin-bottom: 2px; }
    .promise-card p { font-size: 12px; color: var(--muted); margin: 0; line-height: 1.48; }
    main { padding: 24px 0 48px; min-height: 60vh; scroll-margin-top: 94px; }
    .toolbar {
      background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
      padding: 14px; margin-bottom: 20px; box-shadow: var(--shadow);
      display: flex; flex-direction: column; gap: 12px;
    }
    .toolbar-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: space-between; align-items: center; }
    .toolbar-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .search-wrap { position: relative; flex: 1; min-width: 220px; max-width: 440px; }
    .search-input {
      width: 100%; height: 42px;
      border: 1px solid var(--line); border-radius: 11px; padding: 0 38px 0 14px; background: #fff; font-size: 13.5px;
    }
    .search-input::-webkit-search-cancel-button,
    .search-input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; display: none; }
    .v7-missing-banner {
      margin: 14px clamp(16px, 5.5vw, 112px) 0;
      padding: 14px 18px; border-radius: 14px;
      background: #f2f7ff; border: 1px solid #c9ddff; color: #1e3a5f;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px;
      font-size: 13.5px;
    }
    .v7-missing-banner a {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px;
      border-radius: 999px; background: #0068ff; color: #fff; font-weight: 600; text-decoration: none;
    }
    .search-clear {
      position: absolute; top: 50%; right: 5px; transform: translateY(-50%);
      width: 32px; height: 32px; border-radius: 8px; border: none; background: transparent;
      color: var(--muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-weight: 700;
    }
    .search-clear:hover { background: #f3efe9; color: var(--text); }
    .cat-filter-row {
      display: none; flex-wrap: wrap; gap: 6px; border-top: 1px solid var(--line); padding-top: 10px;
    }
    .cat-filter-row.visible { display: flex; }
    .mode-switch {
      display: inline-flex; background: #f3efe9; padding: 4px; border-radius: 11px; border: 1px solid var(--line);
    }
    .mode-switch button {
      min-height: 34px; padding: 0 13px; border: none; border-radius: 8px;
      background: transparent; font-size: 12.5px; font-weight: 700; cursor: pointer; color: var(--muted);
    }
    .mode-switch button.active { background: #fff; color: var(--text); box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .mode-switch button.ws-active { background: var(--brand); color: #fff; }
    .select-box { height: 40px; border-radius: 10px; border: 1px solid var(--line); padding: 0 12px; background: #fff; font-size: 12.5px; font-weight: 600; }
    .prod-grid {
      display: grid; gap: 18px; grid-template-columns: repeat(auto-fill, minmax(258px, 1fr));
    }
    .prod-card {
      background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
      overflow: hidden; display: flex; flex-direction: column; transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .prod-card:hover { transform: translateY(-3px); box-shadow: var(--shadow); }
    .prod-img-wrap {
      position: relative; aspect-ratio: 1 / 1; width: 100%; border: none; padding: 0;
      background: #f3efe9; overflow: hidden; cursor: pointer; display: block; text-align: left;
    }
    .prod-img-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.3s ease; }
    .prod-card:hover .prod-img-wrap img { transform: scale(1.04); }
    .badge-var {
      position: absolute; top: 10px; left: 10px; background: rgba(28,25,23,0.86); color: #fff;
      font-size: 10.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
    }
    .badge-ws {
      position: absolute; top: 10px; right: 10px; background: #fbbf24; color: #1c1917;
      font-size: 10.5px; font-weight: 800; padding: 3px 9px; border-radius: 999px;
      white-space: nowrap; font-variant-numeric: tabular-nums;
    }
    .prod-body { padding: 14px; display: flex; flex-direction: column; justify-content: space-between; flex: 1; gap: 12px; }
    .sku-line { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--muted); }
    .sku-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .stock-ok {
      color: var(--ok); font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .prod-title {
      font-size: 14.5px; font-weight: 750; line-height: 1.36; margin-top: 4px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .prod-title-btn {
      border: none; background: transparent; padding: 0; text-align: left; cursor: pointer;
      color: inherit; font: inherit; display: inline;
    }
    .prod-title-btn:hover { color: var(--accent); }
    .prod-var-txt { font-size: 12px; color: var(--brand-dark); font-weight: 650; margin-top: 3px; }
    .price-area { border-top: 1px solid var(--line); padding-top: 10px; }
    .retail-price { font-size: 18px; font-weight: 850; color: var(--accent); }
    .ws-hint { font-size: 11.5px; color: var(--brand-dark); margin-top: 2px; }
    .ws-mini-table {
      background: var(--brand-soft); border: 1px solid #efd6b8; border-radius: 10px;
      padding: 8px 10px; font-size: 11.5px; display: grid; gap: 3px;
    }
    .ws-mini-row { display: flex; justify-content: space-between; gap: 8px; }
    .card-actions { display: grid; grid-template-columns: 1fr 1.45fr; gap: 7px; margin-top: 10px; }
    .btn-sm-out {
      min-height: 38px; border-radius: 10px; border: 1px solid var(--line); background: #fff;
      font-size: 12px; font-weight: 650; cursor: pointer; padding: 0 10px;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    }
    .btn-sm-out:hover { background: #faf6f1; border-color: #d6c8b8; }
    .btn-sm-buy {
      min-height: 38px; border-radius: 10px; border: none; background: var(--brand); color: #fff;
      font-size: 12px; font-weight: 650; cursor: pointer; padding: 0 12px;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    }
    .btn-sm-buy:hover { background: var(--accent); }
    .tier-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); margin-bottom: 22px; }
    .tier-card { background: var(--card); border: 1.5px solid var(--line); border-radius: var(--radius); padding: 18px; }
    .tier-card.featured { border-color: var(--brand); background: #fffbf5; }
    .two-col { display: grid; gap: 22px; grid-template-columns: 1.35fr 1fr; align-items: start; }
    @media (max-width: 960px) { .two-col { grid-template-columns: 1fr; } }
    .panel { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; box-shadow: var(--shadow); }
    .panel-narrow { max-width: 560px; margin: 0 auto; }
    .panel h2 { font-size: 18px; font-weight: 800; margin-bottom: 6px; }
    .panel p.desc { font-size: 12.5px; color: var(--muted); margin-bottom: 14px; }
    .ws-desktop-table { overflow-x: auto; border: 1px solid var(--line); border-radius: 12px; }
    .ws-mobile-cards { display: none; gap: 12px; }
    @media (max-width: 640px) {
      .ws-desktop-table { display: none; }
      .ws-mobile-cards { display: grid; }
      .panel { padding: 15px; }
    }
    .ws-m-card {
      border: 1px solid var(--line); border-radius: 14px; padding: 12px; background: #fff;
      display: grid; gap: 10px;
    }
    .ws-m-head { display: flex; align-items: flex-start; gap: 10px; }
    .ws-m-head img { width: 48px; height: 48px; border-radius: 10px; object-fit: cover; border: 1px solid var(--line); flex-shrink: 0; }
    .ws-m-tiers {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;
      background: var(--brand-soft); border: 1px solid #efd6b8; border-radius: 10px; padding: 8px 6px; text-align: center;
    }
    .ws-m-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 10px 11px; border-bottom: 1px solid var(--line); text-align: left; }
    th { background: #f5f2ec; font-weight: 750; }
    td.num, th.num { text-align: right; }
    .ws-sim-box {
      background: var(--brand-soft); border: 1px solid #efd6b8; border-radius: 12px;
      padding: 10px 12px; font-size: 12px; margin-bottom: 12px;
    }
    .form-grid { display: grid; gap: 11px; grid-template-columns: 1fr 1fr; }
    @media (max-width: 600px) { .form-grid { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 4px; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 12px; font-weight: 700; color: var(--text); }
    .field input, .field textarea {
      border: 1px solid var(--line); border-radius: 10px; padding: 9px 12px; font-size: 13.5px; background: #fff; color: var(--text);
    }
    .contact-item {
      border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; background: #fff;
    }
    .contact-item.highlight { background: var(--brand-soft); border-color: #efd6b8; }
    .contact-item small { display: block; font-size: 11.5px; color: var(--muted); }
    .contact-item strong, .contact-item a { font-size: 14px; font-weight: 750; color: var(--text); }
    .lk-output { margin-top: 14px; }
    .modal-backdrop {
      position: fixed; inset: 0; z-index: 85; background: rgba(15, 23, 42, 0.62);
      backdrop-filter: blur(3px);
      display: none; align-items: center; justify-content: center; padding: 16px;
    }
    .modal-backdrop.open { display: flex; }
    .modal {
      background: #fff; border-radius: 20px; max-width: 680px; width: 100%;
      max-height: 91vh; overflow-y: auto; padding: 24px; position: relative; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.26);
    }
    .modal.modal-prod { max-width: 940px; padding: 24px 26px 22px; }
    .modal-cart { max-width: 540px; }
    @media (max-width: 640px) {
      .modal-backdrop { align-items: flex-end; padding: 0; }
      .modal { border-radius: 22px 22px 0 0 !important; max-height: 93dvh !important; padding: 16px 15px 0 !important; }
      .modal.modal-cart { padding: 18px 16px 22px !important; }
    }
    .modal-close {
      position: sticky; top: 0; float: right; z-index: 12; margin-left: 8px;
      width: 38px; height: 38px;
      border-radius: 50%; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.96); cursor: pointer; font-weight: 800;
      display: inline-flex; align-items: center; justify-content: center; color: var(--text); box-shadow: 0 2px 8px rgba(0,0,0,0.06);
    }
    .modal-close:hover { background: var(--brand-soft); border-color: var(--brand); color: var(--brand-dark); }
    .pd-layout {
      display: grid; gap: 22px; grid-template-columns: minmax(0, 1fr); clear: both;
    }
    @media (min-width: 768px) {
      .pd-layout { grid-template-columns: minmax(290px, 0.88fr) minmax(0, 1.12fr); align-items: start; gap: 26px; }
      .pd-gallery-col { position: sticky; top: 0; }
    }
    .pd-stage {
      position: relative; background: #f3efe9; border-radius: 16px; overflow: hidden;
      aspect-ratio: 1 / 1; border: 1px solid var(--line);
    }
    .pd-stage-img-btn {
      width: 100%; height: 100%; padding: 0; border: none; background: transparent; cursor: zoom-in; display: block;
    }
    .pd-stage-img-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .pd-nav-arrow {
      position: absolute; top: 50%; transform: translateY(-50%); z-index: 4;
      width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(28, 25, 23, 0.14);
      background: rgba(255, 255, 255, 0.92); color: var(--text); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.1);
    }
    .pd-nav-arrow:hover { background: #fff; border-color: var(--brand); color: var(--brand); }
    .pd-nav-arrow.prev { left: 10px; }
    .pd-nav-arrow.next { right: 10px; }
    .pd-counter-pill {
      position: absolute; bottom: 10px; left: 10px; z-index: 4;
      background: rgba(28, 25, 23, 0.78); color: #fff; font-size: 11.5px; font-weight: 700;
      padding: 4px 10px; border-radius: 999px; font-variant-numeric: tabular-nums;
    }
    .pd-zoom-pill {
      position: absolute; bottom: 10px; right: 10px; z-index: 4;
      background: rgba(255, 255, 255, 0.94); color: var(--text); border: 1px solid var(--line);
      font-size: 11.5px; font-weight: 700; min-height: 32px; padding: 0 11px; border-radius: 999px;
      cursor: pointer; display: inline-flex; align-items: center; gap: 5px; box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .pd-zoom-pill:hover { border-color: var(--brand); color: var(--brand-dark); }
    .modal-thumbs { display: flex; gap: 7px; overflow-x: auto; padding: 9px 2px 3px; scrollbar-width: thin; }
    .modal-thumb-btn {
      width: 56px; height: 56px; border-radius: 10px; overflow: hidden; border: 2px solid var(--line);
      padding: 0; background: #f3efe9; cursor: pointer; flex-shrink: 0; opacity: 0.76; transition: opacity 0.16s ease, border-color 0.16s ease;
    }
    .modal-thumb-btn:hover { opacity: 1; }
    .modal-thumb-btn.active { border-color: var(--brand); opacity: 1; box-shadow: 0 0 0 2px rgba(140, 79, 30, 0.18); }
    .modal-thumb-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .pd-quick-specs {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; margin-top: 10px;
    }
    .pd-trust-strip {
      display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px;
    }
    @media (max-width: 767px) {
      .pd-gallery-extra { display: none; }
    }
    .pd-spec-chip {
      background: #faf8f5; border: 1px solid var(--line); border-radius: 11px; padding: 8px 10px;
    }
    .pd-spec-chip small { display: block; font-size: 11px; color: var(--muted); font-weight: 600; margin-bottom: 1px; }
    .pd-spec-chip strong { display: block; font-size: 12px; color: var(--text); font-weight: 700; line-height: 1.35; }
    .pd-trust-badge {
      display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600;
      color: var(--ok); background: transparent; border: none; border-radius: 0; padding: 2px 0;
    }
    .pd-meta-row {
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-bottom: 6px;
      font-size: 12px; line-height: 1.4; color: #5e665c;
    }
    .pd-sku-pill {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; font-weight: 600;
      letter-spacing: 0.02em; background: transparent; color: #5c635a; border: none; border-radius: 0; padding: 0;
    }
    .pd-meta-sep { color: #c9c1b2; user-select: none; }
    .pd-stock-pill {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600;
      color: #7c4a1d; background: transparent; border: none; border-radius: 0; padding: 0;
    }
    .pd-stock-pill::before {
      content: ""; width: 6px; height: 6px; border-radius: 50%; background: #b86b28; flex-shrink: 0;
    }
    .pd-stock-pill.ready { color: #235742; }
    .pd-stock-pill.ready::before { background: #2e7d5b; }
    .pd-title { font-size: 20px; font-weight: 850; line-height: 1.28; color: var(--text); margin: 2px 0 6px; }
    .pd-lead { font-size: 13px; line-height: 1.55; color: var(--muted); margin-bottom: 10px; }
    .pd-price-panel {
      background: #faf8f5; border: 1px solid var(--line); border-radius: 14px; padding: 11px 13px; margin-bottom: 11px;
    }
    .pd-price-main { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
    .pd-price-now { font-size: 24px; font-weight: 850; color: var(--brand); font-variant-numeric: tabular-nums; }
    .pd-price-strike { font-size: 13px; color: var(--muted); text-decoration: line-through; margin-left: 6px; font-weight: 500; }
    .pd-ws-tier-grid {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; margin-top: 9px;
    }
    .pd-ws-tier-btn {
      text-align: left; border: 1px solid #e6d3bd; background: #fff; border-radius: 10px;
      padding: 7px 9px; cursor: pointer; transition: border-color 0.15s ease, background 0.15s ease;
    }
    .pd-ws-tier-btn:hover { border-color: var(--brand); background: var(--brand-soft); }
    .pd-ws-tier-btn.active { border-color: var(--brand); background: var(--brand-soft); box-shadow: inset 0 0 0 1px var(--brand); }
    .pd-ws-tier-btn small { display: block; font-size: 11px; color: var(--brand-dark); font-weight: 700; }
    .pd-ws-tier-btn strong { display: block; font-size: 12.5px; color: var(--text); font-weight: 800; font-variant-numeric: tabular-nums; }
    .var-chip-row { display: flex; flex-wrap: wrap; gap: 7px; margin: 6px 0 12px; }
    .var-chip {
      min-height: 38px; padding: 4px 12px 4px 6px; border-radius: 999px; border: 1px solid var(--line);
      background: #fff; font-size: 12px; font-weight: 700; cursor: pointer; color: var(--text);
      display: inline-flex; align-items: center; gap: 7px; transition: border-color 0.15s ease, background 0.15s ease;
    }
    .var-chip.no-thumb { padding: 4px 13px; }
    .var-chip:hover { border-color: var(--brand); background: var(--brand-soft); }
    .var-chip.active { background: var(--brand); border-color: var(--brand); color: #fff; }
    .var-chip-thumb { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; flex-shrink: 0; border: 1px solid rgba(0,0,0,0.08); background: #f3efe9; }
    .var-chip-price { font-size: 11px; font-weight: 600; opacity: 0.88; font-variant-numeric: tabular-nums; }
    .pd-tabs-nav {
      display: flex; gap: 4px; background: #f3efe9; padding: 4px; border-radius: 11px; margin-bottom: 10px; overflow-x: auto;
    }
    .pd-tab-btn {
      flex: 1; min-width: max-content; min-height: 34px; border: none; border-radius: 8px; background: transparent;
      font-size: 12px; font-weight: 700; color: var(--muted); padding: 5px 11px; cursor: pointer;
    }
    .pd-tab-btn.active { background: #fff; color: var(--text); box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .pd-tab-panel {
      border: 1px solid var(--line); border-radius: 13px; padding: 12px 14px; background: #fff; margin-bottom: 12px;
    }
    .pd-sec-block + .pd-sec-block { margin-top: 11px; padding-top: 10px; border-top: 1px dashed var(--line); }
    .pd-sec-heading { font-size: 13px; font-weight: 800; color: var(--brand-dark); margin-bottom: 6px; }
    .pd-bullet-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
    .pd-bullet-item {
      position: relative; padding-left: 14px; font-size: 12.5px; line-height: 1.52; color: var(--text);
    }
    .pd-bullet-item::before {
      content: ''; position: absolute; left: 0; top: 7px; width: 6px; height: 6px; border-radius: 50%; background: var(--brand);
    }
    .pd-bullet-item span { color: var(--muted); }
    .pd-cta-box {
      background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 11px 13px;
      display: grid; gap: 9px; margin-bottom: 12px;
    }
    .pd-share-row {
      display: grid; gap: 8px; margin-bottom: 6px;
    }
    @media (max-width: 640px) {
      .pd-right-col { display: flex; flex-direction: column; }
      .pd-cta-box {
        order: 10; position: sticky; bottom: 0; z-index: 10;
        margin: 8px -15px 0; border-radius: 0; border-left: none; border-right: none; border-bottom: none;
        padding: 9px 15px calc(11px + env(safe-area-inset-bottom));
        background: #ffffff; box-shadow: 0 -8px 20px rgba(0,0,0,0.08);
      }
      .pd-buy-label-full { display: none; }
      .pd-buy-label-compact { display: inline !important; }
    }
    .pd-buy-label-compact { display: none; }
    .pd-related-wrap {
      margin-top: 18px; padding-top: 15px; border-top: 1px solid var(--line); clear: both;
    }
    @media (max-width: 640px) { .pd-related-wrap { padding-bottom: 14px; } }
    .pd-related-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; margin-top: 9px;
    }
    .pd-rel-card {
      display: flex; align-items: center; gap: 10px; border: 1px solid var(--line); border-radius: 12px;
      padding: 8px 10px; background: #faf8f5; cursor: pointer; text-align: left; width: 100%;
    }
    .pd-rel-card:hover { border-color: var(--brand); background: var(--brand-soft); }
    .pd-rel-card img { width: 52px; height: 52px; border-radius: 9px; object-fit: cover; flex-shrink: 0; background: #eee; }
    .pd-zoom-backdrop {
      position: fixed; inset: 0; z-index: 95; background: rgba(12, 10, 9, 0.9);
      display: none; align-items: center; justify-content: center; padding: 20px;
    }
    .pd-zoom-backdrop.open { display: flex; }
    .pd-zoom-img { max-width: min(92vw, 860px); max-height: 86vh; border-radius: 14px; object-fit: contain; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
    .qty-stepper {
      display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line);
      border-radius: 10px; padding: 3px; background: #faf8f5;
    }
    .qty-btn {
      width: 36px; height: 36px; border-radius: 8px; border: 1px solid var(--line);
      background: #fff; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
    }
    .qty-btn.danger { color: #dc2626; border-color: transparent; background: transparent; }
    .qty-btn.danger:hover { background: #fef2f2; }
    .cart-line {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      min-width: 0; overflow: hidden;
      border: 1px solid var(--line); border-radius: 12px; padding: 8px 10px; font-size: 12.5px; background: #faf8f5;
    }
    .cart-line-thumb {
      width: 48px; height: 48px; border-radius: 9px; object-fit: cover; border: 1px solid var(--line); flex-shrink: 0; background: #eee;
    }
    .alert-ok {
      background: var(--ok-soft); border: 1px solid #99f6e4; color: #115e59;
      padding: 12px 14px; border-radius: 12px; font-size: 12.5px; margin-bottom: 12px;
    }
    .alert-amber {
      background: var(--brand-soft); border: 1px solid #efd6b8; color: #6f3d15;
      padding: 11px 13px; border-radius: 12px; font-size: 12px; margin-bottom: 12px;
    }
    .pay-choice {
      min-height: 40px; border-radius: 11px; border: 1px solid var(--line); background: #fff;
      font-size: 12px; font-weight: 650; cursor: pointer; padding: 6px 10px; color: var(--muted);
    }
    .pay-choice.active {
      border-color: var(--brand); background: var(--brand-soft); color: var(--brand-dark); font-weight: 750;
    }
    footer {
      background: #1e382d; border-top: none; padding: 38px 0 74px; font-size: 13px; color: #d6dfcf; margin-top: 40px;
    }
    .footer-grid { display: grid; gap: 24px 28px; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); }
    .footer-grid h3 { color: #fffaf1; font-size: 14.5px; font-weight: 700; margin-bottom: 10px; font-family: var(--lora); }
    .footer-grid a { color: #d6dfcf; transition: color 0.15s; }
    .footer-grid a:hover { color: #fff9eb; text-decoration: underline; text-underline-offset: 3px; }
    .footer-grid p { margin-bottom: 6px; line-height: 1.55; }
    .footer-brand-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; color: #fff9eb; }
    .footer-brand-row .v7-mark { color: #fff9eb; width: 34px; height: 34px; }
    .footer-note { margin-top: 6px; color: #c4d1be; }
    .link-btn {
      border: none; background: transparent; min-height: 30px; padding: 2px 0; color: #f6e3b7; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; text-align: left;
    }
    .link-btn:hover { text-decoration: underline; }
    .mobile-cart-bar {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 55;
      background: rgba(255, 255, 255, 0.98); border-top: 1px solid #e4cbb0;
      padding: 8px 14px calc(10px + env(safe-area-inset-bottom));
      box-shadow: 0 -8px 24px rgba(28, 25, 23, 0.12); backdrop-filter: blur(10px);
    }
    @media (min-width: 641px) { .mobile-cart-bar { display: none !important; } }
    .mobile-cart-hint {
      font-size: 11px; font-weight: 700; color: var(--brand-dark); margin-bottom: 5px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .mobile-cart-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .mobile-cart-cnt { font-size: 11px; color: var(--muted); }
    .mobile-cart-sum { font-size: 15px; font-weight: 850; color: var(--text); }
    .toast {
      position: fixed; bottom: 20px; right: 20px; z-index: 65;
      background: #1c1917; color: #fff; padding: 11px 14px; border-radius: 12px;
      font-size: 12.5px; font-weight: 650; box-shadow: 0 10px 30px rgba(0,0,0,0.25);
      display: none; max-width: 350px; align-items: center; justify-content: space-between; gap: 10px;
    }
    .toast.open { display: flex; }
    @media (max-width: 640px) {
      .toast { left: 12px; right: 12px; bottom: 92px; max-width: none; }
    }
    .v7-zalo-fab {
      position: fixed; right: 14px; bottom: 16px; z-index: 52;
      width: 44px; height: 44px; border-radius: 50%;
      background: #0068ff; color: #fff;
      display: inline-flex; align-items: center; justify-content: center;
      box-shadow: 0 6px 18px rgba(0, 104, 255, 0.28); border: 2px solid #fff;
      transition: transform 0.16s ease, background 0.16s ease;
    }
    .v7-zalo-fab:hover { background: #0052cc; transform: translateY(-2px); color: #fff; }
    body.has-zalo-fab .toast { bottom: 72px; }
    body.has-zalo-fab footer { padding-bottom: 92px; }
    @media (max-width: 640px) {
      .v7-zalo-fab { right: 12px; bottom: 14px; width: 42px; height: 42px; }
      body.has-mobile-bar .v7-zalo-fab { bottom: calc(92px + env(safe-area-inset-bottom)); }
      body.has-zalo-fab .toast { bottom: 148px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .v7-zalo-fab { transition: none; }
      .v7-zalo-fab:hover { transform: none; }
    }
    .contact-zalo-qr {
      display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 10px;
      padding: 12px; border-radius: 12px; background: #f2f7ff; border: 1px solid #c9ddff;
    }
    .contact-zalo-qr img {
      width: 112px; max-width: 100%; height: auto; border-radius: 10px;
      border: 1px solid #d7e5ff; background: #fff; display: block; flex-shrink: 0;
    }
    .zalo-qr-modal-box { max-width: 430px; padding: 22px; }
    .zalo-qr-modal-box h2 { font-family: var(--lora); font-size: 21px; color: #0b3b8c; margin: 0 0 10px; }
    .zalo-qr-stage { text-align: center; padding: 12px; border-radius: 14px; background: #f2f7ff; border: 1px solid #c9ddff; margin-bottom: 12px; }
    .zalo-qr-stage img { width: min(240px, 100%); height: auto; border-radius: 12px; border: 1px solid #d7e5ff; background: #fff; display: block; margin: 0 auto; }
    .zalo-qr-actions { display: grid; gap: 8px; margin-top: 12px; }
    .btn-zalo-primary {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      min-height: 44px; padding: 0 18px; border-radius: 999px; border: 1px solid #0068ff;
      background: #0068ff; color: #fff; font-weight: 650; font-size: 14px; cursor: pointer;
    }
    .btn-zalo-primary:hover { background: #0052cc; border-color: #0052cc; color: #fff; }
    .btn-zalo-outline {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      min-height: 42px; padding: 0 16px; border-radius: 999px; border: 1px solid #c6d3c4;
      background: #fff; color: var(--brand); font-weight: 600; font-size: 13.5px; cursor: pointer;
    }
    .btn-zalo-outline:hover { background: var(--brand-soft); }
    .zalo-qr-status { font-size: 12.5px; color: var(--brand); font-weight: 600; text-align: center; min-height: 18px; margin-top: 8px; }
    .zalo-qr-fallback { text-align: center; font-size: 12.5px; color: var(--muted); margin-top: 6px; }
    .zalo-qr-fallback button { border: none; background: transparent; color: #8c4f1e; font-weight: 650; cursor: pointer; text-decoration: underline; }
    .toast-cta {
      border: 1px solid rgba(255,255,255,0.3); background: var(--brand); color: #fff;
      border-radius: 8px; padding: 5px 10px; font-size: 11.5px; font-weight: 750; cursor: pointer; white-space: nowrap;
    }
    .hidden { display: none !important; }
    .banner-showcase { margin-bottom: 22px; display: grid; gap: 14px; }
    .banner-top-grid { display: grid; gap: 16px; grid-template-columns: 1fr 1fr; align-items: start; }
    .banner-top-grid.single { grid-template-columns: 1fr; }
    @media (max-width: 900px) { .banner-top-grid { grid-template-columns: 1fr; } }
    .banner-card {
      background: var(--card); border: 1px solid var(--line); border-radius: var(--radius);
      overflow: hidden; box-shadow: var(--shadow);
    }
    .carousel-stage { position: relative; width: 100%; aspect-ratio: 2 / 1; background: #f3efe9; overflow: hidden; }
    .carousel-slide {
      position: absolute; inset: 0; opacity: 0; pointer-events: none; transition: opacity 0.45s ease;
    }
    .carousel-slide.active { opacity: 1; pointer-events: auto; z-index: 2; }
    .carousel-slide img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .carousel-hit-btn {
      display: block; width: 100%; height: 100%; padding: 0; border: none; background: transparent; cursor: pointer;
    }
    .carousel-nav {
      position: absolute; top: 50%; transform: translateY(-50%); z-index: 5;
      width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.45);
      background: rgba(28,25,23,0.45); color: #fff; font-weight: 800; cursor: pointer;
      display: flex; align-items: center; justify-content: center; backdrop-filter: blur(4px);
    }
    .carousel-nav:hover { background: rgba(28,25,23,0.72); }
    .carousel-nav.prev { left: 10px; }
    .carousel-nav.next { right: 10px; }
    .carousel-bar {
      min-height: 38px; border-top: 1px solid var(--line); padding: 0 12px;
      display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--muted);
    }
    .carousel-dots { display: flex; align-items: center; }
    .carousel-dot {
      min-width: 32px; min-height: 32px; border: none; background: transparent; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; padding: 0;
    }
    .carousel-dot::after {
      content: ""; display: block; height: 8px; width: 8px; border-radius: 999px;
      background: #d6d0c7; transition: all 0.2s ease;
    }
    .carousel-dot.active::after { width: 20px; background: var(--brand); }
    .hotspot-stage { position: relative; width: 100%; background: #f3efe9; overflow: hidden; }
    .hotspot-stage img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .hotspot-zone {
      position: absolute; z-index: 4; border: 2px solid transparent; background: transparent;
      cursor: pointer; transition: all 0.18s ease;
    }
    .hotspot-zone:hover { background: rgba(0,0,0,0.05); border-color: rgba(251, 191, 36, 0.9); }
    .hotspot-pill {
      position: absolute; right: 8px; bottom: 8px; padding: 3px 9px; border-radius: 999px;
      background: rgba(28,25,23,0.8); color: #fff; font-size: 11px; font-weight: 700;
      white-space: nowrap; max-width: calc(100% - 10px); overflow: hidden; text-overflow: ellipsis;
      backdrop-filter: blur(4px); transition: transform 0.18s ease, background 0.18s ease;
      display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums;
    }
    @media (max-width: 520px) {
      .hotspot-pill { right: 5px; bottom: 5px; padding: 2px 6px; font-size: 9.5px; }
    }
    .hotspot-zone:hover .hotspot-pill { background: var(--brand); transform: scale(1.05); }
    .col-banner-grid { display: grid; gap: 12px; grid-template-columns: repeat(4, 1fr); }
    .col-banner-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
    .col-banner-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
    @media (max-width: 860px) { .col-banner-grid, .col-banner-grid.cols-3 { grid-template-columns: repeat(2, 1fr); gap: 10px; } }
    .col-banner-btn {
      display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 15px;
      border: 1px solid var(--line); background: var(--card); text-align: left; cursor: pointer;
      transition: all 0.18s ease;
    }
    @media (max-width: 420px) {
      .col-banner-btn { flex-direction: column; align-items: flex-start; gap: 8px; padding: 10px; }
      .col-banner-btn img { width: 48px !important; height: 48px !important; }
    }
    .col-banner-btn:hover { transform: translateY(-2px); border-color: #d99b66; box-shadow: var(--shadow); }
    .col-banner-btn.active { border-color: var(--brand); background: var(--brand-soft); box-shadow: 0 0 0 1px var(--brand); }
    .col-banner-btn img { width: 60px; height: 60px; border-radius: 11px; object-fit: cover; flex-shrink: 0; border: 1px solid var(--line); }
    .col-banner-title { font-size: 13.5px; font-weight: 800; color: var(--text); line-height: 1.25; }
    .col-banner-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
    .col-banner-sub.shopee { color: var(--brand); font-weight: 700; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body class="${isBomocV7 && !isClosedInit ? 'v7-mode' : ''}" id="top">
  <a href="#mainContent" class="v7-skip">Đến nội dung chính</a>
  <div class="topbar" id="announcementBar">${
    isBomocV7 && wsAllowedInit
      ? `<button type="button" onclick="switchTab('WHOLESALE')" style="border:none;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:9px;font-weight:400;">${v7SprigSvg}<span>Giá sỉ từ ${minWsQtyInit} sản phẩm · Gộp nhiều mẫu và màu</span>${v7ArrSvg}</button>`
      : isBomocV7 && !isClosedInit && safeInitZaloUrl
        ? `<a href="${escapeHtml(safeInitZaloUrl)}" target="_blank" rel="noopener noreferrer" style="color:inherit;display:inline-flex;align-items:center;gap:9px;font-weight:400;">${v7SprigSvg}<span>Mua sỉ liên hệ trực tiếp qua Zalo</span>${v7ArrSvg}</a>`
        : isBomocV7 && !isClosedInit
          ? `<button type="button" onclick="switchTab('CONTACT')" style="border:none;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:9px;font-weight:400;">${v7SprigSvg}<span>${escapeHtml(heroCopyInit.effectiveAnnouncementBar)}</span>${v7ArrSvg}</button>`
          : escapeHtml(heroCopyInit.effectiveAnnouncementBar)
  }</div>

  <header>
    <div class="container nav-wrap">
      <button type="button" class="v7-menu-btn" id="v7MenuBtn" aria-label="Mở menu" aria-expanded="false" onclick="toggleV7Menu()">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
      <button type="button" class="brand-box" onclick="switchTab('PRODUCTS')" aria-label="Trang chủ ${brandName}">
        <span id="brandLogoWrap">${
          v7BrandMarkSvg
            ? v7BrandMarkSvg
            : shopLogoUrl
              ? `<img src="${shopLogoUrl}" alt="${brandName}" referrerpolicy="no-referrer" class="brand-logo-img" />`
              : `<span class="brand-logo" id="brandLogoBox">${logoInitials}</span>`
        }</span>
        ${
          isBomocV7
            ? `<span class="v7-brand-txt"><span id="brandNameHdr">Bơ Mộc</span><small>DECOR</small></span>`
            : `<span class="brand-meta">
                <span class="brand-title">
                  <span id="brandNameHdr">${brandName}</span>
                  <span class="domain-pill" id="domainPill">${domain}</span>
                </span>
                <span class="brand-sub" id="brandSubHdr">${headerSub}</span>
              </span>`
        }
      </button>

      <nav class="nav-tabs" id="mainNavTabs" aria-label="Điều hướng chính">
        <button type="button" class="tab-btn active" id="tab-PRODUCTS" aria-current="page" onclick="closeV7Menu();switchTab('PRODUCTS')">
          <span>${isBomocV7 ? `Sản phẩm<span id="prodCountNav" class="sr-only">${snapshot.products.length}</span>` : `Sản phẩm (<span id="prodCountNav">${snapshot.products.length}</span>)`}</span>
        </button>
        ${
          isBomocV7 && !isClosedInit
            ? `<a class="v7-nav-link" href="/nguyen-lieu/" onclick="closeV7Menu()">Nguyên liệu</a>
        <a class="v7-nav-link" href="/huong-dan-lam-nen-sen/" onclick="closeV7Menu()">Hướng dẫn</a>
        <a class="v7-nav-link" href="/thu-vien/" onclick="closeV7Menu()">Thư viện</a>`
            : ''
        }
        <button type="button" class="tab-btn${isClosedInit ? ' hidden' : ''}" id="tab-GIFT_STUDIO" onclick="closeV7Menu();openGiftStudio('PAIR')">
          <span>Góc phối quà</span>
        </button>
        <button type="button" class="tab-btn wholesale${wsAllowedInit ? '' : ' hidden'}" id="tab-WHOLESALE" onclick="closeV7Menu();switchTab('WHOLESALE')">
          <span>${isBomocV7 ? 'Giá sỉ' : `Bảng Giá Sỉ <span id="wsNavBadge">${wsRangeLabel}</span>`}</span>
        </button>
        <button type="button" class="tab-btn" id="tab-CONTACT" onclick="closeV7Menu();switchTab('CONTACT')">
          <span>${isBomocV7 ? 'Liên hệ' : 'Liên hệ &amp; Xưởng'}</span>
        </button>
        <button type="button" class="tab-btn${isBomocV7 ? ' v7-hide-desk' : ''}" id="tab-TRACKING" onclick="closeV7Menu();switchTab('TRACKING')">
          <span>Tra cứu đơn</span>
        </button>
        ${
          isBomocV7 && !isClosedInit
            ? `<a class="v7-nav-link v7-hide-desk" href="/thu-vien/#da-luu" onclick="closeV7Menu()">Ý tưởng đã lưu</a>`
            : ''
        }
      </nav>

      <div class="header-actions">
        ${
          isBomocV7
            ? `<button type="button" class="v7-hdr-icon${isClosedInit ? ' hidden' : ''}" id="search7Btn" aria-label="Tìm kiếm" title="Tìm kiếm (Ctrl+K)" onclick="openSearchModal()">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16.5 16.5 5 5"/></svg>
              </button>
              <a class="v7-hdr-icon v7-hide-mob v7-likes" id="v7LikesBtn" href="/thu-vien/#da-luu" aria-label="Ý tưởng đã lưu" title="Ý tưởng đã lưu">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21C10 19 2 14 2 8.8A5.5 5.5 0 0 1 12 5.6a5.5 5.5 0 0 1 10 3.2C22 14 14 19 12 21Z"/></svg>
              </a>
              <button type="button" class="v7-hdr-icon" aria-label="Mở sổ dự tính / giỏ hàng" title="Giỏ hàng &amp; Sổ dự tính" onclick="openCartModal()">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14a1 1 0 0 1 1 1v17H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M4 19a2 2 0 0 1 2-2h14M9 3v9l2.5-2 2.5 2V3"/></svg>
                <b class="v7-bag-badge" id="cartCountBadge">0</b>
              </button>`
            : `<button type="button" class="v7-icon-btn${isClosedInit ? ' hidden' : ''}" id="search7Btn" aria-label="Tìm kiếm nhanh" title="Tìm kiếm nhanh (Ctrl+K)" onclick="openSearchModal()">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
              </button>
              <button type="button" class="cart-btn" onclick="openCartModal()">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
                <span>Giỏ hàng (<span id="cartCountBadge">0</span>)</span>
              </button>`
        }
      </div>
    </div>
  </header>

  <section class="hero" id="heroSection">
    ${v7StageHtml}
    ${v7CatsHtml}
    <div class="container">
      <div class="hero-grid${hasHeroVisualInit ? '' : ' single'}${isBomocV7 && !isClosedInit ? ' hidden' : ''}" id="heroMainGrid">
        <div>
          <div class="hero-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/></svg>
            <span id="heroBadge">${escapeHtml(snapshot.config.heroBadge)}</span>
          </div>
          ${
            isBomocV7 && !isClosedInit
              ? `<p id="heroTitle" style="font-size:28px;font-weight:700;">${heroTitle}</p>`
              : `<h1 id="heroTitle">${heroTitle}</h1>`
          }
          <p class="hero-sub" id="heroSubtitle">${heroSub}</p>

          <div class="hero-highlights">
            <span class="hero-hl-item">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#15803d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
              <span id="heroHighlight1">${escapeHtml(heroCopyInit.highlight1)}</span>
            </span>
            <span class="hero-hl-item">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8c4f1e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
              <span id="heroHighlight2">${escapeHtml(heroCopyInit.highlight2)}</span>
            </span>
            <span class="hero-hl-item">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0369a1" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
              <span id="heroHighlightWs">${escapeHtml(heroCopyInit.highlight3)}</span>
            </span>
          </div>

          <div class="hero-actions">
            <button type="button" id="heroOpenExploreBtn" class="btn-primary${isClosedInit ? ' hidden' : ''}" onclick="scrollToCatalog()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
              <span>Khám Phá Sản Phẩm</span>
            </button>
            <button type="button" id="heroClosedContactBtn" class="${isClosedInit ? 'btn-primary' : 'btn-outline hidden'}" onclick="switchTab('CONTACT')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              <span>Liên Hệ Cửa Hàng</span>
            </button>
            <button type="button" id="heroClosedTrackBtn" class="btn-ws${isClosedInit ? '' : ' hidden'}" onclick="switchTab('TRACKING')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><circle cx="11.5" cy="14.5" r="2.5"/><path d="M13.3 16.3 15 18"/></svg>
              <span>Tra Cứu Đơn Hàng</span>
            </button>
            <button type="button" id="heroWsBtn" class="btn-ws${wsAllowedInit ? '' : ' hidden'}" onclick="switchTab('WHOLESALE')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/></svg>
              <span>Bảng Giá Sỉ &amp; OEM <span id="heroWsRangeTxt">${wsRangeLabel}</span></span>
            </button>
            <a id="heroShopeeLink" href="${escapeHtml(snapshot.config.contact.shopeeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-outline${snapshot.config.contact.shopeeUrl ? '' : ' hidden'}">
              <span>Gian hàng Shopee</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
            </a>
          </div>
        </div>

        <div id="heroCoverWrap" class="${hasHeroVisualInit ? 'hero-showcase-card' : 'hidden'}">${heroCoverMediaHtml}${heroFeaturedStripHtml}</div>
      </div>

      <h2 class="sr-only">Cam kết chất lượng và chính sách cửa hàng</h2>
      <div class="hero-promise-grid">
        <div class="promise-card">
          <div class="promise-icon craft" id="heroCraftIconWrap">${
            heroCopyInit.craftIcon === 'FLAME' ? SVG_ICON_FLAME : SVG_ICON_SPARKLES
          }</div>
          <div>
            <h3 id="heroCraftPromiseTitle">${escapeHtml(heroCopyInit.craftPromiseTitle)}</h3>
            <p id="heroCraftPromiseDesc">${escapeHtml(heroCopyInit.craftPromiseDesc)}</p>
          </div>
        </div>

        <div class="promise-card">
          <div class="promise-icon ws" id="heroWsIconWrap">${
            wsAllowedInit ? SVG_ICON_BADGE_PCT : SVG_ICON_TRUCK
          }</div>
          <div>
            <h3 id="heroWsPromiseTitle">${escapeHtml(heroCopyInit.wsPromiseTitle)}</h3>
            <p id="heroWsPromiseDesc">${
              wsAllowedInit
                ? wsSummaryInit
                : `Miễn phí giao hàng toàn quốc đơn lẻ từ ${freeShipInitFmt} · Kiểm hàng trước khi nhận.`
            }</p>
          </div>
        </div>

        <div class="promise-card">
          <div class="promise-icon safe">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>
          </div>
          <div>
            <h3 id="heroSafePromiseTitle">${escapeHtml(heroCopyInit.safePromiseTitle)}</h3>
            <p id="heroSafePromiseDesc">${escapeHtml(heroCopyInit.safePromiseDesc)}</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <main class="container" id="mainContent">
    <div id="missingRouteBanner" class="v7-missing-banner hidden" role="status">
      <span id="missingRouteMsg">Không tìm thấy đường dẫn bạn vừa mở — mời bạn xem danh mục sản phẩm chính thức bên dưới.</span>
      ${safeInitZaloUrl ? `<a href="${escapeHtml(safeInitZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo báo giá ↗</a>` : ''}
    </div>
    <!-- TAB 1: PRODUCTS -->
    <section id="sec-PRODUCTS" aria-labelledby="catalogSectionTitle">
      <h2 id="catalogSectionTitle" class="sr-only">Danh mục sản phẩm chính thức</h2>
      <div id="shopeeBannerShowcase" class="banner-showcase hidden"></div>
      <div class="toolbar${isClosedInit ? ' hidden' : ''}${isBomocV7 && !isClosedInit ? ' v7-collapsed' : ''}" id="catalogToolbar">
        <div class="toolbar-row">
          <div class="search-wrap">
            <label for="searchInput" class="sr-only">Tìm kiếm sản phẩm</label>
            <input type="search" id="searchInput" name="q" aria-label="Tìm kiếm sản phẩm" class="search-input" placeholder="Tìm tên sản phẩm, màu hoặc mã SKU..." oninput="onSearchInput()" />
            <button type="button" id="searchClearBtn" class="search-clear hidden" aria-label="Xóa từ khóa tìm kiếm" onclick="clearSearchInput()">✕</button>
          </div>
          <div class="toolbar-controls">
            <div class="mode-switch${wsAllowedInit ? '' : ' hidden'}" id="modeSwitchWrap">
              <button type="button" id="modeRetailBtn" class="active" onclick="setPriceMode('RETAIL')">Giá Bán Lẻ</button>
              <button type="button" id="modeWsBtn" onclick="setPriceMode('WHOLESALE')">Hiển thị Giá Sỉ</button>
            </div>
            <label for="sortSelect" class="sr-only">Sắp xếp sản phẩm</label>
            <select id="sortSelect" name="sort" class="select-box" onchange="renderProducts()" aria-label="Sắp xếp sản phẩm">
              <option value="DEFAULT">Sắp xếp: Đề xuất</option>
              <option value="PRICE_ASC">Giá: Thấp → Cao</option>
              <option value="PRICE_DESC">Giá: Cao → Thấp</option>
            </select>
          </div>
        </div>
        <div id="catFilterRow" class="cat-filter-row"></div>
      </div>
      ${seoHubLinksHtml}
      ${
        isBomocV7 && !isClosedInit
          ? `<div class="v7-sec-pad" id="v7CatalogWrap">
              <div class="v7-cat-head">
                <div><div class="v7-over">Bộ sưu tập</div><h2>Gợi ý từ xưởng</h2></div>
                <div class="v7-types" role="group" aria-label="Lọc sản phẩm">
                  <button type="button" class="active" data-v7-type="all" onclick="setV7CatalogType('all')">Tất cả</button>
                  <button type="button" data-v7-type="hu" onclick="setV7CatalogType('hu')">Hũ và cốc</button>
                  <button type="button" data-v7-type="khay" onclick="setV7CatalogType('khay')">Khay và đế</button>
                  <button type="button" data-v7-type="nen" onclick="setV7CatalogType('nen')">Nến</button>
                  <button type="button" data-v7-type="decor" onclick="setV7CatalogType('decor')">Trang trí</button>
                  <button type="button" data-v7-type="nl" onclick="setV7CatalogType('nl')">Nguyên liệu</button>
                </div>
              </div>
              <div id="v7EditorialGrid" class="v7-tiles"></div>
              <div class="prod-grid hidden" id="productGrid" style="margin-top:16px;">${ssrProductCardsHtml}</div>
              <div style="text-align:center;margin-top:34px;">
                <button type="button" class="v7-more-btn" id="v7ToggleAllBtn" onclick="toggleV7FullCatalog()">Xem tất cả ${snapshot.products.length} phân loại <span aria-hidden="true">→</span></button>
              </div>
            </div>
            <section class="v7-editor" aria-label="Hướng dẫn làm nến hoa sen tại nhà">
              <a class="v7-making" href="/huong-dan-lam-nen-sen/?phat=1" aria-label="Xem clip làm nến hoa sen">
                <span class="v7-play-ring"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4 20 12 7 20Z"/></svg></span>
                <small class="v7-making-badge">00:48 · Clip minh họa</small>
              </a>
              <div class="v7-story">
                <div class="v7-over">Cùng làm tại nhà</div>
                <h2>Tự tay đúc<br /><em>một đóa sen</em></h2>
                <p>Từ lúc căn bấc đến khi gỡ cánh hoa khỏi khuôn, bạn có thể xem lại từng bước và chọn nguyên liệu ngay bên cạnh clip.</p>
                <a class="v7-pill" href="/huong-dan-lam-nen-sen/" style="width:fit-content;">Xem cách làm nến ${v7ArrSvg}</a>
                <a class="v7-story-link" href="/hoa-sen/">Xem mẫu sen làm sẵn ↗</a>
              </div>
            </section>
            <section class="v7-lib-sec" id="home-library" aria-label="Thư viện ý tưởng">
              <div class="v7-lib-head">
                <div><div class="v7-over">Thư viện ý tưởng</div><h2>Một phút cùng Bơ Mộc</h2></div>
                <div class="v7-lib-links">
                  <a href="/goc-thanh-pham/">Góc thành phẩm ↗</a>
                  <a href="/thu-vien/">Xem thư viện ↗</a>
                </div>
              </div>
              <div class="v7-lib-grid">
                <a class="v7-lib-tile" href="/huong-dan-lam-nen-sen/">
                  <div class="v7-lib-cover"><img src="/sf-v7/img/hoa-sen-hai-mau.jpg" loading="lazy" alt="Tự làm nến hoa sen" /><span class="v7-lib-time">▶ 0:48</span></div>
                  <span>Tự làm nến hoa sen</span>
                </a>
                <a class="v7-lib-tile" href="/thu-vien/#sen">
                  <div class="v7-lib-cover"><img src="/sf-v7/img/hero-sen-khay.jpg" style="object-position:88% center;" loading="lazy" alt="Một búp sen trên khay" /><span class="v7-lib-time">▶ 0:16</span></div>
                  <span>Một búp sen trên khay</span>
                </a>
                <a class="v7-lib-tile" href="/thu-vien/#dat">
                  <div class="v7-lib-cover"><img src="/sf-v7/img/hero-doi-hu.jpg" loading="lazy" alt="Cam đất và trắng mộc" /><span class="v7-lib-time">▶ 0:12</span></div>
                  <span>Cam đất và trắng mộc</span>
                </a>
                <a class="v7-lib-tile" href="/thu-vien/#hoa">
                  <div class="v7-lib-cover"><img src="/sf-v7/img/promo-khay.jpg" loading="lazy" alt="Hoa sen bên khay nhỏ" /><span class="v7-lib-time">▶ 0:16</span></div>
                  <span>Hoa sen bên khay nhỏ</span>
                </a>
              </div>
            </section>
            <section class="v7-feature" aria-label="Góc phối quà hai màu">
              <div class="v7-still">
                <img src="/sf-v7/img/promo-khay.jpg" loading="lazy" alt="Khay đựng đồ nhỏ thủ công" />
                <img src="/sf-v7/img/promo-nen.jpg" loading="lazy" alt="Nến bơ thủ công dịu ấm" />
              </div>
              <div>
                <div class="v7-over">Góc phối quà</div>
                <h2>Đặt hai màu cạnh nhau</h2>
                <p>Hũ kem bơ hợp với khay be hay khay đen? Thử phối màu trực tiếp, đổi từng phân loại rồi so giá cho một bộ hoặc nhiều phần quà.</p>
                <div class="v7-feature-btns">
                  <button type="button" class="btn-primary" onclick="openGiftStudio('PAIR')">Phối thử một bộ →</button>
                  <button type="button" class="v7-feature-link" onclick="openGiftStudio('BUDGET')">Tìm theo ngân sách</button>
                </div>
              </div>
            </section>
            <div class="v7-promise-band" aria-label="Cam kết từ xưởng">
              <button type="button" onclick="toggleV7FullCatalog()">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 3 3m1-7 3 3"/></svg>
                <span><strong>Số đo từng mẫu</strong><small>Xem cả lòng hũ và lòng khay</small></span>
              </button>
              ${
                wsAllowedInit
                  ? `<button type="button" onclick="switchTab('WHOLESALE')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5-10-5zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>
                <span><strong>Giá sỉ từ ${minWsQtyInit} món</strong><small>Gộp nhiều mẫu và màu tùy ý</small></span>
              </button>`
                  : safeInitZaloUrl
                    ? `<a href="${escapeHtml(safeInitZaloUrl)}" target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <span><strong>Mua sỉ qua Zalo</strong><small>Nhắn Zalo báo giá riêng ↗</small></span>
              </a>`
                    : `<button type="button" onclick="switchTab('CONTACT')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <span><strong>Đặt số lượng lớn</strong><small>Liên hệ xưởng báo giá riêng</small></span>
              </button>`
              }
              <button type="button" onclick="switchTab('CONTACT')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 2.5 7v10L12 22l9.5-5V7zM2.5 7l9.5 5 9.5-5M12 12v10M7 4.7 16.5 10v4"/></svg>
                <span><strong>Đổi hàng nứt vỡ</strong><small>Trong 7 ngày nếu do vận chuyển</small></span>
              </button>
            </div>`
          : ''
      }
      ${isBomocV7 && !isClosedInit ? '' : `<div class="prod-grid" id="productGrid">${ssrProductCardsHtml}</div>`}
      ${seoFaqSectionHtml}
    </section>

    <!-- TAB 1B: GIFT STUDIO (Stage 2: Phối màu bộ quà & Tìm quà vừa ngân sách) -->
    <section id="sec-GIFT_STUDIO" class="hidden" aria-labelledby="giftStudioHeading">
      <div class="panel">
        <div class="gs-head">
          <div>
            <h2 id="giftStudioHeading">Góc Phối Quà &amp; Tìm Theo Ngân Sách</h2>
            <p>Tính toán trực tiếp từ bảng giá hiện hành tại cửa hàng.</p>
          </div>
          <div class="gs-switch" role="tablist" aria-label="Chế độ chọn quà">
            <button type="button" role="tab" id="gsTabPair" class="active" aria-selected="true" onclick="setGiftStudioMode('PAIR')">Phối màu bộ quà</button>
            <button type="button" role="tab" id="gsTabBudget" aria-selected="false" onclick="setGiftStudioMode('BUDGET')">Tìm theo ngân sách</button>
          </div>
        </div>
        <div id="gsPairPane"></div>
        <div id="gsBudgetPane" class="hidden"></div>
      </div>
    </section>

    <!-- TAB 2: WHOLESALE -->
    <section id="sec-WHOLESALE" class="hidden">
      <div class="tier-grid" id="tierCardsGrid"></div>
      <div class="two-col">
        <div class="panel">
          <h2>Bảng Báo Giá Sỉ Niêm Yết Theo Từng Mã SKU</h2>
          <p class="desc" id="wsPolicyText">${escapeHtml(snapshot.config.wholesalePolicyNote)}</p>
          <div class="ws-mobile-cards" id="wsMobileCards"></div>
          <div class="ws-desktop-table">
            <table>
              <thead id="wsTableHead"></thead>
              <tbody id="wsTableBody"></tbody>
            </table>
          </div>
        </div>

        <div class="panel">
          <h2>Đăng Ký Nhận Báo Giá Sỉ &amp; Gia Công Quà Tặng (OEM)</h2>
          <p class="desc" id="oemNoteText">${escapeHtml(snapshot.config.oemCustomNote)}</p>
          <div id="wsSuccessAlert" class="alert-ok hidden" role="status" aria-live="polite"></div>
          <div id="wsSimBox" class="ws-sim-box"></div>
          <form id="wholesaleForm" onsubmit="submitWholesaleForm(event)" class="form-grid">
            <div class="field">
              <label for="wsName">Họ và tên người liên hệ *</label>
              <input id="wsName" name="wsName" autocomplete="name" required placeholder="Chị Minh Anh" />
            </div>
            <div class="field">
              <label for="wsPhone">Số điện thoại / Zalo *</label>
              <input id="wsPhone" name="wsPhone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="VD: 09xx xxx xxx" />
            </div>
            <div class="field">
              <label for="wsShop">Tên Shop / Spa / Doanh nghiệp</label>
              <input id="wsShop" name="companyOrShopName" autocomplete="organization" placeholder="An Nhiên Spa / Công ty..." />
            </div>
            <div class="field">
              <label for="wsQty">Số lượng dự kiến (SP)</label>
              <input id="wsQty" name="estimatedQty" type="number" inputmode="numeric" min="${minWsQtyInit}" value="${Math.max(minWsQtyInit, 30)}" oninput="updateWsSimulator()" />
            </div>
            <div class="field full">
              <label for="wsAddr">Tỉnh / Thành phố nhận hàng</label>
              <input id="wsAddr" name="wsAddress" autocomplete="address-level1" placeholder="TP.HCM, Hà Nội, Đà Nẵng..." />
            </div>
            <div class="field full">
              <label for="wsEmail">Email nhận bảng giá (tùy chọn)</label>
              <input id="wsEmail" name="wsEmail" type="email" inputmode="email" autocomplete="email" placeholder="purchasing@company.vn" />
            </div>
            <div class="field full">
              <label for="wsNote">Mẫu sản phẩm quan tâm / Yêu cầu đóng hộp quà riêng</label>
              <textarea id="wsNote" name="wsNote" rows="3" placeholder="VD: Báo giá 50 hộp nến bơ 50 viên + 50 chân nến Hoa Sen trắng..."></textarea>
            </div>
            <div class="field full">
              <button type="submit" class="btn-ws w-full" id="wsSubmitBtn">
                Gửi Yêu Cầu Nhận Bảng Giá Sỉ Chính Thức
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>

    <!-- TAB 3: CONTACT -->
    <section id="sec-CONTACT" class="hidden">
      <div class="two-col">
        <div class="panel">
          <h2>Thông Tin Liên Hệ &amp; Xưởng Sản Xuất</h2>
          <p class="desc">${wsAllowedInit ? 'Kết nối trực tiếp với xưởng chế tác và bộ phận chăm sóc khách hàng lẻ / đại lý sỉ.' : 'Kết nối trực tiếp với xưởng chế tác để được tư vấn chọn mẫu và đặt hàng số lượng lớn (08:30 – 21:00).'}</p>
          <div id="contactDetailsList"></div>
        </div>
        <div class="panel">
          <h2>Gửi Tin Nhắn Tư Vấn Trực Tuyến</h2>
          <p class="desc">Yêu cầu của bạn được tiếp nhận tức thì — đội ngũ tư vấn sẽ phản hồi trực tiếp qua SĐT/Zalo trong giờ làm việc.</p>
          <div id="ctSuccessAlert" class="alert-ok hidden" role="status" aria-live="polite"></div>
          <form onsubmit="submitContactForm(event)" class="form-grid">
            <div class="field">
              <label for="ctName">Họ và tên *</label>
              <input id="ctName" name="contactName" autocomplete="name" required placeholder="Nguyễn Thanh Hà" />
            </div>
            <div class="field">
              <label for="ctPhone">Số điện thoại / Zalo *</label>
              <input id="ctPhone" name="contactPhone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="VD: 09xx xxx xxx" />
            </div>
            <div class="field">
              <label for="ctTopic">Chủ đề cần hỗ trợ</label>
              <select id="ctTopic" name="contactTopic" class="select-box" style="height:40px;width:100%;">
                <option value="Tư vấn mua lẻ & chọn mẫu">Tư vấn mua lẻ &amp; chọn mẫu</option>
                <option value="${wsAllowedInit ? 'Báo giá sỉ đại lý / Spa' : 'Báo giá số lượng lớn / Spa'}">${wsAllowedInit ? 'Báo giá sỉ đại lý / Spa' : 'Báo giá số lượng lớn / Spa'}</option>
                <option value="Đặt gia công quà tặng doanh nghiệp (OEM)">Đặt gia công quà tặng doanh nghiệp (OEM)</option>
                <option value="Hỗ trợ đơn hàng & đổi trả">Hỗ trợ đơn hàng &amp; đổi trả</option>
              </select>
            </div>
            <div class="field">
              <label for="ctEmail">Email (tùy chọn)</label>
              <input id="ctEmail" name="contactEmail" type="email" inputmode="email" autocomplete="email" placeholder="ban@email.com" />
            </div>
            <div class="field full">
              <label for="ctMsg">Nội dung cần tư vấn *</label>
              <textarea id="ctMsg" name="contactMessage" rows="4" required placeholder="Nhập câu hỏi, mẫu sản phẩm hoặc số lượng bạn quan tâm..."></textarea>
            </div>
            <div class="field full">
              <button type="submit" class="btn-primary w-full" id="ctSubmitBtn">
                Gửi Liên Hệ Tới Cửa Hàng
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>

    <!-- TAB 4: TRACKING -->
    <section id="sec-TRACKING" class="hidden">
      <div class="panel panel-narrow">
        <h2>${wsAllowedInit ? 'Tra Cứu Đơn Hàng &amp; Yêu Cầu Báo Giá Sỉ' : 'Tra Cứu Đơn Hàng &amp; Yêu Cầu Liên Hệ'}</h2>
        <p class="desc">${wsAllowedInit ? 'Nhập mã đơn (VD: BM-WEB-... hoặc BM-SI-...) kèm số điện thoại đặt hàng để xem trạng thái.' : 'Nhập mã đơn (VD: BM-WEB-...) kèm số điện thoại đặt hàng để xem trạng thái.'}</p>
        <form onsubmit="submitLookup(event)" class="form-grid">
          <div class="field full">
            <label for="lkCode">Mã đơn hàng / Mã yêu cầu *</label>
            <input id="lkCode" name="lookupCode" autocomplete="off" required placeholder="VD: BM-WEB-261127-1234" />
          </div>
          <div class="field full">
            <label for="lkPhone">Số điện thoại đặt hàng (hoặc 4 số cuối) *</label>
            <input id="lkPhone" name="lookupPhone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="Nhập SĐT đặt hàng hoặc 4 số cuối" />
          </div>
          <div class="field full">
            <button type="submit" class="btn-primary w-full" id="lkBtn">Tra cứu ngay</button>
          </div>
        </form>
        <div id="lkOutput" class="lk-output" role="status" aria-live="polite"></div>
      </div>
    </section>
  </main>

  <footer>
    <h2 class="sr-only">Thông tin chân trang cửa hàng</h2>
    <div class="container footer-grid">
      <div>
        <div class="footer-brand-row">${v7BrandMarkSvg}${
          isBomocV7
            ? `<span class="v7-brand-txt" style="color:#fff9eb;"><span id="footerBrand">Bơ Mộc</span><small style="color:#d6dfcf;">DECOR</small></span>`
            : `<h3 id="footerBrand" style="margin:0;">${brandName}</h3>`
        }</div>
        <p id="footerWorkshop" style="margin-top:8px;">${escapeHtml(snapshot.brand.workshopName)}</p>
        <p class="footer-note">Hũ, khay và nến thủ công từ xưởng tại TP. Hồ Chí Minh.</p>
      </div>
      <div>
        <h3>Chọn quà</h3>
        <p><a href="/" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();switchTab('PRODUCTS');}">Tất cả sản phẩm</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=PAIR" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openGiftStudio('PAIR');}">Thử phối màu</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=BUDGET" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openGiftStudio('BUDGET');}">Quà theo ngân sách</a></p>
        <p id="footerWsRow" class="${snapshot.config.wholesaleEnabled === false ? 'hidden' : ''}"><a href="/bang-gia-si/" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();switchTab('WHOLESALE');}">Bảng giá sỉ</a></p>
      </div>
      ${
        isBomocV7 && !isClosedInit
          ? `<div>
        <h3>Cùng làm tại nhà</h3>
        <p><a href="/huong-dan-lam-nen-sen/">Làm nến hoa sen</a></p>
        <p><a href="/nguyen-lieu/">Nguyên liệu &amp; dụng cụ</a></p>
        <p><a href="/thu-vien/">Thư viện ý tưởng</a></p>
        <p><a href="/goc-thanh-pham/">Góc thành phẩm</a></p>
        <p><a href="/hoa-sen/">Mẫu hoa sen</a></p>
      </div>`
          : ''
      }
      <div>
        <h3>Liên hệ xưởng</h3>
        <p class="${safeInitZaloUrl ? '' : 'hidden'}" id="footerZaloColWrap"><a id="footerZaloCol" href="${escapeHtml(safeInitZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo trực tiếp ↗</a></p>
        ${footerHotlineHtml}
        <p><a href="/lien-he/" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();switchTab('CONTACT');}">Hỏi xưởng &amp; Gia công OEM</a></p>
        <p><a href="/?tab=TRACKING" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();switchTab('TRACKING');}">Tra cứu đơn hàng</a></p>
      </div>
      <div class="v7-end">
        <a class="v7-end-brand" href="https://${domain}/">${brandName}</a>
        <span class="${safeInitZaloUrl ? '' : 'hidden'}" id="footerZaloWrap"><a id="footerZalo" href="${escapeHtml(safeInitZaloUrl)}" target="_blank" rel="noopener noreferrer">Zalo&nbsp;↗</a></span>
        <span class="${snapshot.config.contact.shopeeUrl ? '' : 'hidden'}" id="footerShopeeWrap"><a id="footerShopee" href="${escapeHtml(snapshot.config.contact.shopeeUrl)}" target="_blank" rel="noopener">Shopee&nbsp;↗</a></span>
        <span class="${snapshot.config.contact.facebookUrl ? '' : 'hidden'}" id="footerFacebookWrap"><a id="footerFacebook" href="${escapeHtml(snapshot.config.contact.facebookUrl || '')}" target="_blank" rel="noopener">Facebook&nbsp;↗</a></span>
        <span class="${snapshot.config.contact.tiktokUrl ? '' : 'hidden'}" id="footerTiktokWrap"><a id="footerTiktok" href="${escapeHtml(snapshot.config.contact.tiktokUrl || '')}" target="_blank" rel="noopener">TikTok&nbsp;↗</a></span>
        <a href="#top">Về đầu trang&nbsp;↑</a>
      </div>
    </div>
  </footer>

  <!-- Quick Search Modal (v7 #search7Modal) -->
  <div class="modal-backdrop" id="search7Modal" role="dialog" aria-modal="true" aria-labelledby="search7Title" aria-hidden="true" onclick="if(event.target===this)closeSearchModal()">
    <div class="modal" style="max-width:600px;">
      <button type="button" class="modal-close" aria-label="Đóng tìm kiếm" onclick="closeSearchModal()">✕</button>
      <h2 id="search7Title" style="font-family:var(--lora);font-size:24px;color:var(--brand);margin-bottom:2px;">Bạn đang tìm gì?</h2>
      <p style="font-size:12.5px;color:var(--muted);">Tìm theo tên sản phẩm, màu sắc, mã SKU hoặc hướng dẫn (VD: hũ sen, khay be, hướng dẫn, nguyên liệu).</p>
      <div class="v7-s7-input-wrap">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#556157" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="search7Input" placeholder="Thử tìm hũ sen, khay oval, hướng dẫn, khuôn..." autocomplete="off" oninput="renderSearchModalResults()" onkeydown="onSearchModalKeydown(event)" aria-label="Tìm kiếm nhanh sản phẩm và hướng dẫn" />
      </div>
      <div id="search7Results" class="v7-s7-results"></div>
    </div>
  </div>

  <!-- Mobile Sticky Bottom Cart & Wholesale Progress Bar (< 640px) -->
  <div id="mobileCartBar" class="mobile-cart-bar hidden" role="region" aria-label="Tóm tắt giỏ hàng nhanh">
    <div id="mobileCartHint" class="mobile-cart-hint"></div>
    <div class="mobile-cart-row">
      <div>
        <div class="mobile-cart-cnt" id="mobileCartCountTxt">0 sản phẩm</div>
        <div class="money mobile-cart-sum" id="mobileCartTotalTxt">0 ₫</div>
      </div>
      <button type="button" class="cart-btn" onclick="openCartModal()">Xem giỏ &amp; Đặt mua →</button>
    </div>
  </div>

  <!-- Product Detail Modal -->
  <div class="modal-backdrop" id="prodModal" role="dialog" aria-modal="true" aria-labelledby="prodModalTitle" aria-hidden="true" onclick="if(event.target===this)closeProdModal()">
    <div class="modal modal-prod" id="prodModalContent"></div>
  </div>

  <!-- Product Image Lightbox Zoom -->
  <div class="pd-zoom-backdrop" id="prodZoomModal" role="dialog" aria-modal="true" aria-label="Phóng lớn hình ảnh sản phẩm" aria-hidden="true" onclick="if(event.target===this)closeZoomModal()">
    <button type="button" class="pd-nav-arrow prev" id="prodZoomPrevBtn" aria-label="Ảnh trước" onclick="stepModalImg(-1)">‹</button>
    <img id="prodZoomImg" class="pd-zoom-img" src="" alt="" />
    <button type="button" class="pd-nav-arrow next" id="prodZoomNextBtn" aria-label="Ảnh tiếp theo" onclick="stepModalImg(1)">›</button>
    <button type="button" class="modal-close" style="position:fixed;top:18px;right:18px;" aria-label="Đóng phóng lớn ảnh" onclick="closeZoomModal()">✕</button>
  </div>

  <!-- Cart & Checkout Modal -->
  <div class="modal-backdrop" id="cartModal" role="dialog" aria-modal="true" aria-labelledby="cartModalTitle" aria-hidden="true" onclick="if(event.target===this)closeCartModal()">
    <div class="modal modal-cart" id="cartModalContent"></div>
  </div>

  <!-- Zalo QR Direct Contact Modal -->
  <div class="modal-backdrop" id="zaloQrModal" role="dialog" aria-modal="true" aria-labelledby="zaloQrModalTitle" aria-hidden="true" style="z-index:95;" onclick="if(event.target===this)closeZaloQrModal()">
    <div class="modal zalo-qr-modal-box">
      <button type="button" class="modal-close" aria-label="Đóng hộp thoại Zalo" onclick="closeZaloQrModal()">✕</button>
      <h2 id="zaloQrModalTitle">Liên hệ Zalo${isBomocV7 ? ' · Thái Mỹ' : ''}</h2>
      ${
        isBomocV7
          ? `<div class="zalo-qr-stage"><img src="/sf-v7/img/zalo-qr.jpg" alt="Mã QR danh thiếp Zalo Thái Mỹ — Bơ Mộc Decor" width="240" height="303" /></div>`
          : ''
      }
      <p style="font-size:13px;color:var(--muted);text-align:center;margin:0;">${isBomocV7 ? 'Mở Zalo quét mã trên điện thoại, tải ảnh QR để quét trong Zalo PC, hoặc nhấn nút dưới để mở ứng dụng.' : 'Nhấn nút dưới để mở ứng dụng Zalo hoặc sao chép liên kết Zalo QR.'}</p>
      <div class="zalo-qr-actions">
        <a class="btn-zalo-primary" id="zaloOpenAppBtn" href="${escapeHtml(initZaloAppScheme || '#')}">Mở ứng dụng Zalo ↗</a>
        ${isBomocV7 ? `<a class="btn-zalo-outline" href="/sf-v7/img/zalo-qr.jpg" download="zalo-thai-my-bomoc-decor.jpg">Tải ảnh mã QR</a>` : ''}
        <button type="button" class="btn-zalo-outline" onclick="copyZaloQrLink()">Sao chép link Zalo QR</button>
      </div>
      <div class="zalo-qr-status" id="zaloQrStatus" role="status" aria-live="polite"></div>
      <p class="zalo-qr-fallback"><button type="button" onclick="closeZaloQrModal();switchTab('CONTACT');">Hoặc gửi tin nhắn trực tiếp trên web →</button></p>
    </div>
  </div>

  <div class="toast" id="toastBox" role="status" aria-live="polite"></div>

  <a id="floatingZaloBtn" class="v7-zalo-fab${safeInitZaloUrl ? '' : ' hidden'}" href="${escapeHtml(safeInitZaloUrl || '#')}" target="_blank" rel="noopener noreferrer" aria-label="Liên hệ Zalo trực tiếp" title="Nhắn Zalo trực tiếp"><svg width="34" height="18" viewBox="0 0 38 18" aria-hidden="true"><text x="19" y="13.5" text-anchor="middle" fill="#fff" font-family="Be Vietnam Pro,Arial,sans-serif" font-size="13.5" font-weight="800" letter-spacing="-0.02em">Zalo</text></svg></a>

  <script>
    window.__OPENVN_STOREFRONT_BOOTSTRAP__ = ${jsonBootstrap};
    var COUNTER_DEV_ID = '${safeCounterDevId}';
    var COUNTER_UTC_OFFSET = ${safeCounterUtcOffset};
    var COUNTER_BOT_RE = /headlesschrome|phantomjs|playwright|puppeteer|selenium|webdriver|cypress|lighthouse/i;
    var STATE = {
      data: window.__OPENVN_STOREFRONT_BOOTSTRAP__,
      tab: 'PRODUCTS',
      priceMode: 'RETAIL',
      selectedCat: 'ALL',
      selectedCollectionId: 'ALL',
      carouselIdx: 0,
      carouselPaused: false,
      v7SlideIdx: 0,
      v7Paused: false,
      gsMode: 'PAIR',
      gsJarId: '',
      gsTrayId: '',
      gsBatch: 1,
      gsBudgetLimit: 100000,
      gsBudgetQty: 10,
      gsBudgetWrap: 0,
      gsBudgetSort: 'BEST',
      v7CatType: 'all',
      v7ShowAll: false,
      v7SwatchSel: {},
      heroShowcase: [],
      paymentMethod: 'COD',
      cart: [],
      cartHydratedKey: null,
      pendingSku: '',
      modalProdId: '',
      modalImgIdx: 0,
      modalQty: 1,
      modalTab: 'OVERVIEW',
      zoomOpen: false,
      lastFocusedEl: null,
      lastTrackedPage: '',
      checkoutDraft: { name: '', phone: '', addr: '', note: '' },
      completedOrder: null
    };

    function prefersReducedMotionClient() {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function fmtVND(n) {
      return Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' ₫';
    }
    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function jsAttr(s) {
      var jsEsc = String(s == null ? '' : s)
        .replace(/\\\\/g, '\\\\\\\\')
        .replace(/'/g, "\\\\'")
        .replace(/\\r/g, '\\\\r')
        .replace(/\\n/g, '\\\\n')
        .replace(/\\u2028/g, '\\\\u2028')
        .replace(/\\u2029/g, '\\\\u2029');
      return esc(jsEsc);
    }
    function calcWsPrice(retail, pct) {
      var r = Math.max(0, Math.round(Number(retail) || 0));
      var keepBps = 10000 - Math.round(Math.min(90, Math.max(0, Number(pct) || 0)) * 100);
      return Math.floor((r * keepBps + 5000) / 10000);
    }
    function apiEndpoint() {
      var origin = (STATE.data && STATE.data.config && STATE.data.config.cmsBackendOrigin) || 'https://openvn-cms-pos-backend.onrender.com';
      return origin.replace(/\\/+$/, '') + '/api/public/storefront';
    }
    function healthEndpoint() {
      var origin = (STATE.data && STATE.data.config && STATE.data.config.cmsBackendOrigin) || 'https://openvn-cms-pos-backend.onrender.com';
      return origin.replace(/\\/+$/, '') + '/api/health';
    }
    function analyticsEndpoint() {
      var origin = (STATE.data && STATE.data.config && STATE.data.config.cmsBackendOrigin) || 'https://openvn-cms-pos-backend.onrender.com';
      return origin.replace(/\\/+$/, '') + '/api/public/analytics';
    }
    function isRealAnalyticsVisitorClient() {
      try {
        if (!COUNTER_DEV_ID || typeof window === 'undefined' || typeof navigator === 'undefined') return false;
        if (navigator.webdriver) return false;
        var ua = String(navigator.userAgent || '');
        if (!ua || COUNTER_BOT_RE.test(ua)) return false;
        var host = String((window.location && window.location.hostname) || '').toLowerCase();
        if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.slice(-6) === '.local' || host.slice(-5) === '.test') {
          return false;
        }
        if (window.localStorage && window.localStorage.getItem('doNotTrack')) return false;
        return true;
      } catch (e) {
        return false;
      }
    }
    function didCounterCdnLoadClient() {
      try {
        if (!window.performance || typeof window.performance.getEntriesByName !== 'function') return false;
        var entries = window.performance.getEntriesByName('https://cdn.counter.dev/script.js');
        return Boolean(entries && entries.length > 0);
      } catch (e) {
        return false;
      }
    }
    function sendCounterRelayClient(payload, preferBeacon) {
      try {
        var ep = analyticsEndpoint();
        var body = JSON.stringify(payload);
        if (preferBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          if (navigator.sendBeacon(ep, body)) return;
        }
        if (typeof fetch === 'function') {
          fetch(ep, { method: 'POST', body: body, keepalive: true, cache: 'no-store' }).catch(function() {});
        }
      } catch (e) {}
    }
    function trackStorefrontPageClient(rawPath) {
      try {
        if (!COUNTER_DEV_ID) return;
        var base = String(rawPath || '/').split('?')[0].split('#')[0].trim() || '/';
        var cleanPath = (base.charAt(0) === '/' ? base : '/' + base).slice(0, 160);
        if (STATE.lastTrackedPage === cleanPath) return;
        STATE.lastTrackedPage = cleanPath;
        if (!isRealAnalyticsVisitorClient()) return;
        if (didCounterCdnLoadClient() && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          try {
            var sent = navigator.sendBeacon(
              'https://t.counter.dev/trackpage',
              new URLSearchParams({ id: COUNTER_DEV_ID, utcoffset: String(COUNTER_UTC_OFFSET), page: cleanPath })
            );
            if (sent) return;
          } catch (e2) {}
        }
        sendCounterRelayClient({
          type: 'pageview',
          id: COUNTER_DEV_ID,
          utcoffset: COUNTER_UTC_OFFSET,
          page: cleanPath
        }, false);
      } catch (e) {}
    }
    function initCounterAnalyticsFallbackClient() {
      try {
        if (!isRealAnalyticsVisitorClient()) return;
        var bootAt = Date.now();
        function buildVisitPayload(alsoPv) {
          var scr = (window.screen && window.screen.width && window.screen.height)
            ? (window.screen.width + 'x' + window.screen.height)
            : '';
          return {
            type: 'visit',
            alsoPageview: Boolean(alsoPv),
            id: COUNTER_DEV_ID,
            utcoffset: COUNTER_UTC_OFFSET,
            page: (window.location && window.location.pathname) || '/',
            referrer: (typeof document !== 'undefined' && document.referrer) ? document.referrer : '',
            screen: scr
          };
        }
        if (!window.__cdFetchWrapped && typeof window.fetch === 'function') {
          var origFetch = window.fetch.bind(window);
          window.__cdFetchWrapped = true;
          window.fetch = function(input, init) {
            var rawUrl = typeof input === 'string' ? input : (input && input.url ? String(input.url) : '');
            if (rawUrl.indexOf('https://t.counter.dev/track') === 0) {
              return origFetch(input, init)
                .then(function(res) {
                  window.__cdTrackDelivered = true;
                  return res;
                })
                .catch(function(err) {
                  if (!window.__cdTrackDelivered) {
                    window.__cdTrackDelivered = true;
                    sendCounterRelayClient(buildVisitPayload(true), false);
                  }
                  throw err;
                });
            }
            return origFetch(input, init);
          };
        }
        setTimeout(function() {
          try {
            var swaSet = window.sessionStorage && window.sessionStorage.getItem('_swa');
            if (!window.__cdTrackDelivered && !swaSet) {
              if (window.sessionStorage) window.sessionStorage.setItem('_swa', '1');
              window.__cdTrackDelivered = true;
              sendCounterRelayClient(buildVisitPayload(!didCounterCdnLoadClient()), false);
            }
          } catch (e2) {}
        }, 5200);
        function onEarlyExit() {
          try {
            if (Date.now() - bootAt < 600) return;
            var swaSet = window.sessionStorage && window.sessionStorage.getItem('_swa');
            if (!window.__cdTrackDelivered && !swaSet) {
              if (window.sessionStorage) window.sessionStorage.setItem('_swa', '1');
              window.__cdTrackDelivered = true;
              sendCounterRelayClient(buildVisitPayload(!didCounterCdnLoadClient()), true);
            }
          } catch (e3) {}
        }
        if (window.addEventListener) {
          window.addEventListener('pagehide', onEarlyExit);
        }
        if (document && document.addEventListener) {
          document.addEventListener('visibilitychange', function() {
            if (document.visibilityState === 'hidden') onEarlyExit();
          });
        }
      } catch (e) {}
    }
    function prewarmBackendClient() {
      try {
        var now = Date.now();
        if (STATE.lastPrewarmAt && now - STATE.lastPrewarmAt < 90000) return;
        STATE.lastPrewarmAt = now;
        fetch(healthEndpoint(), { cache: 'no-store' }).catch(function() {});
      } catch (e) {}
    }
    function offlineOutboxStorageKey() {
      var cid = String((STATE.data && STATE.data.cmsInstanceId) || 'default')
        .replace(/[^A-Za-z0-9_-]/g, '_')
        .slice(0, 64) || 'default';
      return 'openvn_sf_outbox_v1_' + cid;
    }
    function makeClientRefCode(kind) {
      var pref = String((STATE.data && STATE.data.brand && STATE.data.brand.brandShortName) || 'BM')
        .replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'BM';
      var dp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      var r4 = Math.floor(1000 + Math.random() * 9000);
      return pref + '-' + kind + '-' + dp + '-' + r4;
    }
    async function flushOfflineOutboxClient() {
      try {
        if (!window.localStorage) return;
        var key = offlineOutboxStorageKey();
        var raw = window.localStorage.getItem(key);
        if (!raw) return;
        var arr = JSON.parse(raw);
        if (!Array.isArray(arr) || !arr.length) return;
        var rem = [];
        for (var i = 0; i < arr.length; i++) {
          var rec = arr[i];
          if (!rec || !rec.refCode || !rec.payload) continue;
          try {
            var res = await fetch(rec.endpoint || apiEndpoint(), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(rec.payload)
            });
            var js = await res.json().catch(function() { return {}; });
            if (res.ok && js && js.ok) continue;
            if (res.status >= 400 && res.status < 500 && res.status !== 429) continue;
            rem.push(rec);
          } catch (e) {
            rem.push(rec);
          }
        }
        if (!rem.length) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, JSON.stringify(rem.slice(-40)));
      } catch (e) {}
    }
    async function submitWithContinuityClient(kind, payload, grandTotal, summaryText) {
      var refCode = makeClientRefCode(kind);
      var ep = apiEndpoint();
      var fullBody = Object.assign({}, payload, { clientRefCode: refCode });
      for (var att = 0; att < 2; att++) {
        try {
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var tmr = ctrl ? setTimeout(function() { try { ctrl.abort(); } catch (e) {} }, att === 0 ? 28000 : 30000) : null;
          var res;
          try {
            res = await fetch(ep, Object.assign({
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(fullBody)
            }, ctrl ? { signal: ctrl.signal } : {}));
          } finally {
            if (tmr) clearTimeout(tmr);
          }
          var json = await res.json().catch(function() { return {}; });
          if (res.ok && json && json.ok) {
            return {
              ok: true,
              refCode: json.refCode || refCode,
              grandTotal: typeof json.grandTotal === 'number' ? json.grandTotal : grandTotal,
              message: json.message
            };
          }
          if (res.status === 400 || res.status === 429 || (json && (json.code === 'STOREFRONT_DISABLED' || json.code === 'OUT_OF_STOCK'))) {
            var vErr = new Error((json && json.error) || 'Thông tin gửi chưa hợp lệ');
            vErr.nonRetryable = true;
            throw vErr;
          }
        } catch (err) {
          if (err && err.nonRetryable) throw err;
          if (att === 0) {
            await new Promise(function(r) { setTimeout(r, 2000); });
          }
        }
      }
      try {
        if (window.localStorage) {
          var key = offlineOutboxStorageKey();
          var exRaw = window.localStorage.getItem(key);
          var exList = exRaw ? JSON.parse(exRaw) : [];
          if (!Array.isArray(exList)) exList = [];
          exList.push({
            refCode: refCode,
            endpoint: ep,
            payload: fullBody,
            createdAt: new Date().toISOString(),
            grandTotal: grandTotal,
            summaryText: summaryText || ''
          });
          window.localStorage.setItem(key, JSON.stringify(exList.slice(-40)));
        }
      } catch (e) {}
      return {
        ok: true,
        offlineQueued: true,
        refCode: refCode,
        grandTotal: grandTotal,
        message: 'Đã lưu bảo toàn mã ' + refCode + ' trong Bộ nhớ Dự phòng 24/7 — hệ thống sẽ tự động gửi bù về xưởng ngay khi kết nối phục hồi.'
      };
    }
    function isAnyModalOpen() {
      var pm = document.getElementById('prodModal');
      var cm = document.getElementById('cartModal');
      var zm = document.getElementById('prodZoomModal');
      return Boolean(
        STATE.zoomOpen ||
        (zm && zm.classList.contains('open')) ||
        (pm && pm.classList.contains('open')) ||
        (cm && cm.classList.contains('open'))
      );
    }
    function syncBodyScrollLock() {
      document.body.style.overflow = isAnyModalOpen() ? 'hidden' : '';
    }
    function hideToast() {
      var el = document.getElementById('toastBox');
      if (el) el.classList.remove('open');
      clearTimeout(window.__toastTimer);
    }
    function showToast(msg, withCartCta) {
      if (isAnyModalOpen()) return;
      var el = document.getElementById('toastBox');
      if (!el) return;
      el.innerHTML = '<span>' + esc(msg) + '</span>' +
        (withCartCta ? '<button type="button" class="toast-cta" onclick="hideToast();openCartModal();">Xem giỏ →</button>' : '');
      el.classList.add('open');
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(function() { el.classList.remove('open'); }, 3400);
    }

    function syncCheckoutDraftFromDom() {
      var nEl = document.getElementById('ordName');
      var pEl = document.getElementById('ordPhone');
      var aEl = document.getElementById('ordAddr');
      var mEl = document.getElementById('ordNote');
      if (nEl) STATE.checkoutDraft.name = nEl.value;
      if (pEl) STATE.checkoutDraft.phone = pEl.value;
      if (aEl) STATE.checkoutDraft.addr = aEl.value;
      if (mEl) STATE.checkoutDraft.note = mEl.value;
    }

    function onCheckoutDraftInput(field, val) {
      if (!STATE.checkoutDraft) STATE.checkoutDraft = { name: '', phone: '', addr: '', note: '' };
      STATE.checkoutDraft[field] = String(val == null ? '' : val);
    }

    function formatDisplayTitleClient(rawTitle, variantLabel) {
      var base = String(rawTitle || '').split('— Phân loại:')[0].trim();
      if (!base) return '';
      var vLabel = String(variantLabel || '').trim();
      var hasVar = vLabel.length > 0;
      if (hasVar) {
        base = base.replace(/\\s*\\((?:Hộp|Set|Bộ|Combo)\\s+\\d+\\s*[-–/]\\s*\\d+[^)]*\\)\\s*$/i, '').trim();
      }
      base = base.replace(/\\s*\\(Tặng\\s+Kèm[^)]*\\)/gi, '').trim();
      var dParts = base.split(/\\s+[-–|]\\s+/);
      if (dParts[0] && dParts[0].trim().length >= 8) base = dParts[0].trim();
      if (hasVar) {
        var cIdx = base.indexOf(':');
        if (cIdx >= 10) base = base.slice(0, cIdx).trim();
        var colPart = '(?:Trắng(?:\\\\s+Mộc)?|Kem(?:\\\\s+Bơ)?|Vàng(?:\\\\s+Bơ)?|Cam(?:\\\\s+Đất)?|Xanh(?:\\\\s+Sage|\\\\s+Rêu|\\\\s+Ngọc)?|Đen|Be|Nâu(?:\\\\s+Đất)?|Xám|Hồng(?:\\\\s+Phấn)?)';
        var multiRx = new RegExp('\\\\s+' + colPart + '(?:\\\\s*[,/]\\\\s*' + colPart + ')+', 'gi');
        base = base.replace(multiRx, '').replace(/\\s{2,}/g, ' ').trim();
        if (!/hoa\\s*sen|chum|trái\\s*tim|\\bcm\\b/i.test(vLabel)) {
          base = base.replace(/\\s+\\bTrắng\\s+Mộc\\b/gi, '').replace(/\\s{2,}/g, ' ').trim();
        }
      }
      if (base.length > 34) {
        var shortSeo = base.replace(/\\s*(?:,\\s*)?(?:Chịu\\s+Nhiệt|Kháng\\s+Dầu|Đế\\s+Lót|Đựng\\s+(?:Nến|Đồ|Trang\\s+Sức|Phụ\\s+Kiện|Nụ)|Đổ\\s+Nến(?:\\s+Thơm|\\s+Bơ)?|Lót\\s+Nến|Cắm\\s+Bút|Cúng\\s+Phật)(?:\\s|$|[,.-]).*$/i, '').trim();
        if (shortSeo.length >= 14) base = shortSeo;
      }
      return base.replace(/[,.;:]+$/, '').trim();
    }

    function extractShopeeKeyClient(url) {
      var m = String(url || '').match(/\\/product\\/(\\d+\\/\\d+)/);
      return m && m[1] ? m[1] : '';
    }

    function findSiblingVariantsClient(prod) {
      var prods = (STATE.data && STATE.data.products) || [];
      if (!prod || prods.length <= 1) return [];
      var curParent = String(prod.parentSku || '').trim().toUpperCase();
      var curKey = extractShopeeKeyClient(prod.shopeeUrl);
      var curTitle = formatDisplayTitleClient(prod.cleanTitle || prod.name, prod.variantLabel).toLowerCase();
      var list = prods.filter(function(it) {
        if (!it.variantLabel && !prod.variantLabel) return false;
        var itParent = String(it.parentSku || '').trim().toUpperCase();
        if (curParent && itParent) return curParent === itParent;
        var itTitle = formatDisplayTitleClient(it.cleanTitle || it.name, it.variantLabel).toLowerCase();
        if (curTitle && itTitle && curTitle === itTitle) return true;
        if (curKey && extractShopeeKeyClient(it.shopeeUrl) === curKey) {
          return !curTitle || !itTitle || curTitle === itTitle;
        }
        return false;
      });
      return list.length >= 2 ? list : [];
    }

    function selectRelatedProdsClient(prod, maxItems) {
      var limit = Math.max(1, Math.min(6, Number(maxItems) || 3));
      var prods = (STATE.data && STATE.data.products) || [];
      if (!prod || prods.length <= 1) return [];
      var curFam = String(prod.parentSku || '').trim().toUpperCase() ||
        formatDisplayTitleClient(prod.cleanTitle || prod.name, prod.variantLabel).toLowerCase();
      var seen = {};
      if (curFam) seen[curFam] = true;
      var cands = [];
      prods.forEach(function(it) {
        if (!it || it.id === prod.id || it.availableToOrder === false) return;
        var fam = String(it.parentSku || '').trim().toUpperCase() ||
          formatDisplayTitleClient(it.cleanTitle || it.name, it.variantLabel).toLowerCase() || it.id;
        if (seen[fam]) return;
        seen[fam] = true;
        cands.push(it);
      });
      var curTxt = ((prod.cleanTitle || '') + ' ' + (prod.name || '')).toLowerCase();
      var isCandle = /nến\\s*bơ|tealight/.test(curTxt);
      var isTray = /khay/.test(curTxt);
      function scoreIt(c) {
        var t = ((c.cleanTitle || '') + ' ' + (c.name || '')).toLowerCase();
        var s = c.image ? 10 : 0;
        if (isCandle) {
          if (/chân\\s*nến|đế\\s*nến|hũ/.test(t)) s += 6;
          else if (/khay/.test(t)) s += 4;
        } else if (isTray) {
          if (/hũ|cốc/.test(t)) s += 6;
          else if (/nến\\s*bơ|tealight/.test(t)) s += 5;
        } else {
          if (/nến\\s*bơ|tealight/.test(t)) s += 6;
          else if (/khay/.test(t)) s += 5;
        }
        return s;
      }
      cands.sort(function(a, b) { return scoreIt(b) - scoreIt(a); });
      return cands.slice(0, limit);
    }

    function parseProdDescClient(rawDesc, prod) {
      var rawLines = String(rawDesc || '').replace(/\\r\\n/g, '\\n').split('\\n').map(function(l) { return l.trim(); });
      var hashtagRe = /^#[A-Za-z0-9_\u00C0-\u024F]+(?:\\s+#[A-Za-z0-9_\u00C0-\u024F]+)*$/;
      var bulletRe = /^(?:[-•*▪▫◦+])\\s+/;
      var numHeadRe = /^\\d+\\s*[.)]\\s*(.+)$/;
      var lines = rawLines.filter(function(l) { return l.length > 0 && !hashtagRe.test(l); });

      function cleanHead(h) {
        var c = h.replace(numHeadRe, '$1')
          .replace(/:+\\s*$/, '')
          .replace(/\\s+trên\\s+shopee\\b/gi, '')
          .replace(/\\s*\\(tham\\s+khảo\\)/gi, '')
          .replace(/\\s{2,}/g, ' ')
          .trim();
        if (!c) return 'Thông tin chi tiết';
        var letters = c.replace(/[^A-Za-z\u00C0-\u1EF9]/g, '');
        var uppers = letters.replace(/[^A-Z\u00C0-\u00DE\u0102\u0110\u0128\u0168\u01A0\u01AF]/g, '');
        if (letters.length >= 4 && (c === c.toUpperCase() || uppers.length / letters.length > 0.75)) {
          var low = c.toLowerCase();
          c = low.charAt(0).toUpperCase() + low.slice(1);
          c = c.replace(/\\btealight\\b/gi, 'Tealight').replace(/\\bwabi-sabi\\b/gi, 'Wabi-Sabi').replace(/\\bbơ\\s+mộc\\b/gi, 'Bơ Mộc').replace(/\\boem\\b/gi, 'OEM');
        }
        return c;
      }

      function tabForTitle(t) {
        var low = t.toLowerCase();
        if (/thông\\s*số|thông\\s*tin\\s*(?:sản\\s*phẩm|chi\\s*tiết|kỹ\\s*thuật)|chi\\s*tiết\\s*sản\\s*phẩm|kích\\s*thước|chất\\s*liệu|quy\\s*cách|trọng\\s*lượng|phân\\s*loại\\s*màu|phân\\s*loại\\s*mẫu/.test(low)) return 'SPECS';
        if (/hướng\\s*dẫn|bảo\\s*quản|đóng\\s*gói|lưu\\s*ý|hỗ\\s*trợ|vận\\s*chuyển|đôi\\s*lời|cam\\s*kết/.test(low)) return 'CARE';
        return 'OVERVIEW';
      }

      var leads = [];
      var sections = [];
      var curSec = null;

      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i];
        var nxt = lines[i + 1] || '';
        var isBul = bulletRe.test(ln);
        var isNumH = !isBul && numHeadRe.test(ln) && ln.length <= 84;
        var isAllCapsSub = !isBul && curSec !== null && ln.length >= 6 && ln.length <= 48 && !/[.!?]$/.test(ln) && ln === ln.toUpperCase() && /[A-Z\u00C0-\u1EF9]{4,}/.test(ln);
        var isUnnumH = (!isBul && ln.length >= 6 && ln.length <= 68 && !/[.!?]$/.test(ln) && (ln.slice(-1) === ':' || bulletRe.test(nxt))) || isAllCapsSub;

        if (isNumH || isUnnumH) {
          var normT = cleanHead(ln);
          curSec = { title: normT, tab: tabForTitle(normT), bullets: [], paragraphs: [] };
          sections.push(curSec);
          continue;
        }
        if (isBul) {
          if (!curSec) {
            curSec = { title: 'Điểm nổi bật', tab: 'OVERVIEW', bullets: [], paragraphs: [] };
            sections.push(curSec);
          }
          var bBody = ln.replace(bulletRe, '').trim();
          var cIdx = bBody.indexOf(':');
          if (cIdx >= 3 && cIdx <= 46 && !/[.!?]/.test(bBody.slice(0, cIdx))) {
            curSec.bullets.push({ label: bBody.slice(0, cIdx).trim(), text: bBody.slice(cIdx + 1).trim() });
          } else {
            curSec.bullets.push({ label: null, text: bBody });
          }
          continue;
        }
        var cleanLn = ln.replace(/(?:\\s+#[A-Za-z0-9_\u00C0-\u024F]+){2,}\\s*$/, '').trim();
        if (!cleanLn) continue;
        if (!curSec) leads.push(cleanLn);
        else curSec.paragraphs.push(cleanLn);
      }

      var quickSpecs = [];
      function addSpec(lbl, val) {
        if (!lbl || !val || quickSpecs.length >= 4) return;
        var cl = lbl.trim();
        var cv = val.trim().replace(/\\.$/, '');
        if (!cl || !cv) return;
        for (var k = 0; k < quickSpecs.length; k++) {
          if (quickSpecs[k].label.toLowerCase() === cl.toLowerCase()) return;
        }
        quickSpecs.push({ label: cl, value: cv.slice(0, 95) });
      }
      sections.forEach(function(sec) {
        if (sec.tab !== 'SPECS') return;
        sec.bullets.forEach(function(b) {
          if (!b.label || /^tên\\s*sản\\s*phẩm|phân\\s*loại|^hộp\\s+\\d+|^mẫu\\s+|^combo\\s+|^set\\s+/i.test(b.label)) return;
          if (b.text.length > 88) return;
          var sl = b.label
            .replace(/^Kích thước lòng (?:hũ|khay)$/i, 'Lòng trong')
            .replace(/^Trọng lượng vỏ hũ cả nắp$/i, 'Trọng lượng tịnh');
          addSpec(sl, b.text);
        });
      });
      if (quickSpecs.length < 4 && prod && prod.weightGram > 0) {
        var hasW = quickSpecs.some(function(s) { return /trọng\\s*lượng|khối\\s*lượng/i.test(s.label); });
        if (!hasW) addSpec('Khối lượng đóng gói', '~' + prod.weightGram + ' gram');
      }
      if (quickSpecs.length < 4 && prod && prod.dimensionsLabel) {
        var hasD = quickSpecs.some(function(s) { return /kích\\s*thước|đường\\s*kính|lòng/i.test(s.label); });
        if (!hasD) addSpec('Quy cách hộp gửi', prod.dimensionsLabel);
      }
      if (quickSpecs.length < 4 && prod && prod.fragile) {
        addSpec('Đóng gói an toàn', 'Xốp chống sốc đa lớp · Bảo hành 1 đổi 1');
      }
      return { leads: leads, sections: sections, quickSpecs: quickSpecs };
    }

    function cartStorageKey() {
      var cid = String((STATE.data && STATE.data.cmsInstanceId) || 'default')
        .replace(/[^A-Za-z0-9_-]/g, '_')
        .slice(0, 64) || 'default';
      return 'openvn_sf_cart_v1_' + cid;
    }

    function isStoreClosed() {
      return Boolean(STATE.data && (STATE.data.storefrontClosed || (STATE.data.config && STATE.data.config.enabled === false)));
    }

    function isWholesaleAllowed() {
      return !isStoreClosed() && !(STATE.data && STATE.data.config && STATE.data.config.wholesaleEnabled === false);
    }

    function saveCartToStorage() {
      try {
        if (isStoreClosed()) return;
        var key = cartStorageKey();
        if (!STATE.cart || !STATE.cart.length) {
          window.localStorage.removeItem(key);
          return;
        }
        var payload = STATE.cart.slice(0, 60).map(function(it) {
          return {
            productId: String(it.product.id || ''),
            sku: String(it.product.sku || ''),
            quantity: Math.max(1, Math.min(10000, Math.floor(Number(it.quantity) || 1)))
          };
        });
        window.localStorage.setItem(key, JSON.stringify(payload));
      } catch (e) {}
    }

    function reconcileItemsAgainstCatalog(rawList, prods) {
      var next = [];
      if (!Array.isArray(rawList) || !Array.isArray(prods) || !prods.length) return next;
      rawList.slice(0, 60).forEach(function(item) {
        if (!item) return;
        var pid = String(item.productId || (item.product && item.product.id) || '').trim();
        var sku = String(item.sku || (item.product && item.product.sku) || '').trim().toUpperCase();
        var qty = Math.max(0, Math.min(10000, Math.floor(Number(item.quantity) || 0)));
        if (qty <= 0 || (!pid && !sku)) return;
        var matched = prods.find(function(p) {
          return (pid && p.id === pid) || (sku && String(p.sku || '').toUpperCase() === sku);
        });
        if (!matched || matched.availableToOrder === false) return;
        var hit = next.find(function(c) { return c.product.id === matched.id; });
        if (hit) hit.quantity = Math.min(10000, hit.quantity + qty);
        else next.push({ product: matched, quantity: qty });
      });
      return next;
    }

    function reconcileCartFromStorage() {
      try {
        if (isStoreClosed()) {
          STATE.cart = [];
          updateCartBadge();
          return;
        }
        var prods = (STATE.data && STATE.data.products) || [];
        var key = cartStorageKey();
        if (STATE.cartHydratedKey !== key) {
          if (!prods.length) return;
          STATE.cartHydratedKey = key;
          var raw = window.localStorage.getItem(key);
          var saved = raw ? JSON.parse(raw) : [];
          var fromStorage = reconcileItemsAgainstCatalog(saved, prods);
          var fromActive = reconcileItemsAgainstCatalog(STATE.cart, prods);
          fromActive.forEach(function(act) {
            var hit = fromStorage.find(function(x) { return x.product.id === act.product.id; });
            if (hit) hit.quantity = Math.min(10000, hit.quantity + act.quantity);
            else fromStorage.push(act);
          });
          STATE.cart = fromStorage;
          saveCartToStorage();
          updateCartBadge();
          return;
        }
        STATE.cart = reconcileItemsAgainstCatalog(STATE.cart, prods);
        saveCartToStorage();
        updateCartBadge();
      } catch (e) {}
    }

    var VIETQR_BANK_ALIASES = {
      VIETCOMBANK: 'VCB',
      TECHCOMBANK: 'TCB',
      VIETINBANK: 'ICB',
      AGRIBANK: 'VBA',
      MBBANK: 'MB',
      SACOMBANK: 'STB',
      VPBANK: 'VPB',
      TPBANK: 'TPB',
      HDBANK: 'HDB',
      LPBANK: 'LPB',
      LIENVIETPOSTBANK: 'LPB',
      EXIMBANK: 'EIB',
      SEABANK: 'SEAB',
      SHINHANBANK: 'SHBVN'
    };

    function cleanVietQrMemo(raw) {
      return String(raw || '')
        .normalize('NFD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .replace(/[đĐ]/g, function(ch) { return ch === 'đ' ? 'd' : 'D'; })
        .replace(/[^A-Za-z0-9 -]/g, ' ')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 50);
    }

    function cleanVietQrAccountName(raw) {
      return String(raw || '')
        .normalize('NFD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .replace(/[đĐ]/g, 'D')
        .toUpperCase()
        .replace(/[^A-Za-z0-9 .&-]/g, ' ')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 70);
    }

    function resolveActiveBank() {
      if (STATE.data && STATE.data.bankTransfer && STATE.data.bankTransfer.bankCode && STATE.data.bankTransfer.bankAccount) {
        return STATE.data.bankTransfer;
      }
      var cfgBank = STATE.data && STATE.data.config && STATE.data.config.bankTransfer;
      if (cfgBank && cfgBank.bankCode && cfgBank.bankAccount) return cfgBank;
      return null;
    }

    function buildVietQrUrl(bank, amount, memo) {
      if (!bank) return '';
      var rawCode = String(bank.bankCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      var code = VIETQR_BANK_ALIASES[rawCode] || rawCode;
      var acct = String(bank.bankAccount || '').trim().replace(/[\\s.-]+/g, '').replace(/[^A-Za-z0-9]/g, '');
      if (code.length < 2 || code.length > 20 || acct.length < 5 || acct.length > 26) return '';
      var qs = [];
      var amt = Math.max(0, Math.round(Number(amount) || 0));
      if (amt > 0) qs.push('amount=' + encodeURIComponent(String(amt)));
      var cleanMemo = cleanVietQrMemo(memo);
      if (cleanMemo) qs.push('addInfo=' + encodeURIComponent(cleanMemo));
      var holder = cleanVietQrAccountName(bank.bankHolder);
      if (holder) qs.push('accountName=' + encodeURIComponent(holder));
      return 'https://img.vietqr.io/image/' + code + '-' + acct + '-compact2.png' + (qs.length ? '?' + qs.join('&') : '');
    }

    function copyTxt(val, label) {
      if (!val) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function() {
          showToast('Đã sao chép ' + label + ': ' + val, false);
        }).catch(function() {
          showToast(label + ': ' + val, false);
        });
      } else {
        showToast(label + ': ' + val, false);
      }
    }

    function shareProdLink(sku) {
      var cleanSku = String(sku || '').trim();
      var base = window.location.origin + '/';
      var url = cleanSku ? (base + '?sku=' + encodeURIComponent(cleanSku)) : base;
      copyTxt(url, 'liên kết sản phẩm');
    }

    function formatLookupStatus(st) {
      var k = String(st || '').trim().toUpperCase();
      var map = {
        RECEIVED_PENDING_CONFIRM: 'Đã tiếp nhận — Đang chờ CSKH xác nhận giao hàng',
        RECEIVED_WHOLESALE_LEAD: 'Đã tiếp nhận — Bộ phận Sỉ đang lập báo giá chi tiết',
        RECEIVED_CONTACT: 'Đã tiếp nhận tin nhắn — Bộ phận CSKH đang phản hồi',
        RECEIVED: 'Đã tiếp nhận yêu cầu',
        NEW: 'Mới tạo — Đang chờ xử lý',
        PENDING: 'Chờ xác nhận đơn hàng',
        PAID: 'Đã thanh toán — Đang chuẩn bị giao hàng',
        CONFIRMED: 'Đã xác nhận — Đang chuẩn bị hàng tại xưởng',
        PROCESSING: 'Đang chế tác / đóng gói chống sốc',
        PACKING: 'Đang đóng gói bàn giao vận chuyển',
        PACKED: 'Đã đóng gói — Sẵn sàng bàn giao ĐVVC',
        READY_TO_SHIP: 'Sẵn sàng bàn giao đơn vị vận chuyển',
        DISPATCHED: 'Đã bàn giao đơn vị vận chuyển',
        PICKED_UP: 'Đơn vị vận chuyển đã lấy hàng',
        SHIPPING: 'Đang vận chuyển giao hàng',
        IN_TRANSIT: 'Đang trên đường giao tới bạn',
        DELIVERED: 'Đã giao hàng thành công',
        COMPLETED: 'Hoàn tất đơn hàng',
        CANCELLED: 'Đã hủy đơn',
        RETURNED: 'Hoàn trả / Đổi hàng',
        REFUNDED: 'Đã hoàn tiền'
      };
      return map[k] || (st ? String(st) : 'Đã tiếp nhận');
    }

    function jumpTrackOrder(refCode, phone) {
      var lkCode = document.getElementById('lkCode');
      var lkPhone = document.getElementById('lkPhone');
      if (lkCode && refCode) lkCode.value = refCode;
      if (lkPhone && phone) lkPhone.value = phone;
      STATE.completedOrder = null;
      closeCartModal();
      switchTab('TRACKING');
    }

    function tryOpenPendingDeepLinkSku() {
      if (!STATE.pendingSku || isStoreClosed()) return;
      var target = String(STATE.pendingSku).trim().toUpperCase();
      var hit = ((STATE.data && STATE.data.products) || []).find(function(p) {
        return String(p.sku || '').toUpperCase() === target;
      });
      if (hit) {
        STATE.pendingSku = '';
        openProdModal(hit.id);
      }
    }

    function onSearchInput() {
      var sIn = document.getElementById('searchInput');
      var clr = document.getElementById('searchClearBtn');
      if (clr && sIn) clr.classList.toggle('hidden', !sIn.value);
      renderProducts();
    }

    function clearSearchInput() {
      var sIn = document.getElementById('searchInput');
      var clr = document.getElementById('searchClearBtn');
      if (sIn) {
        sIn.value = '';
        sIn.focus();
      }
      if (clr) clr.classList.add('hidden');
      renderProducts();
    }

    function applyDeepLinkQuery() {
      try {
        var sp = new URLSearchParams(window.location.search || '');
        var rawTab = String(sp.get('tab') || sp.get('section') || '').trim().toUpperCase();
        if ((rawTab === 'WHOLESALE' || rawTab === 'SI' || rawTab === 'BANGGIASI') && isWholesaleAllowed()) switchTab('WHOLESALE');
        else if ((rawTab === 'GIFT_STUDIO' || rawTab === 'PHOIGUA' || rawTab === 'PHOIQUA') && !isStoreClosed()) {
          var rawGs = String(sp.get('gs') || '').trim().toUpperCase();
          STATE.gsMode = rawGs === 'BUDGET' ? 'BUDGET' : 'PAIR';
          switchTab('GIFT_STUDIO');
        }
        else if (rawTab === 'CONTACT' || rawTab === 'LIENHE') switchTab('CONTACT');
        else if (rawTab === 'TRACKING' || rawTab === 'TRACUU' || rawTab === 'LOOKUP') switchTab('TRACKING');

        var rawMode = String(sp.get('mode') || '').trim().toUpperCase();
        if ((rawMode === 'WHOLESALE' || rawMode === 'SI') && isWholesaleAllowed()) setPriceMode('WHOLESALE');
        else if (rawMode === 'RETAIL' || rawMode === 'LE') setPriceMode('RETAIL');

        var q = String(sp.get('q') || sp.get('search') || '').trim().slice(0, 80);
        if (q) {
          var sIn = document.getElementById('searchInput');
          if (sIn) {
            sIn.value = q;
            onSearchInput();
          }
        }

        var code = String(sp.get('code') || sp.get('lookupCode') || '').trim().toUpperCase().slice(0, 48);
        if (code) {
          var lkIn = document.getElementById('lkCode');
          if (lkIn) lkIn.value = code;
          if (!rawTab) switchTab('TRACKING');
        }

        var sku = String(sp.get('sku') || '').trim().toUpperCase();
        if (sku && !isStoreClosed()) {
          STATE.pendingSku = sku;
          tryOpenPendingDeepLinkSku();
        }
        if (sp.get('openCart') === '1' && !isStoreClosed()) {
          setTimeout(function() { openCartModal(); }, 60);
        } else if (sp.get('openSearch') === '1' && !isStoreClosed()) {
          setTimeout(function() { openSearchModal(); }, 60);
        }
      } catch (e) {}
    }

    function switchTab(tab) {
      if (tab === 'WHOLESALE' && !isWholesaleAllowed()) {
        tab = 'CONTACT';
      }
      var prevTab = STATE.tab;
      STATE.tab = tab;
      var heroSec = document.getElementById('heroSection');
      if (heroSec) heroSec.classList.toggle('hidden', tab !== 'PRODUCTS');
      ['PRODUCTS', 'GIFT_STUDIO', 'WHOLESALE', 'CONTACT', 'TRACKING'].forEach(function(t) {
        var sec = document.getElementById('sec-' + t);
        var btn = document.getElementById('tab-' + t);
        if (sec) sec.classList.toggle('hidden', t !== tab);
        if (btn) {
          var isAct = t === tab;
          if (t === 'GIFT_STUDIO' && tab === 'GIFT_STUDIO' && document.getElementById('tab-BUDGET')) {
            isAct = STATE.gsMode !== 'BUDGET';
          }
          btn.classList.toggle('active', isAct);
          if (isAct) btn.setAttribute('aria-current', 'page');
          else btn.removeAttribute('aria-current');
        }
      });
      var bBtn = document.getElementById('tab-BUDGET');
      if (bBtn) {
        var bAct = tab === 'GIFT_STUDIO' && STATE.gsMode === 'BUDGET';
        bBtn.classList.toggle('active', bAct);
        if (bAct) bBtn.setAttribute('aria-current', 'page');
        else bBtn.removeAttribute('aria-current');
      }
      if (tab === 'GIFT_STUDIO') {
        renderGiftStudio();
        trackStorefrontPageClient('/tab/gift-studio');
      } else if (tab === 'WHOLESALE') trackStorefrontPageClient('/tab/wholesale');
      else if (tab === 'CONTACT') trackStorefrontPageClient('/tab/contact');
      else if (tab === 'TRACKING') trackStorefrontPageClient('/tab/tracking');
      else if (tab === 'PRODUCTS' && prevTab !== 'PRODUCTS') trackStorefrontPageClient('/');
      var beh = prefersReducedMotionClient() ? 'auto' : 'smooth';
      if (tab === 'PRODUCTS') {
        window.scrollTo({ top: 0, behavior: beh });
      } else {
        var mainEl = document.getElementById('mainContent');
        if (mainEl && mainEl.scrollIntoView) {
          mainEl.scrollIntoView({ behavior: beh, block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: beh });
        }
      }
    }

    function setPriceMode(mode) {
      STATE.priceMode = mode;
      document.getElementById('modeRetailBtn').className = mode === 'RETAIL' ? 'active' : '';
      document.getElementById('modeWsBtn').className = mode === 'WHOLESALE' ? 'ws-active' : '';
      renderProducts();
    }

    function setCategory(catId) {
      STATE.selectedCat = catId;
      if (catId === 'ALL') STATE.selectedCollectionId = 'ALL';
      renderShopeeBanners();
      renderCategoryPills();
      renderProducts();
    }

    function matchesColFilter(prod, col) {
      if (!col) return true;
      var clean = String(prod.cleanTitle || prod.name || '').split('— Phân loại:')[0].trim().toLowerCase();
      var sku = String(prod.sku || '').toLowerCase();
      var desc = String(prod.description || '').toLowerCase();
      var cName = String(col.name || '').trim().toLowerCase();
      if (cName === 'nến' || col.filterKeyword === '__CANDLE_ONLY__') {
        return clean === 'nến' || clean.indexOf('nến ') === 0 || sku.indexOf('-tea-') >= 0 || sku.indexOf('nen-') === 0;
      }
      if (cName.indexOf('nguyên liệu') >= 0 || cName.indexOf('diy') >= 0) {
        return sku.indexOf('bm-nl-') === 0 || sku.indexOf('vinnapas') >= 0 || clean.indexOf('nguyên liệu') >= 0 || clean.indexOf('bột thạch cao') >= 0 || clean.indexOf('xi măng trắng') >= 0 || clean.indexOf('phụ gia') >= 0 || clean.indexOf('vinnapas') >= 0 || clean.indexOf('metakaolin') >= 0 || clean.indexOf('calcium stearate') >= 0 || clean.indexOf('khuôn') >= 0 || clean.indexOf('diy') >= 0 || desc.indexOf('bột thạch cao nguyên liệu') >= 0 || desc.indexOf('khuôn silicone') >= 0;
      }
      var expr = String(col.filterKeyword || col.name || '').toLowerCase().replace(/\\bvà\\b/g, '|');
      var toks = expr.split(/[|,;/+&]+/).map(function(t) { return t.trim(); }).filter(function(t) { return t.length >= 2; });
      if (!toks.length) return true;
      return toks.some(function(tok) {
        if (tok === 'đế nến' || tok === 'chân nến') return clean.indexOf('đế nến') >= 0 || clean.indexOf('chân nến') >= 0;
        return clean.indexOf(tok) >= 0 || sku.indexOf(tok) >= 0;
      });
    }

    function findProductByBannerRef(targetSku, shopeePid) {
      var list = (STATE.data && STATE.data.products) || [];
      if (targetSku) {
        var uSku = String(targetSku).trim().toUpperCase();
        var bySku = list.find(function(p) { return String(p.sku || '').toUpperCase() === uSku; });
        if (bySku) return bySku;
      }
      if (shopeePid) {
        var suf = '/' + String(shopeePid).trim();
        var bySp = list.find(function(p) { return p.shopeeUrl && p.shopeeUrl.slice(-suf.length) === suf; });
        if (bySp) return bySp;
      }
      return null;
    }

    function toggleCollectionFilter(colId) {
      STATE.selectedCat = 'ALL';
      STATE.selectedCollectionId = STATE.selectedCollectionId === colId ? 'ALL' : colId;
      renderShopeeBanners();
      renderCategoryPills();
      renderProducts();
    }

    function setCarouselSlide(idx) {
      var banners = (STATE.data && STATE.data.config && STATE.data.config.banners) || {};
      var slides = banners.carouselBanners || [];
      if (!slides.length) return;
      STATE.carouselIdx = ((idx % slides.length) + slides.length) % slides.length;
      renderShopeeBanners();
    }

    function stepCarousel(delta) {
      setCarouselSlide((STATE.carouselIdx || 0) + delta);
    }

    function onBannerRefClick(sku, pid, kw, url) {
      var prod = findProductByBannerRef(sku, pid);
      if (prod) {
        openProdModal(prod.id);
        return;
      }
      if (kw) {
        document.getElementById('searchInput').value = kw;
        onSearchInput();
        return;
      }
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }

    function onCarouselSlideClick(idx) {
      var b = STATE.data && STATE.data.config && STATE.data.config.banners;
      var s = b && b.carouselBanners && b.carouselBanners[idx];
      if (!s) return;
      onBannerRefClick(s.targetSku || '', s.shopeeProductId || '', s.filterKeyword || '', s.linkUrl || '');
    }

    function onSpotlightHotspotClick(sIdx, hIdx) {
      var b = STATE.data && STATE.data.config && STATE.data.config.banners;
      var sb = b && b.spotlightBanners && b.spotlightBanners[sIdx];
      var hs = sb && sb.hotspots && sb.hotspots[hIdx];
      if (!hs) return;
      onBannerRefClick(hs.targetSku || '', hs.shopeeProductId || '', '', hs.linkUrl || '');
    }

    function toggleCollectionIdx(cIdx) {
      var b = STATE.data && STATE.data.config && STATE.data.config.banners;
      var col = b && b.collectionBanners && b.collectionBanners[cIdx];
      if (!col) return;
      var allProds = (STATE.data && STATE.data.products) || [];
      var cnt = allProds.filter(function(p) { return matchesColFilter(p, col); }).length;
      if (cnt === 0) {
        if (col.shopeeUrl) window.open(col.shopeeUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      toggleCollectionFilter(col.id);
    }

    function clampRatioClient(val, fb) {
      var n = Number(val);
      return isFinite(n) && n >= 0.5 && n <= 5 ? Math.round(n * 1000) / 1000 : fb;
    }

    var SVG_FLAME_CLIENT = '${SVG_ICON_FLAME}';
    var SVG_SPARKLES_CLIENT = '${SVG_ICON_SPARKLES}';
    var SVG_PCT_CLIENT = '${SVG_ICON_BADGE_PCT}';
    var SVG_TRUCK_CLIENT = '${SVG_ICON_TRUCK}';
    var SVG_EYE_CLIENT = '${SVG_ICON_EYE_SM}';
    var SVG_TRASH_CLIENT = '${SVG_ICON_TRASH_SM}';

    function minWholesaleQtyClient() {
      var tiers = (STATE.data && STATE.data.config && STATE.data.config.wholesaleTiers) || [];
      if (!tiers.length) return 10;
      return Math.min.apply(null, tiers.map(function(t) { return Math.max(1, Math.floor(Number(t && t.minQty) || 10)); }));
    }

    function shortHeroLabelClient(rawTitle, maxChars) {
      var limit = Math.max(12, Math.min(48, Math.floor(Number(maxChars) || 26)));
      var raw = String(rawTitle || '').split('— Phân loại:')[0].replace(/\\s*\\([^)]*\\)\\s*$/g, '').trim();
      if (!raw) return 'Sản phẩm tiêu biểu';
      var seg = raw.split(/\\s+[-–—|/\\u007c]\\s+|:\\s+/)[0];
      var base = (seg && seg.trim().length >= 6) ? seg.trim() : raw;
      if (base.length <= limit) return base;
      var stopRx = /^(có|không|trắng|kem|xanh|đen|vàng|cam|be|đựng|cúng|lót|cắm|đặt|xi|dùng|phối)$/i;
      var dangRx = /^(nắp|thạch|xi|màu|size|cỡ|dùng|đựng|cho|kèm|và|với|tặng|loại|mẫu|bộ|set)$/i;
      var words = base.split(/\\s+/).filter(Boolean);
      var kept = [];
      for (var i = 0; i < words.length; i++) {
        var cw = words[i].replace(/[,.;:!?]+$/g, '');
        if (!cw) continue;
        var curLen = kept.join(' ').length;
        if (curLen >= 14 && stopRx.test(cw)) break;
        var nextLen = curLen === 0 ? cw.length : (curLen + 1 + cw.length);
        if (kept.length >= 2 && nextLen > limit) break;
        kept.push(cw);
        if (nextLen >= limit) break;
      }
      while (kept.length > 2 && dangRx.test(kept[kept.length - 1])) {
        kept.pop();
      }
      return kept.length >= 2 ? kept.join(' ') : base.slice(0, limit).trim();
    }

    function formatWsSummaryClient(tiers, oemNote) {
      var oemTxt = typeof oemNote === 'string' ? oemNote.trim() : '';
      var hasOem = typeof oemNote === 'boolean' ? oemNote : oemTxt.length > 0;
      var giftBox = typeof oemNote === 'boolean' ? oemNote : /hộp quà|khắc|in logo|oem/i.test(oemTxt);
      var suffix = !hasOem ? '.' : (giftBox ? ' + Khắc/in hộp quà OEM.' : ' + Hỗ trợ gia công theo yêu cầu.');
      if (!Array.isArray(tiers) || !tiers.length) {
        return hasOem
          ? ('Chiết khấu trực tiếp theo mốc số lượng sỉ' + suffix)
          : 'Chiết khấu trực tiếp theo mốc số lượng đặt sỉ.';
      }
      var sorted = tiers.slice().filter(function(t) {
        return Number(t && t.minQty) > 0 && Number(t && t.discountPercent) > 0;
      }).sort(function(a, b) { return a.minQty - b.minQty; }).slice(0, 4);
      if (!sorted.length) return 'Chiết khấu trực tiếp theo mốc số lượng đặt sỉ.';
      var parts = sorted.map(function(t) {
        return 'Từ ' + Math.floor(t.minQty) + ' SP giảm ' + (Math.round(t.discountPercent * 10) / 10) + '%';
      });
      return parts.join(' · ') + suffix;
    }

    function resolveHeroCopyClient(d) {
      var cfg = (d && d.config) || {};
      var br = (d && d.brand) || {};
      var prods = (d && d.products) || [];
      var isClosed = Boolean(d && (d.storefrontClosed || cfg.enabled === false));
      var wsOn = !isClosed && cfg.wholesaleEnabled !== false;
      var tList = cfg.wholesaleTiers || [];
      var minQ = tList.length ? Math.min.apply(null, tList.map(function(t) { return Math.max(1, Math.floor(Number(t && t.minQty) || 10)); })) : 10;
      var freeShipFmt = fmtVND(cfg.freeShipThreshold || 500000);
      var retDays = typeof cfg.returnDays === 'number' && isFinite(cfg.returnDays) ? Math.max(0, Math.floor(cfg.returnDays)) : 7;
      var dom = String(cfg.customDomain || '').trim().toLowerCase();
      var sample = prods.slice(0, 6).map(function(p) { return p.cleanTitle || p.name || ''; }).join(' ');
      var corpus = [br.brandName || '', cfg.heroBadge || '', cfg.heroTitle || '', cfg.heroSubtitle || '', sample].join(' ').toLowerCase();
      var isCandle = dom.indexOf('bomoc') === 0 || /nến\\s*bơ|sáp\\s*bơ|thạch\\s*cao|bơ\\s*mộc|tealight/i.test(corpus);
      var brandClean = String(br.brandName || 'Cửa hàng Chính hãng').trim() || 'Cửa hàng Chính hãng';
      var rawWsName = String(br.workshopName || '').trim();
      var hasCustomWs = Boolean(rawWsName) && !/xưởng đúc thủ công|bơ mộc/i.test(rawWsName) && rawWsName.toLowerCase() !== brandClean.toLowerCase();

      var hl3 = isClosed
        ? 'Hỗ trợ tra cứu đơn & CSKH trực tuyến'
        : (wsOn ? ('Sỉ gộp mẫu tự do từ ' + minQ + ' SP') : ('Freeship đơn từ ' + freeShipFmt));

      var rawAnn = String(cfg.announcementBar || '').trim();
      var isDefAnn = !rawAnn || (rawAnn.indexOf('Miễn phí vận chuyển toàn quốc đơn lẻ từ 500.000') === 0 && rawAnn.indexOf('Chiết khấu Giá Sỉ') >= 0);
      var effAnn = rawAnn;
      if (isClosed && isDefAnn) {
        effAnn = 'Thông báo: ' + brandClean + ' hiện tạm ngưng nhận đơn trực tuyến để cập nhật danh mục · Hỗ trợ tra cứu đơn đã đặt & tư vấn trực tiếp.';
      } else if (!wsOn && isDefAnn) {
        effAnn = retDays > 0
          ? ('Miễn phí vận chuyển toàn quốc đơn từ ' + freeShipFmt + ' · Kiểm hàng & đổi mới miễn phí trong ' + retDays + ' ngày')
          : ('Miễn phí vận chuyển toàn quốc đơn từ ' + freeShipFmt + ' · Đồng kiểm sản phẩm trước khi thanh toán');
      } else if (!effAnn) {
        effAnn = 'Miễn phí vận chuyển toàn quốc đơn từ ' + freeShipFmt + ' · Chiết khấu Giá Sỉ từ ' + minQ + ' sản phẩm';
      }

      if (isCandle) {
        return {
          isCandle: true,
          effectiveAnnouncementBar: effAnn,
          highlight1: '100% Sáp bơ thực vật không khói',
          highlight2: 'Cốt thạch cao khoáng kháng dầu',
          highlight3: hl3,
          showcaseHeading: 'Tác phẩm tiêu biểu tại xưởng',
          showcaseActionLabel: 'Xem trọn bộ ' + prods.length + ' mẫu →',
          craftIcon: 'FLAME',
          craftPromiseTitle: 'Đúc Thủ Công & Sáp Bơ Thực Vật Thuần Chay',
          craftPromiseDesc: 'Không khói đen, an toàn cho phòng thiền, bàn trà, spa; bề mặt thạch cao kháng dầu mịn đẹp.',
          wsPromiseTitle: wsOn ? 'Chiết Khấu Giá Sỉ Tận Xưởng (Gộp Mẫu Tự Do)' : 'Ưu Đãi Vận Chuyển Toàn Quốc',
          safePromiseTitle: retDays > 0 ? 'Đóng Gói Chống Sốc — Bảo Hành Bể Vỡ 1 Đổi 1' : 'Đóng Gói Chống Sốc Nhiều Lớp Chuyên Dụng',
          safePromiseDesc: retDays > 0
            ? ('Xốp định hình nhiều lớp chuyên dụng, kiểm hàng và đổi mới miễn phí trong ' + retDays + ' ngày.')
            : 'Xốp định hình nhiều lớp chuyên dụng, hỗ trợ kiểm tra sản phẩm ngay khi nhận hàng.'
        };
      }
      return {
        isCandle: false,
        effectiveAnnouncementBar: effAnn,
        highlight1: 'Sản phẩm chính hãng tuyển chọn',
        highlight2: retDays > 0 ? ('Đồng kiểm & đổi trả trong ' + retDays + ' ngày') : 'Đồng kiểm hàng trước khi nhận',
        highlight3: hl3,
        showcaseHeading: 'Sản phẩm tiêu biểu',
        showcaseActionLabel: 'Xem tất cả ' + prods.length + ' SP →',
        craftIcon: 'SPARKLES',
        craftPromiseTitle: hasCustomWs ? (rawWsName + ' — Cam Kết Chất Lượng') : (brandClean + ' — Tuyển Chọn Chính Hãng'),
        craftPromiseDesc: 'Kiểm định chất lượng kỹ lưỡng từng sản phẩm trước khi xuất kho, hình ảnh và thông số minh bạch.',
        wsPromiseTitle: wsOn ? 'Chính Sách Chiết Khấu Sỉ Linh Hoạt (Gộp Mẫu)' : 'Ưu Đãi Vận Chuyển Toàn Quốc',
        safePromiseTitle: retDays > 0 ? ('Đóng Gói Chuẩn — Đổi Trả Trong ' + retDays + ' Ngày') : 'Đóng Gói An Toàn — Đồng Kiểm Khi Nhận',
        safePromiseDesc: retDays > 0
          ? ('Đóng gói tiêu chuẩn giao toàn quốc, kiểm hàng khi nhận và hỗ trợ đổi mới trong ' + retDays + ' ngày.')
          : 'Đóng gói tiêu chuẩn giao toàn quốc, quý khách được kiểm tra sản phẩm trước khi thanh toán.'
      };
    }

    function selectHeroProductsClient(prods, maxItems) {
      var limit = maxItems || 3;
      if (!Array.isArray(prods) || limit <= 0) return [];
      var withImg = prods.filter(function(p) { return Boolean(p && typeof p.image === 'string' && p.image.trim()); });
      if (!withImg.length) return [];
      var orderable = withImg.filter(function(p) { return p.availableToOrder !== false; });
      var pool = orderable.length ? orderable : withImg;
      var byTitle = {};
      var keys = [];
      pool.forEach(function(p) {
        var k = String(p.cleanTitle || p.name || p.sku).split('— Phân loại:')[0].trim().toLowerCase();
        if (!byTitle[k]) {
          byTitle[k] = p;
          keys.push(k);
        } else if (!byTitle[k].inStock && Boolean(p.inStock)) {
          byTitle[k] = p;
        }
      });
      var distinct = keys.map(function(k) { return byTitle[k]; });
      var selected = [];
      var used = {};
      var familyFns = [
        function(lead) { return lead.indexOf('hũ ') === 0 || lead.indexOf('cốc ') === 0; },
        function(lead) { return lead.indexOf('nến ') === 0 || lead.indexOf('nến bơ') >= 0 || lead.indexOf('tealight') >= 0; },
        function(lead) { return lead.indexOf('khay ') === 0 || lead.indexOf('đế nến') >= 0 || lead.indexOf('chân nến') >= 0; }
      ];
      familyFns.forEach(function(fn) {
        if (selected.length >= limit) return;
        var hit = distinct.find(function(p) {
          var lead = String(p.cleanTitle || p.name || '').trim().slice(0, 32).toLowerCase();
          return !used[p.id] && fn(lead);
        });
        if (hit) {
          selected.push(hit);
          used[hit.id] = true;
        }
      });
      distinct.forEach(function(p) {
        if (selected.length < limit && !used[p.id]) {
          selected.push(p);
          used[p.id] = true;
        }
      });
      pool.forEach(function(p) {
        if (selected.length < limit && !used[p.id]) {
          selected.push(p);
          used[p.id] = true;
        }
      });
      return selected;
    }

    function scrollToCatalog() {
      STATE.tab = 'PRODUCTS';
      var heroSec = document.getElementById('heroSection');
      if (heroSec) heroSec.classList.remove('hidden');
      ['PRODUCTS', 'WHOLESALE', 'CONTACT', 'TRACKING'].forEach(function(t) {
        var sec = document.getElementById('sec-' + t);
        var btn = document.getElementById('tab-' + t);
        if (sec) sec.classList.toggle('hidden', t !== 'PRODUCTS');
        if (btn) btn.classList.toggle('active', t === 'PRODUCTS');
      });
      var mainEl = document.getElementById('mainContent');
      var beh = prefersReducedMotionClient() ? 'auto' : 'smooth';
      if (mainEl && mainEl.scrollIntoView) {
        mainEl.scrollIntoView({ behavior: beh, block: 'start' });
      }
    }

    function onHeroStageClick() {
      if (STATE.heroStageProductId) {
        openProdModal(STATE.heroStageProductId);
        return;
      }
      scrollToCatalog();
    }

    function openHeroShowcaseIdx(idx) {
      var list = STATE.heroShowcase || [];
      var item = list[idx];
      if (item && item.id) {
        openProdModal(item.id);
      }
    }

    function renderShopeeBanners() {
      var wrap = document.getElementById('shopeeBannerShowcase');
      if (!wrap) return;
      var isClosed = Boolean(STATE.data && (STATE.data.storefrontClosed || (STATE.data.config && STATE.data.config.enabled === false)));
      var banners = (STATE.data && STATE.data.config && STATE.data.config.banners) || null;
      var showBanners = Boolean(!isClosed && banners && banners.enabled !== false);
      var heroCover = document.getElementById('heroCoverWrap');
      var heroMainGrid = document.getElementById('heroMainGrid');
      var brandNameTxt = (STATE.data && STATE.data.brand && STATE.data.brand.brandName) || 'Cửa hàng';
      var allProdsForHero = (STATE.data && STATE.data.products) || [];
      var pickedHero = isClosed ? [] : selectHeroProductsClient(allProdsForHero, 3);
      var heroCopyLive = resolveHeroCopyClient(STATE.data);

      if (banners && banners.shopLogoUrl) {
        var logoWrap = document.getElementById('brandLogoWrap');
        if (logoWrap && !(logoWrap.querySelector && logoWrap.querySelector('.v7-mark'))) {
          logoWrap.innerHTML = '<img src="' + esc(banners.shopLogoUrl) + '" alt="' + esc(brandNameTxt) + '" referrerpolicy="no-referrer" class="brand-logo-img" />';
        }
      }

      if (heroCover) {
        var stageUrl = '';
        var stageMobUrl = '';
        var stageAlt = '';
        var stageProd = null;
        var stripItems = pickedHero;
        if (!isClosed) {
          if (showBanners && banners.coverBannerUrl) {
            stageUrl = banners.coverBannerUrl;
            stageMobUrl = banners.mobileCoverBannerUrl || '';
            stageAlt = brandNameTxt + ' — Không gian trưng bày chính thức';
          } else if (showBanners && banners.carouselBanners && banners.carouselBanners[0] && banners.carouselBanners[0].imageUrl) {
            stageUrl = banners.carouselBanners[0].imageUrl;
            stageMobUrl = banners.carouselBanners[0].mobileImageUrl || '';
            stageAlt = banners.carouselBanners[0].title || (brandNameTxt + ' — Bộ sưu tập nổi bật');
          } else if (pickedHero[0] && pickedHero[0].image) {
            stageUrl = pickedHero[0].image;
            stageAlt = pickedHero[0].cleanTitle || pickedHero[0].name;
            stageProd = pickedHero[0];
            stripItems = pickedHero.length >= 2 ? pickedHero : [];
          }
        }
        STATE.heroStageProductId = stageProd ? stageProd.id : '';
        STATE.heroShowcase = stripItems;

        var hasVisual = Boolean(stageUrl || stripItems.length > 0);
        if (heroMainGrid) {
          heroMainGrid.classList.toggle('single', !hasVisual);
        }
        if (hasVisual) {
          heroCover.className = 'hero-showcase-card';
          var capHtml = stageProd
            ? '<span class="hero-stage-caption fallback"><span class="hero-stage-cap-name">' + esc(shortHeroLabelClient(stageProd.cleanTitle || stageProd.name, 36)) + '</span><span class="hero-stage-cap-price">' + fmtVND(stageProd.retailPrice) + ' · Xem →</span></span>'
            : '<span class="hero-stage-caption">Khám phá bộ sưu tập ›</span>';
          var coverPart = stageUrl
            ? '<button type="button" class="hero-cover-media" onclick="onHeroStageClick()" aria-label="' + esc(stageAlt) + '"><picture>' +
                (stageMobUrl ? '<source media="(max-width: 640px)" srcset="' + esc(stageMobUrl) + '" />' : '') +
                '<img src="' + esc(stageUrl) + '" alt="' + esc(stageAlt) + '" referrerpolicy="no-referrer" />' +
              '</picture>' + capHtml + '</button>'
            : '';
          var colsCnt = Math.min(3, Math.max(1, stripItems.length || 3));
          var stripPart = stripItems.length > 0
            ? '<div class="hero-featured-strip' + (stageUrl ? ' with-cover' : '') + '">' +
                '<div class="hero-featured-head">' +
                  '<span>' + esc(heroCopyLive.showcaseHeading) + '</span>' +
                  '<button type="button" class="hero-featured-more" onclick="scrollToCatalog()">' + esc(heroCopyLive.showcaseActionLabel) + '</button>' +
                '</div>' +
                '<div class="hero-featured-grid cols-' + colsCnt + '">' +
                  stripItems.map(function(it, idx) {
                    return '<button type="button" class="hero-mini-item" onclick="openHeroShowcaseIdx(' + idx + ')">' +
                      (it.image ? '<img src="' + esc(it.image) + '" alt="' + esc(it.cleanTitle || it.name) + '" referrerpolicy="no-referrer" loading="lazy" />' : '') +
                      '<div class="hero-mini-meta">' +
                        '<div class="hero-mini-name">' + esc(shortHeroLabelClient(it.cleanTitle || it.name)) + '</div>' +
                        '<div class="hero-mini-price">' + fmtVND(it.retailPrice) + '</div>' +
                      '</div>' +
                    '</button>';
                  }).join('') +
                '</div>' +
              '</div>'
            : '';
          heroCover.innerHTML = coverPart + stripPart;
        } else {
          heroCover.className = 'hidden';
          heroCover.innerHTML = '';
        }
      }

      if (isClosed || !banners || banners.enabled === false) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }

      var carousels = banners.carouselBanners || [];
      var spotlights = banners.spotlightBanners || [];
      var collections = banners.collectionBanners || [];
      if (!carousels.length && !spotlights.length && !collections.length) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }

      if (STATE.carouselIdx >= carousels.length) STATE.carouselIdx = 0;
      wrap.classList.remove('hidden');

      var topHtml = '';
      if (carousels.length || spotlights.length) {
        var totalCards = (carousels.length ? 1 : 0) + spotlights.length;
        var singleCls = totalCards <= 1 ? ' single' : '';
        topHtml += '<div class="banner-top-grid' + singleCls + '">';

        if (carousels.length) {
          var slidesHtml = carousels.map(function(s, i) {
            var act = i === STATE.carouselIdx ? ' active' : '';
            var clickable = Boolean(s.targetSku || s.shopeeProductId || s.filterKeyword || s.linkUrl);
            var picHtml = '<picture>' +
              (s.mobileImageUrl ? '<source media="(max-width: 640px)" srcset="' + esc(s.mobileImageUrl) + '" />' : '') +
              '<img src="' + esc(s.imageUrl) + '" alt="' + esc(s.title || (brandNameTxt + ' #' + (i + 1))) + '" referrerpolicy="no-referrer" />' +
            '</picture>';
            return '<div class="carousel-slide' + act + '" aria-hidden="' + (i === STATE.carouselIdx ? 'false' : 'true') + '">' +
              (clickable
                ? '<button type="button" class="carousel-hit-btn" aria-label="' + esc(s.title || ('Xem bộ sưu tập #' + (i + 1))) + '" onclick="onCarouselSlideClick(' + i + ')">' + picHtml + '</button>'
                : picHtml) +
            '</div>';
          }).join('');

          var navBtns = carousels.length > 1
            ? '<button type="button" class="carousel-nav prev" aria-label="Banner trước" onclick="stepCarousel(-1)">‹</button>' +
              '<button type="button" class="carousel-nav next" aria-label="Banner tiếp" onclick="stepCarousel(1)">›</button>'
            : '';

          var dotsHtml = carousels.map(function(s, i) {
            return '<button type="button" class="carousel-dot' + (i === STATE.carouselIdx ? ' active' : '') + '" aria-label="Slide ' + (i + 1) + '" onclick="setCarouselSlide(' + i + ')"></button>';
          }).join('');

          var curSlide = carousels[STATE.carouselIdx] || {};
          var barTitle = curSlide.title || ('Bộ sưu tập Thủ công ' + brandNameTxt);

          topHtml += '<div class="banner-card" onmouseenter="STATE.carouselPaused=true" onmouseleave="STATE.carouselPaused=false">' +
            '<div class="carousel-stage">' + slidesHtml + navBtns + '</div>' +
            '<div class="carousel-bar">' +
              '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:8px;">' + esc(barTitle) + ' (' + (STATE.carouselIdx + 1) + '/' + carousels.length + ')</span>' +
              '<div class="carousel-dots">' + dotsHtml + '</div>' +
            '</div>' +
          '</div>';
        }

        spotlights.forEach(function(sb, sIdx) {
          var ratio = clampRatioClient(sb.aspectRatio, 1.796);
          var hsHtml = (sb.hotspots || []).map(function(hs, hIdx) {
            var matched = findProductByBannerRef(hs.targetSku, hs.shopeeProductId);
            var lbl = (matched && matched.cleanTitle) || hs.label || ('Xem sản phẩm #' + (hIdx + 1));
            var pillInner = matched ? ('<span>' + esc(fmtVND(matched.retailPrice)) + '</span>' + SVG_EYE_CLIENT) : ('<span>Xem SP</span>' + SVG_EYE_CLIENT);
            return '<button type="button" class="hotspot-zone" title="' + esc(lbl) + '" aria-label="' + esc(lbl) + '"' +
              ' style="left:' + hs.x + '%;top:' + hs.y + '%;width:' + hs.w + '%;height:' + hs.h + '%;"' +
              ' onclick="onSpotlightHotspotClick(' + sIdx + ',' + hIdx + ')">' +
              '<span class="hotspot-pill">' + pillInner + '</span>' +
            '</button>';
          }).join('');

          topHtml += '<div class="banner-card">' +
            '<div class="hotspot-stage" style="aspect-ratio:' + ratio + ';">' +
              '<picture>' +
                (sb.mobileImageUrl ? '<source media="(max-width: 640px)" srcset="' + esc(sb.mobileImageUrl) + '" />' : '') +
                '<img src="' + esc(sb.imageUrl) + '" alt="' + esc(sb.title || (brandNameTxt + ' tiêu điểm')) + '" referrerpolicy="no-referrer" />' +
              '</picture>' +
              hsHtml +
            '</div>' +
          '</div>';
        });

        topHtml += '</div>';
      }

      var colHtml = '';
      if (collections.length) {
        var allProds = (STATE.data && STATE.data.products) || [];
        var visibleCols = collections.map(function(col, cIdx) {
          var cnt = allProds.filter(function(p) { return matchesColFilter(p, col); }).length;
          return { col: col, cIdx: cIdx, cnt: cnt };
        }).filter(function(entry) {
          return entry.cnt > 0 || Boolean(entry.col.shopeeUrl);
        });

        if (visibleCols.length) {
          var gridColsCls = visibleCols.length === 3 ? ' cols-3' : (visibleCols.length <= 2 ? ' cols-2' : '');
          colHtml = '<div class="col-banner-grid' + gridColsCls + '">' + visibleCols.map(function(entry) {
            var col = entry.col;
            var cnt = entry.cnt;
            if (cnt === 0 && col.shopeeUrl) {
              return '<a href="' + esc(col.shopeeUrl) + '" target="_blank" rel="noopener noreferrer" class="col-banner-btn">' +
                '<img src="' + esc(col.imageUrl) + '" alt="' + esc(col.name) + '" referrerpolicy="no-referrer" loading="lazy" />' +
                '<div style="min-width:0;flex:1;">' +
                  '<div class="col-banner-title">' + esc(col.name) + '</div>' +
                  '<div class="col-banner-sub shopee">Xem trên Shopee ↗</div>' +
                '</div>' +
              '</a>';
            }
            var isAct = STATE.selectedCollectionId === col.id;
            return '<button type="button" class="col-banner-btn' + (isAct ? ' active' : '') + '" onclick="toggleCollectionIdx(' + entry.cIdx + ')">' +
              '<img src="' + esc(col.imageUrl) + '" alt="' + esc(col.name) + '" referrerpolicy="no-referrer" loading="lazy" />' +
              '<div style="min-width:0;flex:1;">' +
                '<div class="col-banner-title">' + esc(col.name) + '</div>' +
                '<div class="col-banner-sub">' + (isAct ? 'Đang lọc · Bỏ chọn' : (cnt + ' mẫu tại xưởng')) + '</div>' +
              '</div>' +
            '</button>';
          }).join('') + '</div>';
        }
      }

      wrap.innerHTML = topHtml + colHtml;
    }

    function renderCategoryPills() {
      var cats = (STATE.data && STATE.data.categories) || [];
      var cols = (STATE.data && STATE.data.config && STATE.data.config.banners && STATE.data.config.banners.collectionBanners) || [];
      var allProds = (STATE.data && STATE.data.products) || [];
      var activeCol = STATE.selectedCollectionId === 'ALL' ? null : cols.find(function(x) {
        return x.id === STATE.selectedCollectionId && allProds.some(function(p) { return matchesColFilter(p, x); });
      });
      var row = document.getElementById('catFilterRow');
      if (!row) return;
      if (cats.length <= 1 && !activeCol) {
        row.classList.remove('visible');
        row.innerHTML = '';
        return;
      }
      row.classList.add('visible');
      var totalLen = allProds.length;
      var html = '<button type="button" class="tab-btn ' + (STATE.selectedCat === 'ALL' && !activeCol ? 'active' : '') + '" style="min-height:34px;border-radius:999px;border-color:#e5ded5;font-size:12px;" onclick="setCategory(\\'ALL\\')">Tất cả (' + totalLen + ')</button>';
      if (activeCol) {
        html += '<button type="button" class="tab-btn wholesale active" style="min-height:34px;border-radius:999px;font-size:12px;" onclick="toggleCollectionFilter(\\'' + jsAttr(activeCol.id) + '\\')">Bộ sưu tập: ' + esc(activeCol.name) + ' ✕</button>';
        if (activeCol.shopeeUrl) {
          html += '<a href="' + esc(activeCol.shopeeUrl) + '" target="_blank" rel="noopener" class="btn-outline" style="min-height:34px;border-radius:999px;font-size:11.5px;padding:0 12px;">Xem trên Shopee ↗</a>';
        }
      }
      if (cats.length > 1) {
        html += cats.map(function(c) {
          var isAct = STATE.selectedCat === c.id;
          return '<button type="button" class="tab-btn ' + (isAct ? 'active' : '') + '" style="min-height:34px;border-radius:999px;border-color:#e5ded5;font-size:12px;" onclick="setCategory(\\'' + jsAttr(c.id) + '\\')">' + esc(c.name) + '</button>';
        }).join('');
      }
      row.innerHTML = html;
    }

    function renderProducts() {
      var q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
      var sort = document.getElementById('sortSelect').value;
      var grid = document.getElementById('productGrid');
      var isClosed = Boolean(STATE.data && (STATE.data.storefrontClosed || (STATE.data.config && STATE.data.config.enabled === false)));
      var tb = document.getElementById('catalogToolbar');
      if (tb) tb.classList.toggle('hidden', isClosed);
      document.getElementById('prodCountNav').textContent = String(((STATE.data && STATE.data.products) || []).length);
      if (typeof renderV7EditorialGrid === 'function') renderV7EditorialGrid();

      if (isClosed) {
        grid.innerHTML = '<div class="panel closed-store-panel">' +
          '<h3 style="font-size:16px;font-weight:800;margin-bottom:6px;">Website hiện đang tạm ngưng nhận đơn trực tuyến để cập nhật danh mục</h3>' +
          '<p style="font-size:13px;color:#57534e;margin-bottom:14px;">Quý khách vẫn có thể tra cứu trạng thái đơn hàng đã đặt hoặc gửi tin nhắn liên hệ trực tiếp để được phục vụ ngay.</p>' +
          '<div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn-primary" onclick="switchTab(\\'CONTACT\\')">Liên hệ Cửa hàng</button>' +
            '<button type="button" class="btn-outline" onclick="switchTab(\\'TRACKING\\')">Tra cứu đơn hàng</button>' +
          '</div></div>';
        return;
      }

      var wsAllowed = !(STATE.data && STATE.data.config && STATE.data.config.wholesaleEnabled === false);
      var cols = (STATE.data && STATE.data.config && STATE.data.config.banners && STATE.data.config.banners.collectionBanners) || [];
      var allProds = (STATE.data && STATE.data.products) || [];
      var activeCol = STATE.selectedCollectionId === 'ALL' ? null : cols.find(function(x) {
        return x.id === STATE.selectedCollectionId && allProds.some(function(p) { return matchesColFilter(p, x); });
      });
      var qTokens = normalizeViText(q).split(/\\s+/).filter(Boolean);
      var list = allProds.filter(function(p) {
        if (STATE.selectedCat !== 'ALL' && p.categoryId !== STATE.selectedCat) return false;
        if (activeCol && !matchesColFilter(p, activeCol)) return false;
        if (!qTokens.length) return true;
        var hay = normalizeViText((p.name || '') + ' ' + (p.cleanTitle || '') + ' ' + (p.variantLabel || '') + ' ' + (p.sku || '') + ' ' + (p.description || ''));
        return qTokens.every(function(tk) { return hay.indexOf(tk) >= 0; });
      });
      if (sort === 'PRICE_ASC') list.sort(function(a, b) { return a.retailPrice - b.retailPrice; });
      else if (sort === 'PRICE_DESC') list.sort(function(a, b) { return b.retailPrice - a.retailPrice; });
      else list.sort(function(a, b) { return (v7IsRawMaterial(a) ? 1 : 0) - (v7IsRawMaterial(b) ? 1 : 0); });

      if (!list.length) {
        grid.innerHTML = '<div class="panel" style="grid-column:1/-1;text-align:center;padding:40px;">' +
          '<p style="font-weight:700;margin-bottom:10px;">Không tìm thấy sản phẩm phù hợp với từ khóa.</p>' +
          '<button type="button" class="btn-outline" onclick="clearSearchInput();setCategory(\\'ALL\\');">Xem toàn bộ ' + allProds.length + ' mẫu</button>' +
        '</div>';
        return;
      }
      grid.innerHTML = list.map(function(p) {
        var wsList = wsAllowed ? (p.wholesalePrices || []) : [];
        var firstWs = wsList[0];
        var bestWs = wsList[wsList.length - 1];
        var canBuy = p.availableToOrder !== false;
        var cardTitle = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name;
        var priceHtml = '';
        if (STATE.priceMode === 'WHOLESALE' && wsList.length) {
          priceHtml = '<div class="ws-mini-table">' +
            '<div class="ws-mini-row" style="color:#57534e"><span>Giá lẻ:</span><span class="money" style="text-decoration:line-through">' + fmtVND(p.retailPrice) + '</span></div>' +
            wsList.map(function(w) {
              return '<div class="ws-mini-row"><span>Từ ' + w.minQty + ' SP (' + esc(w.badge) + '):</span><strong class="money" style="color:#6f3d15">' + fmtVND(w.unitPrice) + '</strong></div>';
            }).join('') +
            '</div>';
        } else {
          priceHtml = '<div><span class="retail-price">' + fmtVND(p.retailPrice) + '</span> <small style="color:#57534e">/ ' + esc(p.unit) + '</small></div>' +
            (firstWs ? '<div class="ws-hint">Giá sỉ từ ' + firstWs.minQty + ' SP: <strong class="money">' + fmtVND(firstWs.unitPrice) + '</strong></div>' : '');
        }
        var addQty = (STATE.priceMode === 'WHOLESALE' && firstWs) ? firstWs.minQty : 1;
        var isRawCard = v7IsRawMaterial(p);
        var pHref = '/san-pham/' + esc(p.seoSlug || p.sku || 'san-pham') + '/';
        return '<article class="prod-card">' +
          '<a href="' + pHref + '" class="prod-img-wrap' + (isRawCard ? ' is-raw' : '') + '" aria-label="Xem nhanh ' + esc(cardTitle) + '" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openProdModal(\\'' + jsAttr(p.id) + '\\');}">' +
            (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(cardTitle) + '" width="360" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" />' : '') +
            (p.variantLabel ? '<span class="badge-var">' + esc(p.variantLabel) + '</span>' : '') +
            (bestWs ? '<span class="badge-ws">Sỉ từ ' + fmtVND(bestWs.unitPrice) + '</span>' : '') +
          '</a>' +
          '<div class="prod-body">' +
            '<div>' +
              '<div class="sku-line"><span class="stock-ok">' + esc(isRawCard ? ('Nguyên liệu DIY · ' + (p.unit || 'túi')) : (p.stockLabel || 'Sẵn sàng đặt')) + '</span></div>' +
              '<h3 class="prod-title"><a href="' + pHref + '" class="prod-title-btn" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openProdModal(\\'' + jsAttr(p.id) + '\\');}">' + esc(cardTitle) + '</a></h3>' +
              (p.variantLabel ? '<div class="prod-var-txt">Phân loại: ' + esc(p.variantLabel) + '</div>' : '') +
            '</div>' +
            '<div class="price-area">' +
              priceHtml +
              '<div class="card-actions">' +
                '<a href="' + pHref + '" class="btn-sm-out" style="display:inline-flex;align-items:center;justify-content:center;" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openProdModal(\\'' + jsAttr(p.id) + '\\');}">Chi tiết</a>' +
                (canBuy
                  ? '<button type="button" class="btn-sm-buy" onclick="addToCart(\\'' + jsAttr(p.id) + '\\',' + addQty + ')">+ ' + (addQty > 1 ? 'Thêm ' + addQty + ' SP' : 'Chọn mua') + '</button>'
                  : '<button type="button" class="btn-sm-out" disabled style="opacity:0.55;cursor:not-allowed;">Tạm hết hàng</button>') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');
    }

    function updateWsSimulator() {
      var box = document.getElementById('wsSimBox');
      var qIn = document.getElementById('wsQty');
      if (!box) return;
      var tiers = ((STATE.data && STATE.data.config && STATE.data.config.wholesaleTiers) || []).slice().sort(function(a, b) { return b.minQty - a.minQty; });
      var minQ = minWholesaleQtyClient();
      var qty = Math.max(minQ, Math.floor(Number(qIn && qIn.value) || 30));
      var matched = tiers.find(function(t) { return qty >= t.minQty; }) || tiers[tiers.length - 1] || null;
      box.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px;"><span>Sản lượng dự kiến mỗi đơn:</span><strong class="money" style="color:#6f3d15">' + qty + ' sản phẩm</strong></div>' +
        (matched ? '<div style="margin-top:4px;font-size:11.5px;color:#57534e;">Mức áp dụng dự kiến: <strong style="color:#1c1917">' + esc(matched.label) + ' (Chiết khấu ' + matched.discountPercent + '%)</strong></div>' : '');
    }

    function renderWholesaleSection() {
      var tiers = (STATE.data.config && STATE.data.config.wholesaleTiers) || [];
      document.getElementById('tierCardsGrid').innerHTML = tiers.map(function(t, i) {
        return '<div class="tier-card ' + (i === 1 ? 'featured' : '') + '">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
            '<span class="domain-pill" style="background:#8c4f1e;color:#fff;border:none;">Chiết khấu ' + esc(t.badge) + '</span>' +
            '<small style="font-weight:700;color:#57534e">Tối thiểu ' + t.minQty + ' SP</small>' +
          '</div>' +
          '<h3 style="font-size:15.5px;font-weight:800;margin-bottom:4px;">' + esc(t.label) + '</h3>' +
          '<p style="font-size:12.5px;color:#57534e;">' + esc(t.description) + '</p>' +
        '</div>';
      }).join('');

      document.getElementById('wsTableHead').innerHTML = '<tr><th>Sản phẩm / SKU</th><th class="num">Giá lẻ</th>' +
        tiers.map(function(t) { return '<th class="num">Từ ' + t.minQty + ' SP (' + esc(t.badge) + ')</th>'; }).join('') +
        '<th style="text-align:center;white-space:nowrap;">Đặt sỉ</th></tr>';

      var minQWs = minWholesaleQtyClient();
      var prods = STATE.data.products || [];
      document.getElementById('wsTableBody').innerHTML = prods.map(function(p) {
        var canBuy = p.availableToOrder !== false;
        var rowTitle = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name;
        return '<tr>' +
          '<td><div class="sku-code" style="font-size:10.5px;color:#57534e">' + esc(p.sku) + '</div><strong>' + esc(rowTitle) + '</strong>' +
          (p.variantLabel ? '<div style="font-size:11.5px;color:#6f3d15;font-weight:600;">Phân loại: ' + esc(p.variantLabel) + '</div>' : '') + '</td>' +
          '<td class="num" style="color:#57534e">' + fmtVND(p.retailPrice) + '</td>' +
          tiers.map(function(t) {
            return '<td class="num"><strong>' + fmtVND(calcWsPrice(p.retailPrice, t.discountPercent)) + '</strong></td>';
          }).join('') +
          '<td style="text-align:center">' +
            (canBuy
              ? '<button type="button" class="btn-sm-out" style="padding:0 12px;min-height:36px;" onclick="addToCart(\\'' + jsAttr(p.id) + '\\',' + minQWs + ')">+' + minQWs + '</button>'
              : '<button type="button" class="btn-sm-out" disabled style="padding:0 8px;min-height:36px;opacity:0.55;cursor:not-allowed;">Tạm hết</button>') +
          '</td>' +
        '</tr>';
      }).join('');

      var mBox = document.getElementById('wsMobileCards');
      if (mBox) {
        mBox.innerHTML = prods.map(function(p) {
          var canBuy = p.availableToOrder !== false;
          var cTitle = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name;
          return '<div class="ws-m-card">' +
            '<div class="ws-m-head">' +
              (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(cTitle) + '" loading="lazy" />' : '') +
              '<div style="min-width:0;flex:1;">' +
                '<div style="font-size:13px;font-weight:800;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">' + esc(cTitle) + '</div>' +
                '<div style="font-size:11px;margin-top:3px;">' +
                  (p.variantLabel ? '<strong style="color:#6f3d15;">' + esc(p.variantLabel) + '</strong> · ' : '') +
                  '<span class="sku-code" style="font-size:10px;color:#57534e;">' + esc(p.sku) + '</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="ws-m-tiers">' +
              tiers.slice(0, 3).map(function(t) {
                return '<div><div style="font-size:10px;color:#57534e;font-weight:650;">≥' + t.minQty + ' (' + esc(t.badge) + ')</div>' +
                  '<div class="money" style="font-size:12px;font-weight:850;color:#6f3d15;margin-top:2px;">' + fmtVND(calcWsPrice(p.retailPrice, t.discountPercent)) + '</div></div>';
              }).join('') +
            '</div>' +
            '<div class="ws-m-foot">' +
              '<span style="font-size:11.5px;color:#57534e;">Giá lẻ: <span class="money" style="text-decoration:line-through;">' + fmtVND(p.retailPrice) + '</span></span>' +
              (canBuy
                ? '<button type="button" class="btn-sm-buy" style="min-height:38px;padding:0 14px;" onclick="addToCart(\\'' + jsAttr(p.id) + '\\',' + minQWs + ')">+ Thêm ' + minQWs + ' ' + esc(p.unit) + '</button>'
                : '<button type="button" class="btn-sm-out" disabled style="min-height:38px;opacity:0.55;">Tạm hết</button>') +
            '</div>' +
          '</div>';
        }).join('');
      }
      updateWsSimulator();
    }

    function renderContactSection() {
      var c = (STATE.data.config && STATE.data.config.contact) || {};
      var bName = (STATE.data.brand && STATE.data.brand.brandName) || 'Xưởng';
      var isV7 = Boolean(document.body && document.body.classList && document.body.classList.contains('v7-mode'));
      var safeZalo = /^https:\\/\\//i.test(String(c.zaloUrl || '').trim()) ? String(c.zaloUrl).trim() : '';
      var zaloFab = document.getElementById('floatingZaloBtn');
      if (zaloFab) {
        if (safeZalo) {
          zaloFab.href = safeZalo;
          zaloFab.classList.remove('hidden');
        } else {
          zaloFab.classList.add('hidden');
        }
      }
      if (document.body && document.body.classList) {
        document.body.classList.toggle('has-zalo-fab', Boolean(safeZalo));
      }
      var items = [
        c.hotline ? { label: 'Hotline Tư vấn & Đặt sỉ nhanh', html: '<a href="tel:' + esc(c.hotline.replace(/\\s+/g,'')) + '">' + esc(c.hotline) + '</a>' } : null,
        safeZalo ? {
          highlight: true,
          label: 'Zalo Tư vấn & Báo Sỉ trực tiếp' + (isV7 ? ' · Thái Mỹ' : ''),
          html: '<a href="' + esc(safeZalo) + '" target="_blank" rel="noopener noreferrer" style="color:#0068ff;text-decoration:underline;text-underline-offset:2px;">Nhắn Zalo ngay ↗</a>' +
            (isV7 ? '<div class="contact-zalo-qr"><img src="/sf-v7/img/zalo-qr.jpg" alt="Mã QR Zalo Thái Mỹ — Bơ Mộc Decor" width="112" height="141" loading="lazy" /><div style="flex:1;min-width:150px;font-size:12.5px;color:#2b4368;"><strong>Quét mã trên điện thoại</strong><br/>Mở Zalo quét QR hoặc nhấn link bên trên để gặp trực tiếp xưởng.</div></div>' : '')
        } : null,
        (!c.hotline && !safeZalo) ? { highlight: true, label: 'Tư vấn trực tuyến (08:30 – 21:00) cùng ' + bName, html: '<span style="font-size:12.5px;color:#57534e;display:block;margin-top:2px;">Để lại SĐT/Zalo tại biểu mẫu bên cạnh — đội ngũ CSKH &amp; xưởng ' + esc(bName) + ' tiếp nhận ngay và phản hồi trong giờ làm việc.</span>' } : null,
        c.shopeeUrl ? { label: 'Gian hàng Shopee Chính hãng', html: '<a href="' + esc(c.shopeeUrl) + '" target="_blank" rel="noopener" style="color:#c2410c">' + esc(c.shopeeUrl) + ' ↗</a>' } : null,
        c.facebookUrl ? { label: 'Fanpage Facebook Chính thức', html: '<a href="' + esc(c.facebookUrl) + '" target="_blank" rel="noopener" style="color:#1d4ed8">' + esc(c.facebookUrl) + ' ↗</a>' } : null,
        c.tiktokUrl ? { label: 'Kênh TikTok Chính thức', html: '<a href="' + esc(c.tiktokUrl) + '" target="_blank" rel="noopener" style="color:#1c1917">' + esc(c.tiktokUrl) + ' ↗</a>' } : null,
        c.email ? { label: 'Email Hợp tác & Báo giá Doanh nghiệp', html: '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' } : null,
        c.address ? { label: 'Địa chỉ Xưởng / Showroom Chính thức', html: '<strong>' + esc(c.address) + '</strong>' } : null,
        c.workingHours ? { label: 'Giờ mở cửa & Hỗ trợ', html: '<strong>' + esc(c.workingHours) + '</strong>' } : null
      ].filter(Boolean);
      document.getElementById('contactDetailsList').innerHTML = items.map(function(it) {
        return '<div class="contact-item' + (it.highlight ? ' highlight' : '') + '"><small>' + esc(it.label) + '</small>' + it.html + '</div>';
      }).join('');
    }

    function syncUrlSkuParam(skuVal) {
      try {
        if (!window.history || typeof window.history.replaceState !== 'function' || !window.location || !window.location.href) return;
        var u = new URL(window.location.href);
        if (skuVal) u.searchParams.set('sku', skuVal);
        else u.searchParams.delete('sku');
        window.history.replaceState(null, '', u.pathname + u.search + u.hash);
      } catch (e) {}
    }

    function setModalImgIdx(idx) {
      var p = (STATE.data.products || []).find(function(x) { return x.id === STATE.modalProdId; });
      if (!p) return;
      var imgs = (Array.isArray(p.images) && p.images.length) ? p.images : (p.image ? [p.image] : []);
      var len = imgs.length || 1;
      STATE.modalImgIdx = ((idx % len) + len) % len;
      renderProdModalContent();
      syncZoomModalDom();
    }

    function stepModalImg(delta) {
      setModalImgIdx((STATE.modalImgIdx || 0) + delta);
    }

    function setModalTab(tabKey) {
      STATE.modalTab = tabKey;
      renderProdModalContent();
    }

    function setModalQtyDirect(nextQty) {
      STATE.modalQty = Math.max(1, Math.min(999, Math.floor(Number(nextQty) || 1)));
      renderProdModalContent();
    }

    function stepModalQty(delta) {
      setModalQtyDirect((STATE.modalQty || 1) + delta);
    }

    function syncZoomModalDom() {
      var zModal = document.getElementById('prodZoomModal');
      if (!zModal) return;
      if (!STATE.zoomOpen) {
        zModal.classList.remove('open');
        zModal.setAttribute('aria-hidden', 'true');
        return;
      }
      var p = (STATE.data.products || []).find(function(x) { return x.id === STATE.modalProdId; });
      var imgs = p && Array.isArray(p.images) && p.images.length ? p.images : (p && p.image ? [p.image] : []);
      var activeImg = imgs[STATE.modalImgIdx] || (p && p.image) || '';
      var zImg = document.getElementById('prodZoomImg');
      var zPrev = document.getElementById('prodZoomPrevBtn');
      var zNext = document.getElementById('prodZoomNextBtn');
      if (zImg) {
        zImg.src = activeImg;
        zImg.alt = (p && (p.cleanTitle || p.name)) || '';
      }
      if (zPrev) zPrev.classList.toggle('hidden', imgs.length <= 1);
      if (zNext) zNext.classList.toggle('hidden', imgs.length <= 1);
      zModal.classList.add('open');
      zModal.setAttribute('aria-hidden', 'false');
    }

    function openZoomModal() {
      STATE.zoomOpen = true;
      syncZoomModalDom();
    }

    function closeZoomModal() {
      STATE.zoomOpen = false;
      syncZoomModalDom();
    }

    function renderProdModalContent() {
      var p = (STATE.data.products || []).find(function(x) { return x.id === STATE.modalProdId; });
      if (!p) return;
      var wsAllowed = isWholesaleAllowed();
      var minQModal = minWholesaleQtyClient();
      var canBuy = p.availableToOrder !== false && !isStoreClosed();
      var imgs = (Array.isArray(p.images) && p.images.length) ? p.images : (p.image ? [p.image] : []);
      if (STATE.modalImgIdx >= imgs.length) STATE.modalImgIdx = 0;
      var activeImg = imgs[STATE.modalImgIdx] || p.image || '';
      var siblings = findSiblingVariantsClient(p);
      var related = selectRelatedProdsClient(p, 3);
      var parsed = parseProdDescClient(p.description, p);
      var mTitle = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name;

      var existingCartQty = (STATE.cart || []).reduce(function(s, it) { return s + (Number(it.quantity) || 0); }, 0);
      var selQty = Math.max(1, Number(STATE.modalQty) || 1);
      var projectedTotalQty = existingCartQty + selQty;
      var wsList = wsAllowed ? (p.wholesalePrices || []) : [];
      var activeModalWs = null;
      if (wsList.length) {
        var sortedWsDesc = wsList.slice().sort(function(a, b) { return b.minQty - a.minQty; });
        activeModalWs = sortedWsDesc.find(function(w) { return projectedTotalQty >= w.minQty; }) || null;
      }
      var effUnitPrice = activeModalWs ? activeModalWs.unitPrice : p.retailPrice;
      var lineSubtotal = effUnitPrice * selQty;
      var lineSaved = Math.max(0, (p.retailPrice - effUnitPrice) * selQty);

      var stageNavHtml = imgs.length > 1
        ? '<button type="button" class="pd-nav-arrow prev" aria-label="Ảnh sản phẩm trước" onclick="stepModalImg(-1)">‹</button>' +
          '<button type="button" class="pd-nav-arrow next" aria-label="Ảnh sản phẩm tiếp theo" onclick="stepModalImg(1)">›</button>' +
          '<span class="pd-counter-pill">' + (STATE.modalImgIdx + 1) + ' / ' + imgs.length + '</span>'
        : '';

      var zoomBtnHtml = activeImg
        ? '<button type="button" class="pd-zoom-pill" aria-label="Phóng lớn ảnh sản phẩm" onclick="openZoomModal()"><span>Phóng lớn</span></button>'
        : '';

      var thumbsHtml = imgs.length > 1
        ? '<div class="modal-thumbs" role="tablist" aria-label="Bộ sưu tập ảnh sản phẩm">' + imgs.map(function(u, idx) {
            return '<button type="button" class="modal-thumb-btn' + (idx === STATE.modalImgIdx ? ' active' : '') + '" aria-label="Ảnh ' + (idx + 1) + '" aria-selected="' + (idx === STATE.modalImgIdx ? 'true' : 'false') + '" onclick="setModalImgIdx(' + idx + ')"><img src="' + esc(u) + '" alt="" loading="lazy" /></button>';
          }).join('') + '</div>'
        : '';

      var quickSpecsHtml = parsed.quickSpecs.length
        ? '<div class="pd-quick-specs">' + parsed.quickSpecs.map(function(sp) {
            return '<div class="pd-spec-chip"><small>' + esc(sp.label) + '</small><strong>' + esc(sp.value) + '</strong></div>';
          }).join('') + '</div>'
        : '';

      var returnDaysCfg = (STATE.data.config && typeof STATE.data.config.returnDays === 'number') ? STATE.data.config.returnDays : 7;
      var trustStripHtml = '<div class="pd-trust-strip">' +
        '<span class="pd-trust-badge">✓ Đúc thủ công tỉ mỉ</span>' +
        (returnDaysCfg > 0 ? '<span class="pd-trust-badge">✓ Đổi mới bể vỡ ' + returnDaysCfg + ' ngày</span>' : '<span class="pd-trust-badge">✓ Đồng kiểm khi nhận</span>') +
        (wsAllowed ? '<span class="pd-trust-badge">✓ Gộp mẫu tính sỉ từ ' + minQModal + ' SP</span>' : '') +
      '</div>';

      var sibDiffPrice = siblings.some(function(s) { return s.retailPrice !== p.retailPrice; });
      var tierGroupLabel = p.tierVariationName || 'Phân loại cùng mẫu';
      var siblingsHtml = siblings.length > 1
        ? '<div style="margin:8px 0 12px;">' +
            '<div style="font-size:12px;font-weight:750;margin-bottom:6px;color:var(--text);">Chọn ' + esc(tierGroupLabel) + ' (' + siblings.length + '):' + (p.variantLabel ? ' <strong style="color:var(--brand-dark);">' + esc(p.variantLabel) + '</strong>' : '') + '</div>' +
            '<div class="var-chip-row">' + siblings.map(function(sib) {
              var act = sib.id === p.id ? ' active' : '';
              var hasThumb = Boolean(sib.image);
              return '<button type="button" class="var-chip' + act + (hasThumb ? '' : ' no-thumb') + '" onclick="openProdModal(\\'' + jsAttr(sib.id) + '\\')">' +
                (hasThumb ? '<img src="' + esc(sib.image) + '" alt="" class="var-chip-thumb" />' : '') +
                '<span>' + esc(sib.variantLabel || sib.sku) + '</span>' +
                (sibDiffPrice ? '<span class="var-chip-price">· ' + fmtVND(sib.retailPrice) + '</span>' : '') +
              '</button>';
            }).join('') + '</div>' +
          '</div>'
        : (p.variantLabel ? '<div style="font-size:12.5px;font-weight:700;color:var(--brand-dark);margin-bottom:8px;">Phân loại: ' + esc(p.variantLabel) + '</div>' : '');

      var wsInteractiveHtml = wsList.length
        ? '<div style="margin-top:9px;padding-top:9px;border-top:1px dashed var(--line);">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11.5px;margin-bottom:5px;">' +
              '<strong style="color:var(--brand-dark);">Bảng giá sỉ xưởng (bấm chọn nhanh số lượng):</strong>' +
              (existingCartQty > 0 ? '<span style="color:var(--muted);">Giỏ đã có ' + existingCartQty + ' SP</span>' : '') +
            '</div>' +
            '<div class="pd-ws-tier-grid">' +
              '<button type="button" class="pd-ws-tier-btn' + (!activeModalWs ? ' active' : '') + '" onclick="setModalQtyDirect(1)">' +
                '<small>Mua lẻ (1+ ' + esc(p.unit) + ')</small>' +
                '<strong>' + fmtVND(p.retailPrice) + ' / ' + esc(p.unit) + '</strong>' +
              '</button>' +
              wsList.map(function(w) {
                var isActTier = Boolean(activeModalWs && activeModalWs.tierId === w.tierId);
                return '<button type="button" class="pd-ws-tier-btn' + (isActTier ? ' active' : '') + '" onclick="setModalQtyDirect(' + w.minQty + ')">' +
                  '<small>Từ ' + w.minQty + ' ' + esc(p.unit) + ' (' + esc(w.badge) + ')</small>' +
                  '<strong>' + fmtVND(w.unitPrice) + ' / ' + esc(p.unit) + '</strong>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      var pricePanelHtml = '<div class="pd-price-panel">' +
        '<div class="pd-price-main">' +
          '<div>' +
            '<div style="font-size:11.5px;color:var(--muted);font-weight:600;">' + (activeModalWs ? ('Đơn giá sỉ đang áp dụng (' + esc(activeModalWs.badge) + '):') : 'Giá bán lẻ niêm yết:') + '</div>' +
            '<div><span class="pd-price-now">' + fmtVND(effUnitPrice) + '</span> <small style="font-size:12px;color:var(--muted);">/ ' + esc(p.unit) + '</small>' +
              (activeModalWs ? '<span class="pd-price-strike">' + fmtVND(p.retailPrice) + '</span>' : '') +
            '</div>' +
          '</div>' +
          (selQty > 1 || lineSaved > 0
            ? '<div style="text-align:right;">' +
                '<div style="font-size:11.5px;color:var(--muted);">Tạm tính (' + selQty + ' ' + esc(p.unit) + '): <strong class="money" style="color:var(--text);">' + fmtVND(lineSubtotal) + '</strong></div>' +
                (lineSaved > 0 ? '<div style="font-size:11.5px;font-weight:750;color:var(--ok);">Tiết kiệm ' + fmtVND(lineSaved) + '</div>' : '') +
              '</div>'
            : '') +
        '</div>' +
        wsInteractiveHtml +
      '</div>';

      var ovSecs = parsed.sections.filter(function(s) { return s.tab === 'OVERVIEW'; });
      var spSecs = parsed.sections.filter(function(s) { return s.tab === 'SPECS'; });
      var caSecs = parsed.sections.filter(function(s) { return s.tab === 'CARE'; });

      var availTabs = [];
      if (ovSecs.length || (!spSecs.length && !caSecs.length && parsed.leads.length > 1)) {
        availTabs.push({ key: 'OVERVIEW', label: 'Đặc điểm & Công năng', secs: ovSecs });
      }
      if (spSecs.length) {
        availTabs.push({ key: 'SPECS', label: 'Thông số kỹ thuật', secs: spSecs });
      }
      if (caSecs.length) {
        availTabs.push({ key: 'CARE', label: 'Bảo quản & Đóng gói', secs: caSecs });
      }
      var activeTabObj = availTabs.find(function(t) { return t.key === STATE.modalTab; }) || availTabs[0] || null;

      function renderSecList(secArr) {
        return secArr.map(function(sec) {
          var bHtml = sec.bullets.length
            ? '<ul class="pd-bullet-list">' + sec.bullets.map(function(b) {
                return '<li class="pd-bullet-item">' + (b.label ? ('<strong>' + esc(b.label) + ':</strong> <span>' + esc(b.text) + '</span>') : esc(b.text)) + '</li>';
              }).join('') + '</ul>'
            : '';
          var pHtml = sec.paragraphs.map(function(pr) {
            return '<p style="font-size:12.5px;line-height:1.55;color:var(--muted);margin-top:5px;">' + esc(pr) + '</p>';
          }).join('');
          return '<div class="pd-sec-block"><div class="pd-sec-heading">' + esc(sec.title) + '</div>' + bHtml + pHtml + '</div>';
        }).join('');
      }

      var detailTabsHtml = '';
      if (activeTabObj) {
        var navBtns = availTabs.length > 1
          ? '<div class="pd-tabs-nav" role="tablist" aria-label="Thông tin chi tiết sản phẩm">' +
              availTabs.map(function(tb) {
                var isAct = tb.key === activeTabObj.key;
                return '<button type="button" role="tab" aria-selected="' + (isAct ? 'true' : 'false') + '" class="pd-tab-btn' + (isAct ? ' active' : '') + '" onclick="setModalTab(\\'' + tb.key + '\\')">' + esc(tb.label) + '</button>';
              }).join('') +
            '</div>'
          : '';
        var panelBody = activeTabObj.secs.length
          ? renderSecList(activeTabObj.secs)
          : parsed.leads.slice(1).map(function(lp) { return '<p style="font-size:12.5px;line-height:1.55;color:var(--muted);">' + esc(lp) + '</p>'; }).join('');
        detailTabsHtml = navBtns + '<div class="pd-tab-panel" role="tabpanel">' + panelBody + '</div>';
      }

      var qtyPickerHtml = canBuy
        ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
            '<div><span style="font-size:12.5px;font-weight:750;color:var(--text);">Số lượng đặt chọn:</span>' +
              (wsAllowed && !activeModalWs ? '<div style="font-size:11px;color:var(--muted);">Gộp từ ' + minQModal + ' SP bất kỳ tự động giảm giá sỉ</div>' : '') +
            '</div>' +
            '<div class="qty-stepper">' +
              '<button type="button" class="qty-btn" aria-label="Giảm số lượng" onclick="stepModalQty(-1)">−</button>' +
              '<strong id="prodModalQtyVal" style="min-width:34px;text-align:center;font-variant-numeric:tabular-nums;">' + selQty + '</strong>' +
              '<button type="button" class="qty-btn" aria-label="Tăng số lượng" onclick="stepModalQty(1)">+</button>' +
            '</div>' +
          '</div>'
        : '';

      var buyBtnsHtml = canBuy
        ? '<div style="display:grid;grid-template-columns:' + (wsAllowed ? '1.15fr 0.85fr' : '1fr') + ';gap:8px;">' +
            '<button type="button" class="btn-primary" style="min-height:44px;white-space:nowrap;" onclick="addToCart(\\'' + jsAttr(p.id) + '\\',STATE.modalQty||1);closeProdModal();">' +
              '<span class="pd-buy-label-full" id="prodModalBuyBtnTxt">+ Thêm vào giỏ (' + selQty + ' · ' + fmtVND(lineSubtotal) + ')</span>' +
              '<span class="pd-buy-label-compact">+ Giỏ (' + selQty + ' · ' + fmtVND(lineSubtotal) + ')</span>' +
            '</button>' +
            (wsAllowed ? '<button type="button" class="btn-ws" style="min-height:44px;white-space:nowrap;" onclick="addToCart(\\'' + jsAttr(p.id) + '\\',' + minQModal + ');closeProdModal();openCartModal();"><span>Nhập sỉ (+' + minQModal + ')</span></button>' : '') +
          '</div>'
        : '<button type="button" class="btn-outline w-full" disabled style="opacity:0.6;cursor:not-allowed;min-height:44px;">Tạm hết hàng</button>';

      var shareBtnsHtml = '<div class="pd-share-row" style="grid-template-columns:' + (p.shopeeUrl ? '1fr 1fr' : '1fr') + ';">' +
        '<button type="button" class="btn-outline" style="min-height:38px;font-size:12px;" onclick="shareProdLink(\\'' + jsAttr(p.sku) + '\\')">Sao chép link SP</button>' +
        (p.shopeeUrl ? '<a href="' + esc(p.shopeeUrl) + '" target="_blank" rel="noopener" class="btn-outline" style="min-height:38px;font-size:12px;">Xem trên Shopee ↗</a>' : '') +
      '</div>';

      var relatedHtml = related.length
        ? '<div class="pd-related-wrap">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
              '<strong style="font-size:13.5px;color:var(--text);">Gợi ý phối đồng bộ tại xưởng</strong>' +
              (wsAllowed ? '<span style="font-size:11.5px;color:var(--brand-dark);font-weight:650;">Gộp mẫu tự do hưởng chiết khấu sỉ</span>' : '') +
            '</div>' +
            '<div class="pd-related-grid">' +
              related.map(function(rp) {
                var rTitle = formatDisplayTitleClient(rp.cleanTitle || rp.name, rp.variantLabel) || rp.cleanTitle || rp.name;
                return '<button type="button" class="pd-rel-card" onclick="openProdModal(\\'' + jsAttr(rp.id) + '\\')">' +
                  (rp.image ? '<img src="' + esc(rp.image) + '" alt="" loading="lazy" />' : '') +
                  '<div style="min-width:0;flex:1;">' +
                    '<strong style="display:block;font-size:12.5px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(rTitle) + '</strong>' +
                    (rp.variantLabel ? '<div style="font-size:11px;color:var(--muted);">' + esc(rp.variantLabel) + '</div>' : '') +
                    '<div style="font-size:12.5px;font-weight:800;color:var(--brand);margin-top:2px;font-variant-numeric:tabular-nums;">' + fmtVND(rp.retailPrice) + ' <small style="font-weight:500;color:var(--muted);">/ ' + esc(rp.unit) + '</small></div>' +
                  '</div>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      var leadDisplay = '';
      if (parsed.leads.length) {
        var firstLead = parsed.leads[0];
        var isCapsRepeat = firstLead === firstLead.toUpperCase() && firstLead.length >= 16;
        leadDisplay = isCapsRepeat ? (parsed.leads[1] || '') : firstLead;
      }

      document.getElementById('prodModalContent').innerHTML =
        '<button type="button" class="modal-close" id="prodModalCloseBtn" aria-label="Đóng chi tiết sản phẩm" onclick="closeProdModal()">✕</button>' +
        '<div class="pd-layout">' +
          '<div class="pd-gallery-col">' +
            '<div class="pd-stage">' +
              (activeImg
                ? '<button type="button" class="pd-stage-img-btn" aria-label="Phóng lớn ảnh ' + esc(mTitle) + '" onclick="openZoomModal()"><img src="' + esc(activeImg) + '" alt="' + esc(mTitle) + '" /></button>'
                : '') +
              stageNavHtml +
              zoomBtnHtml +
            '</div>' +
            thumbsHtml +
            '<div class="pd-gallery-extra">' + quickSpecsHtml + trustStripHtml + '</div>' +
          '</div>' +
          '<div class="pd-right-col" style="min-width:0;">' +
            '<div class="pd-meta-row" aria-label="Thông tin mã và tình trạng sản phẩm">' +
              '<span class="pd-sku-pill">Mã SKU: ' + esc(p.sku) + '</span>' +
              '<span class="pd-meta-sep" aria-hidden="true">|</span>' +
              '<span class="pd-stock-pill' + (v7IsRawMaterial(p) ? ' ready' : '') + '">' + esc(v7IsRawMaterial(p) ? 'Sẵn nguyên liệu xưởng' : (p.stockLabel || 'Sẵn sàng đặt')) + '</span>' +
            '</div>' +
            '<h2 id="prodModalTitle" class="pd-title">' + esc(mTitle) + '</h2>' +
            (leadDisplay ? '<p class="pd-lead">' + esc(leadDisplay) + '</p>' : '') +
            pricePanelHtml +
            siblingsHtml +
            '<div class="pd-cta-box">' +
              qtyPickerHtml +
              buyBtnsHtml +
            '</div>' +
            detailTabsHtml +
            shareBtnsHtml +
          '</div>' +
        '</div>' +
        relatedHtml;
    }

    function openProdIdx(ev, idx) {
      if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey || (typeof ev.button === 'number' && ev.button !== 0))) return true;
      if (ev && ev.preventDefault) ev.preventDefault();
      var p = ((STATE.data && STATE.data.products) || [])[idx];
      if (p && p.id) openProdModal(p.id);
      return false;
    }

    function addProdIdxToCart(idx, qty) {
      var p = ((STATE.data && STATE.data.products) || [])[idx];
      if (p && p.id) addToCart(p.id, qty || 1);
    }

    function openProdModal(prodId) {
      var p = (STATE.data.products || []).find(function(x) { return x.id === prodId; });
      if (!p) return;
      hideToast();
      var wasAlreadyOpen = Boolean(document.getElementById('prodModal') && document.getElementById('prodModal').classList.contains('open'));
      if (!isAnyModalOpen()) STATE.lastFocusedEl = document.activeElement;
      var prevProd = wasAlreadyOpen && STATE.modalProdId
        ? (STATE.data.products || []).find(function(x) { return x.id === STATE.modalProdId; })
        : null;
      var switchingSibling = Boolean(
        prevProd &&
        prevProd.id !== prodId &&
        findSiblingVariantsClient(prevProd).some(function(s) { return s.id === prodId; })
      );
      STATE.modalProdId = prodId;
      STATE.modalImgIdx = 0;
      if (!switchingSibling) {
        STATE.modalTab = 'OVERVIEW';
        STATE.modalQty = 1;
      }
      renderProdModalContent();
      var modal = document.getElementById('prodModal');
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
      syncUrlSkuParam(p.sku);
      if (p.sku) trackStorefrontPageClient('/product/' + String(p.sku));
      syncBodyScrollLock();
      updateMobileCartBar();
      if (!switchingSibling) {
        var mContent = document.getElementById('prodModalContent');
        if (mContent) mContent.scrollTop = 0;
        var closeBtn = document.getElementById('prodModalCloseBtn');
        if (closeBtn) closeBtn.focus();
      }
    }

    function closeProdModal() {
      closeZoomModal();
      var modal = document.getElementById('prodModal');
      if (!modal) return;
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
      STATE.modalQty = 1;
      STATE.modalTab = 'OVERVIEW';
      syncUrlSkuParam('');
      syncBodyScrollLock();
      updateMobileCartBar();
      if (STATE.lastFocusedEl && STATE.lastFocusedEl.focus && !isAnyModalOpen()) {
        try { STATE.lastFocusedEl.focus(); } catch (e) {}
      }
    }

    function addToCart(prodId, qty) {
      var p = (STATE.data.products || []).find(function(x) { return x.id === prodId; });
      if (!p || p.availableToOrder === false || isStoreClosed()) return;
      var addQ = Math.max(1, Math.min(10000, Math.floor(Number(qty) || 1)));
      STATE.completedOrder = null;
      var hit = STATE.cart.find(function(i) { return i.product.id === prodId; });
      if (hit) hit.quantity += addQ;
      else STATE.cart.push({ product: p, quantity: addQ });
      saveCartToStorage();
      updateCartBadge();
      var cTitle = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle;
      showToast('Đã thêm ' + addQ + ' ' + p.unit + ' "' + cTitle + '"', true);
    }

    function setPaymentMethod(m) {
      syncCheckoutDraftFromDom();
      STATE.paymentMethod = m;
      renderCartModal();
    }

    function updateCartQty(prodId, delta) {
      syncCheckoutDraftFromDom();
      STATE.cart = STATE.cart.map(function(i) {
        return i.product.id === prodId ? { product: i.product, quantity: i.quantity + delta } : i;
      }).filter(function(i) { return i.quantity > 0; });
      saveCartToStorage();
      updateCartBadge();
      renderCartModal();
    }

    function removeCartItem(prodId) {
      syncCheckoutDraftFromDom();
      STATE.cart = STATE.cart.filter(function(i) { return i.product.id !== prodId; });
      saveCartToStorage();
      updateCartBadge();
      renderCartModal();
    }

    function computeCartMetrics() {
      var totalQty = STATE.cart.reduce(function(s, i) { return s + i.quantity; }, 0);
      var wsAllowed = isWholesaleAllowed();
      var rawTiers = wsAllowed ? ((STATE.data.config && STATE.data.config.wholesaleTiers) || []) : [];
      var descTiers = rawTiers.slice().sort(function(a, b) { return b.minQty - a.minQty; });
      var ascTiers = rawTiers.slice().sort(function(a, b) { return a.minQty - b.minQty; });
      var activeTier = wsAllowed ? (descTiers.find(function(t) { return totalQty >= t.minQty; }) || null) : null;
      var nextTier = wsAllowed ? (ascTiers.find(function(t) { return totalQty < t.minQty; }) || null) : null;
      var retailSub = STATE.cart.reduce(function(s, i) { return s + i.product.retailPrice * i.quantity; }, 0);
      var effSub = STATE.cart.reduce(function(s, i) {
        var u = activeTier ? calcWsPrice(i.product.retailPrice, activeTier.discountPercent) : i.product.retailPrice;
        return s + u * i.quantity;
      }, 0);
      var saved = Math.max(0, retailSub - effSub);
      var freeShip = (STATE.data.config && STATE.data.config.freeShipThreshold) || 500000;
      var freeShipRem = Math.max(0, freeShip - effSub);
      var shipFee = (effSub === 0 || effSub >= freeShip) ? 0 : ((STATE.data.config && STATE.data.config.baseShippingFee) || 30000);
      return {
        totalQty: totalQty,
        wsAllowed: wsAllowed,
        activeTier: activeTier,
        nextTier: nextTier,
        retailSub: retailSub,
        effSub: effSub,
        saved: saved,
        freeShip: freeShip,
        freeShipRem: freeShipRem,
        shipFee: shipFee,
        grand: effSub + shipFee
      };
    }

    function updateMobileCartBar() {
      var bar = document.getElementById('mobileCartBar');
      if (!bar) return;
      var m = computeCartMetrics();
      var shouldShow = !isStoreClosed() && m.totalQty > 0 && !isAnyModalOpen();
      bar.classList.toggle('hidden', !shouldShow);
      document.body.classList.toggle('has-mobile-bar', shouldShow);
      if (!shouldShow) return;
      var hintEl = document.getElementById('mobileCartHint');
      var cntEl = document.getElementById('mobileCartCountTxt');
      var totEl = document.getElementById('mobileCartTotalTxt');
      if (hintEl) {
        if (m.activeTier) {
          hintEl.textContent = 'Đã áp giá sỉ ' + m.activeTier.badge + ' · Tiết kiệm ' + fmtVND(m.saved);
        } else if (m.nextTier) {
          hintEl.textContent = 'Mua thêm ' + (m.nextTier.minQty - m.totalQty) + ' SP nhận giá sỉ ' + m.nextTier.badge;
        } else if (m.freeShipRem > 0) {
          hintEl.textContent = 'Mua thêm ' + fmtVND(m.freeShipRem) + ' để Miễn phí vận chuyển';
        } else {
          hintEl.textContent = 'Đơn hàng đủ điều kiện Miễn phí vận chuyển';
        }
      }
      if (cntEl) cntEl.textContent = m.totalQty + ' sản phẩm';
      if (totEl) totEl.textContent = fmtVND(m.effSub);
    }

    function updateCartBadge() {
      var total = STATE.cart.reduce(function(s, i) { return s + i.quantity; }, 0);
      var badge = document.getElementById('cartCountBadge');
      if (badge) badge.textContent = String(total);
      updateMobileCartBar();
    }

    function openCartModal() {
      hideToast();
      prewarmBackendClient();
      if (!isAnyModalOpen()) STATE.lastFocusedEl = document.activeElement;
      renderCartModal();
      var modal = document.getElementById('cartModal');
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
      syncBodyScrollLock();
      updateMobileCartBar();
      var closeBtn = document.getElementById('cartModalCloseBtn');
      if (closeBtn) closeBtn.focus();
    }

    function closeCartModal() {
      syncCheckoutDraftFromDom();
      var modal = document.getElementById('cartModal');
      if (!modal) return;
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
      syncBodyScrollLock();
      updateMobileCartBar();
      if (STATE.lastFocusedEl && STATE.lastFocusedEl.focus && !isAnyModalOpen()) {
        try { STATE.lastFocusedEl.focus(); } catch (e) {}
      }
    }

    function renderCartModal() {
      syncCheckoutDraftFromDom();
      var box = document.getElementById('cartModalContent');
      var bank = resolveActiveBank();
      if (STATE.completedOrder) {
        var co = STATE.completedOrder;
        var doneQr = co.paymentMethod === 'BANK_TRANSFER' && bank ? buildVietQrUrl(bank, co.grandTotal, co.refCode) : '';
        var bankDoneHtml = '';
        if (co.paymentMethod === 'BANK_TRANSFER') {
          if (bank) {
            bankDoneHtml = '<div style="margin-top:12px;background:#fff;border:1px solid #efd6b8;border-radius:12px;padding:12px;text-align:left;font-size:12px;color:#1c1917;">' +
              '<div style="font-weight:800;color:#6f3d15;margin-bottom:6px;">Quét mã VietQR thanh toán đơn ' + esc(co.refCode) + '</div>' +
              (doneQr ? '<div style="text-align:center;margin:8px 0;"><img src="' + esc(doneQr) + '" alt="VietQR" style="max-height:210px;border-radius:10px;border:1px solid #e5ded5;padding:6px;background:#fff;" onerror="this.style.display=\\'none\\'" /></div>' : '') +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;"><span>Ngân hàng: <strong>' + esc(bank.bankName) + '</strong> · STK: <strong>' + esc(bank.bankAccount) + '</strong></span><button type="button" class="btn-sm-out" style="padding:0 10px;min-height:32px;" onclick="copyTxt(\\'' + jsAttr(bank.bankAccount) + '\\',\\'số tài khoản\\')">Copy STK</button></div>' +
              (bank.bankHolder ? '<div style="margin-top:3px;">Chủ TK: ' + esc(bank.bankHolder) + '</div>' : '') +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;"><span>Nội dung CK: <strong style="font-family:monospace;">' + esc(co.refCode) + '</strong></span><button type="button" class="btn-sm-out" style="padding:0 10px;min-height:32px;" onclick="copyTxt(\\'' + jsAttr(co.refCode) + '\\',\\'nội dung chuyển khoản\\')">Copy nội dung</button></div>' +
            '</div>';
          } else {
            bankDoneHtml = '<div class="alert-amber" style="margin-top:12px;text-align:left;">' +
              'Xưởng sẽ kiểm tra đơn <strong>' + esc(co.refCode) + '</strong> và gửi mã VietQR chính thức kèm mã đơn hàng qua SĐT/Zalo của bạn ngay sau khi tiếp nhận đơn.' +
            '</div>';
          }
        }
        box.innerHTML = '<button type="button" class="modal-close" id="cartModalCloseBtn" aria-label="Đóng giỏ hàng" onclick="closeCartModal()">✕</button>' +
          '<div class="alert-ok" role="status" aria-live="polite" style="text-align:center;padding:20px;margin-bottom:0;">' +
            '<h2 id="cartModalTitle" style="font-size:18px;margin-bottom:6px;color:#115e59;">' + (co.offlineQueued ? 'Đã lưu bảo toàn đơn hàng!' : 'Đặt hàng thành công!') + '</h2>' +
            '<p>Mã đơn hàng của bạn: <strong style="font-family:monospace;font-size:15px;">' + esc(co.refCode) + '</strong> <button type="button" class="btn-sm-out" style="padding:0 10px;min-height:32px;margin-left:4px;" onclick="copyTxt(\\'' + jsAttr(co.refCode) + '\\',\\'mã đơn hàng\\')">Sao chép</button></p>' +
            '<p class="money" style="margin-top:6px;">Tổng thanh toán: <strong>' + fmtVND(co.grandTotal) + '</strong></p>' +
            (co.offlineQueued
              ? '<div class="alert-amber" style="margin-top:10px;text-align:left;">Đơn hàng đã được lưu an toàn trong <strong>Bộ nhớ Dự phòng 24/7</strong> và sẽ tự động gửi bù về xưởng ngay khi kết nối mạng/máy chủ phục hồi.' +
                (co.summaryText ? '<div style="margin-top:6px;"><button type="button" class="btn-sm-out" onclick="copyTxt(\\'' + jsAttr(co.summaryText) + '\\',\\'chi tiết đơn hàng\\')">Sao chép chi tiết đơn để gửi nhanh</button></div>' : '') +
              '</div>'
              : '') +
            bankDoneHtml +
            '<div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:14px;">' +
              '<button type="button" class="btn-outline" style="min-height:40px;" onclick="jumpTrackOrder(\\'' + jsAttr(co.refCode) + '\\',\\'' + jsAttr(co.phone || '') + '\\')">Tra cứu đơn này</button>' +
              '<button type="button" class="btn-primary" style="min-height:40px;" onclick="STATE.completedOrder=null;closeCartModal();">Tiếp tục mua sắm</button>' +
            '</div>' +
          '</div>';
        return;
      }
      if (!STATE.cart.length) {
        box.innerHTML = '<button type="button" class="modal-close" id="cartModalCloseBtn" aria-label="Đóng giỏ hàng" onclick="closeCartModal()">✕</button>' +
          '<h2 id="cartModalTitle" style="font-size:18px;font-weight:800;margin-bottom:10px;">Giỏ hàng trực tuyến</h2>' +
          '<div style="padding:26px 0;text-align:center;">' +
            '<p style="color:#57534e;margin-bottom:14px;">Giỏ hàng đang trống — hãy chọn sản phẩm lẻ hoặc gộp mẫu sỉ để đặt mua.</p>' +
            '<button type="button" class="btn-primary" onclick="closeCartModal();scrollToCatalog();">Khám phá sản phẩm</button>' +
          '</div>';
        return;
      }

      var m = computeCartMetrics();
      var pm = STATE.paymentMethod || 'COD';
      var draft = STATE.checkoutDraft || { name: '', phone: '', addr: '', note: '' };
      var shortTag = (STATE.data.brand && STATE.data.brand.brandShortName) || 'BM';
      var phoneDigits = String(draft.phone || '').replace(/\\D/g, '').slice(-10) || 'DONHANG';
      var previewQr = (pm === 'BANK_TRANSFER' && bank) ? buildVietQrUrl(bank, m.grand, shortTag + ' WEB ' + phoneDigits) : '';

      var progressHtml = '<div class="alert-amber" role="status" aria-live="polite">' +
        (m.activeTier
          ? '<div>Đã kích hoạt <strong>' + esc(m.activeTier.label) + '</strong>: Tiết kiệm ngay <strong class="money">' + fmtVND(m.saved) + '</strong>' +
            (m.nextTier ? (' · Mua thêm ' + (m.nextTier.minQty - m.totalQty) + ' SP nhận mức ' + esc(m.nextTier.badge)) : '') + '</div>'
          : (m.nextTier
              ? '<div>Mua thêm <strong>' + (m.nextTier.minQty - m.totalQty) + ' sản phẩm</strong> bất kỳ để nhận giá sỉ <strong>' + esc(m.nextTier.badge) + '</strong>.</div>'
              : '')) +
        '<div style="margin-top:3px;font-size:11.5px;color:#57534e;">' +
          (m.freeShipRem > 0
            ? ('Mua thêm <strong class="money">' + fmtVND(m.freeShipRem) + '</strong> để được <strong>Miễn phí vận chuyển toàn quốc</strong>.')
            : '<strong style="color:#0f766e;">✓ Đã đủ điều kiện Miễn phí vận chuyển toàn quốc.</strong>') +
        '</div>' +
      '</div>';

      var bankCheckoutHtml = '';
      if (pm === 'BANK_TRANSFER') {
        if (bank) {
          bankCheckoutHtml = '<div class="field full" style="background:#fdf4eb;border:1px solid #efd6b8;border-radius:10px;padding:10px;font-size:12px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><strong style="color:#6f3d15;">Thông tin chuyển khoản &amp; VietQR:</strong><button type="button" class="btn-sm-out" style="padding:0 10px;min-height:32px;" onclick="copyTxt(\\'' + jsAttr(bank.bankAccount) + '\\',\\'số tài khoản\\')">Copy STK</button></div>' +
            '<div style="margin-top:4px;">' + esc(bank.bankName) + ' · STK: <strong>' + esc(bank.bankAccount) + '</strong>' + (bank.bankHolder ? ' (' + esc(bank.bankHolder) + ')' : '') + '</div>' +
            (previewQr ? '<div style="text-align:center;margin-top:8px;"><img src="' + esc(previewQr) + '" alt="VietQR" style="max-height:185px;border-radius:8px;border:1px solid #efd6b8;padding:5px;background:#fff;" onerror="this.style.display=\\'none\\'" /><div style="font-size:11px;color:#57534e;margin-top:4px;">Mã QR kèm đúng mã đơn hàng cũng sẽ hiển thị ngay sau khi bấm Đặt mua</div></div>' : '') +
          '</div>';
        } else {
          bankCheckoutHtml = '<div class="field full alert-amber" role="status" aria-live="polite" style="margin-bottom:0;">' +
            'Xưởng sẽ kiểm tra đơn và gửi mã VietQR chính thức kèm mã đơn hàng qua SĐT/Zalo của bạn ngay sau khi tiếp nhận đơn.' +
          '</div>';
        }
      }

      box.innerHTML = '<button type="button" class="modal-close" id="cartModalCloseBtn" aria-label="Đóng giỏ hàng" onclick="closeCartModal()">✕</button>' +
        '<h2 id="cartModalTitle" style="font-size:18px;font-weight:800;margin-bottom:4px;padding-right:36px;">Giỏ hàng &amp; Đặt mua Trực tuyến</h2>' +
        '<p style="font-size:12px;color:#57534e;margin-bottom:10px;">' + (m.wsAllowed ? 'Tự động tính chiết khấu Giá Sỉ khi tổng số lượng đạt mốc sỉ xưởng.' : 'Kiểm tra danh sách sản phẩm và thông tin nhận hàng.') + '</p>' +
        progressHtml +
        '<div style="max-height:210px;overflow-y:auto;margin-bottom:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;">' +
          STATE.cart.map(function(i) {
            var u = m.activeTier ? calcWsPrice(i.product.retailPrice, m.activeTier.discountPercent) : i.product.retailPrice;
            var lTitle = formatDisplayTitleClient(i.product.cleanTitle || i.product.name, i.product.variantLabel) || i.product.cleanTitle;
            return '<div class="cart-line">' +
              (i.product.image ? '<img src="' + esc(i.product.image) + '" alt="' + esc(lTitle) + '" class="cart-line-thumb" />' : '') +
              '<div style="min-width:0;flex:1;"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(lTitle) + '</strong><div style="color:#57534e;font-size:11.5px;"><span class="money">' + fmtVND(u) + '</span> / ' + esc(i.product.unit) + (i.product.variantLabel ? ' · ' + esc(i.product.variantLabel) : '') + '</div></div>' +
              '<div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">' +
                '<button type="button" class="qty-btn" aria-label="Giảm số lượng" onclick="updateCartQty(\\'' + jsAttr(i.product.id) + '\\',-1)">−</button>' +
                '<strong style="min-width:24px;text-align:center;font-variant-numeric:tabular-nums;">' + i.quantity + '</strong>' +
                '<button type="button" class="qty-btn" aria-label="Tăng số lượng" onclick="updateCartQty(\\'' + jsAttr(i.product.id) + '\\',1)">+</button>' +
                '<button type="button" class="qty-btn danger" aria-label="Xóa sản phẩm khỏi giỏ" onclick="removeCartItem(\\'' + jsAttr(i.product.id) + '\\')">' + SVG_TRASH_CLIENT + '</button>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<form onsubmit="submitOrderForm(event)" class="form-grid">' +
          '<div class="field"><label for="ordName">Họ và tên người nhận *</label><input id="ordName" name="customerName" autocomplete="name" required value="' + esc(draft.name) + '" oninput="onCheckoutDraftInput(\\'name\\',this.value)" placeholder="Nguyễn Minh Trân" /></div>' +
          '<div class="field"><label for="ordPhone">Số điện thoại *</label><input id="ordPhone" name="customerPhone" type="tel" inputmode="tel" autocomplete="tel" required value="' + esc(draft.phone) + '" oninput="onCheckoutDraftInput(\\'phone\\',this.value)" placeholder="VD: 09xx xxx xxx" /></div>' +
          '<div class="field full"><label for="ordAddr">Địa chỉ giao hàng chi tiết *</label><input id="ordAddr" name="address" autocomplete="street-address" required value="' + esc(draft.addr) + '" oninput="onCheckoutDraftInput(\\'addr\\',this.value)" placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành..." /></div>' +
          '<div class="field full"><label for="ordNote">Ghi chú đơn hàng</label><input id="ordNote" name="note" value="' + esc(draft.note) + '" oninput="onCheckoutDraftInput(\\'note\\',this.value)" placeholder="Gói quà, xuất hóa đơn, giờ giao..." /></div>' +
          '<div class="field full" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            '<button type="button" class="pay-choice' + (pm === 'COD' ? ' active' : '') + '" onclick="setPaymentMethod(\\'COD\\')">Thanh toán khi nhận (COD)</button>' +
            '<button type="button" class="pay-choice' + (pm === 'BANK_TRANSFER' ? ' active' : '') + '" onclick="setPaymentMethod(\\'BANK_TRANSFER\\')">Chuyển khoản Ngân hàng</button>' +
          '</div>' +
          bankCheckoutHtml +
          '<div class="field full" style="background:#f5f2ec;border-radius:11px;padding:11px;font-size:12.5px;">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;"><span>Tạm tính (' + m.totalQty + ' SP):</span><strong class="money">' + fmtVND(m.effSub) + '</strong></div>' +
            (m.saved > 0 ? '<div style="display:flex;justify-content:space-between;gap:8px;color:#6f3d15;"><span>Tiết kiệm chiết khấu sỉ:</span><strong class="money">-' + fmtVND(m.saved) + '</strong></div>' : '') +
            '<div style="display:flex;justify-content:space-between;gap:8px;"><span>Phí vận chuyển:</span><strong class="money">' + (m.shipFee === 0 ? 'Miễn phí' : fmtVND(m.shipFee)) + '</strong></div>' +
            '<div style="display:flex;justify-content:space-between;gap:8px;font-size:15px;margin-top:5px;padding-top:5px;border-top:1px solid #ddd;"><strong>Tổng thanh toán:</strong><strong class="money" style="color:#8c4f1e">' + fmtVND(m.grand) + '</strong></div>' +
          '</div>' +
          '<div class="field full"><button type="submit" class="cart-btn w-full" style="justify-content:center;min-height:44px;" id="ordSubmitBtn">Đặt mua ngay · ' + fmtVND(m.grand) + '</button></div>' +
        '</form>';
    }

    async function submitOrderForm(ev) {
      ev.preventDefault();
      syncCheckoutDraftFromDom();
      var m = computeCartMetrics();
      var btn = document.getElementById('ordSubmitBtn');
      btn.disabled = true; btn.textContent = 'Đang gửi đơn hàng...';
      try {
        var sumTxt = 'Đơn hàng ' + ((STATE.data.brand && STATE.data.brand.brandName) || 'Bơ Mộc Decor') +
          '\\nKhách nhận: ' + STATE.checkoutDraft.name + ' - ' + STATE.checkoutDraft.phone +
          '\\nĐịa chỉ: ' + STATE.checkoutDraft.addr +
          '\\n' + STATE.cart.map(function(i) { return '- ' + i.product.sku + ' x' + i.quantity; }).join('\\n') +
          '\\nTổng cộng: ' + fmtVND(m.grand);
        var json = await submitWithContinuityClient('WEB', {
          action: 'SUBMIT_WEB_ORDER',
          customerName: STATE.checkoutDraft.name,
          customerPhone: STATE.checkoutDraft.phone,
          address: STATE.checkoutDraft.addr,
          note: STATE.checkoutDraft.note,
          paymentMethod: STATE.paymentMethod || 'COD',
          items: STATE.cart.map(function(i) { return { productId: i.product.id, sku: i.product.sku, quantity: i.quantity }; })
        }, m.grand, sumTxt);
        var ordPhoneVal = STATE.checkoutDraft.phone;
        STATE.checkoutDraft = { name: '', phone: '', addr: '', note: '' };
        STATE.completedOrder = {
          refCode: json.refCode,
          grandTotal: json.grandTotal,
          paymentMethod: STATE.paymentMethod || 'COD',
          phone: ordPhoneVal,
          offlineQueued: Boolean(json.offlineQueued),
          summaryText: sumTxt + '\\nMã đơn: ' + json.refCode
        };
        STATE.cart = [];
        saveCartToStorage();
        updateCartBadge();
        renderCartModal();
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Thử lại đặt mua · ' + fmtVND(computeCartMetrics().grand);
        alert(e.message || 'Vui lòng kiểm tra lại thông tin nhận hàng.');
      }
    }

    async function submitWholesaleForm(ev) {
      ev.preventDefault();
      var btn = document.getElementById('wsSubmitBtn');
      btn.disabled = true; btn.textContent = 'Đang gửi yêu cầu...';
      try {
        var wsNameV = document.getElementById('wsName').value;
        var wsPhoneV = document.getElementById('wsPhone').value;
        var wsQtyV = Number(document.getElementById('wsQty').value) || 30;
        var json = await submitWithContinuityClient('SI', {
          action: 'SUBMIT_WHOLESALE_INQUIRY',
          customerName: wsNameV,
          customerPhone: wsPhoneV,
          companyOrShopName: document.getElementById('wsShop').value,
          estimatedQty: wsQtyV,
          address: document.getElementById('wsAddr').value,
          customerEmail: document.getElementById('wsEmail').value,
          note: document.getElementById('wsNote').value
        }, 0, 'Báo giá sỉ: ' + wsNameV + ' - ' + wsPhoneV + ' (~' + wsQtyV + ' SP)');
        var al = document.getElementById('wsSuccessAlert');
        al.textContent = json.message || ('Đã gửi yêu cầu mã ' + json.refCode);
        al.classList.remove('hidden');
        document.getElementById('wholesaleForm').reset();
        updateWsSimulator();
      } catch (e) {
        showToast(e.message || 'Vui lòng kiểm tra lại thông tin.', false);
      } finally {
        btn.disabled = false; btn.textContent = 'Gửi Yêu Cầu Nhận Bảng Giá Sỉ Chính Thức';
      }
    }

    async function submitContactForm(ev) {
      ev.preventDefault();
      var btn = document.getElementById('ctSubmitBtn');
      btn.disabled = true; btn.textContent = 'Đang gửi...';
      try {
        var ctNameV = document.getElementById('ctName').value;
        var ctPhoneV = document.getElementById('ctPhone').value;
        var ctTopicEl = document.getElementById('ctTopic');
        var ctTopicV = ctTopicEl ? String(ctTopicEl.value || '').trim() : '';
        var ctMsgRaw = document.getElementById('ctMsg').value;
        var ctMsgV = ctTopicV ? ('[' + ctTopicV + '] ' + ctMsgRaw) : ctMsgRaw;
        var json = await submitWithContinuityClient('LH', {
          action: 'SUBMIT_CONTACT',
          customerName: ctNameV,
          customerPhone: ctPhoneV,
          customerEmail: document.getElementById('ctEmail').value,
          note: ctMsgV
        }, 0, 'Liên hệ: ' + ctNameV + ' - ' + ctPhoneV + ': ' + ctMsgV);
        var al = document.getElementById('ctSuccessAlert');
        al.textContent = json.message || ('Đã tiếp nhận mã ' + json.refCode);
        al.classList.remove('hidden');
        document.getElementById('ctMsg').value = '';
      } catch (e) {
        showToast(e.message || 'Vui lòng kiểm tra lại thông tin.', false);
      } finally {
        btn.disabled = false; btn.textContent = 'Gửi Liên Hệ Tới Cửa Hàng';
      }
    }

    async function submitLookup(ev) {
      ev.preventDefault();
      var out = document.getElementById('lkOutput');
      out.innerHTML = '<p style="font-size:12.5px;color:#57534e">Đang kiểm tra...</p>';
      try {
        var code = encodeURIComponent(document.getElementById('lkCode').value.trim());
        var phone = encodeURIComponent(document.getElementById('lkPhone').value.trim());
        var res = await fetch(apiEndpoint() + '?lookupCode=' + code + '&phone=' + phone, { cache: 'no-store' });
        var json = await res.json();
        if (!res.ok || !json.ok) {
          out.innerHTML = '<div style="color:#991b1b;font-size:12.5px;padding:10px;border:1px solid #fecaca;border-radius:10px;background:#fef2f2;">' + esc(json.error || 'Không tìm thấy đơn hàng.') + '</div>';
          return;
        }
        var shipTxt = (json.shipment && json.shipment.trackingCode)
          ? '<br/>Vận chuyển: <strong>' + esc(json.shipment.carrier || 'ĐVVC') + '</strong> · Mã vận đơn: <strong style="font-family:monospace;">' + esc(json.shipment.trackingCode) + '</strong>'
          : '';
        var tierTxt = json.tierApplied ? '<br/>Mức chiết khấu sỉ: ' + esc(json.tierApplied) : '';
        out.innerHTML = '<div class="alert-ok"><strong>Mã: ' + esc(json.code) + '</strong>' +
          (json.title ? '<br/>' + esc(json.title) : '') +
          '<br/>Trạng thái: <strong>' + esc(formatLookupStatus(json.status)) + '</strong>' +
          (typeof json.total === 'number' ? '<br/>Tổng cộng: <strong class="money">' + fmtVND(json.total) + '</strong>' : '') +
          tierTxt +
          shipTxt +
          '</div>';
      } catch (e) {
        out.innerHTML = '<p style="color:#991b1b;font-size:12.5px;">Không thể kết nối máy chủ tra cứu lúc này.</p>';
      }
    }

    function applyLiveStorefrontData(live) {
      if (!live || !live.ok || !Array.isArray(live.products)) return;
      syncCheckoutDraftFromDom();
      var prevSlugBySku = {};
      if (STATE.data && Array.isArray(STATE.data.products)) {
        STATE.data.products.forEach(function(op) {
          if (op && op.sku && op.seoSlug) prevSlugBySku[String(op.sku).toUpperCase()] = op.seoSlug;
        });
      }
      live.products.forEach(function(np) {
        if (np && np.sku && !np.seoSlug && prevSlugBySku[String(np.sku).toUpperCase()]) {
          np.seoSlug = prevSlugBySku[String(np.sku).toUpperCase()];
        }
      });
      STATE.data = live;
      if (live.brand) {
        if (live.brand.brandName) {
          var isV7Body = Boolean(document.body && document.body.classList && document.body.classList.contains('v7-mode'));
          var hdrBrandTxt = isV7Body ? String(live.brand.brandName).replace(/\s*decor\s*$/i, '').trim() : live.brand.brandName;
          document.getElementById('brandNameHdr').textContent = hdrBrandTxt;
          document.getElementById('footerBrand').textContent = hdrBrandTxt;
          document.title = live.brand.brandName + ((live.config && live.config.wholesaleEnabled !== false && !live.storefrontClosed) ? ' — Sản phẩm, Bảng Giá Sỉ & Liên hệ Chính thức' : ' — Sản phẩm Thủ công & Liên hệ Chính thức');
        }
        if (live.brand.workshopName) {
          document.getElementById('footerWorkshop').textContent = live.brand.workshopName;
        }
      }
      if (live.config) {
        var copyLive = resolveHeroCopyClient(live);
        var annEl = document.getElementById('announcementBar');
        if (annEl && !(typeof annEl.querySelector === 'function' && annEl.querySelector('a,button'))) {
          annEl.textContent = copyLive.effectiveAnnouncementBar;
        }
        if (live.config.heroBadge) {
          document.getElementById('heroBadge').textContent = live.config.heroBadge;
          var subHdr = document.getElementById('brandSubHdr');
          var liveSub = (live.brand && live.brand.brandSubtitle) ? String(live.brand.brandSubtitle).trim() : '';
          var wsSub = (live.brand && live.brand.workshopName) ? String(live.brand.workshopName).trim() : '';
          if (subHdr) {
            if (liveSub && !/quản lý bán hàng/i.test(liveSub) && liveSub.toLowerCase() !== String(live.config.heroBadge).trim().toLowerCase()) {
              subHdr.textContent = liveSub;
            } else if (wsSub && !/quản lý bán hàng/i.test(wsSub)) {
              subHdr.textContent = wsSub;
            }
          }
        }
        if (live.config.heroTitle) document.getElementById('heroTitle').textContent = live.config.heroTitle;
        if (live.config.heroSubtitle) document.getElementById('heroSubtitle').textContent = live.config.heroSubtitle;
        if (live.config.wholesalePolicyNote) document.getElementById('wsPolicyText').textContent = live.config.wholesalePolicyNote;
        if (live.config.oemCustomNote) document.getElementById('oemNoteText').textContent = live.config.oemCustomNote;

        var isClosedLive = Boolean(live.storefrontClosed || live.config.enabled === false);
        var wsOn = !isClosedLive && live.config.wholesaleEnabled !== false;
        var openExploreBtn = document.getElementById('heroOpenExploreBtn');
        var closedContactBtn = document.getElementById('heroClosedContactBtn');
        var closedTrackBtn = document.getElementById('heroClosedTrackBtn');
        if (openExploreBtn) openExploreBtn.classList.toggle('hidden', isClosedLive);
        if (closedContactBtn) {
          closedContactBtn.className = isClosedLive ? 'btn-primary' : 'btn-outline hidden';
        }
        if (closedTrackBtn) closedTrackBtn.classList.toggle('hidden', !isClosedLive);

        var tabWs = document.getElementById('tab-WHOLESALE');
        var tabGs = document.getElementById('tab-GIFT_STUDIO');
        var s7Btn = document.getElementById('search7Btn');
        var v7St = document.getElementById('v7Stage');
        var heroWs = document.getElementById('heroWsBtn');
        var modeSw = document.getElementById('modeSwitchWrap');
        var ftWs = document.getElementById('footerWsRow');
        if (tabWs) tabWs.classList.toggle('hidden', !wsOn);
        if (tabGs) tabGs.classList.toggle('hidden', isClosedLive);
        if (s7Btn) s7Btn.classList.toggle('hidden', isClosedLive);
        if (v7St) v7St.classList.toggle('hidden', isClosedLive);
        if (heroWs) heroWs.classList.toggle('hidden', !wsOn);
        if (modeSw) modeSw.classList.toggle('hidden', !wsOn);
        if (ftWs) ftWs.classList.toggle('hidden', !wsOn);
        if (!wsOn && STATE.priceMode === 'WHOLESALE') {
          STATE.priceMode = 'RETAIL';
          var mRet = document.getElementById('modeRetailBtn');
          var mWs = document.getElementById('modeWsBtn');
          if (mRet) mRet.className = 'active';
          if (mWs) mWs.className = '';
        }
        if (!wsOn && STATE.tab === 'WHOLESALE') {
          switchTab('PRODUCTS');
        }

        var tList = live.config.wholesaleTiers || [];
        var rangeTxt = tList.length >= 2
          ? '(' + tList[0].badge + ' → ' + tList[tList.length - 1].badge + ')'
          : (tList.length === 1 ? '(' + tList[0].badge + ')' : '');
        var wsBadgeEl = document.getElementById('wsNavBadge');
        if (wsBadgeEl) wsBadgeEl.textContent = rangeTxt;
        var heroRangeEl = document.getElementById('heroWsRangeTxt');
        if (heroRangeEl) heroRangeEl.textContent = rangeTxt;

        var minWsQtyLive = minWholesaleQtyClient();
        var wsQtyIn = document.getElementById('wsQty');
        if (wsQtyIn) wsQtyIn.min = String(minWsQtyLive);

        var freeShipLiveFmt = fmtVND(live.config.freeShipThreshold || 500000);
        var hl1El = document.getElementById('heroHighlight1');
        var hl2El = document.getElementById('heroHighlight2');
        var hlWsEl = document.getElementById('heroHighlightWs');
        if (hl1El) hl1El.textContent = copyLive.highlight1;
        if (hl2El) hl2El.textContent = copyLive.highlight2;
        if (hlWsEl) hlWsEl.textContent = copyLive.highlight3;

        var craftIconEl = document.getElementById('heroCraftIconWrap');
        var craftTitleEl = document.getElementById('heroCraftPromiseTitle');
        var craftDescEl = document.getElementById('heroCraftPromiseDesc');
        if (craftIconEl) craftIconEl.innerHTML = copyLive.craftIcon === 'FLAME' ? SVG_FLAME_CLIENT : SVG_SPARKLES_CLIENT;
        if (craftTitleEl) craftTitleEl.textContent = copyLive.craftPromiseTitle;
        if (craftDescEl) craftDescEl.textContent = copyLive.craftPromiseDesc;

        var wsIconEl = document.getElementById('heroWsIconWrap');
        var prTitleEl = document.getElementById('heroWsPromiseTitle');
        var prDescEl = document.getElementById('heroWsPromiseDesc');
        if (wsIconEl) wsIconEl.innerHTML = wsOn ? SVG_PCT_CLIENT : SVG_TRUCK_CLIENT;
        if (prTitleEl) prTitleEl.textContent = copyLive.wsPromiseTitle;
        if (prDescEl) {
          prDescEl.textContent = wsOn
            ? formatWsSummaryClient(tList, live.config.oemCustomNote)
            : ('Miễn phí giao hàng toàn quốc đơn lẻ từ ' + freeShipLiveFmt + ' · Kiểm hàng trước khi nhận.');
        }

        var safeTitleEl = document.getElementById('heroSafePromiseTitle');
        var safeDescEl = document.getElementById('heroSafePromiseDesc');
        if (safeTitleEl) safeTitleEl.textContent = copyLive.safePromiseTitle;
        if (safeDescEl) safeDescEl.textContent = copyLive.safePromiseDesc;

        if (live.config.contact) {
          var liveZalo = /^https:\\/\\//i.test(String(live.config.contact.zaloUrl || '').trim()) ? String(live.config.contact.zaloUrl).trim() : '';
          var ftZalo = document.getElementById('footerZalo');
          var ftZaloWrap = document.getElementById('footerZaloWrap');
          var ftZaloCol = document.getElementById('footerZaloCol');
          var ftZaloColWrap = document.getElementById('footerZaloColWrap');
          var fabZalo = document.getElementById('floatingZaloBtn');
          if (ftZaloWrap) ftZaloWrap.classList.toggle('hidden', !liveZalo);
          if (ftZalo && liveZalo) ftZalo.href = liveZalo;
          if (ftZaloColWrap) ftZaloColWrap.classList.toggle('hidden', !liveZalo);
          if (ftZaloCol && liveZalo) ftZaloCol.href = liveZalo;
          if (fabZalo) {
            fabZalo.classList.toggle('hidden', !liveZalo);
            if (liveZalo) fabZalo.href = liveZalo;
          }
          if (document.body && document.body.classList) {
            document.body.classList.toggle('has-zalo-fab', Boolean(liveZalo));
          }
          var spLink = document.getElementById('heroShopeeLink');
          var ftShopee = document.getElementById('footerShopee');
          var ftShopeeWrap = document.getElementById('footerShopeeWrap');
          var ftHot = document.getElementById('footerHotline');
          if (spLink) {
            spLink.href = live.config.contact.shopeeUrl || '#';
            spLink.classList.toggle('hidden', !live.config.contact.shopeeUrl);
          }
          if (ftShopeeWrap) {
            ftShopeeWrap.classList.toggle('hidden', !live.config.contact.shopeeUrl);
          }
          if (ftShopee && live.config.contact.shopeeUrl) {
            ftShopee.href = live.config.contact.shopeeUrl;
            ftShopee.textContent = (document.body.classList && document.body.classList.contains('v7-mode')) ? 'Shopee\u00A0↗' : ('Shopee Chính hãng: ' + live.config.contact.shopeeUrl.replace('https://', '') + ' ↗');
          }
          var ftFb = document.getElementById('footerFacebook');
          var ftFbWrap = document.getElementById('footerFacebookWrap');
          if (ftFbWrap) {
            ftFbWrap.classList.toggle('hidden', !live.config.contact.facebookUrl);
          }
          if (ftFb && live.config.contact.facebookUrl) {
            ftFb.href = live.config.contact.facebookUrl;
            ftFb.textContent = (document.body.classList && document.body.classList.contains('v7-mode')) ? 'Facebook\u00A0↗' : ('Facebook: ' + live.config.contact.facebookUrl.replace('https://', '') + ' ↗');
          }
          var ftTt = document.getElementById('footerTiktok');
          var ftTtWrap = document.getElementById('footerTiktokWrap');
          if (ftTtWrap) {
            ftTtWrap.classList.toggle('hidden', !live.config.contact.tiktokUrl);
          }
          if (ftTt && live.config.contact.tiktokUrl) {
            ftTt.href = live.config.contact.tiktokUrl;
            ftTt.textContent = (document.body.classList && document.body.classList.contains('v7-mode')) ? 'TikTok\u00A0↗' : ('TikTok: ' + live.config.contact.tiktokUrl.replace('https://', '') + ' ↗');
          }
          if (ftHot) {
            if (live.config.contact.hotline) {
              ftHot.textContent = 'Hotline / Zalo: ' + live.config.contact.hotline;
            } else {
              ftHot.innerHTML = '<button type="button" class="link-btn" onclick="switchTab(\\'CONTACT\\')">Gửi tin nhắn tư vấn →</button>';
            }
          }
        }
      }
      reconcileCartFromStorage();
      renderShopeeBanners();
      renderCategoryPills();
      renderProducts();
      renderWholesaleSection();
      renderContactSection();
      if (document.getElementById('prodModal').classList.contains('open')) {
        renderProdModalContent();
      }
      if (document.getElementById('cartModal').classList.contains('open')) {
        renderCartModal();
      }
      tryOpenPendingDeepLinkSku();
    }

    document.addEventListener('keydown', function(ev) {
      var prodOpen = document.getElementById('prodModal') && document.getElementById('prodModal').classList.contains('open');
      var searchOpen = document.getElementById('search7Modal') && document.getElementById('search7Modal').classList.contains('open');
      var navOpen = document.getElementById('mainNavTabs') && document.getElementById('mainNavTabs').classList.contains('v7-open');
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key || '').toLowerCase() === 'k') {
        ev.preventDefault();
        openSearchModal();
        return;
      }
      if (ev.key === 'Escape') {
        var zaloModalEl = document.getElementById('zaloQrModal');
        if (STATE.zoomOpen) {
          closeZoomModal();
        } else if (zaloModalEl && zaloModalEl.classList.contains('open')) {
          closeZaloQrModal();
        } else if (searchOpen) {
          closeSearchModal();
        } else if (prodOpen) {
          closeProdModal();
        } else if (document.getElementById('cartModal').classList.contains('open')) {
          closeCartModal();
        } else if (navOpen) {
          closeV7Menu();
        }
      } else if (prodOpen && ev.key === 'ArrowLeft') {
        stepModalImg(-1);
      } else if (prodOpen && ev.key === 'ArrowRight') {
        stepModalImg(1);
      } else if (!searchOpen && !prodOpen && STATE.tab === 'PRODUCTS' && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName || '')) {
        if (ev.key === 'ArrowLeft') stepV7Slide(-1);
        else if (ev.key === 'ArrowRight') stepV7Slide(1);
      }
    });
    var ACTIVE_ZALO_QR_URL = '';
    function openZaloQrModal(rawUrl) {
      var m = String(rawUrl || '').trim().match(/^https:\\/\\/zaloapp\\.com\\/qr\\/([A-Za-z0-9\\/_-]{4,48})$/i);
      var modal = document.getElementById('zaloQrModal');
      if (!m || !modal) return false;
      ACTIVE_ZALO_QR_URL = String(rawUrl).trim();
      var qrPath = m[1];
      var openBtn = document.getElementById('zaloOpenAppBtn');
      var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '').toLowerCase();
      if (openBtn) {
        if (ua.indexOf('android') !== -1) {
          openBtn.href = 'intent://zaloapp.com/qr/' + qrPath + '#Intent;scheme=zalo;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.zing.zalo;end';
        } else {
          openBtn.href = 'zalo://qr/' + qrPath;
        }
      }
      var st = document.getElementById('zaloQrStatus');
      if (st) st.textContent = '';
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
      return true;
    }
    function closeZaloQrModal() {
      var modal = document.getElementById('zaloQrModal');
      if (!modal) return;
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
    function copyZaloQrLink() {
      var st = document.getElementById('zaloQrStatus');
      var u = ACTIVE_ZALO_QR_URL || ((STATE.data.config && STATE.data.config.contact && STATE.data.config.contact.zaloUrl) || '');
      if (!u) return;
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(u).then(function() {
          if (st) st.textContent = 'Đã sao chép link Zalo QR!';
        }).catch(function() {
          if (st) st.textContent = u;
        });
      } else if (st) {
        st.textContent = u;
      }
    }
    document.addEventListener('click', function(ev) {
      var nav = document.getElementById('mainNavTabs');
      var mBtn = document.getElementById('v7MenuBtn');
      if (nav && nav.classList.contains('v7-open') && !nav.contains(ev.target) && (!mBtn || !mBtn.contains(ev.target))) {
        closeV7Menu();
      }
      if (ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      var zModal = document.getElementById('zaloQrModal');
      var el = ev.target;
      while (el && el.tagName !== 'A') el = el.parentElement;
      if (!el || (zModal && zModal.contains(el))) return;
      var href = (typeof el.getAttribute === 'function' ? el.getAttribute('href') : el.href) || '';
      if (/^https:\\/\\/zaloapp\\.com\\/qr\\/[A-Za-z0-9\\/_-]{4,48}$/i.test(String(href).trim())) {
        ev.preventDefault();
        openZaloQrModal(String(href).trim());
      }
    });

    function toggleV7Menu() {
      var nav = document.getElementById('mainNavTabs');
      var btn = document.getElementById('v7MenuBtn');
      if (!nav) return;
      var open = !nav.classList.contains('v7-open');
      nav.classList.toggle('v7-open', open);
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    function closeV7Menu() {
      var nav = document.getElementById('mainNavTabs');
      var btn = document.getElementById('v7MenuBtn');
      if (nav) nav.classList.remove('v7-open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    function setV7CatalogType(t) {
      STATE.v7CatType = t || 'all';
      STATE.v7ShowAll = false;
      var btns = document.querySelectorAll ? document.querySelectorAll('[data-v7-type]') : [];
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-v7-type') === STATE.v7CatType);
      }
      renderV7EditorialGrid();
      var g = document.getElementById('v7EditorialGrid');
      var pg = document.getElementById('productGrid');
      var tb = document.getElementById('catalogToolbar');
      if (g) g.classList.remove('hidden');
      if (pg) pg.classList.add('hidden');
      if (tb) tb.classList.add('v7-collapsed');
    }
    function toggleV7FullCatalog() {
      STATE.v7ShowAll = !STATE.v7ShowAll;
      var g = document.getElementById('v7EditorialGrid');
      var pg = document.getElementById('productGrid');
      var tb = document.getElementById('catalogToolbar');
      var btn = document.getElementById('v7ToggleAllBtn');
      var total = ((STATE.data && STATE.data.products) || []).length;
      if (g) g.classList.toggle('hidden', STATE.v7ShowAll);
      if (pg) pg.classList.toggle('hidden', !STATE.v7ShowAll);
      if (tb) tb.classList.toggle('v7-collapsed', !STATE.v7ShowAll);
      if (btn) btn.innerHTML = STATE.v7ShowAll ? 'Thu gọn về dạng bộ sưu tập ↑' : ('Xem tất cả ' + total + ' phân loại <span aria-hidden="true">→</span>');
      if (STATE.v7ShowAll && tb && typeof tb.scrollIntoView === 'function') {
        try { tb.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
      }
    }
    function v7IsRawMaterial(p) {
      var t = String((p && (p.cleanTitle || p.name)) || '').toLowerCase();
      var sku = String((p && p.sku) || '').toLowerCase();
      return sku.indexOf('bm-nl-') === 0 || sku.indexOf('vinnapas') >= 0 || /bột thạch cao|xi măng trắng|phụ gia|bột tăng kết dính|bột kháng nước|metakaolin|calcium stearate|khuôn silicone/.test(t);
    }
    function v7SwatchColorHex(lbl) {
      var s = String(lbl || '').toLowerCase();
      if (/kem/.test(s)) return '#edcf90';
      if (/vàng/.test(s)) return '#f0d170';
      if (/xanh|sage/.test(s)) return '#a7b3a1';
      if (/nâu/.test(s)) return '#7c4a32';
      if (/đen/.test(s)) return '#363330';
      if (/cam/.test(s)) return '#b85531';
      if (/be/.test(s)) return '#d6c4a4';
      if (/trắng/.test(s)) return '#f7f4ec';
      return '';
    }
    function v7MatchesType(p, activeType) {
      if (!activeType || activeType === 'all') return true;
      var t = String((p && (p.cleanTitle || p.name)) || '').toLowerCase();
      var sku = String((p && p.sku) || '').toLowerCase();
      var isRaw = v7IsRawMaterial(p);
      if (activeType === 'nl') return isRaw;
      if (activeType === 'nen') return !isRaw && (/nến bơ|tealight|nến sáp/.test(t) || sku.indexOf('-tea-') >= 0);
      if (activeType === 'khay') return !isRaw && /khay|đế nến|đế hoa sen|chân nến/.test(t);
      if (activeType === 'hu') return !isRaw && /hũ|cốc/.test(t);
      if (activeType === 'decor') return !isRaw && /decor|trang trí|hoa sen|búp sen|chân nến|trái tim/.test(t) && sku.indexOf('-tea-') < 0;
      return true;
    }
    function selectV7Swatch(groupKey, prodId) {
      STATE.v7SwatchSel[groupKey] = prodId;
      renderV7EditorialGrid();
    }
    function renderV7EditorialGrid() {
      var box = document.getElementById('v7EditorialGrid');
      if (!box) return;
      var prods = ((STATE.data && STATE.data.products) || []).filter(function(p) { return Number(p.retailPrice) > 0; });
      var activeType = STATE.v7CatType || 'all';
      var filtered = prods.filter(function(p) { return v7MatchesType(p, activeType); });
      if (activeType === 'all') {
        filtered.sort(function(a, b) {
          var ar = v7IsRawMaterial(a) ? 1 : 0;
          var br = v7IsRawMaterial(b) ? 1 : 0;
          return ar - br;
        });
      }
      var groups = [];
      var gMap = {};
      filtered.forEach(function(p) {
        var key = String(p.parentSku || formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.sku);
        if (!gMap[key]) {
          gMap[key] = { key: key, title: formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name, items: [], isRaw: v7IsRawMaterial(p) };
          groups.push(gMap[key]);
        }
        gMap[key].items.push(p);
      });
      if (!groups.length) {
        box.innerHTML = '<p style="color:var(--muted);grid-column:1/-1;">Chưa có sản phẩm trong nhóm này.</p>';
        return;
      }
      box.innerHTML = groups.map(function(g) {
        var selId = STATE.v7SwatchSel[g.key];
        var cur = g.items.find(function(x) { return x.id === selId; }) || g.items[0];
        var pHref = '/san-pham/' + esc(cur.seoSlug || cur.sku || 'san-pham') + '/';
        var subLine = g.isRaw ? ('Nguyên liệu DIY · ' + (cur.unit || 'túi')) : (cur.dimensionsLabel || (cur.unit ? ('Đơn vị: ' + cur.unit) : 'Chế tác thủ công'));
        var swHexes = g.items.map(function(it) { return v7SwatchColorHex(it.variantLabel); });
        var uniqueHexCount = new Set(swHexes.filter(Boolean)).size;
        var useColorDots = swHexes.every(Boolean) && uniqueHexCount === g.items.length;
        var swHtml = g.items.length > 1
          ? '<div class="v7-swatches">' + g.items.map(function(it, sIdx) {
              var hex = swHexes[sIdx];
              var isAct = it.id === cur.id;
              if (useColorDots && hex) {
                return '<button type="button" class="v7-sw' + (isAct ? ' active' : '') + '" title="' + esc(it.variantLabel || it.sku) + '" aria-label="' + esc(it.variantLabel || it.sku) + '" onclick="selectV7Swatch(\\'' + jsAttr(g.key) + '\\',\\'' + jsAttr(it.id) + '\\')"><i style="background:' + hex + '"></i></button>';
              }
              var pillTxt = String(it.variantLabel || it.sku).replace(/^Trắng\s*,\s*/i, '').trim() || it.variantLabel || it.sku;
              return '<button type="button" class="gs-pill' + (isAct ? ' active' : '') + '" style="min-height:24px;padding:0 8px;font-size:11px;" onclick="selectV7Swatch(\\'' + jsAttr(g.key) + '\\',\\'' + jsAttr(it.id) + '\\')">' + esc(pillTxt) + '</button>';
            }).join('') + (useColorDots ? '<span class="v7-sw-lbl">' + esc(cur.variantLabel || '') + '</span>' : '') + '</div>'
          : '<div class="v7-swatches"><span class="v7-sw-lbl" style="margin:0;">' + esc(g.isRaw ? 'Sẵn nguyên liệu xưởng' : (cur.variantLabel || cur.stockLabel || 'Sẵn sàng đặt')) + '</span></div>';
        var swSeoLinks = g.items.length > 1
          ? '<span class="sr-only">' + g.items.map(function(it) { return '<a href="/san-pham/' + esc(it.seoSlug || it.sku || 'san-pham') + '/">' + esc(g.title + (it.variantLabel ? ' ' + it.variantLabel : '')) + '</a>'; }).join(' ') + '</span>'
          : '';
        return '<article class="v7-item">' + swSeoLinks +
          '<a href="' + pHref + '" class="v7-cardpic' + (g.isRaw ? ' is-raw' : '') + '" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openProdModal(\\'' + jsAttr(cur.id) + '\\');}">' +
            (cur.image ? '<img src="' + esc(cur.image) + '" alt="' + esc(g.title) + '" width="420" height="420" loading="lazy" referrerpolicy="no-referrer" />' : '') +
          '</a>' +
          '<h3><a href="' + pHref + '" onclick="if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.button===0){event.preventDefault();openProdModal(\\'' + jsAttr(cur.id) + '\\');}">' + esc(g.title) + '</a></h3>' +
          '<div class="v7-item-sub">' + esc(subLine) + '</div>' +
          swHtml +
          '<div class="v7-cardend">' +
            '<b>' + fmtVND(cur.retailPrice) + '</b>' +
            (cur.availableToOrder !== false
              ? '<button type="button" class="v7-plus-btn" title="Thêm vào giỏ hàng" aria-label="Thêm ' + esc(g.title) + ' vào giỏ hàng" onclick="addToCart(\\'' + jsAttr(cur.id) + '\\',1)">+</button>'
              : '<span style="font-size:11.5px;color:var(--muted);">Tạm hết</span>') +
          '</div>' +
        '</article>';
      }).join('');
    }
    function stepV7Slide(delta) {
      var scenes = document.querySelectorAll ? document.querySelectorAll('[data-v7-slide]') : [];
      if (!scenes || !scenes.length) return;
      var total = scenes.length;
      STATE.v7SlideIdx = (STATE.v7SlideIdx + delta + total) % total;
      for (var i = 0; i < total; i++) {
        scenes[i].classList.toggle('hidden', i !== STATE.v7SlideIdx);
      }
      var numEl = document.getElementById('v7PageNum');
      var barEl = document.getElementById('v7BarFill');
      if (numEl) numEl.textContent = '0' + String(STATE.v7SlideIdx + 1);
      if (barEl) barEl.style.transform = 'translateX(' + (STATE.v7SlideIdx * 100) + '%)';
    }

    function quickFilterKeyword(expr) {
      if (STATE.tab !== 'PRODUCTS') switchTab('PRODUCTS');
      if (document.body && document.body.classList && document.body.classList.contains('v7-mode')) {
        if (/khay|đế/.test(String(expr || ''))) setV7CatalogType('khay');
        else if (/nến/.test(String(expr || ''))) setV7CatalogType('nen');
        else if (/hũ|cốc/.test(String(expr || ''))) setV7CatalogType('hu');
        else setV7CatalogType('all');
        scrollToCatalog();
        return;
      }
      var prods = (STATE.data && STATE.data.products) || [];
      if (STATE.tab !== 'PRODUCTS') switchTab('PRODUCTS');
      STATE.selectedCat = 'ALL';
      STATE.selectedCollectionId = 'ALL';
      var toks = String(expr || '').toLowerCase().split('|').filter(Boolean);
      var sIn = document.getElementById('searchInput');
      if (sIn) {
        if (toks.length === 1) {
          sIn.value = toks[0];
        } else {
          var firstMatch = toks.find(function(tk) {
            return prods.some(function(p) { return String(p.cleanTitle || p.name || '').toLowerCase().indexOf(tk) >= 0; });
          }) || '';
          sIn.value = firstMatch;
        }
        var cBtn = document.getElementById('searchClearBtn');
        if (cBtn) cBtn.classList.toggle('hidden', !sIn.value);
      }
      renderCategoryPills();
      renderProducts();
      scrollToCatalog();
    }

    function normalizeViText(s) {
      var txt = String(s || '').toLowerCase();
      try { txt = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
      return txt.replace(/đ/g, 'd').trim();
    }

    function openSearchModal() {
      var m = document.getElementById('search7Modal');
      if (!m) return;
      STATE.lastSearchTrigger = document.activeElement || null;
      m.classList.add('open');
      m.setAttribute('aria-hidden', 'false');
      if (document.body && document.body.style) document.body.style.overflow = 'hidden';
      renderSearchModalResults();
      var inp = document.getElementById('search7Input');
      if (inp && inp.focus) setTimeout(function() { inp.focus(); }, 40);
    }

    function closeSearchModal() {
      var m = document.getElementById('search7Modal');
      if (!m) return;
      m.classList.remove('open');
      m.setAttribute('aria-hidden', 'true');
      if (document.body && document.body.style) document.body.style.overflow = '';
      if (STATE.lastSearchTrigger && STATE.lastSearchTrigger.focus) {
        try { STATE.lastSearchTrigger.focus(); } catch (e) {}
      }
    }

    function onSearchModalKeydown(ev) {
      if (ev && ev.key === 'Enter') {
        var first = document.querySelector && document.querySelector('#search7Results .v7-s7-row');
        if (first && first.click) { ev.preventDefault(); first.click(); }
      }
    }

    function renderSearchModalResults() {
      var box = document.getElementById('search7Results');
      var inp = document.getElementById('search7Input');
      if (!box) return;
      var qRaw = String((inp && inp.value) || '').trim();
      var q = normalizeViText(qRaw);
      var prods = (STATE.data && STATE.data.products) || [];
      var qTokens = q.split(/\\s+/).filter(Boolean);
      var v7Guides = (document.body && document.body.classList && document.body.classList.contains('v7-mode'))
        ? [
            { title: 'Hướng dẫn tự làm nến hoa sen (4 bước)', sub: 'Clip 00:48 · Trọn bộ 5 nguyên liệu hoặc mua lẻ', href: '/huong-dan-lam-nen-sen/', img: '/sf-v7/img/hoa-sen-hai-mau.jpg', kw: 'huong dan lam nen hoa sen tu lam khuon sap bac' },
            { title: 'Thư viện ý tưởng & Clip phối quà', sub: 'Xem clip ngắn · Tính giá 1–500 phần', href: '/thu-vien/', img: '/sf-v7/img/hero-sen-khay.jpg', kw: 'thu vien y tuong clip video phoi qua da luu' },
            { title: 'Bộ sưu tập Hoa Sen hai màu', sub: 'Nến bơ · Nến sáp · Trang trí & Nguyên liệu', href: '/hoa-sen/', img: '/sf-v7/img/hoa-sen-hai-mau.jpg', kw: 'hoa sen hai mau nen bo nen sap trang tri vang hong' },
            { title: 'Nguyên liệu & Dụng cụ thủ công', sub: '7 nhóm sáp, bấc, khuôn silicone, màu hương, hộp quà', href: '/nguyen-lieu/', img: '/sf-v7/img/hero-duc-sen.jpg', kw: 'nguyen lieu dung cu sap bac khuon silicone hop qua diy' },
            { title: 'Góc thành phẩm & Phối quà xưởng', sub: '6 mẫu phối sẵn & thử ảnh của bạn', href: '/goc-thanh-pham/', img: '/sf-v7/img/hero-doi-hu.jpg', kw: 'goc thanh pham phoi qua anh khach' }
          ]
        : [];
      var guideMatches = qTokens.length
        ? v7Guides.filter(function(g) {
            var hay = normalizeViText(g.title + ' ' + g.sub + ' ' + g.kw);
            return qTokens.every(function(tk) { return hay.indexOf(tk) >= 0; });
          })
        : [];
      var matches = qTokens.length
        ? prods.filter(function(p) {
            var hay = normalizeViText(p.name + ' ' + (p.cleanTitle || '') + ' ' + (p.variantLabel || '') + ' ' + p.sku);
            return qTokens.every(function(tk) { return hay.indexOf(tk) >= 0; });
          })
        : prods.slice(0, 8);
      if (!matches.length && !guideMatches.length) {
        box.innerHTML = '<p style="padding:14px;color:var(--muted);font-size:13px;">Chưa tìm thấy sản phẩm hoặc hướng dẫn khớp với "' + esc(qRaw) + '".</p>';
        return;
      }
      var guideHtml = guideMatches.map(function(g) {
        return '<a class="v7-s7-row" href="' + esc(g.href) + '">' +
          '<img src="' + esc(g.img) + '" alt="' + esc(g.title) + '" loading="lazy" />' +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-size:13.5px;font-weight:700;color:var(--brand);">' + esc(g.title) + '</div>' +
            '<div style="font-size:11.5px;color:var(--muted);">' + esc(g.sub) + '</div>' +
          '</div>' +
          '<strong style="color:var(--accent);font-size:12.5px;white-space:nowrap;">Xem →</strong>' +
        '</a>';
      }).join('');
      var prodHtml = matches.slice(0, 12).map(function(p) {
        var title = formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) || p.cleanTitle || p.name;
        return '<button type="button" class="v7-s7-row" onclick="closeSearchModal();openProdModal(\\'' + jsAttr(p.id) + '\\')">' +
          (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(title) + '" loading="lazy" />' : '') +
          '<div style="min-width:0;flex:1;">' +
            '<div style="font-size:13.5px;font-weight:700;color:var(--text);">' + esc(title) + '</div>' +
            '<div style="font-size:11.5px;color:var(--muted);">' + (p.variantLabel ? esc(p.variantLabel) + ' · ' : '') + esc(p.sku) + '</div>' +
          '</div>' +
          '<strong class="money" style="color:var(--accent);font-size:13.5px;">' + fmtVND(p.retailPrice) + '</strong>' +
        '</button>';
      }).join('');
      box.innerHTML = guideHtml + prodHtml;
    }

    function openGiftStudio(mode) {
      if (mode === 'BUDGET' || mode === 'PAIR') STATE.gsMode = mode;
      switchTab('GIFT_STUDIO');
    }

    function setGiftStudioMode(mode) {
      STATE.gsMode = mode;
      var pairTab = document.getElementById('tab-GIFT_STUDIO');
      var budTab = document.getElementById('tab-BUDGET');
      if (pairTab && budTab && STATE.tab === 'GIFT_STUDIO') {
        pairTab.classList.toggle('active', mode !== 'BUDGET');
        budTab.classList.toggle('active', mode === 'BUDGET');
      }
      renderGiftStudio();
    }

    function calcWholesaleDiscountPctClient(totalQty) {
      if (!isWholesaleAllowed()) return 0;
      var tiers = ((STATE.data && STATE.data.config && STATE.data.config.wholesaleTiers) || []).slice().sort(function(a, b) { return b.minQty - a.minQty; });
      for (var i = 0; i < tiers.length; i++) {
        if (totalQty >= tiers[i].minQty) return Number(tiers[i].discountPercent) || 0;
      }
      return 0;
    }

    function gsApplyPreset(jarMatch, trayMatch) {
      var prods = ((STATE.data && STATE.data.products) || []).filter(function(p) { return p.availableToOrder !== false; });
      var j = prods.find(function(p) { return (p.sku + ' ' + (p.variantLabel || '') + ' ' + p.name).toLowerCase().indexOf(jarMatch) >= 0; });
      var t = prods.find(function(p) { return (p.sku + ' ' + (p.variantLabel || '') + ' ' + p.name).toLowerCase().indexOf(trayMatch) >= 0; });
      if (j) STATE.gsJarId = j.id;
      if (t) STATE.gsTrayId = t.id;
      renderGiftStudio();
    }

    function gsSetJar(id) { STATE.gsJarId = id; renderGiftStudio(); }
    function gsSetTray(id) { STATE.gsTrayId = id; renderGiftStudio(); }
    function gsStepBatch(delta) {
      STATE.gsBatch = Math.max(1, Math.min(500, Math.floor((Number(STATE.gsBatch) || 1) + delta)));
      renderGiftStudio();
    }
    function gsSetBatchRaw(val) {
      var n = Math.floor(Number(val) || 1);
      STATE.gsBatch = Math.max(1, Math.min(500, n));
      renderGiftStudio();
    }
    function addGiftPairToCart() {
      var prods = (STATE.data && STATE.data.products) || [];
      var jar = prods.find(function(p) { return p.id === STATE.gsJarId; });
      var tray = prods.find(function(p) { return p.id === STATE.gsTrayId; });
      var qty = Math.max(1, Math.min(500, Math.floor(Number(STATE.gsBatch) || 1)));
      if (!jar || !tray) return;
      addToCart(jar.id, qty);
      if (tray.id !== jar.id) addToCart(tray.id, qty);
      showToast('Đã thêm bộ quà (' + qty + ' bộ) vào giỏ hàng!', true);
      openCartModal();
    }
    function addBudgetComboToCart(idsCsv, qty) {
      var ids = String(idsCsv || '').split(',').filter(Boolean);
      var q = Math.max(1, Math.min(500, Math.floor(Number(qty) || 1)));
      ids.forEach(function(id) { addToCart(id, q); });
      showToast('Đã thêm ' + q + ' phần quà gợi ý vào giỏ hàng!', true);
      openCartModal();
    }
    function gsUpdateBudget(key, val) {
      if (key === 'limit') STATE.gsBudgetLimit = Math.max(0, Math.min(10000000, Math.floor(Number(val) || 0)));
      if (key === 'qty') STATE.gsBudgetQty = Math.max(1, Math.min(500, Math.floor(Number(val) || 1)));
      if (key === 'wrap') STATE.gsBudgetWrap = Math.max(0, Math.min(1000000, Math.floor(Number(val) || 0)));
      if (key === 'sort') STATE.gsBudgetSort = val === 'LOW' ? 'LOW' : 'BEST';
      renderGiftStudio();
    }

    function gsShortPillLabel(p) {
      var rawT = formatDisplayTitleClient(p.cleanTitle || p.name, '').trim();
      var base = rawT;
      if (/búp sen/i.test(rawT)) base = 'Hũ Búp Sen';
      else if (/sọc đứng nắp phẳng/i.test(rawT)) base = 'Hũ Sọc Đứng';
      else if (/trụ sọc cao/i.test(rawT)) base = 'Hũ Sọc Cao';
      else if (/sọc lùn/i.test(rawT)) base = 'Hũ Sọc Lùn';
      else if (/trụ trơn nắp/i.test(rawT)) base = 'Hũ Trụ Trơn';
      else if (/cốc thạch cao trụ trơn/i.test(rawT)) base = 'Cốc Trụ Trơn';
      else if (/oval/i.test(rawT)) base = 'Khay Oval';
      else if (/trái tim/i.test(rawT)) base = 'Khay Trái Tim';
      else if (/chân nến hoa sen/i.test(rawT)) base = 'Chân Nến Sen';
      else if (/đế hoa sen/i.test(rawT)) base = 'Đế Hoa Sen';
      else if (/hũ & khay decor mini/i.test(rawT)) base = 'Hũ/Khay Mini';
      var v = String(p.variantLabel || '').trim();
      v = v
        .replace(/Trắng\s*,\s*Chống thấm phủ keo/i, 'Phủ keo')
        .replace(/Trắng\s*,\s*Chống thấm nhẹ/i, 'Thấm nhẹ')
        .replace(/Hoa sen 9cm/i, '9cm')
        .trim();
      return v ? (base + ' · ' + v) : base;
    }

    function renderGiftStudio() {
      var pairBtn = document.getElementById('gsTabPair');
      var budgetBtn = document.getElementById('gsTabBudget');
      var pairPane = document.getElementById('gsPairPane');
      var budgetPane = document.getElementById('gsBudgetPane');
      if (!pairPane || !budgetPane) return;
      var isPair = STATE.gsMode !== 'BUDGET';
      if (pairBtn) { pairBtn.classList.toggle('active', isPair); pairBtn.setAttribute('aria-selected', isPair ? 'true' : 'false'); }
      if (budgetBtn) { budgetBtn.classList.toggle('active', !isPair); budgetBtn.setAttribute('aria-selected', !isPair ? 'true' : 'false'); }
      pairPane.classList.toggle('hidden', !isPair);
      budgetPane.classList.toggle('hidden', isPair);

      // Loại trừ nguyên liệu thô DIY (xi măng trắng, bột thạch cao, phụ gia) khỏi gợi ý phối quà thành phẩm
      var prods = ((STATE.data && STATE.data.products) || []).filter(function(p) {
        return p.availableToOrder !== false && Number(p.retailPrice) > 0 && !v7IsRawMaterial(p);
      });
      if (!prods.length) {
        pairPane.innerHTML = '<p style="color:var(--muted);">Hiện chưa có sản phẩm mở bán để phối quà.</p>';
        budgetPane.innerHTML = pairPane.innerHTML;
        return;
      }

      if (isPair) {
        var jars = prods.filter(function(p) { return /hũ|cốc/i.test(p.cleanTitle || p.name); });
        var trays = prods.filter(function(p) { return /khay|đế|chân nến/i.test(p.cleanTitle || p.name); });
        if (!jars.length) jars = prods;
        if (!trays.length) trays = prods.slice(1).length ? prods.slice(1) : prods;
        var jar = jars.find(function(p) { return p.id === STATE.gsJarId; }) || jars[0];
        var tray = trays.find(function(p) { return p.id === STATE.gsTrayId; }) || trays[0];
        STATE.gsJarId = jar.id;
        STATE.gsTrayId = tray.id;
        var batch = Math.max(1, Math.min(500, Math.floor(Number(STATE.gsBatch) || 1)));
        var totalUnits = batch * 2;
        var discPct = calcWholesaleDiscountPctClient(totalUnits);
        var rawPerSet = Number(jar.retailPrice) + Number(tray.retailPrice);
        var rawTotal = rawPerSet * batch;
        var finalTotal = calcWsPrice(jar.retailPrice, discPct) * batch + calcWsPrice(tray.retailPrice, discPct) * batch;
        var saved = Math.max(0, rawTotal - finalTotal);

        pairPane.innerHTML = '<div class="gs-pair-grid">' +
          '<div class="gs-stage">' +
            '<div class="gs-stage-card">' + (jar.image ? '<img src="' + esc(jar.image) + '" alt="' + esc(jar.cleanTitle || jar.name) + '" />' : '') +
              '<div class="gs-stage-meta"><small>Món 1</small><strong>' + esc(formatDisplayTitleClient(jar.cleanTitle || jar.name, jar.variantLabel)) + (jar.variantLabel ? ' (' + esc(jar.variantLabel) + ')' : '') + '</strong><span>' + fmtVND(jar.retailPrice) + '</span></div></div>' +
            '<div class="gs-stage-card">' + (tray.image ? '<img src="' + esc(tray.image) + '" alt="' + esc(tray.cleanTitle || tray.name) + '" />' : '') +
              '<div class="gs-stage-meta"><small>Món 2</small><strong>' + esc(formatDisplayTitleClient(tray.cleanTitle || tray.name, tray.variantLabel)) + (tray.variantLabel ? ' (' + esc(tray.variantLabel) + ')' : '') + '</strong><span>' + fmtVND(tray.retailPrice) + '</span></div></div>' +
          '</div>' +
          '<div>' +
            '<div style="font-size:12px;font-weight:700;color:var(--muted);">Gợi ý phối màu nhanh</div>' +
            '<div class="gs-pills">' +
              '<button type="button" class="gs-pill" onclick="gsApplyPreset(\\'sen-trang\\',\\'oval-trang\\')">Trắng mộc &amp; Be</button>' +
              '<button type="button" class="gs-pill" onclick="gsApplyPreset(\\'xanhsage\\',\\'oval-trang\\')">Xanh sage &amp; Trắng</button>' +
              '<button type="button" class="gs-pill" onclick="gsApplyPreset(\\'sen-kem\\',\\'oval-den\\')">Kem bơ &amp; Đen</button>' +
            '</div>' +
            '<div style="font-size:12px;font-weight:700;color:var(--muted);">Chọn món 1 (' + jars.length + ' mẫu)</div>' +
            '<div class="gs-pills">' + jars.slice(0, 12).map(function(j) {
              return '<button type="button" class="gs-pill' + (j.id === jar.id ? ' active' : '') + '" onclick="gsSetJar(\\'' + jsAttr(j.id) + '\\')">' + esc(gsShortPillLabel(j)) + '</button>';
            }).join('') + '</div>' +
            '<div style="font-size:12px;font-weight:700;color:var(--muted);">Chọn món 2 (' + trays.length + ' mẫu)</div>' +
            '<div class="gs-pills">' + trays.slice(0, 10).map(function(t) {
              return '<button type="button" class="gs-pill' + (t.id === tray.id ? ' active' : '') + '" onclick="gsSetTray(\\'' + jsAttr(t.id) + '\\')">' + esc(gsShortPillLabel(t)) + '</button>';
            }).join('') + '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:8px;">' +
              '<label for="gsBatchInput" style="font-size:13px;font-weight:700;">Số bộ quà</label>' +
              '<div class="qty-stepper">' +
                '<button type="button" class="qty-btn" onclick="gsStepBatch(-1)" aria-label="Giảm 1 bộ">−</button>' +
                '<input id="gsBatchInput" type="number" min="1" max="500" value="' + batch + '" onchange="gsSetBatchRaw(this.value)" style="width:58px;text-align:center;border:none;background:transparent;font-weight:750;" />' +
                '<button type="button" class="qty-btn" onclick="gsStepBatch(1)" aria-label="Tăng 1 bộ">+</button>' +
              '</div>' +
            '</div>' +
            '<div class="gs-summary">' +
              '<div class="gs-summary-row"><span>Tổng số sản phẩm (gộp mẫu)</span><strong>' + totalUnits + ' SP</strong></div>' +
              '<div class="gs-summary-row">' + (isWholesaleAllowed()
                ? ('<span>Chiết khấu sỉ áp dụng</span><strong style="color:var(--brand);">' + (discPct > 0 ? ('-' + discPct + '% (tiết kiệm ' + fmtVND(saved) + ')') : 'Mua lẻ (từ 10 SP giảm sỉ)') + '</strong>')
                : ('<span>Mua sỉ số lượng lớn?</span>' + ((STATE.data.config && STATE.data.config.contact && /^https:\\/\\//i.test(String(STATE.data.config.contact.zaloUrl || '').trim()))
                    ? '<a href="' + esc(String(STATE.data.config.contact.zaloUrl).trim()) + '" target="_blank" rel="noopener noreferrer" style="color:#0068ff;font-weight:700;text-decoration:underline;">Liên hệ Zalo báo giá ↗</a>'
                    : '<button type="button" class="link-btn" style="color:var(--brown);" onclick="switchTab(\\'CONTACT\\')">Liên hệ xưởng báo giá riêng →</button>'))) + '</div>' +
              '<div class="gs-summary-row"><span>Đơn giá mỗi bộ</span><strong>' + fmtVND(Math.round(finalTotal / batch)) + ' / bộ</strong></div>' +
              '<div class="gs-summary-row gs-summary-total"><span>Tạm tính ' + batch + ' bộ</span><span>' + fmtVND(finalTotal) + '</span></div>' +
            '</div>' +
            '<button type="button" class="btn-primary w-full" onclick="addGiftPairToCart()">+ Thêm ' + batch + ' bộ quà vào giỏ hàng</button>' +
            '<p style="font-size:11.5px;color:var(--muted);margin-top:8px;">Giá tính tự động theo bảng giá hiện hành, chưa gồm hộp quà riêng và phí vận chuyển.</p>' +
          '</div>' +
        '</div>';
      } else {
        var limit = Math.max(0, Number(STATE.gsBudgetLimit) || 100000);
        var qty = Math.max(1, Math.min(500, Number(STATE.gsBudgetQty) || 10));
        var wrap = Math.max(0, Number(STATE.gsBudgetWrap) || 0);
        var availTotal = Math.max(0, (limit - wrap) * qty);
        var jarsB = prods.filter(function(p) { return /hũ|cốc/i.test(p.cleanTitle || p.name); });
        var traysB = prods.filter(function(p) { return /khay|đế|chân nến/i.test(p.cleanTitle || p.name); });
        var candidates = [];
        prods.forEach(function(p) {
          var disc = calcWholesaleDiscountPctClient(qty);
          var tot = calcWsPrice(p.retailPrice, disc) * qty;
          candidates.push({ title: formatDisplayTitleClient(p.cleanTitle || p.name, p.variantLabel) + (p.variantLabel ? ' (' + p.variantLabel + ')' : ''), items: [p], units: qty, total: tot, disc: disc });
        });
        if (jarsB.length && traysB.length) {
          for (var ji = 0; ji < Math.min(3, jarsB.length); ji++) {
            for (var ti = 0; ti < Math.min(2, traysB.length); ti++) {
              var jP = jarsB[ji], tP = traysB[ti];
              var disc2 = calcWholesaleDiscountPctClient(qty * 2);
              var tot2 = (calcWsPrice(jP.retailPrice, disc2) + calcWsPrice(tP.retailPrice, disc2)) * qty;
              candidates.push({
                title: 'Bộ ' + formatDisplayTitleClient(jP.cleanTitle || jP.name, '') + ' + ' + formatDisplayTitleClient(tP.cleanTitle || tP.name, ''),
                items: [jP, tP], units: qty * 2, total: tot2, disc: disc2
              });
            }
          }
        }
        var matched = candidates.filter(function(c) { return c.total <= availTotal; });
        matched.sort(function(a, b) { return STATE.gsBudgetSort === 'LOW' ? a.total - b.total : b.total - a.total; });
        var minUnit = candidates.length ? Math.ceil(candidates.reduce(function(m, c) { return Math.min(m, c.total); }, candidates[0].total) / qty) + wrap : 0;

        budgetPane.innerHTML = '<div class="gs-budget-bar">' +
          '<div class="field"><label for="gsLimIn">Ngân sách / phần (₫)</label><input id="gsLimIn" type="number" inputmode="numeric" min="0" step="5000" value="' + limit + '" onchange="gsUpdateBudget(\\'limit\\',this.value)" /></div>' +
          '<div class="field"><label for="gsQtyIn">Số phần quà (1–500)</label><input id="gsQtyIn" type="number" inputmode="numeric" min="1" max="500" value="' + qty + '" onchange="gsUpdateBudget(\\'qty\\',this.value)" /></div>' +
          '<div class="field"><label for="gsWrapIn">Dự trù hộp/thiệp / phần (₫)</label><input id="gsWrapIn" type="number" inputmode="numeric" min="0" step="1000" value="' + wrap + '" onchange="gsUpdateBudget(\\'wrap\\',this.value)" /></div>' +
          '<div class="field"><label for="gsSortSel">Sắp xếp</label><select id="gsSortSel" class="select-box" style="height:40px;width:100%;" onchange="gsUpdateBudget(\\'sort\\',this.value)"><option value="BEST"' + (STATE.gsBudgetSort === 'BEST' ? ' selected' : '') + '>Sát ngân sách nhất</option><option value="LOW"' + (STATE.gsBudgetSort === 'LOW' ? ' selected' : '') + '>Giá thấp trước</option></select></div>' +
        '</div>' +
        '<div class="gs-pills" style="margin-bottom:16px;">' +
          [50000, 100000, 150000, 200000].map(function(v) {
            return '<button type="button" class="gs-pill' + (limit === v ? ' active' : '') + '" onclick="gsUpdateBudget(\\'limit\\',' + v + ')">' + fmtVND(v) + '</button>';
          }).join('') +
        '</div>' +
        '<p style="font-size:13px;color:var(--muted);margin-bottom:14px;">' +
          (matched.length
            ? ('Tìm thấy <strong>' + matched.length + ' gợi ý</strong> vừa ngân sách <strong>' + fmtVND(limit) + '/phần</strong> × ' + qty + ' phần.')
            : ('Chưa có mẫu vừa mức ' + fmtVND(limit) + '/phần. Mức tối thiểu gợi ý: <strong>' + fmtVND(minUnit) + '/phần</strong>.')) +
        '</p>' +
        '<div class="gs-budget-cards">' +
          matched.slice(0, 12).map(function(c) {
            var avgPerGift = Math.round(c.total / qty) + wrap;
            var idsCsv = c.items.map(function(it) { return it.id; }).join(',');
            return '<div class="gs-b-card">' +
              '<div class="gs-b-imgs' + (c.items.length > 1 ? ' pair' : '') + '">' + c.items.map(function(it) { return it.image ? '<img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" loading="lazy" />' : ''; }).join('') + '</div>' +
              '<div class="gs-b-body">' +
                '<h3>' + esc(c.title) + '</h3>' +
                '<small>' + (c.items.length > 1 ? 'Combo 2 món' : '1 món / phần') + (c.disc > 0 ? (' · Giảm sỉ ' + c.disc + '%') : '') + '</small>' +
                '<div class="gs-b-price">≈ ' + fmtVND(avgPerGift) + ' <span style="font-size:11.5px;color:var(--muted);font-weight:500;">/ phần</span></div>' +
                '<button type="button" class="btn-sm-buy" style="margin-top:6px;" onclick="addBudgetComboToCart(\\'' + jsAttr(idsCsv) + '\\',' + qty + ')">+ Thêm ' + qty + ' phần vào giỏ</button>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>';
      }
    }

    // Hiển thị thông báo rõ ràng khi truy cập /bang-gia-si/ (đã ẩn giá sỉ) hoặc URL không tồn tại qua 404.html
    (function() {
      try {
        var b = document.getElementById('missingRouteBanner');
        var msg = document.getElementById('missingRouteMsg');
        var p = (location && location.pathname || '/').replace(/\\/+$/, '');
        if (!b || !msg || !p || p === '/index.html') return;
        var wsOn = !(STATE.data && STATE.data.config && STATE.data.config.wholesaleEnabled === false);
        if (p === '/bang-gia-si' && !wsOn) {
          msg.textContent = 'Bảng giá sỉ không còn hiển thị công khai — vui lòng nhắn Zalo để nhận tư vấn và báo giá theo số lượng.';
          b.classList.remove('hidden');
        } else if (!/^\\/(san-pham|danh-muc|lien-he|huong-dan-lam-nen-sen|thu-vien|hoa-sen|goc-thanh-pham|nguyen-lieu|bang-gia-si)(\\/|$)/.test(p)) {
          msg.textContent = 'Trang "' + p + '" không tồn tại hoặc đã được di chuyển — mời bạn xem danh mục sản phẩm chính thức.';
          b.classList.remove('hidden');
        }
      } catch (e) {}
    })();

    // Touch swipe support for v7 editorial hero stage
    (function() {
      var st = document.getElementById('v7Stage');
      if (!st || !st.addEventListener) return;
      var sx = 0, sy = 0;
      st.addEventListener('touchstart', function(ev) {
        if (!ev.touches || !ev.touches.length) return;
        sx = ev.touches[0].clientX; sy = ev.touches[0].clientY;
        STATE.v7Paused = true;
      }, { passive: true });
      st.addEventListener('touchend', function(ev) {
        if (!ev.changedTouches || !ev.changedTouches.length) return;
        var dx = ev.changedTouches[0].clientX - sx;
        var dy = ev.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepV7Slide(dx < 0 ? 1 : -1);
        }
        STATE.v7Paused = false;
      }, { passive: true });
    })();
    // Auto-rotate v7 hero every 6s when visible
    setInterval(function() {
      if (STATE.v7Paused || STATE.tab !== 'PRODUCTS' || prefersReducedMotionClient()) return;
      var scenes = document.querySelectorAll ? document.querySelectorAll('[data-v7-slide]') : [];
      if (scenes && scenes.length > 1) stepV7Slide(1);
    }, 6200);

    // Khởi tạo tức thì 0ms từ dữ liệu bootstrap & đồng bộ ngầm từ CMS API riêng
    function syncV7LikesBadge() {
      try {
        var el = document.getElementById('v7LikesBtn');
        if (!el) return;
        var raw = window.localStorage.getItem('bo-moc-ideas-v1');
        var arr = raw ? JSON.parse(raw) : [];
        el.classList.toggle('has-pins', Array.isArray(arr) && arr.length > 0);
      } catch (e) {}
    }
    syncV7LikesBadge();
    if (window.addEventListener) {
      window.addEventListener('storage', syncV7LikesBadge);
      window.addEventListener('pageshow', syncV7LikesBadge);
    }
    reconcileCartFromStorage();
    renderShopeeBanners();
    renderCategoryPills();
    renderProducts();
    renderWholesaleSection();
    renderContactSection();
    applyDeepLinkQuery();
    initCounterAnalyticsFallbackClient();
    setInterval(function() {
      if (STATE.carouselPaused || STATE.tab !== 'PRODUCTS' || prefersReducedMotionClient()) return;
      var b = STATE.data && STATE.data.config && STATE.data.config.banners;
      if (b && b.enabled !== false && b.carouselBanners && b.carouselBanners.length > 1) {
        stepCarousel(1);
      }
    }, 4800);
    setTimeout(function() { flushOfflineOutboxClient(); }, 1500);
    if (window.addEventListener) {
      window.addEventListener('online', function() { flushOfflineOutboxClient(); });
    }
    setTimeout(function() {
      try {
        var ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var t = ac ? setTimeout(function() { ac.abort(); }, 10000) : null;
        fetch(apiEndpoint(), ac ? { signal: ac.signal } : {})
          .then(function(r) { if (t) clearTimeout(t); return r.ok ? r.json() : null; })
          .then(function(d) { if (d) applyLiveStorefrontData(d); })
          .catch(function() { if (t) clearTimeout(t); });
      } catch (e) {}
    }, 450);
  </script>
</body>
</html>
`
}

async function main() {
  const prisma = getPrisma()
  const snapshot = await buildCmsStorefrontSnapshot()
  const domain = snapshot.config.customDomain
  const targetRepo = parseArg('repo') || 'khoap1220-hue/bomocdecor-vn'
  const customOutDir = parseArg('out-dir')

  console.log(`=== PUBLISH CUSTOM DOMAIN STOREFRONT ===`)
  console.log(`  CMS Instance ID : ${snapshot.cmsInstanceId}`)
  console.log(`  Brand           : ${snapshot.brand.brandName}`)
  console.log(`  Custom Domain   : https://${domain}`)
  console.log(`  CMS API Origin  : ${snapshot.config.cmsBackendOrigin}`)
  console.log(`  Active Products : ${snapshot.products.length} (0 costPrice exposed)`)
  console.log(`  Target Repo     : ${targetRepo}`)

  const stageDir = customOutDir
    ? path.resolve(customOutDir)
    : path.resolve('.beta_stage', `storefront-${domain.replace(/[^a-z0-9.-]/g, '-')}`)
  fs.rmSync(stageDir, { recursive: true, force: true })
  fs.mkdirSync(stageDir, { recursive: true })

  // Luôn cập nhật bản chụp LKG công khai (0 secret, 0 costPrice) cho máy chủ Backend dùng khi cold-boot/mất DB
  const publicLkgPath = path.resolve('public', 'storefront-lkg.json')
  fs.mkdirSync(path.dirname(publicLkgPath), { recursive: true })
  fs.writeFileSync(publicLkgPath, JSON.stringify(snapshot, null, 2), 'utf8')

  const html = generateStandaloneStorefrontHtml(snapshot)
  fs.writeFileSync(path.join(stageDir, 'index.html'), html, 'utf8')
  fs.writeFileSync(path.join(stageDir, '404.html'), html, 'utf8')
  fs.writeFileSync(path.join(stageDir, 'CNAME'), domain, 'ascii')
  fs.writeFileSync(path.join(stageDir, '.nojekyll'), '', 'utf8')
  fs.writeFileSync(
    path.join(stageDir, 'storefront-data.json'),
    JSON.stringify(snapshot, null, 2),
    'utf8'
  )

  const isClosed = Boolean(snapshot.storefrontClosed || snapshot.config?.enabled === false)
  const wsAllowed = !isClosed && snapshot.config?.wholesaleEnabled !== false
  const seoHubs = resolveSeoCategoryHubs(snapshot)

  if (!isClosed) {
    for (const p of snapshot.products || []) {
      if (!p?.sku) continue
      const slug = buildProductSeoSlug(p)
      const pDir = path.join(stageDir, 'san-pham', slug)
      fs.mkdirSync(pDir, { recursive: true })
      fs.writeFileSync(
        path.join(pDir, 'index.html'),
        generateProductSeoPageHtml(snapshot, p, seoHubs),
        'utf8'
      )
    }
    for (const hub of seoHubs) {
      const hDir = path.join(stageDir, 'danh-muc', hub.slug)
      fs.mkdirSync(hDir, { recursive: true })
      fs.writeFileSync(
        path.join(hDir, 'index.html'),
        generateCollectionSeoPageHtml(snapshot, hub),
        'utf8'
      )
    }
    if (wsAllowed) {
      const wsDir = path.join(stageDir, 'bang-gia-si')
      fs.mkdirSync(wsDir, { recursive: true })
      fs.writeFileSync(
        path.join(wsDir, 'index.html'),
        generateWholesaleSeoPageHtml(snapshot),
        'utf8'
      )
    }
    if (Array.isArray(snapshot.articles) && snapshot.articles.length > 0) {
      const artIdxDir = path.join(stageDir, 'bai-viet')
      fs.mkdirSync(artIdxDir, { recursive: true })
      fs.writeFileSync(path.join(artIdxDir, 'index.html'), generateArticlesIndexPageHtml(snapshot), 'utf8')
      for (const art of snapshot.articles) {
        const aSlug = String(art.slug || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
        if (!aSlug) continue
        const aDir = path.join(artIdxDir, aSlug)
        fs.mkdirSync(aDir, { recursive: true })
        fs.writeFileSync(path.join(aDir, 'index.html'), generateArticleSeoPageHtml(snapshot, { ...art, slug: aSlug }), 'utf8')
      }
    }
    if (domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')) {
      const v7Pages = [
        ['huong-dan-lam-nen-sen', generateDiyLotusCandlePageHtml(snapshot)],
        ['thu-vien', generateIdeaLibraryPageHtml(snapshot)],
        ['hoa-sen', generateLotusShowcasePageHtml(snapshot)],
        ['goc-thanh-pham', generateCustomerShowcasePageHtml(snapshot)],
        ['nguyen-lieu', generateMaterialsHubPageHtml(snapshot)],
      ]
      for (const [slugDir, pageHtml] of v7Pages) {
        const outSub = path.join(stageDir, slugDir)
        fs.mkdirSync(outSub, { recursive: true })
        fs.writeFileSync(path.join(outSub, 'index.html'), pageHtml, 'utf8')
      }
    }
  }

  const contactDir = path.join(stageDir, 'lien-he')
  fs.mkdirSync(contactDir, { recursive: true })
  fs.writeFileSync(
    path.join(contactDir, 'index.html'),
    generateContactSeoPageHtml(snapshot),
    'utf8'
  )

  if (domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')) {
    fs.writeFileSync(
      path.join(stageDir, 'google253f73afeff26c14.html'),
      'google-site-verification: google253f73afeff26c14.html',
      'utf8'
    )
  }
  const indexNowKey = crypto
    .createHash('sha256')
    .update(`indexnow-public-domain:${domain}`)
    .digest('hex')
    .slice(0, 32)
  fs.writeFileSync(path.join(stageDir, `${indexNowKey}.txt`), indexNowKey, 'utf8')

  const sitemapXml = generateStorefrontSitemapXml(snapshot)
  fs.writeFileSync(path.join(stageDir, 'llms.txt'), generateLlmsTxt(snapshot, false), 'utf8')
  fs.writeFileSync(path.join(stageDir, 'llms-full.txt'), generateLlmsTxt(snapshot, true), 'utf8')
  fs.writeFileSync(path.join(stageDir, 'robots.txt'), generateStorefrontRobotsTxt(domain), 'utf8')
  fs.writeFileSync(path.join(stageDir, 'sitemap.xml'), sitemapXml, 'utf8')

  // Sao chép font chữ OFL, ảnh editorial & 5 clip ngắn nén nhẹ cho giao diện v7 (cô lập riêng cho bomocdecor.vn)
  const v7SrcRoot = path.resolve('public', 'sf-v7')
  const v7FontsSrc = path.join(v7SrcRoot, 'fonts')
  const v7ImgSrc = path.join(v7SrcRoot, 'img')
  const v7ClipSrc = path.join(v7SrcRoot, 'clip')
  if (domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')) {
    if (fs.existsSync(v7FontsSrc)) {
      fs.cpSync(v7FontsSrc, path.join(stageDir, 'sf-v7', 'fonts'), { recursive: true })
    }
    if (fs.existsSync(v7ImgSrc)) {
      fs.cpSync(v7ImgSrc, path.join(stageDir, 'sf-v7', 'img'), { recursive: true })
    }
    if (fs.existsSync(v7ClipSrc)) {
      fs.cpSync(v7ClipSrc, path.join(stageDir, 'sf-v7', 'clip'), { recursive: true })
    }
  }

  if (isDryRun) {
    console.log(`[DRY-RUN] Staged standalone storefront at: ${stageDir}`)
    await prisma.$disconnect()
    return
  }

  try {
    execFileSync('gh', ['auth', 'setup-git'], { stdio: 'ignore' })
    execFileSync('git', ['init'], { cwd: stageDir, stdio: 'ignore' })
    execFileSync('git', ['checkout', '-B', 'gh-pages'], { cwd: stageDir, stdio: 'ignore' })
    execFileSync('git', ['add', '-A'], { cwd: stageDir, stdio: 'ignore' })
    execFileSync(
      'git',
      [
        '-c',
        'user.name=OpenVNStorefrontPublisher',
        '-c',
        'user.email=noreply@users.noreply.github.com',
        'commit',
        '-m',
        `Publish storefront ${domain} (${snapshot.products.length} products)`,
      ],
      { cwd: stageDir, stdio: 'ignore' }
    )
    execFileSync(
      'git',
      ['push', '--force', `https://github.com/${targetRepo}.git`, 'gh-pages:gh-pages'],
      { cwd: stageDir, stdio: 'inherit' }
    )
    console.log(`✅ Published https://${domain}/ -> ${targetRepo} (gh-pages)`)

    // Ping IndexNow (Bing, Copilot, ChatGPT Search, DuckDuckGo, Yandex, Naver) after key file propagates on CDN
    const urlList = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g))
      .map((m) => m[1])
      .filter((u) => u.startsWith(`https://${domain}/`))
    if (urlList.length > 0) {
      await new Promise((r) => setTimeout(r, 4000))
      try {
        const inRes = await fetch('https://api.indexnow.org/indexnow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            host: domain,
            key: indexNowKey,
            keyLocation: `https://${domain}/${indexNowKey}.txt`,
            urlList,
          }),
        })
        console.log(`✅ IndexNow notified (${urlList.length} URLs) -> HTTP ${inRes.status}`)
      } catch (e) {
        console.log(`ℹ️ IndexNow ping skipped: ${e?.message || e}`)
      }
    }
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true })
    await prisma.$disconnect()
  }
}

const isDirectCli =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectCli) {
  main().catch(async (err) => {
    console.error(err)
    if (_prisma) await _prisma.$disconnect().catch(() => null)
    process.exit(1)
  })
}
