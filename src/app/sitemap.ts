import type { MetadataRoute } from 'next'
import { db } from '@/lib/db'
import { getStorefrontConfigForCurrentCms } from '@/lib/storefront-config'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const [{ config }, posts] = await Promise.all([
      getStorefrontConfigForCurrentCms(),
      db.socialPost
        .findMany({
          where: { channel: 'WEBSITE', status: 'PUBLISHED' },
          select: { slug: true, updatedAt: true, publishedAt: true },
          orderBy: { publishedAt: 'desc' },
          take: 100,
        })
        .catch(() => []),
    ])

    const origin = config.customDomain
      ? `https://${config.customDomain}`
      : (config.cmsBackendOrigin || 'https://openvn-cms-pos-backend.onrender.com').replace(
          /\/+$/,
          ''
        )
    const now = new Date()

    const items: MetadataRoute.Sitemap = [
      {
        url: config.customDomain ? `${origin}/` : `${origin}/store`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: 1,
      },
      {
        url: `${(config.cmsBackendOrigin || origin).replace(/\/+$/, '')}/blog`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.8,
      },
    ]

    for (const p of posts) {
      if (!p.slug) continue
      items.push({
        url: `${(config.cmsBackendOrigin || origin).replace(/\/+$/, '')}/blog/${encodeURIComponent(p.slug)}`,
        lastModified: p.updatedAt || p.publishedAt || now,
        changeFrequency: 'monthly',
        priority: 0.7,
      })
    }

    return items
  } catch {
    return [
      {
        url: 'https://bomocdecor.vn/',
        lastModified: new Date(),
        changeFrequency: 'daily',
        priority: 1,
      },
    ]
  }
}
