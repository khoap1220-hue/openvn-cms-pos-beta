/**
 * Động cơ Tự Động Hàn Gắn & Thu Hồi Liên Kết Mã Sàn Shopee (Zero-Touch Link Auto-Healer)
 *
 * Giải quyết triệt để tình trạng báo "Đứt mã Sàn" (BROKEN_LINK) mà không cần người vận hành
 * bấm gỡ/ghép thủ công:
 * 1. Đang khớp hợp lệ trên Sàn: Tự xóa sạch cờ `brokenMarketplaceLink` / `OUTBOX_BROKEN_LINK` cũ.
 * 2. Đổi Model ID hoặc đăng lại thành Item ID mới trên Shopee:
 *    - Khớp tự động Tầng 1 theo SKU (`model_sku` hoặc `parent_sku` cho SP đơn).
 *    - Khớp tự động Tầng 2 theo tên phân loại chuẩn hóa trên cùng `shopeeItemId`.
 *    -> Tự cập nhật sang `(shopeeItemId, shopeeModelId)` mới, giữ nguyên giá tách kênh POS/Website.
 * 3. Phân loại / sản phẩm đã gỡ bỏ hẳn khỏi gian hàng Shopee (chỉ còn bán lẻ tại POS/Website):
 *    -> Tự động gỡ liên kết Shopee cũ đã chết, chuyển `ChannelListing(SHOPEE)` sang `INACTIVE`,
 *       giữ nguyên 100% sản phẩm CMS & lưu dấu `lastRetiredShopeeLink` để nếu sau này đăng bán lại
 *       trên Shopee cùng mã SKU thì hệ thống tự động nối lại 100%.
 */
import { db } from '@/lib/db'
import { logLedger } from '@/lib/ledger'
import { broadcast, invalidateApiCache, patchProductInApiCache } from '@/lib/realtime'
import { DEFAULT_SHOPEE_SHOP_BINDING } from '@/lib/shopee-extension-bundle'
import { readDecryptedShopeeSessionFromVault } from '@/lib/shopee-session-vault'
import { isSyntheticSku } from '@/lib/synthetic-filter'
import { PROTECTED_REAL_SKUS } from '@/app/api/ledger/test-guard/route'

export interface LiveShopeeModelEntry {
  itemId: string
  modelId: string
  parentSku: string
  modelSku: string
  itemName: string
  modelName: string
  price: number
  stock: number
  isUnlisted: boolean
  isSingleModelItem: boolean
}

export interface AutoHealExecutionSummary {
  ok: boolean
  skippedReason?: string
  scannedShopeeItems: number
  scannedShopeeModels: number
  clearedFalseBrokenCount: number
  healedReboundCount: number
  detachedRetiredCount: number
  affectedSkus: string[]
}

const gAutoHeal = globalThis as unknown as {
  __shopeeAutoHealLock?: Promise<AutoHealExecutionSummary> | null
  __shopeeLastAutoHealAt?: number
}

function normalizeTextKey(input: string | undefined | null): string {
  return String(input || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeSkuKey(input: string | undefined | null): string {
  return String(input || '').trim().toUpperCase()
}

/**
 * Tải danh sách toàn bộ sản phẩm & phân loại đang tồn tại trên Shopee Seller Center
 * (phân trang đầy đủ, dùng trực tiếp phiên mã hóa trong Supabase Vault).
 */
export async function fetchFullLiveShopeeCatalogModels(overrideSession?: {
  cookies: Record<string, string>
  spcCds: string
  csrfToken: string
  shopId?: string | null
}): Promise<{
  ok: boolean
  shopId: string
  models: LiveShopeeModelEntry[]
  itemIds: Set<string>
  reason?: string
}> {
  const vaultSess = overrideSession ?? (await readDecryptedShopeeSessionFromVault())
  if (!vaultSess || !vaultSess.cookies || Object.keys(vaultSess.cookies).length === 0) {
    return { ok: false, shopId: '', models: [], itemIds: new Set(), reason: 'NO_VAULT_SESSION' }
  }

  const spcCds =
    vaultSess.spcCds || vaultSess.cookies['SPC_CDS'] || 'c2344aba-5428-425d-bba9-04838a499109'
  const csrfToken =
    vaultSess.csrfToken || vaultSess.cookies['csrftoken'] || '0BQKllKGsakrP1WMZnz4ZKeXdP3neixB'
  const cookieHeader = Object.entries(vaultSess.cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Cookie: cookieHeader,
    Accept: 'application/json, text/plain, */*',
    Referer: 'https://banhang.shopee.vn/portal/product/list/all',
    'X-CSRFToken': csrfToken,
  }

  // Kiểm tra nhanh /api/v2/login để chắc chắn đúng shopId đang liên kết
  let verifiedShopId = String(vaultSess.shopId || '').trim()
  try {
    const loginRes = await fetch(
      `https://banhang.shopee.vn/api/v2/login/?SPC_CDS=${encodeURIComponent(spcCds)}&SPC_CDS_VER=2`,
      { headers, signal: AbortSignal.timeout(8000), cache: 'no-store' }
    )
    if (!loginRes.ok) {
      return { ok: false, shopId: '', models: [], itemIds: new Set(), reason: 'LOGIN_HTTP_ERROR' }
    }
    const loginJson = (await loginRes.json().catch(() => ({}))) as {
      errcode?: number
      shopid?: string | number
    }
    if (!loginJson.shopid) {
      return { ok: false, shopId: '', models: [], itemIds: new Set(), reason: 'SESSION_EXPIRED' }
    }
    verifiedShopId = String(loginJson.shopid)
  } catch {
    return { ok: false, shopId: '', models: [], itemIds: new Set(), reason: 'NETWORK_ERROR' }
  }

  const allModels: LiveShopeeModelEntry[] = []
  const itemIds = new Set<string>()
  let pageNumber = 1
  const pageSize = 48

  while (pageNumber <= 20) {
    const url = `https://banhang.shopee.vn/api/v3/mpsku/list/get_product_list?SPC_CDS=${encodeURIComponent(spcCds)}&SPC_CDS_VER=2&page_number=${pageNumber}&page_size=${pageSize}&list_type=all`
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    }).catch(() => null)
    if (!res || !res.ok) {
      return {
        ok: false,
        shopId: verifiedShopId,
        models: [],
        itemIds: new Set(),
        reason: 'PRODUCT_LIST_FETCH_FAILED',
      }
    }
    const json = (await res.json().catch(() => null)) as {
      code?: number
      data?: {
        page_info?: { total?: number }
        products?: Array<Record<string, any>>
      }
    } | null
    if (!json || json.code !== 0 || !Array.isArray(json.data?.products)) {
      return {
        ok: false,
        shopId: verifiedShopId,
        models: [],
        itemIds: new Set(),
        reason: 'PRODUCT_LIST_API_REJECTED',
      }
    }

    const batch = json.data.products
    for (const item of batch) {
      const itemId = String(item.id || '').trim()
      if (!itemId) continue
      itemIds.add(itemId)
      const parentSku = String(item.parent_sku || '').trim()
      const itemName = String(item.name || '').trim()
      const isUnlisted = Boolean(item?.tag?.unlist)
      const rawModels = Array.isArray(item.model_list) ? item.model_list : []
      const hasTiers =
        Array.isArray(item.tier_variation) &&
        item.tier_variation.some((tv: any) => tv && (tv.name || (tv.options && tv.options.length > 0)))
      const isSingleModelItem = rawModels.length <= 1 && !hasTiers

      if (rawModels.length === 0) {
        const rawPrice =
          item?.price_detail?.selling_price_min ||
          item?.price_info?.input_normal_price ||
          item?.price ||
          0
        const rawStock =
          item?.stock_detail?.total_available_stock ??
          item?.stock_detail?.total_seller_stock ??
          0
        allModels.push({
          itemId,
          modelId: '0',
          parentSku,
          modelSku: parentSku,
          itemName,
          modelName: '',
          price: Math.max(0, Math.round(Number(rawPrice) || 0)),
          stock: Math.max(0, Math.round(Number(rawStock) || 0)),
          isUnlisted,
          isSingleModelItem: true,
        })
      } else {
        for (const m of rawModels) {
          const rawMid = String(m.id ?? '0').trim()
          const modelId = rawMid && rawMid !== '0' ? rawMid : '0'
          const modelSku = String(m.sku || '').trim()
          const modelName = String(m.name || '').trim()
          const rawPrice =
            m?.price_info?.promotion_price ||
            m?.price_info?.input_normal_price ||
            m?.price ||
            item?.price_detail?.selling_price_min ||
            0
          const rawStock =
            m?.stock_detail?.total_available_stock ??
            m?.stock_detail?.total_seller_stock ??
            0
          allModels.push({
            itemId,
            modelId,
            parentSku,
            modelSku,
            itemName,
            modelName,
            price: Math.max(0, Math.round(Number(rawPrice) || 0)),
            stock: Math.max(0, Math.round(Number(rawStock) || 0)),
            isUnlisted,
            isSingleModelItem,
          })
        }
      }
    }

    const total = Number(json.data?.page_info?.total ?? batch.length)
    if (batch.length < pageSize || itemIds.size >= total) {
      break
    }
    pageNumber += 1
  }

  return {
    ok: true,
    shopId: verifiedShopId,
    models: allModels,
    itemIds,
  }
}

/**
 * Thực thi đối soát & tự động hàn gắn / tự động thu hồi liên kết Shopee đã gỡ khỏi Sàn.
 * Có thể truyền sẵn `catalogSnapshot` (dùng trong kiểm thử hoặc đồng bộ lô) hoặc để hàm tự gọi Shopee API.
 */
export async function reconcileAndAutoHealLiveShopeeCatalog(options?: {
  triggerSource?: string
  force?: boolean
  overrideSession?: {
    cookies: Record<string, string>
    spcCds: string
    csrfToken: string
    shopId?: string | null
  }
  catalogSnapshot?: {
    shopId: string
    models: LiveShopeeModelEntry[]
    itemIds: Set<string>
  }
}): Promise<AutoHealExecutionSummary> {
  const force = Boolean(options?.force)
  const nowMs = Date.now()
  if (
    !force &&
    !options?.catalogSnapshot &&
    gAutoHeal.__shopeeLastAutoHealAt &&
    nowMs - gAutoHeal.__shopeeLastAutoHealAt < 45_000
  ) {
    return {
      ok: true,
      skippedReason: 'THROTTLED_RECENT_RUN',
      scannedShopeeItems: 0,
      scannedShopeeModels: 0,
      clearedFalseBrokenCount: 0,
      healedReboundCount: 0,
      detachedRetiredCount: 0,
      affectedSkus: [],
    }
  }

  if (gAutoHeal.__shopeeAutoHealLock && !options?.catalogSnapshot) {
    return gAutoHeal.__shopeeAutoHealLock
  }

  const runner = async (): Promise<AutoHealExecutionSummary> => {
    const triggerSource = options?.triggerSource || 'AUTO_RECONCILE'

    const [shopeeCred, shopeeChannel, activeProducts] = await Promise.all([
      db.integrationCredential.findUnique({ where: { provider: 'SHOPEE' } }),
      db.channel.findUnique({ where: { key: 'SHOPEE' } }),
      db.product.findMany({
        where: { status: { not: 'INACTIVE' } },
        include: { listings: { include: { channel: { select: { id: true, key: true } } } } },
      }),
    ])

    let expectedShopId: string = DEFAULT_SHOPEE_SHOP_BINDING.shopId
    if (shopeeCred?.config) {
      try {
        const cfg = JSON.parse(shopeeCred.config) as { shopId?: string | number }
        if (cfg.shopId) expectedShopId = String(cfg.shopId).trim()
      } catch {
        // ignore
      }
    }

    const liveCatalog = options?.catalogSnapshot
      ? { ok: true as const, ...options.catalogSnapshot }
      : await fetchFullLiveShopeeCatalogModels(options?.overrideSession)

    if (!liveCatalog.ok) {
      return {
        ok: false,
        skippedReason: liveCatalog.reason || 'CATALOG_UNAVAILABLE',
        scannedShopeeItems: 0,
        scannedShopeeModels: 0,
        clearedFalseBrokenCount: 0,
        healedReboundCount: 0,
        detachedRetiredCount: 0,
        affectedSkus: [],
      }
    }

    // Chốt an toàn: Không bao giờ tự động gỡ liên kết nếu shopId lệch hoặc danh mục trả về rỗng bất thường
    if (
      (expectedShopId && liveCatalog.shopId && liveCatalog.shopId !== expectedShopId) ||
      liveCatalog.models.length === 0
    ) {
      return {
        ok: false,
        skippedReason:
          liveCatalog.models.length === 0 ? 'EMPTY_CATALOG_SAFETY_ABORT' : 'SHOP_ID_MISMATCH',
        scannedShopeeItems: liveCatalog.itemIds.size,
        scannedShopeeModels: liveCatalog.models.length,
        clearedFalseBrokenCount: 0,
        healedReboundCount: 0,
        detachedRetiredCount: 0,
        affectedSkus: [],
      }
    }

    if (!options?.catalogSnapshot) {
      gAutoHeal.__shopeeLastAutoHealAt = Date.now()
    }

    const activeTestSnapshot = await db.appSetting
      .findUnique({ where: { key: 'beta_test_snapshot_v1' } })
      .catch(() => null)
    const isTestGuardActive =
      Boolean(activeTestSnapshot) || process.env.TEST_GUARD_ACTIVE === '1'

    // Lập chỉ mục toàn bộ (itemId_modelId) đang sống trên Shopee và tập model đã được chiếm giữ hợp lệ
    const liveByCompositeKey = new Map<string, LiveShopeeModelEntry>()
    for (const m of liveCatalog.models) {
      const normMid = m.modelId && m.modelId !== '0' ? m.modelId : '0'
      liveByCompositeKey.set(`${m.itemId}_${normMid}`, m)
    }

    const claimedModelKeys = new Set<string>()
    for (const p of activeProducts) {
      if (!p.attributes) continue
      try {
        const a = JSON.parse(p.attributes) as Record<string, unknown>
        const iid = String(a.shopeeItemId || '').trim()
        const midRaw = String(a.shopeeModelId || '').trim()
        const mid = midRaw && midRaw !== '0' ? midRaw : '0'
        if (iid && liveByCompositeKey.has(`${iid}_${mid}`)) {
          claimedModelKeys.add(`${iid}_${mid}`)
        }
      } catch {
        // ignore
      }
    }

    let clearedFalseBrokenCount = 0
    let healedReboundCount = 0
    let detachedRetiredCount = 0
    const affectedSkus: string[] = []
    const nowIso = new Date().toISOString()

    for (const prod of activeProducts) {
      // Tuyệt đối không chạm vào các bản ghi kiểm thử tổng hợp TEST-* / SYNTH-* khi chạy đối soát shop thật
      if (!options?.catalogSnapshot && isSyntheticSku(prod.sku, PROTECTED_REAL_SKUS)) {
        continue
      }
      if (isTestGuardActive && PROTECTED_REAL_SKUS.has(prod.sku.toUpperCase().trim())) {
        continue
      }
      if (!prod.attributes) continue

      let attrs: Record<string, unknown> = {}
      try {
        attrs = JSON.parse(prod.attributes) as Record<string, unknown>
      } catch {
        continue
      }

      const linkedItemId = String(attrs.shopeeItemId || '').trim()
      const rawLinkedModelId = String(attrs.shopeeModelId || '').trim()
      const normLinkedModelId =
        rawLinkedModelId && rawLinkedModelId !== '0' ? rawLinkedModelId : '0'
      const wasMarkedBroken =
        Boolean(attrs.brokenMarketplaceLink) || attrs.outboxState === 'BROKEN_LINK'

      if (!linkedItemId || linkedItemId === '0') {
        if (wasMarkedBroken) {
          delete attrs.brokenMarketplaceLink
          delete attrs.brokenLinkReason
          delete attrs.brokenLinkDetectedAt
          if (attrs.outboxState === 'BROKEN_LINK') delete attrs.outboxState
          const nextJson = JSON.stringify(attrs)
          await Promise.all([
            db.product.update({ where: { id: prod.id }, data: { attributes: nextJson } }),
            db.ledgerEntry.updateMany({
              where: { scope: 'CHANNEL', action: 'OUTBOX_BROKEN_LINK', entityId: prod.id },
              data: { action: 'OUTBOX_CANCELLED' },
            }),
          ])
          patchProductInApiCache(prod.id, { attributes: nextJson })
          clearedFalseBrokenCount += 1
          affectedSkus.push(prod.sku)
        }
        continue
      }

      const currentKey = `${linkedItemId}_${normLinkedModelId}`
      const exactLiveMatch = liveByCompositeKey.get(currentKey)

      // TRƯỜNG HỢP 1: Cặp (Item ID, Model ID) vẫn đang hoạt động bình thường trên Shopee!
      if (exactLiveMatch) {
        const brokenLedgerCount = wasMarkedBroken
          ? 1
          : await db.ledgerEntry.count({
              where: { scope: 'CHANNEL', action: 'OUTBOX_BROKEN_LINK', entityId: prod.id },
            })
        if (wasMarkedBroken || brokenLedgerCount > 0) {
          delete attrs.brokenMarketplaceLink
          delete attrs.brokenLinkReason
          delete attrs.brokenLinkDetectedAt
          if (attrs.outboxState === 'BROKEN_LINK') delete attrs.outboxState
          attrs.liveShopeeStock = exactLiveMatch.stock
          attrs.lastSyncedShopeeStock = exactLiveMatch.stock
          if (exactLiveMatch.price > 0) {
            attrs.lastSyncedShopeePrice = exactLiveMatch.price
          }
          attrs.isUnlistedOnShopee = exactLiveMatch.isUnlisted
          attrs.lastSyncedShopeeUnlisted = exactLiveMatch.isUnlisted
          const nextJson = JSON.stringify(attrs)
          await Promise.all([
            db.product.update({ where: { id: prod.id }, data: { attributes: nextJson } }),
            db.ledgerEntry.updateMany({
              where: { scope: 'CHANNEL', action: 'OUTBOX_BROKEN_LINK', entityId: prod.id },
              data: { action: 'OUTBOX_COMPLETED' },
            }),
            shopeeChannel
              ? db.channelListing.updateMany({
                  where: { productId: prod.id, channelId: shopeeChannel.id },
                  data: { status: exactLiveMatch.isUnlisted ? 'UNLISTED' : 'ACTIVE' },
                })
              : Promise.resolve(),
          ])
          patchProductInApiCache(prod.id, { attributes: nextJson })
          clearedFalseBrokenCount += 1
          affectedSkus.push(prod.sku)
        }
        continue
      }

      // Cặp (linkedItemId, normLinkedModelId) KHÔNG còn tồn tại trên Shopee -> Thử Auto-Heal 2 tầng!
      const cmsSkuNorm = normalizeSkuKey(prod.sku)
      const prevShopeeSkuNorm = normalizeSkuKey(String(attrs.shopeeModelSku || ''))
      const prevModelNameNorm = normalizeTextKey(String(attrs.shopeeModelName || ''))

      let healedCandidate: LiveShopeeModelEntry | undefined

      // Tầng 1: Tìm theo mã SKU (ưu tiên cùng Item ID trước, sau đó cho phép cả Item ID mới đăng lại)
      const skuCandidates = liveCatalog.models.filter((m) => {
        const key = `${m.itemId}_${m.modelId && m.modelId !== '0' ? m.modelId : '0'}`
        if (claimedModelKeys.has(key)) return false
        const mSku = normalizeSkuKey(m.modelSku)
        const pSku = m.isSingleModelItem ? normalizeSkuKey(m.parentSku) : ''
        const matchesCmsSku = Boolean(cmsSkuNorm && (mSku === cmsSkuNorm || pSku === cmsSkuNorm))
        const matchesPrevModelSku = Boolean(
          prevShopeeSkuNorm && (mSku === prevShopeeSkuNorm || pSku === prevShopeeSkuNorm)
        )
        return matchesCmsSku || matchesPrevModelSku
      })
      healedCandidate =
        skuCandidates.find((m) => m.itemId === linkedItemId) ?? skuCandidates[0]

      // Tầng 2: Nếu cùng Item ID và trùng tên phân loại (khi chủ shop sửa phân loại nhưng để trống SKU phân loại)
      if (!healedCandidate && prevModelNameNorm) {
        healedCandidate = liveCatalog.models.find((m) => {
          const key = `${m.itemId}_${m.modelId && m.modelId !== '0' ? m.modelId : '0'}`
          if (claimedModelKeys.has(key)) return false
          if (m.itemId !== linkedItemId) return false
          return normalizeTextKey(m.modelName) === prevModelNameNorm
        })
      }

      // TRƯỜNG HỢP 2: Tìm thấy phân loại/sản phẩm kế thừa trên Shopee -> TỰ ĐỘNG HÀN GẮN NGAY!
      if (healedCandidate) {
        const newKey = `${healedCandidate.itemId}_${healedCandidate.modelId}`
        claimedModelKeys.add(newKey)

        attrs.shopeeItemId = healedCandidate.itemId
        attrs.shopeeModelId = healedCandidate.modelId
        if (healedCandidate.modelSku) attrs.shopeeModelSku = healedCandidate.modelSku
        if (healedCandidate.modelName) attrs.shopeeModelName = healedCandidate.modelName
        if (healedCandidate.parentSku) attrs.parentSku = healedCandidate.parentSku
        attrs.shopId = liveCatalog.shopId || expectedShopId
        attrs.liveShopeeStock = healedCandidate.stock
        attrs.lastSyncedShopeeStock = healedCandidate.stock
        if (healedCandidate.price > 0) {
          attrs.lastSyncedShopeePrice = healedCandidate.price
        }
        attrs.isUnlistedOnShopee = healedCandidate.isUnlisted
        attrs.lastSyncedShopeeUnlisted = healedCandidate.isUnlisted
        attrs.pendingOutboxSync = false
        delete attrs.brokenMarketplaceLink
        delete attrs.brokenLinkReason
        delete attrs.brokenLinkDetectedAt
        delete attrs.outboxState
        delete attrs.outboxError

        const nextJson = JSON.stringify(attrs)
        await Promise.all([
          db.product.update({ where: { id: prod.id }, data: { attributes: nextJson } }),
          shopeeChannel
            ? db.channelListing.upsert({
                where: {
                  productId_channelId: {
                    productId: prod.id,
                    channelId: shopeeChannel.id,
                  },
                },
                update: {
                  ...(healedCandidate.price > 0 ? { price: healedCandidate.price } : {}),
                  status: healedCandidate.isUnlisted ? 'UNLISTED' : 'ACTIVE',
                },
                create: {
                  productId: prod.id,
                  channelId: shopeeChannel.id,
                  price: healedCandidate.price > 0 ? healedCandidate.price : prod.sellPrice,
                  status: healedCandidate.isUnlisted ? 'UNLISTED' : 'ACTIVE',
                },
              })
            : Promise.resolve(),
          db.ledgerEntry.updateMany({
            where: { scope: 'CHANNEL', action: 'OUTBOX_BROKEN_LINK', entityId: prod.id },
            data: { action: 'OUTBOX_COMPLETED' },
          }),
          db.ledgerEntry.updateMany({
            where: {
              scope: 'CHANNEL',
              action: 'UNLINKED_MARKETPLACE_ITEM',
              entityCode: {
                in: [
                  `${healedCandidate.itemId}_${healedCandidate.modelId}`,
                  `${linkedItemId}_${rawLinkedModelId}`,
                ],
              },
            },
            data: { action: 'CHANNEL_PRODUCT_LINKED' },
          }),
          logLedger({
            scope: 'CHANNEL',
            action: 'SHOPEE_MODEL_ID_AUTO_HEALED',
            entityType: 'Product',
            entityId: prod.id,
            entityCode: prod.sku,
            title: `[TỰ ĐỘNG HÀN GẮN MÃ SÀN] [${prod.sku}] khôi phục liên kết Shopee: #${linkedItemId}/${normLinkedModelId} ➔ #${healedCandidate.itemId}/${healedCandidate.modelId}`,
            detail: {
              triggerSource,
              sku: prod.sku,
              oldItemId: linkedItemId,
              oldModelId: normLinkedModelId,
              newItemId: healedCandidate.itemId,
              newModelId: healedCandidate.modelId,
              shopeePrice: healedCandidate.price,
              shopeeStock: healedCandidate.stock,
            },
            actor: 'SYSTEM',
            originSource: 'SHOPEE_SYNC',
          }),
        ])
        patchProductInApiCache(prod.id, { attributes: nextJson })
        healedReboundCount += 1
        affectedSkus.push(prod.sku)
        continue
      }

      // TRƯỜNG HỢP 3: Phân loại / Sản phẩm đã được chủ shop gỡ bỏ hẳn khỏi Shopee Seller Center
      // (không còn tồn tại trên Sàn và không có mã kế thừa) -> TỰ ĐỘNG THU HỒI LIÊN KẾT CŨ ĐÃ CHẾT!
      // Giữ nguyên 100% hàng hóa CMS cho POS & Website, chuyển ChannelListing(SHOPEE) -> INACTIVE,
      // và lưu dấu lastRetiredShopeeLink để nếu đăng bán lại cùng SKU sau này sẽ tự động nối lại 100%.
      attrs.lastRetiredShopeeLink = {
        shopeeItemId: linkedItemId,
        shopeeModelId: rawLinkedModelId,
        shopeeModelSku: attrs.shopeeModelSku || prod.sku,
        shopeeModelName: attrs.shopeeModelName || '',
        retiredAt: nowIso,
        triggerSource,
      }
      delete attrs.shopeeItemId
      delete attrs.shopeeModelId
      delete attrs.shopeeModelSku
      delete attrs.shopeeModelName
      delete attrs.linkMode
      delete attrs.pendingOutboxSync
      delete attrs.cmsTargetStock
      delete attrs.cmsTargetPrice
      delete attrs.cmsTargetUnlisted
      delete attrs.brokenMarketplaceLink
      delete attrs.brokenLinkReason
      delete attrs.brokenLinkDetectedAt
      delete attrs.outboxState
      delete attrs.outboxError
      delete attrs.outboxSuppressedKey

      const nextJson = JSON.stringify(attrs)
      await Promise.all([
        db.product.update({
          where: { id: prod.id },
          data: { attributes: nextJson },
        }),
        shopeeChannel
          ? db.channelListing.updateMany({
              where: { productId: prod.id, channelId: shopeeChannel.id },
              data: { status: 'INACTIVE' },
            })
          : Promise.resolve(),
        db.ledgerEntry.updateMany({
          where: {
            scope: 'CHANNEL',
            action: { in: ['OUTBOX_PENDING', 'OUTBOX_DEAD_LETTER', 'OUTBOX_BROKEN_LINK'] },
            entityId: prod.id,
          },
          data: { action: 'OUTBOX_CANCELLED' },
        }),
        logLedger({
          scope: 'CHANNEL',
          action: 'SHOPEE_RETIRED_LINK_AUTO_DETACHED',
          entityType: 'Product',
          entityId: prod.id,
          entityCode: prod.sku,
          title: `[TỰ ĐỘNG GỠ MÃ SÀN ĐÃ NGỪNG BÁN] [${prod.sku}] đã gỡ liên kết phân loại cũ (#${linkedItemId}/${normLinkedModelId}) không còn trên Shopee — Giữ bán bình thường tại POS & Website`,
          detail: {
            triggerSource,
            sku: prod.sku,
            retiredItemId: linkedItemId,
            retiredModelId: normLinkedModelId,
            autoRelinkReadyOnFutureSkuMatch: true,
          },
          actor: 'SYSTEM',
          originSource: 'SHOPEE_SYNC',
        }),
      ])
      patchProductInApiCache(prod.id, { attributes: nextJson })
      detachedRetiredCount += 1
      affectedSkus.push(prod.sku)
    }

    if (affectedSkus.length > 0) {
      invalidateApiCache('products')
      invalidateApiCache('channels')
      invalidateApiCache('channels:product-links')
      invalidateApiCache('channels:async-queue')
      broadcast('channel.product_linked', {
        autoHealed: true,
        affectedSkus,
        healedReboundCount,
        detachedRetiredCount,
        clearedFalseBrokenCount,
      })
      broadcast('outbox.updated', {
        action: 'AUTO_HEALED_LINKS',
        affectedSkus,
      })
    }

    return {
      ok: true,
      scannedShopeeItems: liveCatalog.itemIds.size,
      scannedShopeeModels: liveCatalog.models.length,
      clearedFalseBrokenCount,
      healedReboundCount,
      detachedRetiredCount,
      affectedSkus,
    }
  }

  if (options?.catalogSnapshot) {
    return runner()
  }

  const p = runner().finally(() => {
    gAutoHeal.__shopeeAutoHealLock = null
  })
  gAutoHeal.__shopeeAutoHealLock = p
  return p
}
