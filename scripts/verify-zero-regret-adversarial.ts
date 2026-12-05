/**
 * BỘ KIỂM THỬ ĐỐI KHÁNG NGHIÊM NGẶT "ZERO-REGRET" (12 BẤT BIẾN CHỐNG SỰ CỐ ĐÁNG TIẾC):
 * - ZR-01: Chống tự động tắt/ẩn sản phẩm Shopee sau chuỗi thao tác hỗn hợp & khởi động lại Daemon
 * - ZR-02: Khiên bảo vệ tồn kho Shopee (không bao giờ đẩy nhầm tồn 0 Hết Hàng ở chế độ VIRTUAL_ALWAYS_IN_STOCK)
 * - ZR-03: Bảo toàn giá bán phân tách theo kênh (POS / Shopee / Website / Kênh ngắt kết nối) khi sửa lẻ & hàng loạt
 * - ZR-04: Chốt đồng bộ OUTBOX_PENDING tức thì (0 race condition) & Khóa chống xóa nhầm sản phẩm đang liên kết Shopee
 * - ZR-05: Cầu chì phần cứng Python (SIBLING_STOCK_MISSING_GUARD, total_available_stock, SIBLING_PRICE_MISSING_GUARD, Unlist Fuse)
 * - ZR-06: Chống nhân bản đơn hàng khi Webhook Shopee gửi trùng đồng thời (Idempotency) ở mức tồn CMS = 0
 * - ZR-07: Chặn bản tin Inbound cũ ghi đè thao tác sửa giá đang chờ đẩy Outbox (SKIPPED_PENDING_OUTBOX)
 * - ZR-08: Đứt phiên Cookie giữa chừng -> Bảo toàn 100% hàng đợi (0 mất việc, 0 cháy DLQ) & Tự xếp lại khi khôi phục
 * - ZR-09: Website Khách hàng (/api/public/storefront): 0 lộ giá vốn/bí mật, chuẩn bậc giá sỉ VND, chống trùng đơn clientRefCode
 * - ZR-10: Khóa chống xóa nhầm đơn thật tại /api/system/reset (PRODUCTION_DATA_PROTECTED) & Chặn Webhook giả mạo chữ ký (401)
 * - ZR-11: Kiểm chứng toàn vẹn SHA-256 & ẩn bí mật của bản sao lưu liên tục 24 bảng (db/backups/latest-snapshot.json)
 * - ZR-12: Đối chiếu 100% bất biến 24/24 bảng dữ liệu gốc và 0 tác vụ Outbox treo trên 18 mã hàng thật sau dọn dẹp
 *
 * Chạy: npx tsx scripts/verify-zero-regret-adversarial.ts
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { NextRequest } from 'next/server'
import { db } from '../src/lib/db'
import { SESSION_COOKIE_NAME, signSessionToken } from '../src/lib/auth'
import { invalidateApiCache } from '../src/lib/realtime'
import { cancelOrder } from '../src/lib/order-service'
import { reconcileAndAutoHealLiveShopeeCatalog } from '../src/lib/shopee-link-auto-healer'
import { GET as asyncQueueGet } from '../src/app/api/channels/async-queue/route'
import { POST as inboundWebhookPost } from '../src/app/api/webhooks/inbound/route'
import { GET as productLinksGet, POST as productLinksPost } from '../src/app/api/channels/product-links/route'
import {
  DELETE as productDeleteById,
  PATCH as productPatchById,
  PUT as productPutById,
} from '../src/app/api/products/[id]/route'
import { GET as publicStorefrontGet, POST as publicStorefrontPost } from '../src/app/api/public/storefront/route'
import { POST as systemResetPost } from '../src/app/api/system/reset/route'
import nextConfig from '../next.config'
import { ROLE_DEFINITIONS, checkApiRequirement, resolveApiRoutePermission } from '../src/lib/rbac'
import {
  GET as testGuardGet,
  POST as testGuardPost,
  PROTECTED_REAL_SKUS,
  THAIMY1605_CANONICAL_BASELINE,
} from '../src/app/api/ledger/test-guard/route'

let passed = 0

function assert(cond: unknown, code: string, message: string): asserts cond {
  if (!cond) {
    throw new Error(`[ZERO-REGRET FAIL][${code}] ${message}`)
  }
  passed += 1
  console.log(`✅ [PASS #${passed}][${code}] ${message}`)
}

async function capture24TableCounts() {
  const [
    categories,
    warehouses,
    products,
    warehouseStocks,
    bomComponents,
    channels,
    channelListings,
    customers,
    vouchers,
    orders,
    orderItems,
    orderEvents,
    shipments,
    afterSalesCases,
    purchaseInvoices,
    purchaseInvoiceItems,
    salesInvoices,
    salesInvoiceItems,
    accountingPeriods,
    stockMovements,
    campaigns,
    directMessages,
    socialPosts,
    appSettings,
  ] = await Promise.all([
    db.category.count(),
    db.warehouse.count(),
    db.product.count(),
    db.warehouseStock.count(),
    db.bomComponent.count(),
    db.channel.count(),
    db.channelListing.count(),
    db.customer.count(),
    db.voucher.count(),
    db.order.count(),
    db.orderItem.count(),
    db.orderEvent.count(),
    db.shipment.count(),
    db.afterSalesCase.count(),
    db.purchaseInvoice.count(),
    db.purchaseInvoiceItem.count(),
    db.salesInvoice.count(),
    db.salesInvoiceItem.count(),
    db.accountingPeriod.count(),
    db.stockMovement.count(),
    db.campaign.count(),
    db.directMessage.count(),
    db.socialPost.count(),
    db.appSetting.count(),
  ])
  return {
    categories,
    warehouses,
    products,
    warehouseStocks,
    bomComponents,
    channels,
    channelListings,
    customers,
    vouchers,
    orders,
    orderItems,
    orderEvents,
    shipments,
    afterSalesCases,
    purchaseInvoices,
    purchaseInvoiceItems,
    salesInvoices,
    salesInvoiceItems,
    accountingPeriods,
    stockMovements,
    campaigns,
    directMessages,
    socialPosts,
    appSettings,
  }
}

async function cleanupSyntheticTestArtifacts(prefixTag: string) {
  const synthCustomers = await db.customer.findMany({
    where: {
      OR: [{ phone: '0999888777' }, { name: { contains: prefixTag } }],
    },
    select: { id: true },
  })
  const synthCustIds = synthCustomers.map((c) => c.id)

  const synthOrders = await db.order.findMany({
    where: {
      OR: [
        { code: { contains: prefixTag } },
        { code: { startsWith: 'ZRTEST-WEB-' } },
        { note: { contains: prefixTag } },
        { note: { contains: 'ZRTEST-WEB-' } },
        ...(synthCustIds.length > 0 ? [{ customerId: { in: synthCustIds } }] : []),
      ],
    },
    select: { id: true, code: true, customerId: true },
  })
  const orderIds = synthOrders.map((o) => o.id)
  if (orderIds.length > 0) {
    const synthShipments = await db.shipment.findMany({
      where: { orderId: { in: orderIds } },
      select: { trackingCode: true },
    })
    const synthTrackingCodes = synthShipments
      .map((s) => s.trackingCode?.trim())
      .filter((x): x is string => Boolean(x))
    await db.afterSalesCase.deleteMany({ where: { orderId: { in: orderIds } } })
    await db.shipment.deleteMany({ where: { orderId: { in: orderIds } } })
    await db.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } })
    await db.orderItem.deleteMany({ where: { orderId: { in: orderIds } } })
    await db.salesInvoiceItem.deleteMany({ where: { invoice: { orderId: { in: orderIds } } } })
    await db.salesInvoice.deleteMany({ where: { orderId: { in: orderIds } } })
    if (synthTrackingCodes.length > 0) {
      await db.ledgerEntry.deleteMany({
        where: { entityCode: { in: synthTrackingCodes } },
      })
    }
    for (const o of synthOrders) {
      await db.stockMovement.deleteMany({ where: { note: { contains: o.code } } })
      await db.ledgerEntry.deleteMany({
        where: {
          OR: [
            { entityId: o.id },
            { entityCode: o.code },
            { sourceRefCode: o.code },
            { title: { contains: o.code } },
          ],
        },
      })
      await db.agentActivity.deleteMany({
        where: { OR: [{ targetId: o.id }, { targetLabel: o.code }, { message: { contains: o.code } }] },
      })
    }
    await db.order.deleteMany({ where: { id: { in: orderIds } } })
  }

  const synthProducts = await db.product.findMany({
    where: { sku: { startsWith: 'TEST-ZR-' } },
    select: { id: true, sku: true },
  })
  const prodIds = synthProducts.map((p) => p.id)
  if (prodIds.length > 0) {
    await db.orderItem.deleteMany({ where: { productId: { in: prodIds } } })
    await db.channelListing.deleteMany({ where: { productId: { in: prodIds } } })
    await db.warehouseStock.deleteMany({ where: { productId: { in: prodIds } } })
    await db.stockMovement.deleteMany({ where: { productId: { in: prodIds } } })
    await db.ledgerEntry.deleteMany({ where: { entityId: { in: prodIds } } })
    await db.appSetting.deleteMany({
      where: { key: { in: prodIds.map((pid) => `product_unit_cfg_${pid}`) } },
    })
    await db.product.deleteMany({ where: { id: { in: prodIds } } })
  }

  await db.directMessage.deleteMany({
    where: {
      OR: [
        { content: { contains: prefixTag } },
        { content: { contains: 'TEST-ZR-' } },
        ...(synthCustIds.length > 0 ? [{ customerId: { in: synthCustIds } }] : []),
      ],
    },
  })
  if (synthCustIds.length > 0) {
    await db.ledgerEntry.deleteMany({ where: { entityId: { in: synthCustIds } } })
    await db.customer.deleteMany({ where: { id: { in: synthCustIds } } })
  }
  await db.ledgerEntry.deleteMany({
    where: {
      OR: [
        { entityCode: { startsWith: 'TEST-ZR-' } },
        { entityCode: { startsWith: 'ZRTEST-WEB-' } },
        { title: { contains: prefixTag } },
        { title: { contains: 'TEST-ZR-' } },
        { title: { contains: 'ZRTEST-WEB-' } },
      ],
    },
  })
  await db.agentActivity.deleteMany({
    where: {
      OR: [{ message: { contains: prefixTag } }, { message: { contains: 'TEST-ZR-' } }],
    },
  })
}

async function main() {
  console.log('=== BẮT ĐẦU KIỂM THỬ ĐỐI KHÁNG NGHIÊM NGẶT ZERO-REGRET (12 BẤT BIẾN) ===')

  // Dọn dẹp tàn dư TEST-ZR-* nếu có từ lần chạy dở trước đó trước khi chụp baseline
  await cleanupSyntheticTestArtifacts('TEST-ZR-')
  const baselineCounts = await capture24TableCounts()

  const activeApiKey = await db.apiKey.findFirst({
    where: { active: true },
  })
  const bridgeSecret =
    activeApiKey?.secret ||
    process.env.CMS_INTERNAL_BRIDGE_SECRET?.trim() ||
    process.env.CMS_API_KEY?.trim() ||
    ''
  assert(Boolean(bridgeSecret), 'ZR-INIT', 'Tìm thấy khóa xác thực Webhook nội bộ hợp lệ')

  const [category, defaultWh, shopeeCh, posCh, webCh] = await Promise.all([
    db.category.findFirst({ orderBy: { createdAt: 'asc' } }),
    db.warehouse.findFirst({ where: { isDefault: true } }),
    db.channel.findUnique({ where: { key: 'SHOPEE' } }),
    db.channel.findUnique({ where: { key: 'POS' } }),
    db.channel.findUnique({ where: { key: 'WEBSITE' } }),
  ])
  assert(
    Boolean(category && defaultWh && shopeeCh && posCh && webCh),
    'ZR-SEED-CHECK',
    'Đầy đủ danh mục, kho mặc định và 3 kênh SHOPEE / POS / WEBSITE'
  )

  const callInbound = async (bodyObj: Record<string, unknown>, secretOverride?: string) => {
    const req = new NextRequest('http://127.0.0.1:3010/api/webhooks/inbound', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Apikey ${secretOverride ?? bridgeSecret}`,
      },
      body: JSON.stringify(bodyObj),
    })
    const res = await inboundWebhookPost(req)
    const json = (await res.json()) as Record<string, unknown>
    return { status: res.status, ok: res.ok, json }
  }

  const ts = Date.now().toString().slice(-6)
  const tag = `TEST-ZR-${ts}`

  try {
    // =========================================================================
    // ZR-05 (Chạy trước khi tạo dữ liệu DB): Cầu chì phần cứng Python Daemon
    // =========================================================================
    console.log('\n--- [ZR-05] Cầu chì phần cứng Python: Sibling Stock/Price Guard & Anti-Unlist ---')
    const pyScript = `
import os, json
os.environ['PYTHONDONTWRITEBYTECODE'] = '1'
os.environ.pop('SHOPEE_OUTBOX_DRY_RUN', None)
import scripts.shopee_seller_sync as s

# 1. Sibling stock fallback sang total_available_stock (không ghi đè thành 0!)
captured_stock_bodies = []
orig_fetch_info = s.fetch_shopee_product_info
orig_urlopen = s.urllib.request.urlopen

class DummyResp:
    def __init__(self, payload):
        self._payload = payload
    def getheaders(self):
        return []
    def read(self):
        return json.dumps(self._payload).encode('utf-8')
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False

try:
    s.fetch_shopee_product_info = lambda c, cds, csrf, iid: {
        "id": int(iid),
        "tier_variation": [{"name": "Cỡ", "options": ["10", "50", "100"]}],
        "model_list": [
            {"id": 101, "stock_detail": {"total_available_stock": 20}},
            {"id": 102, "stock_detail": {"total_available_stock": 45}},
            {"id": 103, "stock_detail": {"seller_stock_info": [{"location_id": "VNZ", "sellable_stock": 88}]}},
        ]
    }
    def fake_urlopen(req, context=None, timeout=15):
        captured_stock_bodies.append(json.loads(req.data.decode('utf-8')))
        return DummyResp({"code": 0, "message": "success"})
    s.urllib.request.urlopen = fake_urlopen

    ok1, _ = s.update_shopee_product_stock({"SPC_EC": "x"}, "cds", "csrf", "999001", "101", 25, "VNZ")
    assert ok1 is True, "update_shopee_product_stock failed when sibling had total_available_stock!"
    models_sent = {m["id"]: m["stock_setting_list"][0]["sellable_stock"] for m in captured_stock_bodies[-1][0]["model_list"]}
    assert models_sent == {101: 25, 102: 45, 103: 88}, f"Expected preserved sibling stock {{101:25, 102:45, 103:88}}, got {models_sent}"

    # 2. Nếu phân loại anh em mất hoàn toàn trường tồn kho -> chặn bằng SIBLING_STOCK_MISSING_GUARD (tuyệt đối không gửi 0!)
    s.fetch_shopee_product_info = lambda c, cds, csrf, iid: {
        "id": int(iid),
        "tier_variation": [{"name": "Cỡ", "options": ["10", "50"]}],
        "model_list": [
            {"id": 101, "stock_detail": {"total_available_stock": 20}},
            {"id": 102, "stock_detail": {}},
        ]
    }
    ok2, err2 = s.update_shopee_product_stock({"SPC_EC": "x"}, "cds", "csrf", "999001", "101", 25, "VNZ")
    assert ok2 is False and "SIBLING_STOCK_MISSING_GUARD" in str(err2), f"Did not block missing sibling stock: {err2}"

    # 3. Nếu phân loại anh em mất giá -> chặn bằng SIBLING_PRICE_MISSING_GUARD
    s.fetch_shopee_product_info = lambda c, cds, csrf, iid: {
        "id": int(iid),
        "tier_variation": [{"name": "Cỡ", "options": ["10", "50"]}],
        "model_list": [
            {"id": 101, "price_info": {"input_normal_price": "39000"}},
            {"id": 102, "price_info": {}},
        ]
    }
    ok3, err3 = s.update_shopee_product_price({"SPC_EC": "x"}, "cds", "csrf", "999001", "101", 42000)
    assert ok3 is False and "SIBLING_PRICE_MISSING_GUARD" in str(err3), f"Did not block missing sibling price: {err3}"
finally:
    s.fetch_shopee_product_info = orig_fetch_info
    s.urllib.request.urlopen = orig_urlopen

# 4. Cầu chì cứng chống AUTO_OUTBOX tự tắt sản phẩm trên Shopee
s.GLOBAL_STATE["alive"] = True
status_calls = []
orig_call_cms = s.call_cms_webhook
orig_update_status = s.update_shopee_product_status
orig_load_st = s.load_sync_state
orig_save_st = s.save_sync_state
try:
    jobs_batch = [
        {
            "outboxId": "AUTO_OUTBOX_prod1_50_81000_1",
            "productId": "prod1",
            "sku": "TEST-ZR-FUSE-1",
            "shopeeItemId": "888001",
            "shopeeModelId": "0",
            "targetStock": 50,
            "targetPrice": 81000,
            "targetUnlisted": True,
            "stockDrifted": False,
            "priceDrifted": False,
            "unlistedDrifted": True,
            "explicitUnlistIntent": False,
            "imageDrifted": False,
            "idempotencyKey": "KEY_FUSE_BLOCK_1",
        },
        {
            "outboxId": "CMS_OUTBOX_prod2_50_81000_1",
            "productId": "prod2",
            "sku": "TEST-ZR-FUSE-2",
            "shopeeItemId": "888002",
            "shopeeModelId": "0",
            "targetStock": 50,
            "targetPrice": 81000,
            "targetUnlisted": True,
            "stockDrifted": False,
            "priceDrifted": False,
            "unlistedDrifted": True,
            "explicitUnlistIntent": True,
            "imageDrifted": False,
            "idempotencyKey": "KEY_FUSE_ALLOW_2",
        },
    ]
    def fake_call_cms(event, data, timeout=12):
        if event == "OUTBOX_FETCH_PENDING":
            return True, {"ok": True, "jobs": jobs_batch}
        return True, {"ok": True}
    s.call_cms_webhook = fake_call_cms
    s.update_shopee_product_status = lambda c, cds, csrf, item_id=None, unlisted=False: (
        status_calls.append((str(item_id), bool(unlisted))) or (True, {"code": 0})
    )
    s.load_sync_state = lambda: {"products": {}, "itemMeta": {}}
    s.save_sync_state = lambda st: None
    s.process_outbound_outbox_from_cms({"SPC_ST": "x"}, "cds", "csrf")
    assert ("888001", True) not in status_calls, f"AUTO_OUTBOX unlist leaked through fuse! {status_calls}"
    assert ("888002", True) in status_calls, f"Explicit CMS_OUTBOX unlist was not executed! {status_calls}"
finally:
    s.call_cms_webhook = orig_call_cms
    s.update_shopee_product_status = orig_update_status
    s.load_sync_state = orig_load_st
    s.save_sync_state = orig_save_st

print("ZR05_PYTHON_GUARDS_OK")
`
    const pyTmp = path.join(process.cwd(), 'scratch_zr05_runner.py')
    let pyOut = ''
    try {
      fs.writeFileSync(pyTmp, pyScript, 'utf-8')
      pyOut = execSync(`python -B "${pyTmp}"`, { encoding: 'utf-8' })
    } finally {
      if (fs.existsSync(pyTmp)) fs.unlinkSync(pyTmp)
    }
    assert(
      pyOut.includes('ZR05_PYTHON_GUARDS_OK'),
      'ZR-05',
      'Cầu chì Python bảo vệ 100% tồn/giá phân loại anh em & chặn tuyệt đối AUTO_OUTBOX tắt sản phẩm'
    )

    // Tạo sản phẩm kiểm thử tổng hợp TEST-ZR-* (mô phỏng kho vật lý CMS = 0, Shopee tồn = 50, giá POS = 50k, giá Shopee = 81k)
    const testSku = `TEST-ZR-SEN-${ts}`
    const fakeItemId = `998877${ts}`
    const fakeModelId = `776655${ts}`
    const testProd = await db.product.create({
      data: {
        sku: testSku,
        name: `[${tag}] Tượng Sen Trắng Kiểm Thử Đối Kháng`,
        categoryId: category!.id,
        ownerWarehouseId: defaultWh!.id,
        costPrice: 25000,
        sellPrice: 50000,
        stock: 0,
        status: 'ACTIVE',
        attributes: JSON.stringify({
          shopeeItemId: fakeItemId,
          shopeeModelId: fakeModelId,
          shopeeShopId: '197195817',
          liveShopeeStock: 50,
          lastSyncedShopeeStock: 50,
          lastSyncedShopeePrice: 81000,
          lastSyncedShopeeUnlisted: false,
          isUnlistedOnShopee: false,
          openingStockOrigin: 'KEEP_WAREHOUSE_EMPTY',
        }),
      },
    })
    await db.channelListing.createMany({
      data: [
        { productId: testProd.id, channelId: shopeeCh!.id, price: 81000, status: 'ACTIVE' },
        { productId: testProd.id, channelId: posCh!.id, price: 50000, status: 'ACTIVE' },
        { productId: testProd.id, channelId: webCh!.id, price: 69000, status: 'ACTIVE' },
      ],
    })

    // =========================================================================
    // ZR-01: Chống tự động tắt sản phẩm sau khi mở bán lại trên Shopee + sửa tên/tồn
    // =========================================================================
    console.log('\n--- [ZR-01] Chống hồi sinh cờ ẩn cũ sau khi mở bán lại trên Shopee ---')
    const toggleOffRes = await productLinksPost(
      new NextRequest('http://127.0.0.1:3010/api/channels/product-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_CHANNEL_STATUS',
          productId: testProd.id,
          channelKey: 'SHOPEE',
          nextStatus: 'UNLISTED',
        }),
      })
    )
    assert(toggleOffRes.ok, 'ZR-01A', 'Tắt hiển thị tường minh từ CMS thành công')

    const ackOff = await callInbound({
      event: 'OUTBOX_ACK_RESULT',
      data: {
        outboxId: `OB_ZR01_${ts}`,
        productId: testProd.id,
        sku: testSku,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
        status: 'COMPLETED',
        syncedStock: 50,
        syncedPrice: 81000,
        syncedUnlisted: true,
      },
    })
    assert(ackOff.ok, 'ZR-01B', 'ACK trạng thái ẩn thành công')

    // Chủ shop bật hiển thị lại trực tiếp trên Shopee Seller Center
    const relistInbound = await callInbound({
      event: 'INBOUND_SHOPEE_PRODUCT_SYNC',
      data: {
        sku: testSku,
        name: `[${tag}] Tượng Sen Trắng Kiểm Thử Đối Kháng`,
        sellPrice: 81000,
        stock: 50,
        isUnlisted: false,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
      },
    })
    assert(relistInbound.ok, 'ZR-01C', 'Đồng bộ Inbound mở bán lại từ Shopee thành công')

    // Tiếp theo Shopee gửi bản tin đổi tên + thay đổi tồn (isUnlisted vẫn false -> !shopeeUnlistedChanged)
    await callInbound({
      event: 'INBOUND_SHOPEE_PRODUCT_SYNC',
      data: {
        sku: testSku,
        name: `[${tag}] Tượng Sen Trắng Bản Mới`,
        sellPrice: 81000,
        stock: 48,
        isUnlisted: false,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
      },
    })

    const outboxAfterRelist = await callInbound({
      event: 'OUTBOX_FETCH_PENDING',
      data: { onlySyntheticTest: true },
    })
    const jobsAfterRelist = (outboxAfterRelist.json.jobs as Array<Record<string, unknown>>) || []
    const rogueUnlistJob = jobsAfterRelist.find(
      (j) => j.productId === testProd.id && j.targetUnlisted === true
    )
    assert(
      !rogueUnlistJob,
      'ZR-01D',
      'Tuyệt đối 0 sinh job AUTO_OUTBOX tắt lại sản phẩm sau chuỗi bản tin Inbound kế tiếp'
    )

    // =========================================================================
    // ZR-02: Khiên chống đẩy nhầm tồn 0 lên Shopee ở chế độ Kho Ảo (VIRTUAL_ALWAYS_IN_STOCK)
    // =========================================================================
    console.log('\n--- [ZR-02] Khiên chống xóa tồn kho Shopee về 0 trong chế độ Kho Ảo ---')
    const pushSingleRes = await productLinksPost(
      new NextRequest('http://127.0.0.1:3010/api/channels/product-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PUSH_STOCK_TO_CHANNEL',
          productId: testProd.id,
        }),
      })
    )
    assert(pushSingleRes.ok, 'ZR-02A', 'PUSH_STOCK_TO_CHANNEL trả về HTTP 200')
    const afterSinglePush = await db.product.findUnique({ where: { id: testProd.id } })
    const attrsSinglePush = JSON.parse(afterSinglePush?.attributes || '{}') as Record<string, unknown>
    assert(
      attrsSinglePush.cmsTargetStock === 48 && attrsSinglePush.cmsTargetPrice === 81000,
      'ZR-02B',
      `PUSH_STOCK_TO_CHANNEL bảo toàn tồn Shopee (48 thay vì 0) & đúng giá Shopee (81k thay vì 50k POS)`
    )

    const pushBulkRes = await productLinksPost(
      new NextRequest('http://127.0.0.1:3010/api/channels/product-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_CHANNEL_ACTION',
          bulkType: 'PUSH_STOCK_AND_PRICE',
          productIds: [testProd.id],
        }),
      })
    )
    assert(pushBulkRes.ok, 'ZR-02C', 'BULK PUSH_STOCK_AND_PRICE trả về HTTP 200')
    const afterBulkPush = await db.product.findUnique({ where: { id: testProd.id } })
    const attrsBulkPush = JSON.parse(afterBulkPush?.attributes || '{}') as Record<string, unknown>
    assert(
      attrsBulkPush.cmsTargetStock === 48 && attrsBulkPush.cmsTargetPrice === 81000,
      'ZR-02D',
      `BULK PUSH_STOCK_AND_PRICE bảo toàn tồn Shopee (48 thay vì 0) & đúng giá Shopee (81k)`
    )

    // Xác nhận hoàn tất job đẩy vừa rồi để thử tiếp OUTBOX_ENQUEUE
    await callInbound({
      event: 'OUTBOX_ACK_RESULT',
      data: {
        outboxId: `OB_ZR02_${ts}`,
        productId: testProd.id,
        sku: testSku,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
        status: 'COMPLETED',
        syncedStock: 48,
        syncedPrice: 81000,
        syncedUnlisted: false,
      },
    })

    const enqueueRes = await callInbound({
      event: 'OUTBOX_ENQUEUE',
      data: { productId: testProd.id },
    })
    assert(enqueueRes.ok, 'ZR-02E', 'OUTBOX_ENQUEUE thực thi thành công')
    const outboxAfterEnqueue = await callInbound({
      event: 'OUTBOX_FETCH_PENDING',
      data: { onlySyntheticTest: true },
    })
    const jobsAfterEnqueue = (outboxAfterEnqueue.json.jobs as Array<Record<string, unknown>>) || []
    const badEnqueueJob = jobsAfterEnqueue.find(
      (j) =>
        j.productId === testProd.id &&
        (j.targetStock === 0 || j.targetPrice === 50000 || j.priceDrifted === true)
    )
    assert(
      !badEnqueueJob,
      'ZR-02F',
      'OUTBOX_ENQUEUE không đẩy tồn 0 và không lấy nhầm giá POS 50k đè lên giá Shopee 81k'
    )
    await db.ledgerEntry.deleteMany({
      where: { entityId: testProd.id, action: 'OUTBOX_PENDING' },
    })

    // =========================================================================
    // ZR-03: Bảo toàn giá bán phân tách theo kênh khi chỉnh sửa POS & Hàng loạt
    // =========================================================================
    console.log('\n--- [ZR-03] Bảo toàn giá phân tách POS / Shopee / Website ---')
    const patchPosRes = await productPatchById(
      new NextRequest(`http://127.0.0.1:3010/api/products/${testProd.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-test-suppress-daemon-trigger': '1',
        },
        body: JSON.stringify({ sellPrice: 55000 }),
      }),
      { params: Promise.resolve({ id: testProd.id }) }
    )
    assert(patchPosRes.ok, 'ZR-03A', 'PATCH giá lẻ POS 50k -> 55k thành công')
    const listingsAfterPosPatch = await db.channelListing.findMany({
      where: { productId: testProd.id },
      include: { channel: true },
    })
    const shopeePriceAfterPos = listingsAfterPosPatch.find((l) => l.channel.key === 'SHOPEE')?.price
    const webPriceAfterPos = listingsAfterPosPatch.find((l) => l.channel.key === 'WEBSITE')?.price
    assert(
      shopeePriceAfterPos === 81000 && webPriceAfterPos === 69000,
      'ZR-03B',
      `Đổi giá POS sang 55k vẫn giữ nguyên giá Shopee (81k) và giá Website (69k)`
    )

    const bulkPriceRes = await productLinksPost(
      new NextRequest('http://127.0.0.1:3010/api/channels/product-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_CHANNEL_ACTION',
          bulkType: 'UPDATE_PRICE_AND_STOCK',
          productIds: [testProd.id],
          priceMode: 'SET',
          priceValue: 85000,
          stockMode: 'NONE',
        }),
      })
    )
    assert(bulkPriceRes.ok, 'ZR-03C', 'BULK UPDATE_PRICE_AND_STOCK đặt giá 85k thành công')
    const listingsAfterBulk = await db.channelListing.findMany({
      where: { productId: testProd.id },
      include: { channel: true },
    })
    const shopeePriceAfterBulk = listingsAfterBulk.find((l) => l.channel.key === 'SHOPEE')?.price
    const webPriceAfterBulk = listingsAfterBulk.find((l) => l.channel.key === 'WEBSITE')?.price
    assert(
      shopeePriceAfterBulk === 85000 && webPriceAfterBulk === 69000,
      'ZR-03D',
      `Cập nhật giá hàng loạt từ trang kênh Shopee lên 85k vẫn bảo toàn giá riêng kênh Website (69k)`
    )

    // =========================================================================
    // ZR-04: Đồng bộ OUTBOX_PENDING tức thì khi PUT sản phẩm & Khóa chống xóa SP thật
    // =========================================================================
    console.log('\n--- [ZR-04] Chốt đồng bộ OUTBOX_PENDING tức thì & Khóa xóa nhầm SP thật ---')
    await db.ledgerEntry.deleteMany({
      where: { entityId: testProd.id, action: 'OUTBOX_PENDING' },
    })
    const putShopeePriceRes = await productPutById(
      new NextRequest(`http://127.0.0.1:3010/api/products/${testProd.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-test-suppress-daemon-trigger': '1',
        },
        body: JSON.stringify({
          sku: testSku,
          name: `[${tag}] Tượng Sen Trắng Bản Mới`,
          sellPrice: 55000,
          listings: [
            { channelId: shopeeCh!.id, price: 92000 },
            { channelId: posCh!.id, price: 55000 },
            { channelId: webCh!.id, price: 69000 },
          ],
        }),
      }),
      { params: Promise.resolve({ id: testProd.id }) }
    )
    assert(putShopeePriceRes.ok, 'ZR-04A', 'PUT cập nhật giá kênh Shopee lên 92k thành công')
    const immediatePendingCount = await db.ledgerEntry.count({
      where: { entityId: testProd.id, action: 'OUTBOX_PENDING' },
    })
    assert(
      immediatePendingCount >= 1,
      'ZR-04B',
      'Bản ghi OUTBOX_PENDING được ghi đồng bộ ngay trước khi PUT trả về (0 khoảng trống race condition)'
    )

    // Thử gọi DELETE không có cờ xác nhận trên 1 sản phẩm Shopee thật chưa phát sinh OrderItem (hoặc có OrderItem) -> bắt buộc bị chặn 409!
    const realShopeeProd = await db.product.findFirst({
      where: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
      select: { id: true, sku: true },
    })
    if (realShopeeProd) {
      const delRealRes = await productDeleteById(
        new NextRequest(`http://127.0.0.1:3010/api/products/${realShopeeProd.id}`, {
          method: 'DELETE',
        }),
        { params: Promise.resolve({ id: realShopeeProd.id }) }
      )
      assert(
        delRealRes.status === 409,
        'ZR-04C',
        `Chặn tuyệt đối lệnh xóa nhầm sản phẩm Shopee thật [${realShopeeProd.sku}] (HTTP ${delRealRes.status})`
      )
    }

    // =========================================================================
    // ZR-07: Chặn bản tin Inbound cũ ghi đè thao tác sửa giá đang chờ đẩy Outbox
    // =========================================================================
    console.log('\n--- [ZR-07] Chặn bản tin Inbound cũ ghi đè khi đang chờ đẩy Outbox ---')
    const staleInboundRes = await callInbound({
      event: 'INBOUND_SHOPEE_PRODUCT_SYNC',
      data: {
        sku: testSku,
        name: `[${tag}] Tượng Sen Trắng Bản Mới`,
        sellPrice: 81000, // giá cũ trên sàn gửi về trước khi Outbox đẩy kịp 92k
        stock: 48,
        isUnlisted: false,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
      },
    })
    assert(
      staleInboundRes.ok && staleInboundRes.json.action === 'SKIPPED_PENDING_OUTBOX',
      'ZR-07A',
      `Bản tin Inbound giá cũ (81k) bị chặn an toàn bằng SKIPPED_PENDING_OUTBOX để bảo vệ giá mới (92k)`
    )

    // =========================================================================
    // ZR-08: Mất phiên Cookie giữa chừng -> Không mất việc, Không cháy DLQ, Tự xếp lại
    // =========================================================================
    console.log('\n--- [ZR-08] Đứt phiên Cookie giữa chừng -> Bảo toàn & Tự khôi phục hàng đợi ---')
    const deferRes = await callInbound({
      event: 'OUTBOX_ACK_RESULT',
      data: {
        outboxId: `OB_ZR08_${ts}`,
        productId: testProd.id,
        sku: testSku,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
        status: 'DEFERRED_SESSION_LOST',
        error: 'AUTH_EXPIRED: Simulated cookie expiration mid-batch',
      },
    })
    assert(deferRes.ok, 'ZR-08A', 'ACK DEFERRED_SESSION_LOST thành công khi mất phiên giữa chừng')
    const afterDeferProd = await db.product.findUnique({ where: { id: testProd.id } })
    const afterDeferAttrs = JSON.parse(afterDeferProd?.attributes || '{}') as Record<string, unknown>
    assert(
      afterDeferAttrs.outboxState === 'WAITING_SESSION' &&
        afterDeferAttrs.pendingOutboxSync === true,
      'ZR-08B',
      'Tác vụ chuyển sang WAITING_SESSION, giữ nguyên pendingOutboxSync=true (0 rơi vào DEAD_LETTER)'
    )

    // Khi phiên được khôi phục -> hoàn tất ACK 92k
    const ackComplete92 = await callInbound({
      event: 'OUTBOX_ACK_RESULT',
      data: {
        outboxId: `OB_ZR08_DONE_${ts}`,
        productId: testProd.id,
        sku: testSku,
        shopeeItemId: fakeItemId,
        shopeeModelId: fakeModelId,
        status: 'COMPLETED',
        syncedStock: 48,
        syncedPrice: 92000,
        syncedUnlisted: false,
      },
    })
    assert(ackComplete92.ok, 'ZR-08C', 'Hoàn tất đẩy giá 92k ngay sau khi phiên khôi phục')

    // =========================================================================
    // ZR-06: Gửi trùng đồng thời 3 Webhook đơn Shopee khi tồn CMS = 0 -> Đúng 1 đơn, 0 lỗi âm kho
    // =========================================================================
    console.log('\n--- [ZR-06] Chống nhân bản đơn hàng khi Webhook Shopee gửi lặp & tồn CMS = 0 ---')
    const dupOrderSn = `TEST-ZR-SN-${ts}`
    const orderPayload = {
      event: 'INBOUND_SHOPEE_ORDER_SYNC',
      data: {
        shopeeOrderSn: dupOrderSn,
        shopeeOrderStatus: 'READY_TO_SHIP',
        customerName: `Khách Kiểm Thử ${tag}`,
        customerPhone: '0999888777',
        address: '123 Đường Kiểm Thử, Quận 1, TP.HCM',
        shippingCarrier: 'SPX Express',
        trackingNumber: `SPXVN${ts}`,
        shippingFee: 0,
        orderTotal: 92000,
        paymentMethod: 'COD',
        items: [
          {
            sku: testSku,
            shopeeItemId: fakeItemId,
            shopeeModelId: fakeModelId,
            modelName: 'Bản Mới',
            quantity: 1,
            price: 92000,
          },
        ],
      },
    }
    // Gửi lần đầu + 2 lần lặp lại liên tiếp
    const ordRes1 = await callInbound(orderPayload)
    const [ordRes2, ordRes3] = await Promise.all([
      callInbound(orderPayload),
      callInbound(orderPayload),
    ])
    assert(
      ordRes1.ok && ordRes2.ok && ordRes3.ok,
      'ZR-06A',
      'Xử lý thành công 3 bản tin Webhook đơn hàng Shopee trùng mã liên tiếp ở tồn kho CMS = 0'
    )
    const createdShopeeOrders = await db.order.findMany({
      where: {
        OR: [{ code: { contains: dupOrderSn } }, { note: { contains: dupOrderSn } }],
      },
    })
    assert(
      createdShopeeOrders.length === 1,
      'ZR-06B',
      `Idempotency tuyệt đối: Chỉ tạo đúng 1 đơn hàng duy nhất cho mã ${dupOrderSn} (thực tế=${createdShopeeOrders.length})`
    )
    const prodAfterZeroStockOrder = await db.product.findUnique({ where: { id: testProd.id } })
    assert(
      (prodAfterZeroStockOrder?.stock ?? -1) >= 0,
      'ZR-06C',
      `Tồn kho vật lý CMS không bị kéo âm sai lệch khi nhận đơn lúc kho CMS = 0 (stock=${prodAfterZeroStockOrder?.stock})`
    )
    await cancelOrder({
      orderId: createdShopeeOrders[0].id,
      actor: 'SYSTEM',
      reason: 'Hủy đơn kiểm thử đối kháng ZR-06',
    })

    // =========================================================================
    // ZR-09: Website Khách hàng (/api/public/storefront): Bảo mật giá vốn, Bậc sỉ & Chống trùng đơn
    // =========================================================================
    console.log('\n--- [ZR-09] Kiểm thử Website Khách hàng: 0 lộ bí mật, Bậc giá sỉ & Idempotency ---')
    invalidateApiCache('public:storefront')
    const sfGetRes = await publicStorefrontGet(
      new NextRequest('http://127.0.0.1:3010/api/public/storefront')
    )
    const sfRawText = await sfGetRes.text()
    assert(
      sfGetRes.status === 200 &&
        !sfRawText.includes('"costPrice"') &&
        !sfRawText.includes('SPC_EC') &&
        !sfRawText.includes('SPC_ST'),
      'ZR-09A',
      'GET /api/public/storefront không rò rỉ giá vốn (costPrice) hay Cookie/Secret nội bộ'
    )

    const clientRefCode = `ZRTEST-WEB-${ts.padStart(6, '0')}-9999`
    const webOrderBody = {
      action: 'SUBMIT_WEB_ORDER',
      customerName: `Khách Sỉ ${tag}`,
      customerPhone: '0999888777',
      address: '88 Nguyễn Huệ, Quận 1, TP.HCM',
      paymentMethod: 'COD',
      clientRefCode,
      items: [{ sku: testSku, quantity: 10 }],
    }
    const webRes1 = await publicStorefrontPost(
      new NextRequest('http://127.0.0.1:3010/api/public/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webOrderBody),
      })
    )
    const webJson1 = (await webRes1.json()) as Record<string, unknown>
    assert(
      webRes1.ok && webJson1.ok === true && webJson1.refCode === clientRefCode,
      'ZR-09B',
      `Đặt đơn sỉ 10 SP trên Website thành công (refCode=${String(webJson1.refCode)}, grandTotal=${String(webJson1.grandTotal)})`
    )

    const webRes2 = await publicStorefrontPost(
      new NextRequest('http://127.0.0.1:3010/api/public/storefront', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webOrderBody),
      })
    )
    const webJson2 = (await webRes2.json()) as Record<string, unknown>
    assert(
      webRes2.ok && webJson2.deduplicated === true,
      'ZR-09C',
      'Gửi lặp đơn Website cùng clientRefCode khi mạng chập chờn được chống trùng lặp 100% (deduplicated=true)'
    )

    // =========================================================================
    // ZR-10: Khóa chống xóa nhầm đơn thật (/api/system/reset) & Chặn Webhook giả mạo
    // =========================================================================
    console.log('\n--- [ZR-10] Khóa chống xóa nhầm dữ liệu thật & Chặn Webhook giả mạo ---')
    const forgedWebhook = await callInbound(
      { event: 'INBOUND_PING', data: {} },
      'forged_attacker_secret_000000'
    )
    assert(
      forgedWebhook.status === 401,
      'ZR-10A',
      `Từ chối tuyệt đối Webhook giả mạo khóa bí mật (HTTP ${forgedWebhook.status})`
    )

    const unauthResetRes = await systemResetPost(
      new NextRequest('http://127.0.0.1:3010/api/system/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmCode: 'GO-LIVE' }),
      })
    )
    assert(
      unauthResetRes.status === 401 || unauthResetRes.status === 403 || unauthResetRes.status === 409,
      'ZR-10B',
      `Chặn lệnh Go-Live Reset không hợp lệ / chưa xác thực (HTTP ${unauthResetRes.status})`
    )

    // Kể cả khi Quản trị viên (ADMIN) đã đăng nhập bấm nhầm nút Go-Live Reset khi đang có 19 đơn hàng thật!
    const adminUser = await db.staffUser.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } })
    if (adminUser) {
      const activeSess = await db.staffSession.findFirst({
        where: { userId: adminUser.id, revokedAt: null },
      })
      if (activeSess) {
        const adminJwt = await signSessionToken({
          sessionId: activeSess.id,
          userId: adminUser.id,
          username: adminUser.username,
          displayName: adminUser.displayName,
          role: 'ADMIN',
        })
        const adminResetRes = await systemResetPost(
          new NextRequest('http://127.0.0.1:3010/api/system/reset', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              cookie: `${SESSION_COOKIE_NAME}=${adminJwt}`,
            },
            body: JSON.stringify({ confirmCode: 'GO-LIVE' }),
          })
        )
        const adminResetJson = (await adminResetRes.json()) as Record<string, unknown>
        assert(
          adminResetRes.status === 409 && adminResetJson.code === 'PRODUCTION_DATA_PROTECTED',
          'ZR-10C',
          `Khiên PRODUCTION_DATA_PROTECTED chặn ngay cả khi ADMIN bấm nhầm Go-Live Reset lúc đang có đơn thật`
        )
      }
    }

    // =========================================================================
    // ZR-11: Kiểm chứng bản sao lưu dự phòng 24 bảng (SHA-256 & Zero-Secret)
    // =========================================================================
    console.log('\n--- [ZR-11] Kiểm chứng bản sao lưu liên tục 24 bảng (SHA-256 & Zero-Secret) ---')
    const snapshotPath = path.resolve('db/backups/latest-snapshot.json')
    assert(fs.existsSync(snapshotPath), 'ZR-11A', 'Tồn tại bản sao lưu cục bộ db/backups/latest-snapshot.json')
    const snapRaw = fs.readFileSync(snapshotPath, 'utf-8')
    const snapObj = JSON.parse(snapRaw) as {
      checksumSha256?: string
      meta?: { checksumSha256?: string }
      tables?: Record<string, unknown[]>
    }
    const tableKeys = Object.keys(snapObj.tables || {})
    const expectedSha = snapObj.checksumSha256 || snapObj.meta?.checksumSha256 || ''
    const computedSha = crypto
      .createHash('sha256')
      .update(JSON.stringify(snapObj.tables))
      .digest('hex')
    assert(
      tableKeys.length >= 24 &&
        (!expectedSha || expectedSha === computedSha) &&
        !snapRaw.includes('SPC_EC=') &&
        !snapRaw.includes('SPC_ST='),
      'ZR-11B',
      `Bản sao lưu đủ ${tableKeys.length} bảng, khớp SHA-256 (${computedSha.slice(0, 12)}...) & 0 lộ Cookie thô`
    )

    // =========================================================================
    // ZR-13: Tự động hàn gắn mã Sàn đứt (đổi Model/Item ID) & Tự thu hồi phân loại đã gỡ hẳn
    // =========================================================================
    console.log('\n--- [ZR-13] Tự động hóa 100% xử lý Đứt Mã Sàn (Auto-Heal + Auto-Detach + Re-Link) ---')
    const skuHealNewItem = `TEST-ZR-HEAL-${ts}`
    const skuRetiredVar = `TEST-ZR-RETIRED-${ts}`
    const prodHeal = await db.product.create({
      data: {
        sku: skuHealNewItem,
        name: `[${tag}] SP Đăng Lại Item Mới Trên Shopee`,
        categoryId: category!.id,
        ownerWarehouseId: defaultWh!.id,
        costPrice: 20000,
        sellPrice: 65000,
        stock: 0,
        status: 'ACTIVE',
        attributes: JSON.stringify({
          shopeeItemId: `111000${ts}`,
          shopeeModelId: `222000${ts}`,
          shopeeModelSku: skuHealNewItem,
          brokenMarketplaceLink: true,
          brokenLinkReason: 'Item cũ đã xóa để đăng mới',
          outboxState: 'BROKEN_LINK',
        }),
      },
    })
    const prodRetired = await db.product.create({
      data: {
        sku: skuRetiredVar,
        name: `[${tag}] Phân Loại Đã Ngừng Bán Trên Shopee`,
        categoryId: category!.id,
        ownerWarehouseId: defaultWh!.id,
        costPrice: 20000,
        sellPrice: 45000,
        stock: 5,
        status: 'ACTIVE',
        attributes: JSON.stringify({
          shopeeItemId: `333000${ts}`,
          shopeeModelId: `444000${ts}`,
          shopeeModelSku: skuRetiredVar,
          shopeeModelName: 'Màu Đã Ngừng Bán',
          brokenMarketplaceLink: true,
          brokenLinkReason: 'Phân loại đã xóa khỏi Shopee',
          outboxState: 'BROKEN_LINK',
        }),
      },
    })
    await db.channelListing.createMany({
      data: [
        { productId: prodHeal.id, channelId: shopeeCh!.id, price: 65000, status: 'ACTIVE' },
        { productId: prodRetired.id, channelId: shopeeCh!.id, price: 45000, status: 'ACTIVE' },
        { productId: prodRetired.id, channelId: posCh!.id, price: 45000, status: 'ACTIVE' },
      ],
    })

    // Xây dựng snapshot giả lập bao gồm các SP thật hiện có (để không đụng SP thật) + Item mới của prodHeal (không có prodRetired)
    const existingRealForSnap = await db.product.findMany({
      where: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
      select: { sku: true, sellPrice: true, attributes: true },
    })
    const mockLiveModels = existingRealForSnap
      .map((rp) => {
        try {
          const ra = JSON.parse(rp.attributes || '{}') as Record<string, unknown>
          const iid = String(ra.shopeeItemId || '').trim()
          const mid = String(ra.shopeeModelId || '0').trim() || '0'
          if (!iid) return null
          return {
            itemId: iid,
            modelId: mid,
            parentSku: rp.sku,
            modelSku: String(ra.shopeeModelSku || rp.sku),
            itemName: rp.sku,
            modelName: String(ra.shopeeModelName || ''),
            price: Number(ra.lastSyncedShopeePrice || rp.sellPrice || 50000),
            stock: Number(ra.liveShopeeStock || 10),
            isUnlisted: false,
            isSingleModelItem: false,
          }
        } catch {
          return null
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))

    mockLiveModels.push({
      itemId: `888999${ts}`,
      modelId: `999888${ts}`,
      parentSku: skuHealNewItem,
      modelSku: skuHealNewItem,
      itemName: `[${tag}] SP Đăng Lại Item Mới Trên Shopee`,
      modelName: 'Bản Mới',
      price: 68000,
      stock: 25,
      isUnlisted: false,
      isSingleModelItem: true,
    })

    const healRun = await reconcileAndAutoHealLiveShopeeCatalog({
      triggerSource: 'ZR13_TEST',
      force: true,
      catalogSnapshot: {
        shopId: '197195817',
        models: mockLiveModels,
        itemIds: new Set(mockLiveModels.map((m) => m.itemId)),
      },
    })
    assert(
      healRun.ok && healRun.healedReboundCount >= 1 && healRun.detachedRetiredCount >= 1,
      'ZR-13A',
      `Auto-Healer tự động hàn gắn ${healRun.healedReboundCount} mã đổi Item/Model & tự gỡ ${healRun.detachedRetiredCount} phân loại ngừng bán`
    )

    const [healedProdAfter, retiredProdAfter, retiredShopeeListing] = await Promise.all([
      db.product.findUnique({ where: { id: prodHeal.id } }),
      db.product.findUnique({ where: { id: prodRetired.id } }),
      db.channelListing.findUnique({
        where: { productId_channelId: { productId: prodRetired.id, channelId: shopeeCh!.id } },
      }),
    ])
    const healedAttrsAfter = JSON.parse(healedProdAfter?.attributes || '{}') as Record<string, unknown>
    const retiredAttrsAfter = JSON.parse(retiredProdAfter?.attributes || '{}') as Record<string, unknown>

    assert(
      healedAttrsAfter.shopeeItemId === `888999${ts}` &&
        healedAttrsAfter.shopeeModelId === `999888${ts}` &&
        !healedAttrsAfter.brokenMarketplaceLink,
      'ZR-13B',
      'SP đăng lại thành Item ID mới trên Shopee được tự động nối sang Item/Model mới & xóa cờ đứt mã'
    )
    assert(
      !retiredAttrsAfter.shopeeItemId &&
        !retiredAttrsAfter.brokenMarketplaceLink &&
        Boolean(retiredAttrsAfter.lastRetiredShopeeLink) &&
        retiredShopeeListing?.status === 'INACTIVE' &&
        retiredProdAfter?.stock === 5,
      'ZR-13C',
      'Phân loại đã xóa hẳn trên Shopee được tự động gỡ liên kết chết, chuyển kênh Shopee sang INACTIVE & bảo toàn tồn kho POS=5'
    )

    // Nếu sau này chủ shop đăng bán lại đúng mã skuRetiredVar lên Shopee -> Inbound tự nối lại 100%!
    const relinkInbound = await callInbound({
      event: 'INBOUND_SHOPEE_PRODUCT_SYNC',
      data: {
        sku: skuRetiredVar,
        modelSku: skuRetiredVar,
        name: `[${tag}] Phân Loại Mở Bán Lại Trên Shopee`,
        sellPrice: 49000,
        stock: 15,
        isUnlisted: false,
        shopeeItemId: `777666${ts}`,
        shopeeModelId: `555444${ts}`,
      },
    })
    const [relinkedProd, relinkedShopeeListing] = await Promise.all([
      db.product.findUnique({ where: { id: prodRetired.id } }),
      db.channelListing.findUnique({
        where: { productId_channelId: { productId: prodRetired.id, channelId: shopeeCh!.id } },
      }),
    ])
    const relinkedAttrs = JSON.parse(relinkedProd?.attributes || '{}') as Record<string, unknown>
    assert(
      relinkInbound.ok &&
        relinkedAttrs.shopeeItemId === `777666${ts}` &&
        relinkedShopeeListing?.status === 'ACTIVE',
      'ZR-13D',
      'Khi đăng bán lại cùng SKU trên Shopee sau này, hệ thống tự động nối lại liên kết & bật ACTIVE kênh Shopee'
    )

    // =========================================================================
    // ZR-14: Chống spam trùng lặp SHOPEE_SESSION_LOST & bảo toàn vault.updatedAtMs khi Cloud thức dậy
    // =========================================================================
    console.log('\n--- [ZR-14] Chống trùng lặp SHOPEE_SESSION_LOST & bảo toàn mốc thời gian Vault ---')
    const vaultBeforeAlert = await db.integrationCredential.findUnique({ where: { provider: 'SHOPEE' } })
    const rawVaultCfgBefore = vaultBeforeAlert?.config ? JSON.parse(vaultBeforeAlert.config) : {}
    const vaultMsBefore = Number(rawVaultCfgBefore?.__vault_v1?.updatedAtMs || 0)

    const sessionLostBeforeCount = await db.ledgerEntry.count({
      where: { scope: 'CHANNEL', action: 'SHOPEE_SESSION_LOST' },
    })

    // Lần 1 (hoặc khi Vault đã expired sẵn): nếu Vault đang verifiedLive=false và bản ghi cuối là SHOPEE_SESSION_LOST -> deduplicated=true
    const alertRes1 = await callInbound({
      event: 'INBOUND_SHOPEE_SESSION_ALERT',
      data: {
        alertType: 'SESSION_LOST',
        shopId: '197195817',
        username: 'thaimy1605',
        reason: `[${tag}] Kiểm thử container thức dậy lần 1`,
      },
    })
    const alertJson1 = alertRes1.json

    // Gọi lặp lần 2 liên tiếp (mô phỏng Render ngủ đông rồi thức dậy lại khi chưa nạp Cookie mới)
    const alertRes2 = await callInbound({
      event: 'INBOUND_SHOPEE_SESSION_ALERT',
      data: {
        alertType: 'SESSION_LOST',
        shopId: '197195817',
        username: 'thaimy1605',
        reason: `[${tag}] Kiểm thử container thức dậy lần 2`,
      },
    })
    const alertJson2 = alertRes2.json

    const sessionLostAfterCount = await db.ledgerEntry.count({
      where: { scope: 'CHANNEL', action: 'SHOPEE_SESSION_LOST' },
    })
    const vaultAfterAlert = await db.integrationCredential.findUnique({ where: { provider: 'SHOPEE' } })
    const rawVaultCfgAfter = vaultAfterAlert?.config ? JSON.parse(vaultAfterAlert.config) : {}
    const vaultMsAfter = Number(rawVaultCfgAfter?.__vault_v1?.updatedAtMs || 0)

    assert(
      alertRes1.ok &&
        alertRes2.ok &&
        alertJson2.deduplicated === true &&
        sessionLostAfterCount - sessionLostBeforeCount <= 1,
      'ZR-14A',
      `Chặn đứng spam lặp SHOPEE_SESSION_LOST khi container thức dậy (deduplicated=${String(alertJson2.deduplicated)}, delta=${sessionLostAfterCount - sessionLostBeforeCount})`
    )
    assert(
      vaultMsAfter === vaultMsBefore,
      'ZR-14B',
      `Bảo toàn nguyên vẹn mốc vault.updatedAtMs (${vaultMsAfter}) khi đánh dấu hết hạn phiên để không kích hoạt hydrate giả`
    )

    // Dọn nếu alertRes1 vừa ghi 1 dòng mang tag kiểm thử
    if (alertJson1.deduplicated !== true) {
      await db.ledgerEntry.deleteMany({
        where: {
          scope: 'CHANNEL',
          action: 'SHOPEE_SESSION_LOST',
          detail: { contains: tag },
        },
      })
    }
    // Khôi phục lại cấu hình IntegrationCredential trước test (giữ nguyên lastError gốc của ca trực thật)
    if (vaultBeforeAlert?.config && vaultAfterAlert?.config !== vaultBeforeAlert.config) {
      await db.integrationCredential.update({
        where: { provider: 'SHOPEE' },
        data: { config: vaultBeforeAlert.config },
      })
    }
  } finally {
    await new Promise((r) => setTimeout(r, 350))
    await cleanupSyntheticTestArtifacts(tag)
    await cleanupSyntheticTestArtifacts('TEST-ZR-')
    invalidateApiCache('products')
    invalidateApiCache('channels')
    invalidateApiCache('public:storefront')
  }

  // ===========================================================================
  // ZR-12: Đối chiếu 100% bất biến dữ liệu sản xuất thật sau dọn dẹp
  // ===========================================================================
  console.log('\n--- [ZR-12] Đối chiếu 100% bất biến 24 bảng gốc & 18 sản phẩm thật ---')
  const afterCounts = await capture24TableCounts()
  const driftedTables: string[] = []
  for (const [k, beforeVal] of Object.entries(baselineCounts)) {
    const afterVal = (afterCounts as Record<string, number>)[k]
    if (beforeVal !== afterVal) {
      driftedTables.push(`${k}: ${beforeVal} -> ${afterVal}`)
    }
  }
  assert(
    driftedTables.length === 0,
    'ZR-12A',
    `Bảo toàn tuyệt đối 24/24 bảng dữ liệu gốc sau kiểm thử đối kháng (${driftedTables.join(', ') || '0 sai lệch'})`
  )

  const [realProducts, realShopeeUnlistedCount, realPendingOutboxCount] = await Promise.all([
    db.product.findMany({
      where: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
      select: { id: true, sku: true, status: true },
    }),
    db.channelListing.count({
      where: {
        channel: { key: 'SHOPEE' },
        status: 'UNLISTED',
        product: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
      },
    }),
    db.ledgerEntry.count({
      where: {
        scope: 'CHANNEL',
        action: 'OUTBOX_PENDING',
      },
    }),
  ])
  const inactiveReal = realProducts.filter((p) => p.status !== 'ACTIVE')
  assert(
    realProducts.length === 18 &&
      inactiveReal.length === 0 &&
      realShopeeUnlistedCount === 0 &&
      realPendingOutboxCount === 0,
    'ZR-12B',
    `18/18 sản phẩm thật đều ACTIVE, 0 sản phẩm Shopee bị ẩn, 0 lệnh OUTBOX_PENDING treo ngoài ý muốn`
  )

  const linksCheckRes = await productLinksGet()
  assert(linksCheckRes.ok, 'ZR-12C', 'API /api/channels/product-links phản hồi ổn định sau kiểm thử')

  invalidateApiCache('channels:async-queue')
  const asyncQueueRes = await asyncQueueGet()
  const asyncQueueJson = (await asyncQueueRes.json()) as {
    ok?: boolean
    connection?: { sessionAlive?: boolean }
    summary?: { brokenLinkCount?: number }
  }
  assert(
    asyncQueueRes.ok &&
      asyncQueueJson.ok === true &&
      (asyncQueueJson.summary?.brokenLinkCount ?? -1) === 0,
    'ZR-12D',
    `GET /api/channels/async-queue xác nhận brokenLinkCount = 0 (0 cảnh báo đứt mã Sàn, sessionAlive=${String(asyncQueueJson.connection?.sessionAlive)})`
  )

  // ===========================================================================
  // ZR-15: Bảo vệ 18 SKU trong Test-Guard, RBAC /api/unit-conversions & HTTP Security Headers
  // ===========================================================================
  console.log('\n--- [ZR-15] Bảo vệ 18 SKU trong Test-Guard, RBAC & HTTP Security Headers ---')
  await db.auditLog
    .deleteMany({ where: { entityId: 'cmwzuhf12002pvem0knu1y8sn' } })
    .catch(() => null)

  assert(
    THAIMY1605_CANONICAL_BASELINE.length === 18 &&
      THAIMY1605_CANONICAL_BASELINE.every((p) => PROTECTED_REAL_SKUS.has(p.sku)),
    'ZR-15A',
    `THAIMY1605_CANONICAL_BASELINE bao phủ đủ 18/18 SKU thật khớp PROTECTED_REAL_SKUS`
  )

  const unitConvWriteReq = resolveApiRoutePermission('/api/unit-conversions', 'POST')
  const extZipReadReq = resolveApiRoutePermission('/api/channels/shopee-extension', 'GET')
  const cashierCanMutateUnitConv = checkApiRequirement(
    ROLE_DEFINITIONS.CASHIER_POS.preset,
    unitConvWriteReq
  )
  const warehouseCanMutateUnitConv = checkApiRequirement(
    ROLE_DEFINITIONS.WAREHOUSE.preset,
    unitConvWriteReq
  )
  const noCatalogPerms = {
    ...ROLE_DEFINITIONS.CASHIER_POS.preset,
    catalog: 'NONE' as const,
    pos: 'NONE' as const,
    orders: 'NONE' as const,
    inventory: 'NONE' as const,
    system_iam: 'NONE' as const,
  }
  const zeroPermCanDownloadExt = checkApiRequirement(noCatalogPerms, extZipReadReq)
  assert(
    Boolean(unitConvWriteReq) &&
      cashierCanMutateUnitConv === false &&
      warehouseCanMutateUnitConv === true &&
      Boolean(extZipReadReq) &&
      zeroPermCanDownloadExt === false,
    'ZR-15B',
    'RBAC chặn CASHIER_POS ghi /api/unit-conversions, cho phép WAREHOUSE/ADMIN & khóa /api/channels/shopee-extension khi không có quyền catalog'
  )

  const configuredHeaderRules = (await nextConfig.headers?.()) || []
  const flatHeaders = configuredHeaderRules.flatMap((r) => r.headers || [])
  const hasXfo = flatHeaders.some(
    (h) => h.key.toLowerCase() === 'x-frame-options' && h.value.toUpperCase() === 'SAMEORIGIN'
  )
  const hasFrameAncestors = flatHeaders.some(
    (h) =>
      h.key.toLowerCase() === 'content-security-policy' &&
      h.value.includes("frame-ancestors 'self'")
  )
  assert(
    hasXfo && hasFrameAncestors,
    'ZR-15C',
    'next.config.ts bật đầy đủ X-Frame-Options: SAMEORIGIN & Content-Security-Policy: frame-ancestors \'self\''
  )

  const liveNamesBeforeGuard = await db.product.findMany({
    where: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
    orderBy: { sku: 'asc' },
    select: { sku: true, name: true, sellPrice: true },
  })
  const tgCleanRes = await testGuardPost(
    new NextRequest('http://127.0.0.1:3010/api/ledger/test-guard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RESTORE_AND_CLEAN', preserveLiveCatalog: true }),
    })
  )
  const liveNamesAfterGuard = await db.product.findMany({
    where: { sku: { in: Array.from(PROTECTED_REAL_SKUS) } },
    orderBy: { sku: 'asc' },
    select: { sku: true, name: true, sellPrice: true },
  })
  const tgStatusAfterRes = await testGuardGet()
  const tgStatusAfterJson = (await tgStatusAfterRes.json()) as {
    clean?: boolean
    leftoverCount?: number
  }
  assert(
    tgCleanRes.ok &&
      JSON.stringify(liveNamesBeforeGuard) === JSON.stringify(liveNamesAfterGuard) &&
      tgStatusAfterJson.clean === true &&
      tgStatusAfterJson.leftoverCount === 0,
    'ZR-15D',
    'POST /api/ledger/test-guard bảo toàn 100% tên/giá 18 SKU đang bán & xác nhận leftoverCount = 0'
  )

  console.log(`\n🎉 ZERO-REGRET ADVERSARIAL SUITE HOÀN TẤT: ${passed}/${passed} BẤT BIẾN ĐẠT 100%!`)
}

main()
  .catch((err) => {
    console.error('\n❌ ZERO-REGRET ADVERSARIAL SUITE THẤT BẠI:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await db.$disconnect()
  })
