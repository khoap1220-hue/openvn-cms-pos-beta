/**
 * Shared SEO, Google Merchant Rich Results, Static Landing Page & AI/GEO (llms.txt) Engine
 * Used by both `scripts/publish-storefront-domain.mjs` (GitHub Pages custom domain)
 * and Next.js App Router (`src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/llms.txt`).
 * Preserves 100% Multi-CMS isolation and Zero-Secret / Zero-CostPrice invariants.
 */

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function escapeHtmlSeo(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function slugifyVietnameseSeo(input) {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
}

export function stripHashtagsAndCleanText(rawText) {
  return String(rawText ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((ln) => ln.trim())
    .filter((ln) => ln && !/^#[A-Za-z0-9_\u00C0-\u024F]+(?:\s+#[A-Za-z0-9_\u00C0-\u024F]+)*$/.test(ln))
    .map((ln) =>
      ln
        .replace(/(?:\s+#[A-Za-z0-9_\u00C0-\u024F]+){2,}\s*$/, '')
        .replace(/QUY\s+CÁCH\s+PHÂN\s+LOẠI\s+TRÊN\s+SHOPEE/gi, 'QUY CÁCH PHÂN LOẠI')
        .replace(/trên\s+Shopee(?=\s*[:.]|$)/gi, 'hiện có')
        .trim()
    )
    .filter((ln) => ln && !/^(cảm ơn bạn đã ghé shop|cảm ơn quý khách đã ghé thăm shop)/i.test(ln))
}

export function parseStructuredProductInfoSeo(rawDesc, prod) {
  const lines = stripHashtagsAndCleanText(rawDesc)
  const bulletRe = /^(?:[•●▪▫▸►✦✓✔*-]|\d+[.)])\s+/
  const numHeadRe = /^\d+\s*[.)]\s+/
  const leads = []
  const sections = []
  let cur = null

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]
    const nxt = lines[i + 1] || ''
    const isBul = bulletRe.test(ln)
    const isNumH = !isBul && numHeadRe.test(ln) && ln.length <= 84
    const isUnnumH =
      !isBul &&
      ln.length >= 6 &&
      ln.length <= 68 &&
      !/[.!?]$/.test(ln) &&
      (ln.endsWith(':') || bulletRe.test(nxt))
    if (isNumH || isUnnumH) {
      const title = ln.replace(numHeadRe, '').replace(/[:：]+$/, '').trim()
      cur = { title, bullets: [], paragraphs: [] }
      sections.push(cur)
      continue
    }
    if (isBul) {
      if (!cur) {
        cur = { title: 'Điểm nổi bật', bullets: [], paragraphs: [] }
        sections.push(cur)
      }
      cur.bullets.push(ln.replace(bulletRe, '').trim())
      continue
    }
    if (!cur) leads.push(ln)
    else cur.paragraphs.push(ln)
  }

  let material = ''
  let dimensions = prod?.dimensionsLabel ? String(prod.dimensionsLabel).trim() : ''
  for (const sec of sections) {
    for (const b of sec.bullets) {
      const idx = b.indexOf(':')
      if (idx > 1 && idx < 42) {
        const k = b.slice(0, idx).trim().toLowerCase()
        const v = b.slice(idx + 1).trim()
        if (!material && /chất\s*liệu|thành\s*phần|nguyên\s*liệu/.test(k)) {
          material = v.replace(/\.$/, '')
        }
        if (/kích\s*thước\s*(?:tổng\s*thể|phủ\s*bì)?/.test(k) && v) {
          dimensions = v.replace(/\.$/, '')
        }
      }
    }
  }

  const summary =
    (leads[1] || leads[0] || sections[0]?.bullets?.[0] || prod?.cleanTitle || prod?.name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260)

  return {
    leads,
    sections,
    material,
    dimensions,
    summary,
  }
}

export function buildProductSeoSlug(product) {
  if (!product) return 'san-pham'
  const baseTitle = String(product.cleanTitle || product.name || '')
    .split('— Phân loại:')[0]
    .trim()
  const variant = String(product.variantLabel || '').trim()
  const sku = String(product.sku || '').trim()
  const parts = [baseTitle, variant, sku].filter(Boolean).join(' ')
  const slug = slugifyVietnameseSeo(parts).slice(0, 96).replace(/-+$/g, '')
  return slug || slugifyVietnameseSeo(sku) || 'san-pham'
}

export function matchesCollectionRuleSeo(prod, col) {
  if (!col || !prod) return false
  const clean = String(prod.cleanTitle || prod.name || '')
    .split('— Phân loại:')[0]
    .trim()
    .toLowerCase()
  const sku = String(prod.sku || '').toLowerCase()
  const desc = String(prod.description || '').toLowerCase()
  const cName = String(col.name || '').trim().toLowerCase()

  const isRawMaterial =
    sku.startsWith('bm-nl-') ||
    sku.includes('vinnapas') ||
    clean.includes('nguyên liệu') ||
    clean.includes('bột thạch cao') ||
    clean.includes('xi măng trắng') ||
    clean.includes('phụ gia') ||
    clean.includes('vinnapas') ||
    clean.includes('metakaolin') ||
    clean.includes('calcium stearate') ||
    clean.includes('khuôn') ||
    clean.includes('diy')

  if (cName === 'nến' || col.filterKeyword === '__CANDLE_ONLY__') {
    return (
      !isRawMaterial &&
      (clean === 'nến' || clean.startsWith('nến ') || sku.includes('-tea-') || sku.startsWith('nen-'))
    )
  }
  if (cName.includes('nguyên liệu') || cName.includes('diy')) {
    return (
      isRawMaterial ||
      desc.includes('bột thạch cao nguyên liệu') ||
      desc.includes('khuôn silicone')
    )
  }
  // Không để nguyên liệu thô (xi măng, bột thạch cao, phụ gia DIY) lọt vào danh mục hũ/khay/decor
  if (isRawMaterial) return false
  const expr = String(col.filterKeyword || col.name || '')
    .toLowerCase()
    .replace(/\bvà\b/g, '|')
  const toks = expr
    .split(/[|,;/+&]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
  if (!toks.length) return false
  return toks.some((tok) => {
    if (tok === 'đế nến' || tok === 'chân nến') {
      return clean.includes('đế nến') || clean.includes('chân nến')
    }
    return clean.includes(tok) || sku.includes(tok)
  })
}

export function resolveSeoCategoryHubs(snapshot) {
  const isClosed = Boolean(snapshot?.storefrontClosed || snapshot?.config?.enabled === false)
  const products = !isClosed && Array.isArray(snapshot?.products) ? snapshot.products : []
  if (products.length === 0) return []

  const hubs = []
  const usedSlugs = new Set()
  const dom = String(snapshot?.config?.customDomain || '').trim().toLowerCase()
  const corpus = [
    snapshot?.brand?.brandName || '',
    snapshot?.config?.heroTitle || '',
    ...products.slice(0, 6).map((p) => p.cleanTitle || p.name || ''),
  ]
    .join(' ')
    .toLowerCase()
  const isCandleAtelier =
    dom.startsWith('bomoc') || /nến\s*bơ|sáp\s*bơ|thạch\s*cao|bơ\s*mộc|tealight/i.test(corpus)

  const colBanners = Array.isArray(snapshot?.config?.banners?.collectionBanners)
    ? snapshot.config.banners.collectionBanners
    : []

  for (const col of colBanners) {
    const matched = products.filter((p) => matchesCollectionRuleSeo(p, col))
    if (matched.length === 0) continue
    const rawName = String(col.name || '').trim()
    const wsAllowedHub = !isClosed && snapshot?.config?.wholesaleEnabled !== false
    let seoTitle = rawName
    let seoDesc = wsAllowedHub
      ? `Tuyển chọn ${matched.length} sản phẩm ${rawName} chính hãng, đặt mua lẻ và chiết khấu giá sỉ trực tiếp tại xưởng.`
      : `Tuyển chọn ${matched.length} sản phẩm ${rawName} chính hãng tại xưởng — liên hệ trực tiếp để được tư vấn và báo giá số lượng lớn.`
    if (isCandleAtelier) {
      if (rawName === 'Nến' || col.filterKeyword === '__CANDLE_ONLY__') {
        seoTitle = 'Nến Bơ Thực Vật & Nến Tealight Không Khói'
        seoDesc = `Danh mục ${matched.length} mẫu nến bơ thực vật tự nhiên 100% không khói đen, cháy sạch an toàn cho bàn thờ Phật, phòng thiền, bàn trà và spa.`
      } else if (/hũ|cốc/i.test(rawName)) {
        seoTitle = 'Hũ Nến & Cốc Thạch Cao Thủ Công'
        seoDesc = `Bộ sưu tập ${matched.length} mẫu hũ búp sen, hũ trụ sọc và cốc thạch cao kháng dầu đúc thủ công đựng nến thơm, trang sức & decor Wabi-Sabi.`
      } else if (/khay|đế nến/i.test(rawName)) {
        seoTitle = 'Khay Decor & Đế Nến Thạch Cao Thủ Công'
        seoDesc = `Tuyển chọn ${matched.length} mẫu khay thạch cao oval, chân nến hoa sen và đế lót nến chịu nhiệt trang trí bàn trà, phòng ngủ, chụp ảnh sản phẩm.`
      } else if (/nguyên liệu|diy/i.test(rawName)) {
        seoTitle = 'Nguyên Liệu & Phụ Gia Đúc Thạch Cao, Xi Măng DIY'
        seoDesc = `Đầy đủ ${matched.length} phân loại bột thạch cao Thái Lan siêu mịn, xi măng trắng và phụ gia tăng cứng, kháng nước, phá bọt cho xưởng & người tự làm tại nhà.`
      }
    }
    const slug = slugifyVietnameseSeo(seoTitle).slice(0, 64)
    if (!slug || usedSlugs.has(slug)) continue
    usedSlugs.add(slug)
    hubs.push({
      id: col.id || slug,
      slug,
      shortName: rawName,
      title: seoTitle,
      description: seoDesc,
      imageUrl: col.imageUrl || matched[0]?.image || '',
      products: matched,
    })
  }

  if (hubs.length === 0 && Array.isArray(snapshot?.categories)) {
    for (const cat of snapshot.categories) {
      const matched = products.filter((p) => p.categoryId === cat.id || p.categoryName === cat.name)
      if (matched.length === 0) continue
      const slug = slugifyVietnameseSeo(cat.slug || cat.name).slice(0, 64)
      if (!slug || usedSlugs.has(slug)) continue
      usedSlugs.add(slug)
      hubs.push({
        id: cat.id || slug,
        slug,
        shortName: cat.name,
        title: cat.name,
        description: `Danh mục ${matched.length} sản phẩm ${cat.name} chính hãng tại ${snapshot?.brand?.brandName || 'cửa hàng'}.`,
        imageUrl: matched[0]?.image || '',
        products: matched,
      })
    }
  }

  return hubs
}

export function buildStorefrontFaqEntries(snapshot) {
  const isClosed = Boolean(snapshot?.storefrontClosed || snapshot?.config?.enabled === false)
  if (isClosed) return []
  const cfg = snapshot?.config || {}
  const brand = String(snapshot?.brand?.brandName || 'Cửa hàng').trim()
  const dom = String(cfg.customDomain || '').trim().toLowerCase()
  const products = Array.isArray(snapshot?.products) ? snapshot.products : []
  const corpus = [brand, cfg.heroTitle || '', ...products.slice(0, 6).map((p) => p.name || '')]
    .join(' ')
    .toLowerCase()
  const isCandleAtelier =
    dom.startsWith('bomoc') || /nến\s*bơ|sáp\s*bơ|thạch\s*cao|bơ\s*mộc|tealight/i.test(corpus)

  const freeShipVnd = `${Math.max(0, Math.round(Number(cfg.freeShipThreshold) || 500_000)).toLocaleString('vi-VN')} ₫`
  const shipFeeVnd = `${Math.max(0, Math.round(Number(cfg.baseShippingFee) || 30_000)).toLocaleString('vi-VN')} ₫`
  const returnDays =
    typeof cfg.returnDays === 'number' && Number.isFinite(cfg.returnDays)
      ? Math.max(0, Math.floor(cfg.returnDays))
      : 7
  const wsAllowed = cfg.wholesaleEnabled !== false
  const tiers = Array.isArray(cfg.wholesaleTiers) ? cfg.wholesaleTiers : []

  const faqs = []
  if (isCandleAtelier) {
    faqs.push({
      question: `Nến bơ thực vật và hũ thạch cao của ${brand} có điểm gì khác biệt?`,
      answer: `Nến bơ tại ${brand} sử dụng sáp bơ thực vật tự nhiên kết hợp bấc cotton thuần chay, khi đốt không sinh khói đen hay mùi hắc paraffin, an toàn cho không gian thờ tự, phòng thiền, bàn trà và spa. Các mẫu hũ, cốc và khay thạch cao được đúc thủ công từ cốt thạch cao khoáng phối xi măng trắng chịu nhiệt, phủ lớp bảo vệ hạn chế thấm nước và dễ vệ sinh.`,
    })
  }
  if (wsAllowed && tiers.length > 0) {
    const tierTxt = tiers
      .map((t) => `từ ${t.minQty} sản phẩm giảm ${t.discountPercent}%`)
      .join(', ')
    faqs.push({
      question: `Chính sách lấy sỉ và đặt quà tặng doanh nghiệp (OEM) tại ${brand} áp dụng thế nào?`,
      answer: `Khách sỉ, đại lý, spa và doanh nghiệp được gộp tự do nhiều mẫu, màu sắc khác nhau trong cùng một đơn hàng để hưởng chiết khấu tận xưởng: ${tierTxt}. ${cfg.oemCustomNote || 'Xưởng nhận phối màu riêng và thiết kế hộp quà sự kiện theo yêu cầu.'}`,
    })
  }
  faqs.push({
    question: `Phí vận chuyển toàn quốc và chính sách bảo hành bể vỡ của ${brand} như thế nào?`,
    answer: `Đơn hàng lẻ giao toàn quốc với phí tiêu chuẩn ${shipFeeVnd} và miễn phí vận chuyển cho đơn từ ${freeShipVnd}. Toàn bộ sản phẩm được bọc xốp chống sốc đa lớp chuyên dụng; khách hàng được đồng kiểm khi nhận${returnDays > 0 ? ` và hỗ trợ đổi mới 1 đổi 1 miễn phí trong ${returnDays} ngày nếu phát sinh nứt vỡ do vận chuyển` : ''}.`,
  })
  const contactChannels = [
    cfg.contact?.shopeeUrl ? `gian hàng Shopee chính hãng (${cfg.contact.shopeeUrl})` : '',
    dom ? `website trực tuyến https://${dom}/` : '',
  ].filter(Boolean)
  if (contactChannels.length > 0) {
    faqs.push({
      question: `Làm sao đặt mua chính hãng và tra cứu trạng thái đơn hàng tại ${brand}?`,
      answer: `Quý khách có thể đặt mua lẻ hoặc gộp đơn sỉ trực tiếp tại ${contactChannels.join(' hoặc ')}. Ngay sau khi đặt trên website, hệ thống cấp mã đơn tham chiếu để quý khách tra cứu tiến độ xử lý và vận đơn 24/7.`,
    })
  }
  return faqs
}

export function buildMerchantOfferSubgraph(cfg, domain, priceVnd, availabilityUrl, canonicalUrl) {
  const freeShip = Math.max(0, Math.round(Number(cfg?.freeShipThreshold) || 500_000))
  const baseShip = Math.max(0, Math.round(Number(cfg?.baseShippingFee) || 30_000))
  const returnDays =
    typeof cfg?.returnDays === 'number' && Number.isFinite(cfg.returnDays)
      ? Math.max(0, Math.floor(cfg.returnDays))
      : 7
  const cleanPrice = Math.max(0, Math.round(Number(priceVnd) || 0))
  const effectiveShip = cleanPrice >= freeShip ? 0 : baseShip
  const validYear = Math.max(2027, new Date().getUTCFullYear() + 1)

  return {
    '@type': 'Offer',
    url: canonicalUrl,
    priceCurrency: 'VND',
    price: cleanPrice,
    priceValidUntil: `${validYear}-12-31`,
    itemCondition: 'https://schema.org/NewCondition',
    availability: availabilityUrl,
    seller: { '@id': `https://${domain}/#store` },
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        value: effectiveShip,
        currency: 'VND',
      },
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'VN',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: {
          '@type': 'QuantitativeValue',
          minValue: 0,
          maxValue: 2,
          unitCode: 'DAY',
        },
        transitTime: {
          '@type': 'QuantitativeValue',
          minValue: 1,
          maxValue: 4,
          unitCode: 'DAY',
        },
      },
    },
    hasMerchantReturnPolicy:
      returnDays > 0
        ? {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'VN',
            returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
            merchantReturnDays: returnDays,
            returnMethod: 'https://schema.org/ReturnByMail',
            returnFees: 'https://schema.org/FreeReturn',
          }
        : {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'VN',
            returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
          },
  }
}

export function generateStorefrontRobotsTxt(domainInput) {
  const domain = String(domainInput || 'bomocdecor.vn')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')

  const aiAndSearchBots = [
    'Googlebot',
    'Googlebot-Image',
    'Google-Extended',
    'Bingbot',
    'CocCocBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'GPTBot',
    'PerplexityBot',
    'ClaudeBot',
    'Claude-Web',
    'Applebot',
    'Applebot-Extended',
    'Meta-ExternalAgent',
    'facebookexternalhit',
    'Twitterbot',
  ]

  const rules = aiAndSearchBots.map((bot) => `User-agent: ${bot}\nAllow: /\n`).join('\n')
  return (
    `# Official SEO & AI Search Discovery Policy for https://${domain}/\n` +
    `# AI / LLM Catalog Summary: https://${domain}/llms.txt\n` +
    `# AI / LLM Full Product Dossier: https://${domain}/llms-full.txt\n\n` +
    rules +
    `\nUser-agent: *\nAllow: /\n\n` +
    `Sitemap: https://${domain}/sitemap.xml\n`
  )
}

export function generateStorefrontSitemapXml(snapshot) {
  const domain = String(snapshot?.config?.customDomain || 'bomocdecor.vn').trim()
  const isClosed = Boolean(snapshot?.storefrontClosed || snapshot?.config?.enabled === false)
  const wsAllowed = !isClosed && snapshot?.config?.wholesaleEnabled !== false
  const rawDate = snapshot?.generatedAt || snapshot?.config?.updatedAt || new Date().toISOString()
  const lastmod = String(rawDate).slice(0, 10)

  const entries = [
    {
      loc: `https://${domain}/`,
      changefreq: 'daily',
      priority: '1.0',
      lastmod,
      images: [],
    },
  ]

  if (!isClosed) {
    if (wsAllowed) {
      entries.push({
        loc: `https://${domain}/bang-gia-si/`,
        changefreq: 'daily',
        priority: '0.9',
        lastmod,
        images: [],
      })
    }
    entries.push({
      loc: `https://${domain}/lien-he/`,
      changefreq: 'weekly',
      priority: '0.8',
      lastmod,
      images: [],
    })

    if (domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')) {
      entries.push(
        {
          loc: `https://${domain}/huong-dan-lam-nen-sen/`,
          changefreq: 'weekly',
          priority: '0.88',
          lastmod,
          images: [
            {
              loc: `https://${domain}/sf-v7/img/hoa-sen-hai-mau.jpg`,
              title: 'Hướng dẫn tự làm nến hoa sen 4 bước tại nhà — Bơ Mộc Decor',
            },
          ],
        },
        {
          loc: `https://${domain}/thu-vien/`,
          changefreq: 'weekly',
          priority: '0.86',
          lastmod,
          images: [
            {
              loc: `https://${domain}/sf-v7/img/hero-sen-khay.jpg`,
              title: 'Thư viện ý tưởng phối quà & nến thủ công Bơ Mộc Decor',
            },
          ],
        },
        {
          loc: `https://${domain}/hoa-sen/`,
          changefreq: 'weekly',
          priority: '0.85',
          lastmod,
          images: [
            {
              loc: `https://${domain}/sf-v7/img/hoa-sen-hai-mau.jpg`,
              title: 'Bộ sưu tập Nến bơ, Nến sáp và Hoa sen trang trí Bơ Mộc Decor',
            },
          ],
        },
        {
          loc: `https://${domain}/nguyen-lieu/`,
          changefreq: 'weekly',
          priority: '0.84',
          lastmod,
          images: [
            {
              loc: `https://${domain}/sf-v7/img/hero-duc-sen.jpg`,
              title: 'Nguyên liệu & dụng cụ tự làm nến hoa sen và đúc thạch cao',
            },
          ],
        },
        {
          loc: `https://${domain}/goc-thanh-pham/`,
          changefreq: 'weekly',
          priority: '0.8',
          lastmod,
          images: [
            {
              loc: `https://${domain}/sf-v7/img/hero-doi-hu.jpg`,
              title: 'Góc thành phẩm phối quà thủ công Bơ Mộc Decor',
            },
          ],
        }
      )
    }

    const hubs = resolveSeoCategoryHubs(snapshot)
    for (const hub of hubs) {
      entries.push({
        loc: `https://${domain}/danh-muc/${encodeURIComponent(hub.slug)}/`,
        changefreq: 'daily',
        priority: '0.85',
        lastmod,
        images: hub.imageUrl ? [{ loc: hub.imageUrl, title: hub.title }] : [],
      })
    }

    if (Array.isArray(snapshot?.articles) && snapshot.articles.length > 0) {
      entries.push({
        loc: `https://${domain}/bai-viet/`,
        changefreq: 'weekly',
        priority: '0.82',
        lastmod,
        images: [],
      })
      for (const art of snapshot.articles.slice(0, 60)) {
        const aSlug = slugifyVietnameseSeo(art?.slug || art?.title || '')
        if (!aSlug) continue
        const cover = typeof art?.coverImage === 'string' && art.coverImage.startsWith('https://') ? art.coverImage : ''
        entries.push({
          loc: `https://${domain}/bai-viet/${encodeURIComponent(aSlug)}/`,
          changefreq: 'monthly',
          priority: '0.78',
          lastmod: art?.publishedAt ? String(art.publishedAt).slice(0, 10) : lastmod,
          images: cover ? [{ loc: cover, title: String(art.title || aSlug) }] : [],
        })
      }
    }

    if (Array.isArray(snapshot?.products)) {
      for (const p of snapshot.products.slice(0, 200)) {
        if (!p?.sku) continue
        const slug = buildProductSeoSlug(p)
        const pTitle = [p.cleanTitle || p.name || p.sku, p.variantLabel]
          .filter(Boolean)
          .join(' — ')
        const rawImgs =
          Array.isArray(p.images) && p.images.length > 0
            ? p.images
            : p.image
              ? [p.image]
              : []
        const validImgs = rawImgs
          .filter((u) => typeof u === 'string' && u.startsWith('https://'))
          .slice(0, 6)
          .map((u) => ({ loc: u, title: pTitle }))
        entries.push({
          loc: `https://${domain}/san-pham/${encodeURIComponent(slug)}/`,
          changefreq: 'daily',
          priority: '0.8',
          lastmod,
          images: validImgs,
        })
      }
    }
  } else {
    entries.push({
      loc: `https://${domain}/lien-he/`,
      changefreq: 'weekly',
      priority: '0.7',
      lastmod,
      images: [],
    })
  }

  const body = entries
    .map((u) => {
      const imgXml = (u.images || [])
        .map(
          (im) =>
            `\n    <image:image><image:loc>${escapeXml(im.loc)}</image:loc><image:title>${escapeXml(im.title)}</image:title></image:image>`
        )
        .join('')
      return `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${imgXml}\n  </url>`
    })
    .join('\n')

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    `${body}\n` +
    `</urlset>\n`
  )
}

export function generateLlmsTxt(snapshot, fullMode = false) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const baseUrl = `https://${domain}`
  const brand = String(snapshot?.brand?.brandName || 'Cửa hàng Chính hãng').trim()
  const workshop = String(snapshot?.brand?.workshopName || '').trim()
  const isClosed = Boolean(snapshot?.storefrontClosed || cfg.enabled === false)
  const wsAllowed = !isClosed && cfg.wholesaleEnabled !== false
  const products = !isClosed && Array.isArray(snapshot?.products) ? snapshot.products : []
  const tiers = wsAllowed && Array.isArray(cfg.wholesaleTiers) ? cfg.wholesaleTiers : []
  const freeShip = `${Math.max(0, Math.round(Number(cfg.freeShipThreshold) || 500_000)).toLocaleString('vi-VN')} VND`
  const baseShip = `${Math.max(0, Math.round(Number(cfg.baseShippingFee) || 30_000)).toLocaleString('vi-VN')} VND`
  const returnDays =
    typeof cfg.returnDays === 'number' && Number.isFinite(cfg.returnDays)
      ? Math.max(0, Math.floor(cfg.returnDays))
      : 7

  const lines = []
  lines.push(`# ${brand}`)
  lines.push('')
  lines.push(`> ${cfg.heroTitle || brand}: ${cfg.heroSubtitle || ''}`.trim())
  lines.push('')
  lines.push('## Thông tin Xác thực & Chính sách Cửa hàng (Verified Facts)')
  lines.push(`- Website chính thức: ${baseUrl}/`)
  if (workshop) lines.push(`- Xưởng chế tác / Đơn vị vận hành: ${workshop}`)
  if (cfg.contact?.address) lines.push(`- Khu vực / Địa chỉ: ${cfg.contact.address}`)
  if (cfg.contact?.workingHours) lines.push(`- Giờ làm việc: ${cfg.contact.workingHours}`)
  if (cfg.contact?.zaloUrl && /^https:\/\//i.test(String(cfg.contact.zaloUrl).trim())) {
    lines.push(`- Zalo liên hệ trực tiếp: ${String(cfg.contact.zaloUrl).trim()}`)
  }
  if (cfg.contact?.shopeeUrl) lines.push(`- Gian hàng Shopee chính hãng: ${cfg.contact.shopeeUrl}`)
  if (cfg.contact?.facebookUrl) lines.push(`- Facebook chính thức: ${cfg.contact.facebookUrl}`)
  if (cfg.contact?.tiktokUrl) lines.push(`- TikTok chính thức: ${cfg.contact.tiktokUrl}`)
  lines.push(
    `- Vận chuyển toàn quốc: Phí tiêu chuẩn ${baseShip}, miễn phí vận chuyển cho đơn lẻ từ ${freeShip}.`
  )
  if (returnDays > 0) {
    lines.push(
      `- Bảo hành & Đổi trả: Đóng gói chống sốc đa lớp, đồng kiểm khi nhận hàng, đổi mới 1 đổi 1 miễn phí trong ${returnDays} ngày nếu bể vỡ vận chuyển.`
    )
  }

  if (isClosed) {
    lines.push('')
    lines.push('## Trạng thái Danh mục')
    lines.push('- Cửa hàng hiện tạm ngưng nhận đơn trực tuyến để cập nhật danh mục sản phẩm.')
    lines.push(`- Liên hệ & Tra cứu đơn đã đặt: [Liên hệ ${brand}](${baseUrl}/lien-he/)`)
    return lines.join('\n') + '\n'
  }

  if (wsAllowed && tiers.length > 0) {
    lines.push('')
    lines.push('## Chính sách Giá Sỉ Tận Xưởng & Quà Tặng Doanh Nghiệp (B2B / OEM)')
    lines.push(`- Trang bảng giá sỉ & đăng ký đại lý: [Bảng Giá Sỉ ${brand}](${baseUrl}/bang-gia-si/)`)
    for (const t of tiers) {
      lines.push(
        `- ${t.label}: Từ ${t.minQty}+ sản phẩm (được gộp tự do nhiều mẫu/màu) — chiết khấu ${t.discountPercent}% (${t.badge}). ${t.description || ''}`.trim()
      )
    }
    if (cfg.oemCustomNote) {
      lines.push(`- Gia công OEM / Quà tặng sự kiện: ${cfg.oemCustomNote}`)
    }
  }

  const hubs = resolveSeoCategoryHubs(snapshot)
  if (hubs.length > 0) {
    lines.push('')
    lines.push('## Danh mục Chuyên đề (Category Hubs)')
    for (const h of hubs) {
      lines.push(
        `- [${h.title}](${baseUrl}/danh-muc/${h.slug}/): ${h.description}`
      )
    }
  }

  lines.push('')
  lines.push(`## Danh sách Sản phẩm Chính hãng (${products.length} SKU)`)
  for (const p of products) {
    const slug = buildProductSeoSlug(p)
    const pUrl = `${baseUrl}/san-pham/${slug}/`
    const fullTitle = p.variantLabel
      ? `${p.cleanTitle || p.name} (${p.variantLabel})`
      : p.cleanTitle || p.name
    const retailStr = `${Math.max(0, Math.round(Number(p.retailPrice) || 0)).toLocaleString('vi-VN')} VND/${p.unit || 'SP'}`
    const lowestWs =
      wsAllowed && Array.isArray(p.wholesalePrices) && p.wholesalePrices.length > 0
        ? p.wholesalePrices[p.wholesalePrices.length - 1]
        : null
    const wsShort = lowestWs
      ? ` | Giá sỉ từ ${Math.round(lowestWs.unitPrice).toLocaleString('vi-VN')} VND (${lowestWs.minQty}+ ${p.unit || 'SP'})`
      : ''

    if (!fullMode) {
      const parsed = parseStructuredProductInfoSeo(p.description, p)
      lines.push(`- [${fullTitle} — SKU ${p.sku}](${pUrl}): Giá lẻ ${retailStr}${wsShort}. ${parsed.summary}`)
    } else {
      const parsed = parseStructuredProductInfoSeo(p.description, p)
      lines.push('')
      lines.push(`### ${fullTitle} (SKU: \`${p.sku}\`)`)
      lines.push(`- URL đặt hàng trực tiếp: ${pUrl}`)
      if (p.shopeeUrl) lines.push(`- Liên kết Shopee đối chiếu: ${p.shopeeUrl}`)
      lines.push(`- Giá bán lẻ niêm yết: ${retailStr}`)
      if (wsAllowed && Array.isArray(p.wholesalePrices) && p.wholesalePrices.length > 0) {
        const wsDetail = p.wholesalePrices
          .map(
            (w) =>
              `từ ${w.minQty} ${p.unit || 'SP'}: ${Math.round(w.unitPrice).toLocaleString('vi-VN')} VND (${w.badge})`
          )
          .join('; ')
        lines.push(`- Bảng giá sỉ theo mốc gộp mẫu: ${wsDetail}`)
      }
      if (parsed.material) lines.push(`- Chất liệu: ${parsed.material}`)
      if (parsed.dimensions) lines.push(`- Kích thước: ${parsed.dimensions}`)
      if (p.weightGram > 0) lines.push(`- Khối lượng đóng gói: ~${p.weightGram}g`)
      lines.push(`- Tình trạng cung ứng: ${p.stockLabel || 'Sẵn sàng đặt hàng'}`)
      if (parsed.leads.length > 0) {
        lines.push(`- Mô tả: ${parsed.leads.join(' ')}`)
      }
      for (const sec of parsed.sections.slice(0, 3)) {
        if (sec.bullets.length > 0) {
          lines.push(`- ${sec.title}: ${sec.bullets.join('; ')}`)
        }
      }
    }
  }

  const faqs = buildStorefrontFaqEntries(snapshot)
  if (faqs.length > 0) {
    lines.push('')
    lines.push('## Câu hỏi Thường gặp (Q&A Chuẩn cho Trợ lý AI)')
    for (const f of faqs) {
      lines.push(`- **Hỏi: ${f.question}**`)
      lines.push(`  Đáp: ${f.answer}`)
    }
  }

  const isBomocDomain = domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
  if (Array.isArray(snapshot?.articles) && snapshot.articles.length > 0) {
    lines.push('')
    lines.push('## Bài viết Hướng dẫn & Kinh nghiệm từ Xưởng')
    lines.push(`- [Tổng hợp bài viết & kinh nghiệm](${baseUrl}/bai-viet/)`)
    for (const art of snapshot.articles.slice(0, fullMode ? 30 : 12)) {
      const aSlug = slugifyVietnameseSeo(art?.slug || art?.title || '')
      if (!aSlug) continue
      const aExcerpt = String(art?.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 180)
      lines.push(`- [${String(art?.title || aSlug).trim()}](${baseUrl}/bai-viet/${aSlug}/)${aExcerpt ? `: ${aExcerpt}` : ''}`)
    }
  }
  if (isBomocDomain) {
    lines.push('')
    lines.push('## Hướng dẫn Thủ công, Thư viện Ý tưởng & Nguyên liệu Tự làm')
    lines.push(`- [Hướng dẫn Tự làm Nến Hoa Sen 4 bước](${baseUrl}/huong-dan-lam-nen-sen/): Video minh họa 4 bước, danh sách 5 món nguyên liệu trọn bộ / từng món và mẹo đúc nến an toàn.`)
    lines.push(`- [Thư viện Ý tưởng & Clip phối quà](${baseUrl}/thu-vien/): Tuyển tập clip & ảnh phối bộ quà thủ công, tính chi phí 1–500 phần${wsAllowed ? ' có chiết khấu sỉ tự động' : ''}.`)
    lines.push(`- [Mẫu Hoa Sen Hai Màu (Nến bơ · Nến sáp · Trang trí)](${baseUrl}/hoa-sen/): Chọn thành phẩm vàng trắng / hồng trắng hoặc chọn 6 nhóm nguyên liệu tự làm tại nhà.`)
    lines.push(`- [Nguyên liệu & Dụng cụ Đúc Nến Thủ công](${baseUrl}/nguyen-lieu/): 7 nhóm vật liệu sáp, bấc, khuôn silicone, màu hương, chén hũ và hộp quà tặng.`)
    lines.push(`- [Góc Thành Phẩm & Phối Quà Khách Hàng](${baseUrl}/goc-thanh-pham/): Bộ sưu tập mẫu phối thực tế và công cụ thử khung trưng bày cục bộ.`)
  }

  lines.push('')
  lines.push('## Tài nguyên Dữ liệu Mở cho Công cụ Tìm kiếm & AI')
  lines.push(`- Bản tóm tắt AI: ${baseUrl}/llms.txt`)
  lines.push(`- Hồ sơ chi tiết toàn bộ sản phẩm: ${baseUrl}/llms-full.txt`)
  lines.push(`- Sơ đồ trang & hình ảnh (XML Sitemap): ${baseUrl}/sitemap.xml`)
  lines.push(`- Liên hệ & CSKH trực tuyến: ${baseUrl}/lien-he/`)

  return lines.join('\n') + '\n'
}

export function buildSharedSubpageLayoutHtml({
  brandName,
  workshopName,
  shopLogoUrl,
  domain,
  cmsInstanceId = 'default',
  pageTitle,
  metaDescription,
  canonicalUrl,
  ogType = 'website',
  ogImage = '',
  structuredDataObj,
  counterDevId = '',
  counterUtcOffset = 7,
  cmsBackendOrigin = 'https://openvn-cms-pos-backend.onrender.com',
  wsAllowed = true,
  activeNav = '',
  breadcrumbs = [],
  bodyContentHtml,
  shopeeUrl = '',
  facebookUrl = '',
  tiktokUrl = '',
  zaloUrl = '',
  extraHeadCss = '',
  extraBodyScript = '',
  wideContainer = false,
  pageId = '',
}) {
  const safeZaloUrl = /^https:\/\//i.test(String(zaloUrl || '').trim())
    ? String(zaloUrl).trim()
    : ''
  const zaloQrMatch = safeZaloUrl.match(/^https:\/\/zaloapp\.com\/qr\/([A-Za-z0-9/_-]{4,48})$/i)
  const zaloQrPath = zaloQrMatch ? zaloQrMatch[1] : ''
  const zaloAppScheme = zaloQrPath ? `zalo://qr/${zaloQrPath}` : ''
  const safeCounterId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(counterDevId || '').trim()
  )
    ? String(counterDevId).trim().toLowerCase()
    : ''
  const safeUtc = Number.isFinite(Number(counterUtcOffset))
    ? Math.max(-12, Math.min(14, Math.trunc(Number(counterUtcOffset))))
    : 7
  const ldJson = JSON.stringify(structuredDataObj).replace(/<\//g, '<\\/')
  const counterTag = safeCounterId
    ? `<script src="https://cdn.counter.dev/script.js" data-id="${safeCounterId}" data-utcoffset="${safeUtc}"></script>`
    : ''
  const cleanBackend = String(
    cmsBackendOrigin || 'https://openvn-cms-pos-backend.onrender.com'
  ).replace(/\/+$/, '')
  const safeCid =
    String(cmsInstanceId || 'default')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 64) || 'default'

  const bcHtml =
    breadcrumbs.length > 0
      ? `<nav class="bc" aria-label="Breadcrumb"><ol>${breadcrumbs
          .map((b, i) =>
            i < breadcrumbs.length - 1
              ? `<li><a href="${escapeHtmlSeo(b.href)}">${escapeHtmlSeo(b.label)}</a><span class="bc-sep" aria-hidden="true">›</span></li>`
              : `<li aria-current="page"><strong>${escapeHtmlSeo(b.label)}</strong></li>`
          )
          .join('')}</ol></nav>`
      : ''

  const isBomocV7 = domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
  const v7FontCss = isBomocV7
    ? `@font-face{font-family:"Lora";src:url("/sf-v7/fonts/Lora-VariableFont_wght.ttf") format("truetype");font-weight:400 700;font-display:swap;}
    @font-face{font-family:"Lora";src:url("/sf-v7/fonts/Lora-Italic-VariableFont_wght.ttf") format("truetype");font-weight:400 700;font-style:italic;font-display:swap;}
    @font-face{font-family:"Be Vietnam Pro";src:url("/sf-v7/fonts/BeVietnamPro-Regular.ttf") format("truetype");font-weight:400;font-display:swap;}
    @font-face{font-family:"Be Vietnam Pro";src:url("/sf-v7/fonts/BeVietnamPro-Medium.ttf") format("truetype");font-weight:500;font-display:swap;}
    @font-face{font-family:"Be Vietnam Pro";src:url("/sf-v7/fonts/BeVietnamPro-SemiBold.ttf") format("truetype");font-weight:600;font-display:swap;}
    @font-face{font-family:"Be Vietnam Pro";src:url("/sf-v7/fonts/BeVietnamPro-Bold.ttf") format("truetype");font-weight:700;font-display:swap;}`
    : ''
  const v7BrandMarkSvg = isBomocV7
    ? `<svg class="v7-mark" xmlns="http://www.w3.org/2000/svg" viewBox="10 15 333 321" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M176.67 36.65 C174.94 47.78 183.59 68.01 195.56 81.02 C205.07 91.19 211.17 104.52 211.17 119.54 C211.17 142.16 198.37 158.40 176.56 170.04 C153.44 160.50 138.35 143.94 138.35 118.76 C138.35 87.21 162.33 48.28 176.67 36.65Z M176.5 75.7 C163.9 89.3 154.2 108.9 154.2 125.2 C154.2 140.5 162.5 151.5 176 157 C189.1 150 197.3 139.1 197.3 124.5 C197.3 106.4 186.8 88.5 176.5 75.7Z M28.03 207.74 C29.96 200.63 47.54 195.54 74.46 195.54 C108.47 195.54 152.22 201.81 188.79 207.9 C239.42 216.23 295.09 215.78 325.08 195.57 C310.89 265.89 255.01 314.03 181.21 314.03 C117.72 314.03 52.30 278.47 28.03 207.74Z M41.54 211.95 C48.64 207.39 60.37 206.02 75.35 206.02 C104.77 206.02 156.06 213.31 187.48 219.21 C225.05 225.67 282.46 226.45 305.67 215.72 C291.68 270.09 239.76 302.62 178.66 302.62 C155.29 302.62 116.76 292.08 92.17 275.34 C69.31 259.37 55.60 240.96 41.54 211.95Z"/></svg>`
    : ''
  const v7SprigSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 20Q6 14 15 9M6 16C3 7 14 6 21 3c-1 11-6 18-15 13ZM7 14l.4-4M10 12l5 .5"/></svg>`
  const v7ArrSvg = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 12h18M14 5l7 7-7 7"/></svg>`

  const navHtml = isBomocV7
    ? `<nav class="nav" id="subNav" aria-label="Điều hướng chính">
        <a href="/" class="${activeNav === 'HOME' || activeNav === 'CATEGORY' || activeNav === 'PRODUCT' || activeNav === 'LOTUS' ? 'active' : ''}">Sản phẩm</a>
        <a href="/nguyen-lieu/" class="${activeNav === 'MATERIALS' ? 'active' : ''}">Nguyên liệu</a>
        <a href="/huong-dan-lam-nen-sen/" class="${activeNav === 'GUIDE' ? 'active' : ''}">Hướng dẫn</a>
        <a href="/thu-vien/" class="${activeNav === 'LIBRARY' || activeNav === 'SHOWCASE' ? 'active' : ''}">Thư viện</a>
        <a href="/?tab=GIFT_STUDIO&amp;gs=PAIR" class="${activeNav === 'GIFT' ? 'active' : ''}">Góc phối quà</a>
        ${wsAllowed ? `<a href="/bang-gia-si/" class="${activeNav === 'WHOLESALE' ? 'active' : ''}">Giá sỉ</a>` : ''}
        <a href="/lien-he/" class="${activeNav === 'CONTACT' ? 'active' : ''}">Liên hệ</a>
        <a href="/?tab=TRACKING" class="nav-mob-only">Tra cứu đơn hàng</a>
        <a href="/thu-vien/#da-luu" class="nav-mob-only">Ý tưởng đã lưu</a>
      </nav>
      <div class="sub-tools">
        <a class="sub-icon sub-find" href="/?openSearch=1" aria-label="Tìm kiếm" title="Tìm kiếm">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16.5 16.5 5 5"/></svg>
        </a>
        <a class="sub-icon sub-likes" id="subLikesLink" href="/thu-vien/#da-luu" aria-label="Ý tưởng đã lưu" title="Ý tưởng đã lưu">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21C10 19 2 14 2 8.8A5.5 5.5 0 0 1 12 5.6a5.5 5.5 0 0 1 10 3.2C22 14 14 19 12 21Z"/></svg>
        </a>
        <a class="sub-icon sub-bag" href="/?openCart=1" aria-label="Mở sổ dự tính / giỏ hàng" title="Giỏ hàng &amp; Sổ dự tính">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14a1 1 0 0 1 1 1v17H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M4 19a2 2 0 0 1 2-2h14M9 3v9l2.5-2 2.5 2V3"/></svg>
          <b class="sub-badge" id="subCartCount">0</b>
        </a>
      </div>`
    : `<nav class="nav" id="subNav" aria-label="Điều hướng chính">
        <a href="/" class="${activeNav === 'HOME' || activeNav === 'CATEGORY' || activeNav === 'PRODUCT' ? 'active' : ''}">Sản phẩm</a>
        <a href="/?tab=GIFT_STUDIO&amp;gs=PAIR">Góc phối quà</a>
        ${wsAllowed ? `<a href="/bang-gia-si/" class="${activeNav === 'WHOLESALE' ? 'active' : ''}">Giá sỉ</a>` : ''}
        <a href="/lien-he/" class="${activeNav === 'CONTACT' ? 'active' : ''}">Liên hệ</a>
        <a class="cta" href="/?tab=TRACKING">Tra cứu đơn</a>
      </nav>`

  const footerColsHtml = isBomocV7
    ? `<div class="ft-col">
        <div class="ft-brand-row">${v7BrandMarkSvg}<span class="v7-brand-txt" style="color:#fff9eb;"><span>${escapeHtmlSeo(brandName.replace(/\s*decor\s*$/i, '').trim() || 'Bơ Mộc')}</span><small style="color:#d6dfcf;">DECOR</small></span></div>
        <p>${escapeHtmlSeo(workshopName || 'Xưởng thủ công Bơ Mộc')}</p>
        <p>Hũ, khay và nến thủ công từ xưởng tại TP. Hồ Chí Minh.</p>
      </div>
      <div class="ft-col">
        <h3>Chọn quà</h3>
        <p><a href="/">Tất cả sản phẩm</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=PAIR">Thử phối màu</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=BUDGET">Quà theo ngân sách</a></p>
        ${wsAllowed ? `<p><a href="/bang-gia-si/">Bảng giá sỉ</a></p>` : ''}
      </div>
      <div class="ft-col">
        <h3>Cùng làm tại nhà</h3>
        <p><a href="/huong-dan-lam-nen-sen/">Làm nến hoa sen</a></p>
        <p><a href="/nguyen-lieu/">Nguyên liệu &amp; dụng cụ</a></p>
        <p><a href="/thu-vien/">Thư viện ý tưởng</a></p>
        <p><a href="/goc-thanh-pham/">Góc thành phẩm</a></p>
        <p><a href="/hoa-sen/">Mẫu hoa sen</a></p>
      </div>
      <div class="ft-col">
        <h3>Liên hệ xưởng</h3>
        ${safeZaloUrl ? `<p><a href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo trực tiếp ↗</a></p>` : ''}
        <p><a href="/lien-he/">Câu chuyện &amp; Liên hệ xưởng</a></p>
        <p><a href="/?tab=CONTACT">Hỏi xưởng &amp; Gia công OEM</a></p>
        <p><a href="/?tab=TRACKING">Tra cứu đơn hàng</a></p>
      </div>`
    : `<div class="ft-col">
        <div class="ft-brand-row"><h3 style="margin:0;">${escapeHtmlSeo(brandName)}</h3></div>
        <p>${escapeHtmlSeo(workshopName || 'Chính hãng')}</p>
      </div>
      <div class="ft-col">
        <h3>Chọn quà</h3>
        <p><a href="/">Tất cả sản phẩm</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=PAIR">Thử phối màu</a></p>
        <p><a href="/?tab=GIFT_STUDIO&amp;gs=BUDGET">Quà theo ngân sách</a></p>
        ${wsAllowed ? `<p><a href="/bang-gia-si/">Bảng giá sỉ</a></p>` : ''}
      </div>
      <div class="ft-col">
        <h3>Liên hệ xưởng</h3>
        ${safeZaloUrl ? `<p><a href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo trực tiếp ↗</a></p>` : ''}
        <p><a href="/lien-he/">Liên hệ xưởng &amp; CSKH</a></p>
        <p><a href="/?tab=TRACKING">Tra cứu trạng thái đơn hàng</a></p>
      </div>`

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#fdfbf6" />
  <title>${escapeHtmlSeo(pageTitle)}</title>
  <meta name="description" content="${escapeHtmlSeo(metaDescription)}" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <link rel="canonical" href="${escapeHtmlSeo(canonicalUrl)}" />
  <link rel="alternate" type="text/plain" href="https://${escapeHtmlSeo(domain)}/llms.txt" title="${escapeHtmlSeo(brandName)} — AI &amp; LLM Catalog" />
  <link rel="preconnect" href="https://down-vn.img.susercontent.com" crossorigin />
  <link rel="dns-prefetch" href="${escapeHtmlSeo(cleanBackend)}" />
  ${shopLogoUrl ? `<link rel="icon" href="${escapeHtmlSeo(shopLogoUrl)}" />` : ''}
  <meta property="og:type" content="${escapeHtmlSeo(ogType)}" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:site_name" content="${escapeHtmlSeo(brandName)}" />
  <meta property="og:title" content="${escapeHtmlSeo(pageTitle)}" />
  <meta property="og:description" content="${escapeHtmlSeo(metaDescription)}" />
  <meta property="og:url" content="${escapeHtmlSeo(canonicalUrl)}" />
  ${ogImage ? `<meta property="og:image" content="${escapeHtmlSeo(ogImage)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtmlSeo(pageTitle)}" />
  <meta name="twitter:description" content="${escapeHtmlSeo(metaDescription)}" />
  ${ogImage ? `<meta name="twitter:image" content="${escapeHtmlSeo(ogImage)}" />` : ''}
  <script type="application/ld+json">${ldJson}</script>
  ${counterTag}
  <style>${v7FontCss}
    :root { --bg:#fdfbf6; --mist:#f4f2e9; --card:#ffffff; --text:#24372d; --muted:#556157; --line:#e1dfd2; --brand:#233f32; --brand-dark:#192e24; --brand-soft:#eef2ec; --accent:#8c4f1e; --brown:#8a4a2f; --ok:#233f32; --ok-soft:#eef2ec; --lora:"Lora",Georgia,serif; --radius:16px; }
    * { box-sizing:border-box; margin:0; padding:0; }
    [hidden] { display:none !important; }
    body { font-family:"Be Vietnam Pro",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif; background:var(--bg); color:var(--text); line-height:1.6; -webkit-font-smoothing:antialiased; min-height:100vh; display:flex; flex-direction:column; }
    main { flex:1; width:100%; max-width:100%; min-width:0; }
    a { color:inherit; text-decoration:none; }
    button, input, select, textarea { font:inherit; color:inherit; }
    button:focus-visible, a:focus-visible, summary:focus-visible { outline:2.5px solid #ad7447; outline-offset:2px; }
    .container { width:100%; max-width:${wideContainer ? '1380px' : '1160px'}; min-width:0; margin:0 auto; padding:0 clamp(14px,3.6vw,28px); }
    .hdr-wrap { width:100%; max-width:1420px; min-width:0; margin:0 auto; padding:0 clamp(14px,4vw,48px); }
    .v7-skip { position:fixed; top:-80px; left:12px; z-index:99; background:var(--brand); color:#fff; padding:9px 15px; border-radius:999px; font-size:13px; font-weight:600; transition:top .15s; }
    .v7-skip:focus { top:12px; }
    .v7-top { background:var(--brand); color:#fff8e6; text-align:center; font-size:12.5px; font-weight:400; padding:7px 12px; letter-spacing:.015em; }
    .v7-top a { display:inline-flex; align-items:center; justify-content:center; gap:9px; color:#fff8e6; }
    .v7-top svg { color:#ead8b4; flex-shrink:0; }
    .hdr { position:sticky; top:0; z-index:30; background:rgba(253,251,246,0.97); backdrop-filter:blur(10px); border-bottom:1px solid rgba(35,63,50,0.1); }
    .hdr-in { display:flex; align-items:center; justify-content:space-between; gap:14px; min-height:clamp(66px,5.4vw,82px); position:relative; }
    .sub-menu-btn { display:none; width:38px; height:42px; border:none; background:transparent; color:var(--brand); cursor:pointer; align-items:center; justify-content:flex-start; padding:0; }
    .brand { display:flex; align-items:center; gap:9px; font-family:var(--lora); font-weight:500; font-size:22px; color:var(--brand); flex:none; }
    .v7-mark { width:clamp(36px,2.8vw,44px); height:auto; color:var(--brand); flex-shrink:0; }
    .v7-brand-txt { display:flex; flex-direction:column; align-items:center; line-height:1; font-family:var(--lora); font-weight:500; font-size:clamp(21px,1.75vw,27px); letter-spacing:-.03em; color:var(--brand); }
    .v7-brand-txt small { font-family:"Be Vietnam Pro",sans-serif; font-size:8.5px; font-weight:500; letter-spacing:.42em; padding-left:.42em; margin-top:4px; }
    .brand img { width:38px; height:38px; border-radius:50%; object-fit:cover; border:1px solid var(--line); }
    .brand-sub { display:block; font-family:"Be Vietnam Pro",sans-serif; font-size:11px; font-weight:500; color:var(--muted); letter-spacing:.02em; }
    .nav { display:flex; align-items:center; justify-content:center; gap:clamp(14px,1.8vw,28px); font-size:clamp(13px,0.94vw,15.5px); font-weight:500; flex:1; }
    .nav a { padding:10px 0; color:#273930; position:relative; white-space:nowrap; transition:color .15s; }
    .nav a::after { content:""; position:absolute; left:0; right:0; bottom:3px; height:1.5px; background:var(--brand); transform:scaleX(0); transition:transform .2s; }
    .nav a:hover { color:var(--accent); }
    .nav a.active { color:var(--brand); font-weight:600; }
    .nav a.active::after, .nav a:hover::after { transform:scaleX(1); }
    .nav a.cta { background:var(--brand); color:#fff; padding:8px 16px; border-radius:999px; font-size:13.5px; font-weight:600; }
    .nav a.cta::after { display:none; }
    .nav a.cta:hover { background:var(--brand-dark); color:#fff; }
    .nav-mob-only { display:none; }
    .sub-tools { display:flex; align-items:center; gap:clamp(6px,0.9vw,14px); flex:none; }
    .sub-icon { position:relative; width:36px; height:40px; display:inline-flex; align-items:center; justify-content:center; color:var(--brand); transition:color .15s; }
    .sub-icon:hover { color:var(--accent); }
    .sub-likes.has-pins svg { fill:#993f2c; stroke:#993f2c; }
    .sub-badge { position:absolute; top:2px; right:-2px; min-width:17px; height:17px; padding:0 4px; border-radius:999px; background:var(--brand); color:#fffefa; font-size:10px; font-weight:600; display:grid; place-items:center; font-variant-numeric:tabular-nums; }
    @media (max-width:960px) {
      .sub-menu-btn { display:inline-flex; order:0; }
      .brand { position:absolute; left:50%; transform:translateX(-50%); }
      .nav { display:none; position:absolute; left:0; right:0; top:100%; background:var(--bg); flex-direction:column; align-items:stretch; gap:0; padding:10px 20px 18px; border-bottom:1px solid var(--line); box-shadow:0 14px 28px rgba(30,36,20,0.12); z-index:40; }
      .nav.open { display:flex; }
      .nav a { padding:12px 0; border-bottom:1px solid #ece9dd; font-size:15px; }
      .nav a::after { display:none; }
      .nav a.active { color:var(--accent); }
      .nav-mob-only { display:block; }
      .sub-likes { display:none; }
      .sub-find { position:absolute; left:46px; top:50%; transform:translateY(-50%); }
      .sub-tools { margin-left:auto; }
    }
    .bc { padding:14px 0 8px; font-size:12.5px; color:var(--muted); }
    .bc ol { list-style:none; display:flex; flex-wrap:wrap; gap:4px; align-items:center; }
    .bc li { display:inline-flex; align-items:center; gap:6px; }
    .bc-sep { color:#8f9688; user-select:none; }
    .bc a:hover { color:var(--brand); text-decoration:underline; }
    .info-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:12px; margin:16px 0 18px; }
    .info-card { background:var(--bg); border:1px solid var(--line); border-radius:13px; padding:13px 15px; }
    .info-card.accent { background:var(--brand-soft); border-color:#c6d3c4; }
    .info-card small { display:block; font-size:11.5px; color:var(--muted); font-weight:600; margin-bottom:3px; }
    .info-card strong, .info-card a { font-size:14px; font-weight:700; color:var(--text); word-break:break-word; }
    .info-card a { color:var(--brand); text-decoration:underline; text-underline-offset:2px; }
    .ft-grid { display:grid; grid-template-columns:${isBomocV7 ? '1.45fr 1fr 1fr 1fr' : '1.45fr 1fr 1fr'}; gap:26px 3vw; }
    @media (max-width:860px) { .ft-grid { grid-template-columns:1fr 1fr; } .ft-grid > .ft-col:first-child { grid-column:1/-1; } }
    .ft-col h3 { font-family:var(--lora); font-size:15px; font-weight:600; color:#fffaf1; margin-bottom:9px; }
    .ft-col p { margin-bottom:6px; }
    .ft-col a { color:#d6dfcf; }
    .ft-col a:hover { color:#fff9eb; text-decoration:underline; text-underline-offset:3px; }
    .ft-brand-row { display:flex; align-items:center; gap:8px; color:#fff9eb; margin-bottom:8px; }
    .ft-brand-row .v7-mark { color:#fff9eb; width:34px; height:34px; }
    .ft-end { grid-column:1/-1; border-top:1px solid rgba(255,255,255,0.16); padding-top:18px; margin-top:8px; display:flex; flex-wrap:wrap; align-items:center; gap:12px 24px; font-size:13px; color:#d6dfcf; }
    .ft-end a { white-space:nowrap; }
    .ft-end .ft-end-brand { margin-right:auto; color:#fff9eb; font-weight:500; }
    .card { background:var(--card); border:1px solid var(--line); border-radius:var(--radius); padding:22px; box-shadow:0 8px 24px rgba(35,63,50,0.05); width:100%; max-width:100%; min-width:0; }
    @media (max-width:640px) { .card { padding:16px; } }
    .pd-grid { display:grid; grid-template-columns:minmax(0,1fr); gap:24px; margin:10px 0 28px; }
    @media (min-width:820px) { .pd-grid { grid-template-columns:minmax(0,1.02fr) minmax(0,1fr); } }
    .main-img { width:100%; aspect-ratio:1/1; object-fit:cover; border-radius:14px; border:1px solid var(--line); background:var(--mist); display:block; }
    .main-img.is-raw { object-fit:contain; background:#f8f5ef; padding:8px; }
    .pd-lead { color:var(--muted); font-size:14.5px; }
    @media (max-width:720px) {
      .card { padding:13px; }
      .pd-grid { gap:12px; margin:2px 0 18px; }
      .main-img { max-height:31vh; width:100%; aspect-ratio:auto; object-fit:contain; background:#f8f5ef; }
      .thumbs { grid-template-columns:repeat(auto-fill,minmax(50px,1fr)); gap:6px; margin-top:7px; }
      .badge-row { margin-bottom:5px; gap:4px 10px; font-size:11.5px; }
      .pill { padding:0; }
      .pd-grid h1 { font-size:clamp(18.5px,5vw,23px); line-height:1.24; margin-bottom:5px; }
      .pd-lead { display:-webkit-box; -webkit-line-clamp:1; -webkit-box-orient:vertical; overflow:hidden; font-size:12.5px; margin-bottom:4px; }
      .price-box { padding:10px 12px; margin:8px 0; border-radius:12px; }
      .price-now { font-size:21px; }
      .btn-row { margin:8px 0; gap:7px; }
      .btn-row .btn { min-height:40px; font-size:13.5px; padding:0 14px; }
      .btn-row .btn-pri { min-width:170px; }
      .var-links { gap:6px; margin:6px 0 8px; }
      .var-link { padding:4px 10px; font-size:12px; }
    }
    .thumbs { display:grid; grid-template-columns:repeat(auto-fill,minmax(64px,1fr)); gap:8px; margin-top:10px; }
    .thumb-btn { padding:0; border:2px solid var(--line); border-radius:10px; overflow:hidden; background:#f8f5ef; cursor:pointer; display:block; aspect-ratio:1/1; }
    .thumb-btn.active, .thumb-btn:focus-visible { border-color:var(--brand); outline:none; }
    .thumb-btn img { width:100%; height:100%; object-fit:cover; display:block; }
    .badge-row { display:flex; flex-wrap:wrap; align-items:center; gap:4px 10px; margin-bottom:8px; font-size:12px; line-height:1.4; color:#5e665c; }
    .meta-sku { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:11.5px; font-weight:600; letter-spacing:.02em; color:#5c635a; background:transparent; border:none; padding:0; }
    .meta-sep { color:#c9c1b2; user-select:none; }
    .meta-status { display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:600; color:#7c4a1d; background:transparent; border:none; padding:0; }
    .meta-status::before { content:""; width:6px; height:6px; border-radius:50%; background:#b86b28; flex-shrink:0; }
    .meta-status.ready { color:#235742; }
    .meta-status.ready::before { background:#2e7d5b; }
    .pill { display:inline-flex; align-items:center; gap:9px; padding:0; border:none; border-radius:0; background:transparent; color:var(--brown); font-size:11.5px; font-weight:600; letter-spacing:.12em; text-transform:uppercase; }
    .pill::before { content:""; width:22px; height:1px; background:currentColor; flex-shrink:0; }
    .pill.ok { color:var(--brand); background:transparent; border:none; }
    h1 { font-family:var(--lora); font-size:clamp(24px,3.1vw,34px); line-height:1.22; margin-bottom:10px; color:var(--brand); font-weight:500; letter-spacing:-0.025em; }
    h2 { font-family:var(--lora); font-size:clamp(19px,2vw,26px); margin:22px 0 10px; color:var(--brand); font-weight:500; letter-spacing:-0.02em; }
    .over-eyebrow { display:inline-flex; align-items:center; gap:10px; font-size:11.5px; font-weight:500; letter-spacing:.16em; text-transform:uppercase; color:var(--brown); margin-bottom:8px; }
    .over-eyebrow::before { content:""; width:28px; height:1px; background:currentColor; }
    .price-box { background:var(--mist); border:1px solid var(--line); border-radius:14px; padding:16px; margin:14px 0; }
    .price-now { font-size:26px; font-weight:800; color:var(--accent); font-variant-numeric:tabular-nums; }
    .ws-table-wrap { width:100%; max-width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; margin-top:16px; border-radius:10px; }
    .ws-table { width:100%; border-collapse:collapse; margin-top:10px; font-size:13px; background:#fff; border-radius:10px; overflow:hidden; }
    .ws-table-wrap .ws-table { margin-top:0; min-width:520px; }
    .ws-table th, .ws-table td { padding:9px 11px; border-bottom:1px solid var(--line); text-align:left; }
    .ws-table td strong { white-space:nowrap; }
    .ws-table th { background:var(--brand-soft); font-weight:700; color:var(--brand); }
    .btn-row { display:flex; flex-wrap:wrap; gap:10px; margin:16px 0; }
    .btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; padding:0 18px; border-radius:999px; font-weight:600; font-size:14px; border:1px solid transparent; cursor:pointer; transition:background .18s, color .18s, border-color .18s; }
    .btn-pri { background:var(--brand); color:#fff; flex:0 0 auto; }
    .btn-row .btn-pri { flex:1; min-width:190px; }
    .btn-pri:hover { background:var(--brand-dark); }
    .btn-out { background:#fff; color:var(--brand); border-color:#c6d3c4; }
    .btn-out:hover { background:var(--brand-soft); }
    .var-links { display:flex; flex-wrap:wrap; gap:8px; margin:10px 0 14px; }
    .var-link { padding:6px 12px; border-radius:999px; border:1px solid var(--line); font-size:12.5px; font-weight:600; background:#fff; }
    .var-link.active { background:var(--brand); color:#fff; border-color:var(--brand); }
    .spec-list { padding-left:18px; color:var(--muted); font-size:14px; }
    .spec-list li { margin-bottom:6px; }
    .grid-cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:14px; margin:14px 0 28px; }
    .p-card { background:#fff; border:1px solid var(--line); border-radius:14px; overflow:hidden; display:flex; flex-direction:column; transition:transform .15s,box-shadow .15s; }
    .p-card:hover { transform:translateY(-2px); box-shadow:0 10px 24px rgba(35,63,50,0.08); }
    .p-card img { width:100%; aspect-ratio:1/1; object-fit:cover; background:var(--mist); }
    .p-card img.is-raw { object-fit:contain; background:#f8f5ef; padding:6px; }
    .p-card-b { padding:12px; display:flex; flex-direction:column; gap:6px; flex:1; }
    .p-card-t { font-size:14px; font-weight:700; color:var(--text); line-height:1.38; }
    .p-card-p { font-size:15px; font-weight:800; color:var(--accent); margin-top:auto; font-variant-numeric:tabular-nums; }
    details.faq { background:#fff; border:1px solid var(--line); border-radius:12px; padding:12px 16px; margin-bottom:10px; }
    details.faq summary { font-weight:700; cursor:pointer; color:var(--text); font-size:14.5px; }
    details.faq p { margin-top:8px; color:var(--muted); font-size:13.8px; }
    footer { border-top:none; padding:38px 0 92px; margin-top:44px; color:#d6dfcf; font-size:13.5px; background:#1e382d; }
    .btn-zalo { background:#0068ff; color:#fff; border-color:#0068ff; }
    .btn-zalo:hover { background:#0052cc; border-color:#0052cc; color:#fff; }
    .zalo-qr-panel { display:flex; flex-wrap:wrap; align-items:center; gap:20px; margin-top:16px; padding:18px; border-radius:16px; background:#f2f7ff; border:1px solid #c9ddff; }
    .zalo-qr-img { width:204px; max-width:100%; height:auto; border-radius:14px; border:1px solid #d7e5ff; background:#fff; box-shadow:0 8px 22px rgba(0,104,255,0.12); display:block; flex-shrink:0; }
    .zalo-qr-meta { flex:1; min-width:220px; display:grid; gap:8px; }
    .zalo-qr-meta h2 { margin:0; font-size:clamp(18px,2vw,22px); color:#0b3b8c; }
    .zalo-qr-meta p { margin:0; font-size:13.5px; color:#2b4368; }
    @media (max-width:600px) { .zalo-qr-panel { justify-content:center; text-align:center; padding:16px; } .zalo-qr-meta { justify-items:center; } }
    .v7-zalo-fab { position:fixed; right:14px; bottom:16px; z-index:48; width:44px; height:44px; border-radius:50%; background:#0068ff; color:#fff; display:inline-flex; align-items:center; justify-content:center; box-shadow:0 6px 18px rgba(0,104,255,0.28); border:2px solid #fff; transition:transform .16s ease, background .16s ease; }
    .v7-zalo-fab:hover { background:#0052cc; transform:translateY(-2px); color:#fff; }
    @media (max-width:640px) { .v7-zalo-fab { width:42px; height:42px; right:12px; bottom:14px; } }
    dialog.zalo-qr-dlg { border:none; border-radius:20px; padding:22px; width:min(94vw,430px); max-height:92dvh; overflow:auto; margin:auto; background:#fff; color:var(--text); box-shadow:0 24px 60px rgba(15,23,42,0.32); }
    dialog.zalo-qr-dlg::backdrop { background:rgba(15,23,42,0.62); backdrop-filter:blur(3px); }
    .zalo-dlg-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; }
    .zalo-dlg-head h2 { margin:0; font-size:20px; color:#0b3b8c; font-family:var(--lora); }
    .zalo-dlg-close { width:36px; height:36px; border-radius:50%; border:1px solid var(--line); background:#f8fafc; color:var(--text); cursor:pointer; font-size:16px; font-weight:700; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; }
    .zalo-dlg-close:hover { background:#e2e8f0; }
    .zalo-dlg-qr-wrap { text-align:center; padding:12px; border-radius:14px; background:#f2f7ff; border:1px solid #c9ddff; margin-bottom:12px; }
    .zalo-dlg-qr-wrap img { width:min(240px,100%); height:auto; border-radius:12px; border:1px solid #d7e5ff; background:#fff; margin:0 auto; display:block; }
    .zalo-dlg-actions { display:grid; gap:8px; margin-top:10px; }
    .zalo-dlg-actions .btn { width:100%; }
    .zalo-dlg-note { font-size:12.5px; color:var(--muted); text-align:center; margin-top:10px; line-height:1.5; }
    .zalo-dlg-status { font-size:12.5px; color:var(--brand); font-weight:600; text-align:center; min-height:18px; margin-top:6px; }
    @media (prefers-reduced-motion:reduce) { .v7-zalo-fab { transition:none; } .v7-zalo-fab:hover { transform:none; } }
    ${extraHeadCss}
  </style>
</head>
<body id="top"${pageId ? ` data-page="${escapeHtmlSeo(pageId)}"` : ''}>
  <a href="#mainBody" class="v7-skip">Đến nội dung chính</a>
  ${
    wsAllowed
      ? `<div class="v7-top"><a href="/bang-gia-si/">${isBomocV7 ? v7SprigSvg : ''}<span>Giá sỉ từ 10 sản phẩm · Gộp nhiều mẫu và màu</span>${isBomocV7 ? v7ArrSvg : ''}</a></div>`
      : safeZaloUrl
        ? `<div class="v7-top"><a href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">${isBomocV7 ? v7SprigSvg : ''}<span>Mua sỉ vui lòng liên hệ trực tiếp qua Zalo</span>${isBomocV7 ? v7ArrSvg : ''}</a></div>`
        : ''
  }
  <header class="hdr">
    <div class="hdr-wrap hdr-in">
      <button type="button" class="sub-menu-btn" id="subMenuBtn" aria-label="Mở menu" aria-controls="subNav" aria-expanded="false">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
      <a class="brand" href="/">
        ${
          isBomocV7
            ? `${v7BrandMarkSvg}<span class="v7-brand-txt"><span>${escapeHtmlSeo(brandName.replace(/\s*decor\s*$/i, '').trim() || 'Bơ Mộc')}</span><small>DECOR</small></span>`
            : `${shopLogoUrl ? `<img src="${escapeHtmlSeo(shopLogoUrl)}" alt="${escapeHtmlSeo(brandName)}" width="38" height="38" referrerpolicy="no-referrer" />` : ''}<span>${escapeHtmlSeo(brandName)}<span class="brand-sub">${escapeHtmlSeo(workshopName || 'Cửa hàng trực tuyến chính thức')}</span></span>`
        }
      </a>
      ${navHtml}
    </div>
  </header>
  <main class="container" id="mainBody">
    ${bcHtml}
    ${bodyContentHtml}
  </main>
  <footer>
    <div class="hdr-wrap ft-grid">
      ${footerColsHtml}
      <div class="ft-end">
        <a class="ft-end-brand" href="https://${escapeHtmlSeo(domain)}/">${escapeHtmlSeo(brandName)}</a>
        ${safeZaloUrl ? `<a href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Zalo&nbsp;↗</a>` : ''}
        ${shopeeUrl ? `<a href="${escapeHtmlSeo(shopeeUrl)}" target="_blank" rel="noopener">Shopee&nbsp;↗</a>` : ''}
        ${facebookUrl ? `<a href="${escapeHtmlSeo(facebookUrl)}" target="_blank" rel="noopener">Facebook&nbsp;↗</a>` : ''}
        ${tiktokUrl ? `<a href="${escapeHtmlSeo(tiktokUrl)}" target="_blank" rel="noopener">TikTok&nbsp;↗</a>` : ''}
        <a href="#top">Về đầu trang&nbsp;↑</a>
      </div>
    </div>
  </footer>
  ${safeZaloUrl ? `<a class="v7-zalo-fab" href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Liên hệ Zalo trực tiếp" title="Nhắn Zalo trực tiếp"><svg width="34" height="18" viewBox="0 0 38 18" aria-hidden="true"><text x="19" y="13.5" text-anchor="middle" fill="#fff" font-family="Be Vietnam Pro,Arial,sans-serif" font-size="13.5" font-weight="800" letter-spacing="-0.02em">Zalo</text></svg></a>` : ''}
  ${
    zaloQrPath
      ? `<dialog id="zaloQrModal" class="zalo-qr-dlg" aria-labelledby="zaloQrModalTitle">
    <div class="zalo-dlg-head">
      <h2 id="zaloQrModalTitle">Liên hệ Zalo${isBomocV7 ? ' · Thái Mỹ' : ''}</h2>
      <button type="button" class="zalo-dlg-close" id="closeZaloQrModal" aria-label="Đóng hộp thoại Zalo">✕</button>
    </div>
    ${
      isBomocV7
        ? `<div class="zalo-dlg-qr-wrap">
      <img src="/sf-v7/img/zalo-qr.jpg" alt="Mã QR danh thiếp Zalo Thái Mỹ — Bơ Mộc Decor" width="240" height="303" />
    </div>`
        : ''
    }
    <p style="font-size:13px;color:var(--muted);text-align:center;margin:0;">${isBomocV7 ? 'Mở Zalo quét mã trên điện thoại, tải ảnh QR để quét trong Zalo PC, hoặc nhấn nút dưới để mở ứng dụng.' : 'Nhấn nút dưới để mở ứng dụng Zalo hoặc sao chép liên kết Zalo QR.'}</p>
    <div class="zalo-dlg-actions">
      <a class="btn btn-zalo" id="zaloOpenAppBtn" href="${escapeHtmlSeo(zaloAppScheme)}">Mở ứng dụng Zalo ↗</a>
      ${isBomocV7 ? `<a class="btn btn-out" href="/sf-v7/img/zalo-qr.jpg" download="zalo-thai-my-bomoc-decor.jpg">Tải ảnh mã QR</a>` : ''}
      <button type="button" class="btn btn-out" id="copyZaloQrBtn">Sao chép link Zalo QR</button>
    </div>
    <div class="zalo-dlg-status" id="zaloQrStatus" role="status" aria-live="polite"></div>
    <p class="zalo-dlg-note"><a href="/?tab=CONTACT" style="color:var(--brown);font-weight:600;text-decoration:underline;">Hoặc gửi tin nhắn trực tiếp trên web →</a></p>
  </dialog>`
      : ''
  }
  <script>
    (function(){
      var btn = document.getElementById('subMenuBtn');
      var nav = document.getElementById('subNav');
      if (btn && nav) {
        btn.addEventListener('click', function() {
          var open = nav.classList.toggle('open');
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        document.addEventListener('keydown', function(e) {
          if (e.key === 'Escape' && nav.classList.contains('open')) {
            nav.classList.remove('open');
            btn.setAttribute('aria-expanded', 'false');
          }
        });
        document.addEventListener('click', function(e) {
          if (nav.classList.contains('open') && !nav.contains(e.target) && !btn.contains(e.target)) {
            nav.classList.remove('open');
            btn.setAttribute('aria-expanded', 'false');
          }
        });
      }
      function syncSubBadges() {
        try {
          var bag = document.getElementById('subCartCount');
          if (bag) {
            var raw = localStorage.getItem('openvn_sf_cart_v1_${safeCid}');
            var arr = raw ? JSON.parse(raw) : [];
            var tot = Array.isArray(arr) ? arr.reduce(function(s, x) { return s + (Number(x && x.quantity) || 0); }, 0) : 0;
            bag.textContent = String(tot);
          }
          var likes = document.getElementById('subLikesLink');
          if (likes) {
            var rawPins = localStorage.getItem('bo-moc-ideas-v1');
            var pins = rawPins ? JSON.parse(rawPins) : [];
            likes.classList.toggle('has-pins', Array.isArray(pins) && pins.length > 0);
          }
        } catch (e) {}
      }
      window.__syncSubBadges = syncSubBadges;
      syncSubBadges();
      window.addEventListener('storage', syncSubBadges);
      window.addEventListener('pageshow', syncSubBadges);
      var zDlg = document.getElementById('zaloQrModal');
      if (zDlg) {
        var zOpenBtn = document.getElementById('zaloOpenAppBtn');
        var zCloseBtn = document.getElementById('closeZaloQrModal');
        var zCopyBtn = document.getElementById('copyZaloQrBtn');
        var zStatus = document.getElementById('zaloQrStatus');
        var zCurUrl = ${JSON.stringify(safeZaloUrl)};
        function openZaloDlg(rawUrl) {
          var m = String(rawUrl || '').match(/^https:\\/\\/zaloapp\\.com\\/qr\\/([A-Za-z0-9\\/_-]{4,48})$/i);
          if (!m) return false;
          zCurUrl = String(rawUrl).trim();
          var qrPath = m[1];
          var ua = String((navigator && navigator.userAgent) || '').toLowerCase();
          if (zOpenBtn) {
            if (ua.indexOf('android') !== -1) {
              zOpenBtn.href = 'intent://zaloapp.com/qr/' + qrPath + '#Intent;scheme=zalo;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.zing.zalo;end';
            } else {
              zOpenBtn.href = 'zalo://qr/' + qrPath;
            }
          }
          if (zStatus) zStatus.textContent = '';
          if (typeof zDlg.showModal === 'function') {
            if (!zDlg.open) zDlg.showModal();
          } else {
            zDlg.setAttribute('open', 'open');
          }
          return true;
        }
        function closeZaloDlg() {
          if (typeof zDlg.close === 'function' && zDlg.open) zDlg.close();
          else zDlg.removeAttribute('open');
        }
        if (zCloseBtn) zCloseBtn.addEventListener('click', closeZaloDlg);
        zDlg.addEventListener('click', function(ev) {
          if (ev.target === zDlg) closeZaloDlg();
        });
        if (zCopyBtn) {
          zCopyBtn.addEventListener('click', function() {
            if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(zCurUrl).then(function() {
                if (zStatus) zStatus.textContent = 'Đã sao chép link Zalo QR!';
              }).catch(function() {
                if (zStatus) zStatus.textContent = zCurUrl;
              });
            } else if (zStatus) {
              zStatus.textContent = zCurUrl;
            }
          });
        }
        document.addEventListener('click', function(ev) {
          if (ev.defaultPrevented || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
          var el = ev.target;
          while (el && el.tagName !== 'A') el = el.parentElement;
          if (!el || zDlg.contains(el)) return;
          var href = el.getAttribute('href') || '';
          if (/^https:\\/\\/zaloapp\\.com\\/qr\\/[A-Za-z0-9\\/_-]{4,48}$/i.test(href.trim())) {
            ev.preventDefault();
            openZaloDlg(href.trim());
          }
        });
      }
    })();
  </script>
  ${extraBodyScript}
  ${
    safeCounterId
      ? `<script>
    (function(){
      try {
        var cid = '${safeCounterId}', utc = ${safeUtc}, ep = '${escapeHtmlSeo(cleanBackend)}/api/public/analytics';
        if (!navigator || navigator.webdriver || /headlesschrome|phantomjs|playwright|puppeteer|selenium/i.test(navigator.userAgent || '')) return;
        var host = (location && location.hostname || '').toLowerCase();
        if (!host || host === 'localhost' || host === '127.0.0.1') return;
        setTimeout(function(){
          try {
            if (sessionStorage && !sessionStorage.getItem('_swa')) {
              sessionStorage.setItem('_swa', '1');
              fetch(ep, { method:'POST', body:JSON.stringify({ type:'visit', alsoPageview:true, id:cid, utcoffset:utc, page:location.pathname || '/', referrer:document.referrer || '', screen:(screen&&screen.width)?(screen.width+'x'+screen.height):'' }), keepalive:true, cache:'no-store' }).catch(function(){});
            }
          } catch(e){}
        }, 5200);
      } catch(e){}
    })();
  </script>`
      : ''
  }
</body>
</html>
`
}

export function generateProductSeoPageHtml(snapshot, product, allHubs) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Cửa hàng').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const wsAllowed = cfg.wholesaleEnabled !== false
  const slug = buildProductSeoSlug(product)
  const canonicalUrl = `https://${domain}/san-pham/${slug}/`
  const fullName = product.variantLabel
    ? `${product.cleanTitle || product.name} — Phân loại ${product.variantLabel}`
    : product.cleanTitle || product.name
  const parsed = parseStructuredProductInfoSeo(product.description, product)
  const retailFormatted = `${Math.max(0, Math.round(Number(product.retailPrice) || 0)).toLocaleString('vi-VN')} ₫`
  const metaDesc = `${fullName} (SKU: ${product.sku}) giá niêm yết ${retailFormatted}/${product.unit || 'SP'}${wsAllowed && product.wholesalePrices?.length ? `, chiết khấu sỉ từ ${product.wholesalePrices[0].minQty} SP` : ''}. ${parsed.summary}`.slice(
    0,
    165
  )
  const imgs =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : product.image
        ? [product.image]
        : []
  const primaryImg = imgs[0] || cfg.banners?.coverBannerUrl || ''
  const matchedHub = (allHubs || []).find((h) => h.products.some((x) => x.id === product.id))

  const allProds = Array.isArray(snapshot?.products) ? snapshot.products : []
  const isProdRaw =
    /^bm-nl-/i.test(String(product.sku || '')) ||
    /bột thạch cao|xi măng trắng|phụ gia|vinnapas|metakaolin|calcium stearate|khuôn/i.test(
      String(product.cleanTitle || product.name || '')
    )
  const isItemRaw = (x) =>
    /^bm-nl-/i.test(String(x?.sku || '')) ||
    /bột thạch cao|xi măng trắng|phụ gia|vinnapas|metakaolin|calcium stearate|khuôn/i.test(
      String(x?.cleanTitle || x?.name || '')
    )
  const siblings = product.parentSku
    ? allProds.filter((x) => x.parentSku && x.parentSku === product.parentSku)
    : []
  const relatedPool = allProds.filter(
    (x) =>
      x.id !== product.id &&
      (!product.parentSku || x.parentSku !== product.parentSku) &&
      isItemRaw(x) === isProdRaw
  )
  const related = (relatedPool.length > 0 ? relatedPool : allProds.filter((x) => x.id !== product.id && (!product.parentSku || x.parentSku !== product.parentSku))).slice(0, 4)

  const availUrl =
    product.availableToOrder !== false
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock'

  const breadcrumbItems = [
    { label: 'Trang chủ', href: '/' },
    ...(matchedHub ? [{ label: matchedHub.title, href: `/danh-muc/${matchedHub.slug}/` }] : []),
    { label: fullName, href: `/san-pham/${slug}/` },
  ]

  const sameAs = [
    cfg.contact?.zaloUrl,
    cfg.contact?.shopeeUrl,
    cfg.contact?.facebookUrl,
    cfg.contact?.tiktokUrl,
  ].filter((u) => typeof u === 'string' && /^https:\/\//i.test(u.trim()))

  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Store',
        '@id': `https://${domain}/#store`,
        name: brandName,
        url: `https://${domain}/`,
        ...(cfg.banners?.shopLogoUrl ? { logo: cfg.banners.shopLogoUrl } : {}),
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: b.label,
          item: `https://${domain}${b.href}`,
        })),
      },
      {
        '@type': 'Product',
        '@id': `${canonicalUrl}#product`,
        name: fullName,
        sku: product.sku,
        mpn: product.sku,
        description: [parsed.leads.join(' '), ...parsed.sections.flatMap((s) => s.bullets)]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 900),
        ...(imgs.length > 0 ? { image: imgs } : {}),
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
        ...(matchedHub ? { category: matchedHub.title } : {}),
        ...(parsed.material ? { material: parsed.material } : {}),
        ...(product.weightGram > 0
          ? {
              weight: {
                '@type': 'QuantitativeValue',
                value: product.weightGram,
                unitCode: 'GRM',
              },
            }
          : {}),
        offers: buildMerchantOfferSubgraph(
          cfg,
          domain,
          product.retailPrice,
          availUrl,
          canonicalUrl
        ),
      },
    ],
  }

  const wsRowsHtml =
    wsAllowed && Array.isArray(product.wholesalePrices) && product.wholesalePrices.length > 0
      ? `<table class="ws-table" aria-label="Bảng giá sỉ theo số lượng">
          <thead><tr><th>Mốc số lượng (gộp mẫu tự do)</th><th>Chiết khấu</th><th>Đơn giá / ${escapeHtmlSeo(product.unit || 'SP')}</th></tr></thead>
          <tbody>
            <tr><td>Mua lẻ (1+ ${escapeHtmlSeo(product.unit || 'SP')})</td><td>Niêm yết</td><td><strong>${retailFormatted}</strong></td></tr>
            ${product.wholesalePrices
              .map(
                (w) =>
                  `<tr><td>${escapeHtmlSeo(w.label || `Từ ${w.minQty} SP`)}</td><td><span class="pill ok">${escapeHtmlSeo(w.badge)}</span></td><td><strong>${Math.round(w.unitPrice).toLocaleString('vi-VN')} ₫</strong></td></tr>`
              )
              .join('')}
          </tbody>
        </table>`
      : ''

  const siblingsHtml =
    siblings.length > 1
      ? `<div style="margin:12px 0;">
          <div style="font-size:13px;font-weight:750;margin-bottom:6px;">Phân loại cùng mẫu (${siblings.length}):</div>
          <div class="var-links">
            ${siblings
              .map((s) => {
                const sSlug = buildProductSeoSlug(s)
                const active = s.id === product.id ? ' active' : ''
                return `<a class="var-link${active}" href="/san-pham/${escapeHtmlSeo(sSlug)}/">${escapeHtmlSeo(s.variantLabel || s.sku)} · ${Math.round(s.retailPrice).toLocaleString('vi-VN')} ₫</a>`
              })
              .join('')}
          </div>
        </div>`
      : ''

  const sectionsHtml = parsed.sections
    .map(
      (sec) => `
      <section>
        <h2>${escapeHtmlSeo(sec.title)}</h2>
        ${
          sec.bullets.length > 0
            ? `<ul class="spec-list">${sec.bullets.map((b) => `<li>${escapeHtmlSeo(b)}</li>`).join('')}</ul>`
            : ''
        }
        ${sec.paragraphs.map((pr) => `<p style="color:var(--muted);font-size:14px;margin-top:6px;">${escapeHtmlSeo(pr)}</p>`).join('')}
      </section>`
    )
    .join('')

  const relatedHtml =
    related.length > 0
      ? `<section style="margin-top:32px;">
          <h2>Sản phẩm Thủ công Cùng Bộ Sưu Tập</h2>
          <div class="grid-cards">
            ${related
              .map((r) => {
                const rSlug = buildProductSeoSlug(r)
                const rName = r.variantLabel
                  ? `${r.cleanTitle || r.name} (${r.variantLabel})`
                  : r.cleanTitle || r.name
                return `<a class="p-card" href="/san-pham/${escapeHtmlSeo(rSlug)}/">
                  ${r.image ? `<img class="${/^bm-nl-/i.test(String(r.sku || '')) ? 'is-raw' : ''}" src="${escapeHtmlSeo(r.image)}" alt="${escapeHtmlSeo(rName)}" width="320" height="320" loading="lazy" referrerpolicy="no-referrer" />` : ''}
                  <div class="p-card-b">
                    <div class="p-card-t">${escapeHtmlSeo(rName)}</div>
                    <div class="p-card-p">${Math.round(r.retailPrice).toLocaleString('vi-VN')} ₫</div>
                  </div>
                </a>`
              })
              .join('')}
          </div>
        </section>`
      : ''

  const pdStockLabel = isProdRaw
    ? 'Sẵn nguyên liệu xưởng'
    : product.stockLabel || 'Sẵn sàng đặt hàng'
  const bodyContentHtml = `
    <article class="card">
      <div class="pd-grid">
        <div>
          ${
            primaryImg
              ? `<img id="pdMainHeroImg" class="main-img${isProdRaw ? ' is-raw' : ''}" src="${escapeHtmlSeo(primaryImg)}" alt="${escapeHtmlSeo(fullName)}" width="640" height="640" fetchpriority="high" referrerpolicy="no-referrer" />`
              : ''
          }
          ${
            imgs.length > 1
              ? `<div class="thumbs" role="group" aria-label="Ảnh sản phẩm">${imgs
                  .map(
                    (u, idx) =>
                      `<button type="button" class="thumb-btn${idx === 0 ? ' active' : ''}" aria-label="Xem ảnh ${idx + 1}" aria-pressed="${idx === 0 ? 'true' : 'false'}" onclick="var m=document.getElementById('pdMainHeroImg');if(m)m.src=this.dataset.src;this.parentElement.querySelectorAll('.thumb-btn').forEach(function(b){b.classList.remove('active');b.setAttribute('aria-pressed','false');});this.classList.add('active');this.setAttribute('aria-pressed','true');" data-src="${escapeHtmlSeo(u)}"><img src="${escapeHtmlSeo(u)}" alt="${escapeHtmlSeo(fullName)} — Ảnh ${idx + 1}" width="96" height="96" loading="lazy" referrerpolicy="no-referrer" /></button>`
                  )
                  .join('')}</div>`
              : ''
          }
        </div>
        <div>
          <div class="badge-row" aria-label="Thông tin mã và tình trạng sản phẩm">
            <span class="meta-sku">Mã SKU: ${escapeHtmlSeo(product.sku)}</span>
            <span class="meta-sep" aria-hidden="true">|</span>
            <span class="meta-status${isProdRaw ? ' ready' : ''}">${escapeHtmlSeo(pdStockLabel)}</span>
          </div>
          <h1>${escapeHtmlSeo(fullName)}</h1>
          ${(() => {
            const firstLead = String(parsed.leads[0] || '').trim()
            const isCapsRepeat =
              firstLead &&
              firstLead === firstLead.toUpperCase() &&
              /[A-ZÀ-Ỹ]/.test(firstLead) &&
              firstLead.length <= 140
            const displayLead = isCapsRepeat ? String(parsed.leads[1] || '').trim() : firstLead
            return displayLead
              ? `<p class="pd-lead">${escapeHtmlSeo(displayLead)}</p>`
              : ''
          })()}
          ${siblingsHtml}
          <div class="price-box">
            <div style="font-size:12.5px;color:var(--muted);font-weight:650;">Giá bán lẻ chính thức tại xưởng:</div>
            <div><span class="price-now">${retailFormatted}</span> <span style="color:var(--muted);font-size:13px;">/ ${escapeHtmlSeo(product.unit || 'sản phẩm')}</span></div>
            ${wsRowsHtml}
          </div>
          <div class="btn-row">
            <a class="btn btn-pri" href="/?sku=${encodeURIComponent(product.sku)}">Đặt mua trực tuyến ngay →</a>
            ${
              wsAllowed
                ? `<a class="btn btn-out" href="/bang-gia-si/">Nhận báo giá sỉ / OEM</a>`
                : /^https:\/\//i.test(String(cfg.contact?.zaloUrl || '').trim())
                  ? `<a class="btn btn-zalo" href="${escapeHtmlSeo(String(cfg.contact.zaloUrl).trim())}" target="_blank" rel="noopener noreferrer">Mua sỉ qua Zalo ↗</a>`
                  : ''
            }
            ${product.shopeeUrl ? `<a class="btn btn-out" href="${escapeHtmlSeo(product.shopeeUrl)}" target="_blank" rel="noopener">Xem trên Shopee ↗</a>` : ''}
          </div>
          <div style="font-size:12.5px;color:var(--muted);">
            ✓ Đóng gói xốp chống sốc chuyên dụng · ✓ Đồng kiểm khi nhận · ${cfg.returnDays > 0 ? `✓ Bảo hành bể vỡ 1 đổi 1 trong ${cfg.returnDays} ngày` : ''}
          </div>
        </div>
      </div>
      ${sectionsHtml}
    </article>
    ${relatedHtml}
  `

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle: `${fullName} | ${brandName}`,
    metaDescription: metaDesc,
    canonicalUrl,
    ogType: 'product',
    ogImage: primaryImg,
    structuredDataObj,
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed,
    activeNav: 'PRODUCT',
    breadcrumbs: breadcrumbItems,
    bodyContentHtml,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: cfg.contact?.zaloUrl || '',
  })
}

export function generateCollectionSeoPageHtml(snapshot, hub) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Cửa hàng').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const wsAllowed = cfg.wholesaleEnabled !== false
  const canonicalUrl = `https://${domain}/danh-muc/${hub.slug}/`

  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${domain}/` },
          { '@type': 'ListItem', position: 2, name: hub.title, item: canonicalUrl },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `${hub.title} — ${brandName}`,
        description: hub.description,
        url: canonicalUrl,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: hub.products.length,
          itemListElement: hub.products.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `https://${domain}/san-pham/${buildProductSeoSlug(p)}/`,
            name: p.variantLabel ? `${p.cleanTitle || p.name} (${p.variantLabel})` : p.cleanTitle || p.name,
          })),
        },
      },
    ],
  }

  const cardsHtml = hub.products
    .map((p) => {
      const pSlug = buildProductSeoSlug(p)
      const pTitle = p.variantLabel
        ? `${p.cleanTitle || p.name} (${p.variantLabel})`
        : p.cleanTitle || p.name
      const wsMin =
        wsAllowed && Array.isArray(p.wholesalePrices) && p.wholesalePrices.length > 0
          ? p.wholesalePrices[0]
          : null
      return `<article class="p-card">
        <a href="/san-pham/${escapeHtmlSeo(pSlug)}/">
          ${p.image ? `<img class="${/^bm-nl-/i.test(String(p.sku || '')) ? 'is-raw' : ''}" src="${escapeHtmlSeo(p.image)}" alt="${escapeHtmlSeo(pTitle)}" width="360" height="360" loading="lazy" referrerpolicy="no-referrer" />` : ''}
        </a>
        <div class="p-card-b">
          <div style="font-size:11px;color:var(--muted);font-weight:650;">SKU: ${escapeHtmlSeo(p.sku)}</div>
          <h2 style="font-size:14.5px;margin:0;"><a class="p-card-t" href="/san-pham/${escapeHtmlSeo(pSlug)}/">${escapeHtmlSeo(pTitle)}</a></h2>
          <div class="p-card-p">${Math.round(p.retailPrice).toLocaleString('vi-VN')} ₫ <span style="font-size:11.5px;font-weight:500;color:var(--muted);">/ ${escapeHtmlSeo(p.unit || 'SP')}</span></div>
          ${wsMin ? `<div style="font-size:11.5px;color:var(--ok);font-weight:700;">Giá sỉ từ ${wsMin.minQty} SP: ${Math.round(wsMin.unitPrice).toLocaleString('vi-VN')} ₫ (${escapeHtmlSeo(wsMin.badge)})</div>` : ''}
          <a class="btn btn-out" style="min-height:36px;font-size:12.5px;margin-top:6px;" href="/?sku=${encodeURIComponent(p.sku)}">Chọn mua nhanh →</a>
        </div>
      </article>`
    })
    .join('')

  const bodyContentHtml = `
    <section class="card" style="margin-bottom:20px;">
      <span class="pill" style="margin-bottom:2px;">Danh mục chính hãng · ${hub.products.length} sản phẩm</span>
      <h1 style="margin-top:6px;">${escapeHtmlSeo(hub.title)}</h1>
      <p style="color:var(--muted);max-width:780px;">${escapeHtmlSeo(hub.description)}</p>
    </section>
    <div class="grid-cards">${cardsHtml}</div>
  `

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle: `${hub.title} | ${brandName}`,
    metaDescription: hub.description.slice(0, 165),
    canonicalUrl,
    ogImage: hub.imageUrl || cfg.banners?.coverBannerUrl || '',
    structuredDataObj,
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed,
    activeNav: 'CATEGORY',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: hub.title, href: `/danh-muc/${hub.slug}/` },
    ],
    bodyContentHtml,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: cfg.contact?.zaloUrl || '',
  })
}

export function generateWholesaleSeoPageHtml(snapshot) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Cửa hàng').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const canonicalUrl = `https://${domain}/bang-gia-si/`
  const tiers = Array.isArray(cfg.wholesaleTiers) ? cfg.wholesaleTiers : []
  const products = Array.isArray(snapshot?.products) ? snapshot.products : []
  const faqs = buildStorefrontFaqEntries(snapshot)

  const pageTitle = `Bảng Giá Sỉ Tận Xưởng & Gia Công Quà Tặng Doanh Nghiệp (OEM) | ${brandName}`
  const metaDesc = `Chính sách chiết khấu giá sỉ trực tiếp tại xưởng ${brandName}: gộp mẫu tự do ${tiers.map((t) => `từ ${t.minQty} SP (${t.badge})`).join(', ')}. Nhận gia công hộp quà tặng doanh nghiệp, spa, phòng trà.`

  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Bảng giá sỉ & Gia công OEM', item: canonicalUrl },
        ],
      },
      ...(faqs.length > 0
        ? [
            {
              '@type': 'FAQPage',
              mainEntity: faqs.map((f) => ({
                '@type': 'Question',
                name: f.question,
                acceptedAnswer: { '@type': 'Answer', text: f.answer },
              })),
            },
          ]
        : []),
    ],
  }

  const rowsHtml = products
    .map((p) => {
      const slug = buildProductSeoSlug(p)
      const pName = p.variantLabel
        ? `${p.cleanTitle || p.name} (${p.variantLabel})`
        : p.cleanTitle || p.name
      const tierCells = tiers
        .map((t) => {
          const hit = (p.wholesalePrices || []).find((w) => w.minQty === t.minQty)
          return `<td><strong>${Math.round(hit ? hit.unitPrice : p.retailPrice).toLocaleString('vi-VN')} ₫</strong></td>`
        })
        .join('')
      return `<tr>
        <td><a href="/san-pham/${escapeHtmlSeo(slug)}/" style="font-weight:700;color:var(--brand-dark);">${escapeHtmlSeo(pName)}</a><div style="font-size:11.5px;color:var(--muted);">SKU: ${escapeHtmlSeo(p.sku)}</div></td>
        <td>${Math.round(p.retailPrice).toLocaleString('vi-VN')} ₫</td>
        ${tierCells}
      </tr>`
    })
    .join('')

  const bodyContentHtml = `
    <section class="card" style="margin-bottom:22px;">
      <span class="pill ok">Giá xuất xưởng trực tiếp · Gộp mẫu tự do</span>
      <h1 style="margin-top:10px;">Bảng Giá Sỉ Tận Xưởng &amp; Đặt Gia Công Quà Tặng (OEM) — ${escapeHtmlSeo(brandName)}</h1>
      <p style="color:var(--muted);margin-bottom:14px;">${escapeHtmlSeo(cfg.wholesalePolicyNote || '')}</p>
      ${cfg.oemCustomNote ? `<p style="color:var(--muted);margin-bottom:16px;"><strong>Dịch vụ OEM / Quà tặng doanh nghiệp:</strong> ${escapeHtmlSeo(cfg.oemCustomNote)}</p>` : ''}
      <div class="btn-row">
        <a class="btn btn-pri" href="/?tab=WHOLESALE">Mở biểu mẫu đăng ký báo giá sỉ &amp; tính chiết khấu tự động →</a>
        <a class="btn btn-out" href="/?mode=WHOLESALE">Chọn gộp sản phẩm theo giá sỉ</a>
      </div>
      <div class="ws-table-wrap">
        <table class="ws-table">
          <thead>
            <tr>
              <th>Sản phẩm / Mã SKU</th>
              <th>Giá lẻ</th>
              ${tiers.map((t) => `<th>Từ ${t.minQty}+ SP (${escapeHtmlSeo(t.badge)})</th>`).join('')}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>
    ${
      faqs.length > 0
        ? `<section style="margin-bottom:24px;">
            <h2>Câu Hỏi Thường Gặp Về Lấy Sỉ &amp; Vận Chuyển</h2>
            ${faqs
              .map(
                (f, idx) =>
                  `<details class="faq"${idx === 0 ? ' open' : ''}><summary>${escapeHtmlSeo(f.question)}</summary><p>${escapeHtmlSeo(f.answer)}</p></details>`
              )
              .join('')}
          </section>`
        : ''
    }
  `

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle,
    metaDescription: metaDesc.slice(0, 165),
    canonicalUrl,
    ogImage: cfg.banners?.coverBannerUrl || '',
    structuredDataObj,
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed: true,
    activeNav: 'WHOLESALE',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Bảng giá sỉ & OEM', href: '/bang-gia-si/' },
    ],
    bodyContentHtml,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: cfg.contact?.zaloUrl || '',
  })
}

export function generateContactSeoPageHtml(snapshot) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Cửa hàng').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const wsAllowed = !snapshot?.storefrontClosed && cfg.wholesaleEnabled !== false
  const canonicalUrl = `https://${domain}/lien-he/`
  const faqs = buildStorefrontFaqEntries(snapshot)
  const freeShipFmt = `${Math.max(0, Math.round(Number(cfg.freeShipThreshold) || 500_000)).toLocaleString('vi-VN')} ₫`
  const returnDays =
    typeof cfg.returnDays === 'number' && Number.isFinite(cfg.returnDays)
      ? Math.max(0, Math.floor(cfg.returnDays))
      : 7

  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Liên hệ & Xưởng sản xuất', item: canonicalUrl },
        ],
      },
      {
        '@type': 'ContactPage',
        name: `Liên hệ ${brandName}`,
        url: canonicalUrl,
      },
    ],
  }

  const isBomocV7 = domain === 'bomocdecor.vn' || domain.endsWith('.bomocdecor.vn')
  const safeZaloUrl = /^https:\/\//i.test(String(cfg.contact?.zaloUrl || '').trim())
    ? String(cfg.contact.zaloUrl).trim()
    : ''

  const infoCards = [
    safeZaloUrl
      ? `<div class="info-card accent"><small>Đại diện xưởng (Zalo)${isBomocV7 ? ' · Thái Mỹ — Bơ Mộc Decor' : ''}</small><a href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo ngay ↗</a></div>`
      : '',
    workshopName
      ? `<div class="info-card"><small>Đơn vị chế tác &amp; vận hành</small><strong>${escapeHtmlSeo(workshopName)}</strong></div>`
      : '',
    cfg.contact?.address
      ? `<div class="info-card"><small>Khu vực xưởng / showroom</small><strong>${escapeHtmlSeo(cfg.contact.address)}</strong></div>`
      : '',
    cfg.contact?.workingHours
      ? `<div class="info-card"><small>Giờ mở cửa &amp; hỗ trợ CSKH</small><strong>${escapeHtmlSeo(cfg.contact.workingHours)}</strong></div>`
      : '',
    cfg.contact?.hotline
      ? `<div class="info-card accent"><small>Hotline / Zalo Tư vấn nhanh</small><a href="tel:${escapeHtmlSeo(cfg.contact.hotline.replace(/\s+/g, ''))}">${escapeHtmlSeo(cfg.contact.hotline)}</a></div>`
      : '',
    cfg.contact?.email
      ? `<div class="info-card"><small>Email hợp tác &amp; báo giá DN</small><a href="mailto:${escapeHtmlSeo(cfg.contact.email)}">${escapeHtmlSeo(cfg.contact.email)}</a></div>`
      : '',
    cfg.contact?.shopeeUrl
      ? `<div class="info-card accent"><small>Gian hàng Shopee Chính hãng</small><a href="${escapeHtmlSeo(cfg.contact.shopeeUrl)}" target="_blank" rel="noopener">${escapeHtmlSeo(cfg.contact.shopeeUrl.replace(/^https?:\/\//i, ''))} ↗</a></div>`
      : '',
    cfg.contact?.facebookUrl
      ? `<div class="info-card"><small>Fanpage Facebook Chính thức</small><a href="${escapeHtmlSeo(cfg.contact.facebookUrl)}" target="_blank" rel="noopener">${escapeHtmlSeo(cfg.contact.facebookUrl.replace(/^https?:\/\//i, ''))} ↗</a></div>`
      : '',
    cfg.contact?.tiktokUrl
      ? `<div class="info-card"><small>Kênh TikTok Chính thức</small><a href="${escapeHtmlSeo(cfg.contact.tiktokUrl)}" target="_blank" rel="noopener">${escapeHtmlSeo(cfg.contact.tiktokUrl.replace(/^https?:\/\//i, ''))} ↗</a></div>`
      : '',
    `<div class="info-card"><small>Vận chuyển &amp; bảo hành bể vỡ</small><strong>Freeship đơn từ ${freeShipFmt}${returnDays > 0 ? ` · Đổi mới 1 đổi 1 trong ${returnDays} ngày` : ''}</strong></div>`,
  ]
    .filter(Boolean)
    .join('')

  const bodyContentHtml = `
    <section class="card" style="margin-bottom:22px;">
      <span class="pill" style="margin-bottom:2px;">Hỗ trợ trực tuyến · ${escapeHtmlSeo(cfg.contact?.workingHours || '08:30 – 21:00')}</span>
      <h1 style="margin-top:6px;">Thông Tin Liên Hệ &amp; Xưởng Chế Tác — ${escapeHtmlSeo(brandName)}</h1>
      <p style="color:var(--muted);font-size:14px;">${wsAllowed ? 'Hỗ trợ tư vấn chọn mẫu bán lẻ, báo giá sỉ đại lý / spa và thiết kế gia công hộp quà tặng doanh nghiệp (OEM) trên toàn quốc.' : 'Hỗ trợ tư vấn chọn mẫu, đặt hàng số lượng lớn và gia công quà tặng theo yêu cầu trên toàn quốc.'}</p>
      <div class="info-grid">${infoCards}</div>
      <div class="btn-row">
        ${safeZaloUrl ? `<a class="btn btn-zalo" href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo trực tiếp ↗</a>` : ''}
        <a class="btn btn-pri" href="/?tab=CONTACT">Gửi tin nhắn tư vấn trực tuyến →</a>
        ${
          wsAllowed
            ? `<a class="btn btn-out" href="/bang-gia-si/">Xem bảng giá sỉ &amp; OEM</a>`
            : ''
        }
        <a class="btn btn-out" href="/?tab=TRACKING">Tra cứu mã đơn hàng</a>
      </div>
      ${
        isBomocV7 && safeZaloUrl
          ? `<div class="zalo-qr-panel">
              <img class="zalo-qr-img" src="/sf-v7/img/zalo-qr.jpg" alt="Mã QR danh thiếp Zalo Thái Mỹ — Bơ Mộc Decor" width="204" height="257" loading="lazy" />
              <div class="zalo-qr-meta">
                <h2>Quét mã Zalo trên điện thoại</h2>
                <p>Mở ứng dụng Zalo, quét mã bên cạnh hoặc nhấn nút dưới để nhắn trực tiếp cho <strong>Thái Mỹ — Bơ Mộc Decor</strong> về đơn lẻ, chọn màu và ${wsAllowed ? 'báo giá sỉ OEM' : 'báo giá số lượng lớn'}.</p>
                <div><a class="btn btn-zalo" href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Mở Zalo trực tiếp ↗</a></div>
              </div>
            </div>`
          : ''
      }
    </section>
    ${
      faqs.length > 0
        ? `<section>
            <h2>Thông Tin Chính Thức &amp; Giải Đáp Nhanh</h2>
            ${faqs
              .map(
                (f, idx) =>
                  `<details class="faq"${idx === 0 ? ' open' : ''}><summary>${escapeHtmlSeo(f.question)}</summary><p>${escapeHtmlSeo(f.answer)}</p></details>`
              )
              .join('')}
          </section>`
        : ''
    }
  `

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle: `Liên hệ & Xưởng Chế Tác Chính Hãng | ${brandName}`,
    metaDescription: `Kết nối trực tiếp với ${brandName}${cfg.contact?.address ? ` (${cfg.contact.address})` : ''}: tư vấn sản phẩm, đặt số lượng lớn và tra cứu đơn hàng 24/7.`.slice(
      0,
      165
    ),
    canonicalUrl,
    ogImage: cfg.banners?.coverBannerUrl || '',
    structuredDataObj,
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed,
    activeNav: 'CONTACT',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Liên hệ', href: '/lien-he/' },
    ],
    bodyContentHtml,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: safeZaloUrl,
  })
}

export function generateArticlesIndexPageHtml(snapshot) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Bơ Mộc Decor').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const wsAllowed = cfg.wholesaleEnabled !== false
  const articles = Array.isArray(snapshot?.articles) ? snapshot.articles : []
  const canonicalUrl = `https://${domain}/bai-viet/`
  const safeZaloUrl = /^https:\/\//i.test(String(cfg.contact?.zaloUrl || '').trim())
    ? String(cfg.contact.zaloUrl).trim()
    : ''

  const cardsHtml = articles
    .map((art) => {
      const aSlug = slugifyVietnameseSeo(art?.slug || art?.title || '')
      if (!aSlug) return ''
      const dateStr = art?.publishedAt ? new Date(art.publishedAt).toLocaleDateString('vi-VN') : ''
      const cover = typeof art?.coverImage === 'string' && art.coverImage.startsWith('https://') ? art.coverImage : ''
      return `<a class="p-card" href="/bai-viet/${escapeHtmlSeo(aSlug)}/">
        ${cover ? `<img src="${escapeHtmlSeo(cover)}" alt="${escapeHtmlSeo(art.title || aSlug)}" width="400" height="260" loading="lazy" referrerpolicy="no-referrer" />` : ''}
        <div class="p-card-b">
          ${dateStr ? `<small style="color:var(--muted);font-size:11.5px;">${escapeHtmlSeo(dateStr)}</small>` : ''}
          <div class="p-card-t">${escapeHtmlSeo(art.title || aSlug)}</div>
          ${art.excerpt ? `<p style="color:var(--muted);font-size:13px;line-height:1.5;margin:0;">${escapeHtmlSeo(String(art.excerpt).slice(0, 140))}</p>` : ''}
        </div>
      </a>`
    })
    .filter(Boolean)
    .join('')

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle: `Hướng dẫn & Kinh nghiệm | ${brandName}`,
    metaDescription: `Bài viết hướng dẫn, kinh nghiệm phối decor, làm nến thủ công và chăm sóc sản phẩm chính thức từ ${brandName}.`.slice(0, 165),
    canonicalUrl,
    ogImage: cfg.banners?.coverBannerUrl || '',
    structuredDataObj: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: `Hướng dẫn & Kinh nghiệm — ${brandName}`,
      url: canonicalUrl,
    },
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed,
    activeNav: 'LIBRARY',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Hướng dẫn & Kinh nghiệm', href: '/bai-viet/' },
    ],
    bodyContentHtml: `<section class="card"><h1>Hướng dẫn &amp; Kinh nghiệm từ ${escapeHtmlSeo(brandName)}</h1><p style="color:var(--muted);font-size:14px;">Chia sẻ kinh nghiệm làm nến, bảo quản đồ thạch cao và phối quà tặng từ xưởng.</p><div class="grid-cards">${cardsHtml || '<p style="color:var(--muted);">Chưa có bài viết nào được xuất bản.</p>'}</div></section>`,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: safeZaloUrl,
  })
}

export function generateArticleSeoPageHtml(snapshot, article) {
  const cfg = snapshot?.config || {}
  const domain = String(cfg.customDomain || 'bomocdecor.vn').trim()
  const brandName = String(snapshot?.brand?.brandName || 'Bơ Mộc Decor').trim()
  const workshopName = String(snapshot?.brand?.workshopName || '').trim()
  const wsAllowed = cfg.wholesaleEnabled !== false
  const aSlug = slugifyVietnameseSeo(article?.slug || article?.title || '')
  const canonicalUrl = `https://${domain}/bai-viet/${aSlug}/`
  const title = String(article?.title || aSlug).trim()
  const rawBody = String(article?.content || '').trim()
  const excerpt = String(article?.excerpt || rawBody.replace(/\s+/g, ' ').slice(0, 160)).trim()
  const cover = typeof article?.coverImage === 'string' && article.coverImage.startsWith('https://') ? article.coverImage : ''
  const dateStr = article?.publishedAt ? new Date(article.publishedAt).toLocaleDateString('vi-VN') : ''
  const safeZaloUrl = /^https:\/\//i.test(String(cfg.contact?.zaloUrl || '').trim())
    ? String(cfg.contact.zaloUrl).trim()
    : ''

  const renderedBlocks = rawBody
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((blk) => blk.trim())
    .filter(Boolean)
    .map((blk) => {
      if (blk.startsWith('### ')) return `<h3>${escapeHtmlSeo(blk.slice(4).trim())}</h3>`
      if (blk.startsWith('## ')) return `<h2>${escapeHtmlSeo(blk.slice(3).trim())}</h2>`
      if (blk.startsWith('# ')) return `<h2>${escapeHtmlSeo(blk.slice(2).trim())}</h2>`
      const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean)
      if (lines.every((l) => /^[-*•]\s+/.test(l))) {
        return `<ul class="spec-list">${lines.map((l) => `<li>${escapeHtmlSeo(l.replace(/^[-*•]\s+/, ''))}</li>`).join('')}</ul>`
      }
      return `<p style="font-size:15px;line-height:1.72;color:var(--text);margin-bottom:12px;">${escapeHtmlSeo(lines.join(' '))}</p>`
    })
    .join('\n')

  return buildSharedSubpageLayoutHtml({
    brandName,
    workshopName,
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain,
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    pageTitle: `${title} | ${brandName}`,
    metaDescription: excerpt.slice(0, 165),
    canonicalUrl,
    ogType: 'article',
    ogImage: cover || cfg.banners?.coverBannerUrl || '',
    structuredDataObj: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${domain}/` },
            { '@type': 'ListItem', position: 2, name: 'Bài viết', item: `https://${domain}/bai-viet/` },
            { '@type': 'ListItem', position: 3, name: title, item: canonicalUrl },
          ],
        },
        {
          '@type': 'Article',
          headline: title,
          description: excerpt,
          image: cover || undefined,
          datePublished: article?.publishedAt || undefined,
          author: { '@type': 'Organization', name: brandName },
          publisher: { '@type': 'Organization', name: brandName },
          mainEntityOfPage: canonicalUrl,
        },
      ],
    },
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin,
    wsAllowed,
    activeNav: 'LIBRARY',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Bài viết', href: '/bai-viet/' },
      { label: title, href: `/bai-viet/${aSlug}/` },
    ],
    bodyContentHtml: `<article class="card">
      ${dateStr ? `<div class="badge-row"><span class="pill">Cập nhật ${escapeHtmlSeo(dateStr)}</span></div>` : ''}
      <h1>${escapeHtmlSeo(title)}</h1>
      ${cover ? `<img src="${escapeHtmlSeo(cover)}" alt="${escapeHtmlSeo(title)}" style="width:100%;max-height:420px;object-fit:cover;border-radius:14px;margin:12px 0 18px;" loading="eager" referrerpolicy="no-referrer" />` : ''}
      ${renderedBlocks}
      <div class="btn-row" style="margin-top:22px;padding-top:16px;border-top:1px solid var(--line);">
        <a class="btn btn-pri" href="/">Xem sản phẩm từ xưởng →</a>
        ${safeZaloUrl ? `<a class="btn btn-zalo" href="${escapeHtmlSeo(safeZaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo tư vấn ↗</a>` : ''}
      </div>
    </article>`,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: safeZaloUrl,
  })
}
