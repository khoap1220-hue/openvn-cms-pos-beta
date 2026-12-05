import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ensureMaintenanceStateHydrated } from '@/lib/settings'
import { WEBHOOK_EVENTS, ensureIntegrationsSeeded } from '@/lib/webhook-service'
import { ensureWarehousesAndVouchersSeeded } from '@/lib/warehouse-service'

export const dynamic = 'force-dynamic'

// GET /api — OPENVN Retail & Cross-Shop Alliance API Gateway / Health & Discovery
export async function GET() {
  try {
    const [, , maintenance] = await Promise.all([
      ensureWarehousesAndVouchersSeeded(),
      ensureIntegrationsSeeded(),
      ensureMaintenanceStateHydrated(),
    ])

    const [
      productsCount,
      ordersCount,
      warehousesCount,
      partnerShopsCount,
      vouchersCount,
      channelsCount,
    ] = await Promise.all([
      db.product.count({ where: { status: 'ACTIVE' } }),
      db.order.count(),
      db.warehouse.count({ where: { active: true } }),
      db.warehouse.count({ where: { type: 'PARTNER_SHOP', active: true } }),
      db.voucher.count({ where: { active: true } }),
      db.channel.count({ where: { connected: true } }),
    ])

    return NextResponse.json({
      ok: true,
      status: 'healthy',
      service: 'OPENVN Retail, POS & Cross-Shop Alliance API Gateway',
      version: '2.6.0',
      maintenanceMode: maintenance.enabled,
      timestamp: new Date().toISOString(),
      metrics: {
        activeProducts: productsCount,
        totalOrders: ordersCount,
        activeWarehouses: warehousesCount,
        partnerShops: partnerShopsCount,
        activeVouchers: vouchersCount,
        connectedChannels: channelsCount,
      },
      outboundEvents: WEBHOOK_EVENTS,
    })
  } catch (error) {
    console.error('API root health check error:', error)
    return NextResponse.json(
      { ok: false, status: 'degraded', error: 'Database connection check failed' },
      { status: 500 }
    )
  }
}
