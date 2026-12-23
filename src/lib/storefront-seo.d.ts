export function slugifyVietnameseSeo(input: unknown): string
export function stripHashtagsAndCleanText(rawText: unknown): string[]
export function parseStructuredProductInfoSeo(
  rawDesc: unknown,
  prod?: Record<string, unknown> | null
): {
  leads: string[]
  sections: Array<{ title: string; bullets: string[]; paragraphs: string[] }>
  material: string
  dimensions: string
  summary: string
}
export function buildProductSeoSlug(product: Record<string, unknown> | null | undefined): string
export function matchesCollectionRuleSeo(
  prod: Record<string, unknown> | null | undefined,
  col: Record<string, unknown> | null | undefined
): boolean
export interface SeoCategoryHub {
  id: string
  slug: string
  shortName: string
  title: string
  description: string
  imageUrl: string
  products: Array<Record<string, unknown>>
}
export function resolveSeoCategoryHubs(snapshot: Record<string, unknown> | null | undefined): SeoCategoryHub[]
export function buildStorefrontFaqEntries(
  snapshot: Record<string, unknown> | null | undefined
): Array<{ question: string; answer: string }>
export function buildMerchantOfferSubgraph(
  cfg: Record<string, unknown> | null | undefined,
  domain: string,
  priceVnd: number,
  availabilityUrl: string,
  canonicalUrl: string
): Record<string, unknown>
export function generateStorefrontRobotsTxt(domainInput?: string): string
export function generateStorefrontSitemapXml(snapshot: Record<string, unknown> | null | undefined): string
export function generateLlmsTxt(
  snapshot: Record<string, unknown> | null | undefined,
  fullMode?: boolean
): string
export function generateProductSeoPageHtml(
  snapshot: Record<string, unknown>,
  product: Record<string, unknown>,
  allHubs?: SeoCategoryHub[]
): string
export function generateCollectionSeoPageHtml(
  snapshot: Record<string, unknown>,
  hub: SeoCategoryHub
): string
export function generateWholesaleSeoPageHtml(snapshot: Record<string, unknown>): string
export function generateContactSeoPageHtml(snapshot: Record<string, unknown>): string
export function generateArticlesIndexPageHtml(snapshot: Record<string, unknown>): string
export function generateArticleSeoPageHtml(
  snapshot: Record<string, unknown>,
  article: Record<string, unknown>
): string
