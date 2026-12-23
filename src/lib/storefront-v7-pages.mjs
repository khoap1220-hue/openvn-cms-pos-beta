/**
 * Bơ Mộc Decor v7.1 Interactive Experience Pages Generator
 * Generates 5 rich static+client-interactive pages strictly scoped to bomocdecor.vn:
 *  1. /huong-dan-lam-nen-sen/  (4-step DIY lotus candle video + 5-item kit/parts builder)
 *  2. /thu-vien/               (Pinterest-style Idea Library + 4 local clips + 1..500 gift calculator)
 *  3. /hoa-sen/                (Two-tone lotus collection: Nến bơ / Nến sáp / Trang trí + DIY supplies)
 *  4. /goc-thanh-pham/         (Curated workshop showcase + local device preview card builder)
 *  5. /nguyen-lieu/            (7 craft material groups + featured DIY tutorial banner)
 * Zero secrets, zero costPrice, shares live CMS catalog & cart storage key (`openvn_sf_cart_v1_<cid>`).
 */

import {
  buildProductSeoSlug,
  buildSharedSubpageLayoutHtml,
  escapeHtmlSeo,
} from './storefront-seo.mjs'

function extractSafeCatalogPayload(snapshot) {
  const cfg = snapshot?.config || {}
  const products = Array.isArray(snapshot?.products) ? snapshot.products : []
  const safeProds = products
    .filter((p) => p && p.sku && Number(p.retailPrice) > 0)
    .map((p) => ({
      id: String(p.id || ''),
      sku: String(p.sku || '').toUpperCase(),
      name: String(p.cleanTitle || p.name || p.sku),
      variant: String(p.variantLabel || ''),
      price: Math.max(0, Math.round(Number(p.retailPrice) || 0)),
      unit: String(p.unit || 'sp'),
      img: String(p.image || ''),
      slug: buildProductSeoSlug(p),
      type: /nến|tealight/i.test(`${p.cleanTitle || p.name || ''} ${p.sku || ''}`)
        ? 'nen'
        : /khay|đế|chân nến|hoa sen 9cm/i.test(`${p.cleanTitle || p.name || ''} ${p.sku || ''}`)
          ? 'khay'
          : 'hu',
    }))
  const tiers =
    cfg.wholesaleEnabled === false
      ? []
      : (Array.isArray(cfg.wholesaleTiers) ? cfg.wholesaleTiers : [])
          .map((t) => ({
            minQty: Math.max(1, Math.floor(Number(t?.minQty) || 0)),
            discountPercent: Math.max(0, Math.min(90, Number(t?.discountPercent) || 0)),
          }))
          .filter((t) => t.minQty > 0 && t.discountPercent > 0)
          .sort((a, b) => b.minQty - a.minQty)
  const safeCid =
    String(snapshot?.cmsInstanceId || 'default')
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 64) || 'default'
  return {
    cid: safeCid,
    wsEnabled: cfg.wholesaleEnabled !== false,
    tiers,
    products: safeProds,
  }
}

function safeJsonEmbed(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/')
}

function sharedMeta(snapshot) {
  const cfg = snapshot?.config || {}
  return {
    brandName: String(snapshot?.brand?.brandName || 'Bơ Mộc Decor').trim(),
    workshopName: String(snapshot?.brand?.workshopName || 'Xưởng thủ công Bơ Mộc').trim(),
    shopLogoUrl: cfg.banners?.shopLogoUrl || '',
    domain: String(cfg.customDomain || 'bomocdecor.vn').trim(),
    cmsInstanceId: snapshot?.cmsInstanceId || 'default',
    counterDevId: cfg.counterDevId || '',
    counterUtcOffset: cfg.counterUtcOffset ?? 7,
    cmsBackendOrigin: cfg.cmsBackendOrigin || 'https://openvn-cms-pos-backend.onrender.com',
    wsAllowed: !snapshot?.storefrontClosed && cfg.wholesaleEnabled !== false,
    shopeeUrl: cfg.contact?.shopeeUrl || '',
    facebookUrl: cfg.contact?.facebookUrl || '',
    tiktokUrl: cfg.contact?.tiktokUrl || '',
    zaloUrl: /^https:\/\//i.test(String(cfg.contact?.zaloUrl || '').trim())
      ? String(cfg.contact.zaloUrl).trim()
      : '',
  }
}

const SHARED_DIALOG_BASE_CSS = `
  dialog.v7-dlg { border:none; color:var(--text); background:#fffefa; border-radius:18px; padding:0; margin:auto; max-width:94vw; max-height:92dvh; overflow:auto; box-shadow:0 24px 60px rgba(21,33,23,0.3); }
  dialog.v7-dlg::backdrop { background:rgba(21,33,23,0.58); backdrop-filter:blur(3px); }
  .v7-x-btn { width:40px; height:40px; border-radius:50%; border:none; background:#eef1e7; color:var(--brand); cursor:pointer; display:grid; place-items:center; flex-shrink:0; font-size:18px; }
  .v7-x-btn:hover { background:var(--brand); color:#fff; }
  .v7-step { display:inline-flex; align-items:center; border:1px solid #cbd0c2; border-radius:999px; background:#fff; overflow:hidden; }
  .v7-step button { width:36px; height:36px; border:none; background:transparent; color:var(--brand); font-size:19px; cursor:pointer; display:grid; place-items:center; }
  .v7-step button:hover { background:#edf2e7; }
  .v7-step input { width:46px; border:none; text-align:center; background:transparent; font-weight:600; font-size:14.5px; color:var(--brand); -moz-appearance:textfield; }
  .v7-step input::-webkit-inner-spin-button, .v7-step input::-webkit-outer-spin-button { -webkit-appearance:none; margin:0; }
  .v7-toast-bar:not(:empty) { position:fixed; z-index:80; bottom:24px; left:50%; transform:translateX(-50%); background:#1e382d; color:#fff; padding:11px 18px; border-radius:999px; font-size:13.5px; font-weight:500; box-shadow:0 10px 28px rgba(0,0,0,0.24); display:inline-flex; align-items:center; gap:12px; max-width:92vw; }
  .v7-toast-bar a { background:#fff9e9; color:#233f32; padding:5px 12px; border-radius:999px; font-weight:650; font-size:12.5px; white-space:nowrap; }
`

const CRAFT_GROUPS = [
  {
    key: 'nen',
    title: 'Bơ và sáp làm nến',
    text: 'Hỏi về loại bơ thực vật hoặc sáp đúc khuôn phù hợp với mẫu hoa, khối lượng và quy cách gói.',
    pick: ['Bơ làm nến', 'Sáp làm nến'],
    path: 'M4 11h16l-2 8H6zM9 7c0-2 3-5 3-5s3 3 3 5a3 3 0 0 1-6 0Z',
  },
  {
    key: 'bac',
    title: 'Bấc và phụ kiện nến',
    text: 'Hỏi về bấc cotton thuần chay, đế bấc và thanh giữ bấc theo đúng đường kính lòng khuôn.',
    pick: ['Bấc và đế bấc'],
    path: 'M5 9h14v12H5zM12 9V6m-2-2 2-2 2 2M5 13h14',
  },
  {
    key: 'duc',
    title: 'Vật liệu đúc trang trí',
    text: 'Hỏi về cốt thạch cao khoáng phối xi măng trắng chịu nhiệt cho mẫu hoa, hũ và khay decor.',
    pick: ['Vật liệu đúc phù hợp'],
    path: 'M3 8l9-5 9 5-9 5zM3 8v9l9 5 9-5V8m-9 5v9',
  },
  {
    key: 'mau',
    title: 'Màu và hương',
    text: 'Chọn tông màu mộc (vàng bơ, hồng sen, kem, xanh sage). Hỏi thêm về hương nhẹ nếu đúc nến.',
    pick: ['Màu và hương', 'Màu trang trí'],
    path: 'M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13ZM9 15q0 3 3 3',
  },
  {
    key: 'khuon',
    title: 'Khuôn và dụng cụ',
    text: 'Hỏi về khuôn hoa sen silicone dẻo dễ tách cánh, kích thước lòng khuôn và dụng cụ đi kèm.',
    pick: ['Khuôn hoa sen'],
    path: 'M12 20C4 14 10 5 12 3c3 3 8 11 0 17ZM12 20C5 21 2 14 2 9q4 0 6 2m4 9c7 1 10-6 10-11q-4 0-6 2',
  },
  {
    key: 'chen',
    title: 'Chén, hũ và đế',
    text: 'Đối chiếu đường kính hoa sen với lòng hũ Búp Sen, cốc trụ hoặc khay oval tại xưởng.',
    pick: ['Chén hoặc đế'],
    path: 'M2 8c0 7 4 11 10 11s10-4 10-11H2ZM8 21h8',
  },
  {
    key: 'hop',
    title: 'Hộp và phụ kiện gói quà',
    text: 'Hỏi về hộp trong suốt, giấy lót rơm, thiệp giấy nhám và dây gai theo số phần quà (1–500).',
    pick: ['Hộp quà và thiệp'],
    path: 'M3 8h18v5H3zM5 13v8h14v-8M12 8v13M12 8C1 6 8-3 12 8c11-2 4-11 0 0Z',
  },
]

// ============================================================================
// 1. /huong-dan-lam-nen-sen/ — Interactive 4-Step DIY Lotus Candle Guide
// ============================================================================
export function generateDiyLotusCandlePageHtml(snapshot) {
  const meta = sharedMeta(snapshot)
  const canonicalUrl = `https://${meta.domain}/huong-dan-lam-nen-sen/`
  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Thư viện ý tưởng', item: `https://${meta.domain}/thu-vien/` },
          { '@type': 'ListItem', position: 3, name: 'Tự làm nến hoa sen', item: canonicalUrl },
        ],
      },
      {
        '@type': 'HowTo',
        name: 'Tự làm nến hoa sen thủ công 4 bước tại nhà',
        description:
          'Hướng dẫn 4 bước tự đúc nến hoa sen tại nhà: chuẩn bị khuôn, căn giữa bấc, nấu và rót sáp, gỡ từng cánh hoa kèm bảng chọn nguyên liệu trọn bộ hoặc từng món.',
        image: `https://${meta.domain}/sf-v7/img/hoa-sen-hai-mau.jpg`,
        totalTime: 'PT30M',
        supply: [
          { '@type': 'HowToSupply', name: 'Sáp đúc khuôn' },
          { '@type': 'HowToSupply', name: 'Khuôn sen silicone' },
          { '@type': 'HowToSupply', name: 'Bấc nến cotton' },
          { '@type': 'HowToSupply', name: 'Thanh giữ bấc' },
          { '@type': 'HowToSupply', name: 'Màu chuyên dụng cho nến' },
        ],
        step: [
          { '@type': 'HowToStep', position: 1, name: 'Chuẩn bị khuôn', text: 'Chọn sáp đúc khuôn và bấc phù hợp. Lau khuôn thật khô, đặt trên mặt phẳng rồi cân sáp theo dung tích khuôn.' },
          { '@type': 'HowToStep', position: 2, name: 'Căn giữa bấc', text: 'Luồn bấc qua lỗ ở tâm khuôn, bịt kín quanh lỗ và đặt thanh giữ ngang miệng khuôn để bấc đứng thẳng.' },
          { '@type': 'HowToStep', position: 3, name: 'Nấu và rót sáp', text: 'Đun cách thủy có giám sát, dùng nhiệt kế, pha màu theo chỉ dẫn rồi rót chậm giữ bấc ở giữa.' },
          { '@type': 'HowToStep', position: 4, name: 'Gỡ từng cánh', text: 'Đợi sáp nguội cứng hoàn toàn, tháo thanh giữ, đỡ đế nến và tách nhẹ khuôn khỏi từng cánh hoa.' },
        ],
      },
    ],
  }

  const extraHeadCss = `
    ${SHARED_DIALOG_BASE_CSS}
    .ls-grid, .ls-more { display:grid; grid-template-columns:minmax(0,1.52fr) minmax(350px,1fr); gap:clamp(24px,3.2vw,56px); align-items:start; }
    .ls-head { display:flex; align-items:flex-end; justify-content:space-between; gap:14px; margin-bottom:18px; }
    .ls-head h1 { font-size:clamp(30px,3.4vw,54px); line-height:1.12; margin:0; }
    .ls-head h1 em { font-style:italic; font-weight:400; color:#995633; }
    #keepLesson { border:1px solid #cccfc1; background:#fff; display:inline-flex; gap:7px; align-items:center; padding:9px 16px; border-radius:999px; font-size:14px; font-weight:500; color:var(--brand); cursor:pointer; white-space:nowrap; }
    #keepLesson[aria-pressed="true"], #keepLesson:hover { background:#eef1e7; border-color:var(--brand); }
    #keepLesson[aria-pressed="true"] svg { fill:var(--brand); }
    .ls-frame { aspect-ratio:1.6; position:relative; border-radius:18px; overflow:hidden; background:#262818; }
    .ls-frame video { width:100%; height:100%; display:block; object-fit:cover; }
    #startFilm { position:absolute; inset:0; width:100%; height:100%; border:none; cursor:pointer; background:url("/sf-v7/img/hero-duc-sen.jpg") left 85% / 203% auto no-repeat; display:block; }
    #startFilm::after { content:""; position:absolute; inset:0; background:linear-gradient(150deg,rgba(54,26,6,0.22),transparent 38%),linear-gradient(0deg,rgba(43,29,18,0.5),transparent 36%); }
    #startFilm[hidden] { display:none; }
    .ls-play-btn { position:absolute; z-index:2; top:50%; left:50%; transform:translate(-50%,-50%); width:clamp(64px,5.4vw,92px); height:clamp(64px,5.4vw,92px); border-radius:50%; background:rgba(255,254,248,0.95); color:var(--brand); display:grid; place-items:center; box-shadow:0 0 0 8px rgba(255,255,255,0.28),0 6px 20px rgba(53,39,28,0.22); transition:transform .2s; }
    #startFilm:hover .ls-play-btn { transform:translate(-50%,-50%) scale(1.07); }
    .ls-badge-top { position:absolute; z-index:2; left:16px; top:16px; background:rgba(255,254,248,0.95); color:var(--brand); border-radius:999px; padding:6px 12px; font-size:12.5px; font-weight:500; }
    .ls-badge-time { position:absolute; z-index:2; right:16px; bottom:16px; background:rgba(35,35,26,0.84); color:#fff; border-radius:999px; padding:6px 12px; font-size:12.5px; font-weight:500; font-variant-numeric:tabular-nums; }
    #seeRealBtn { position:absolute; z-index:3; left:16px; bottom:12px; min-height:40px; border:none; background:rgba(24,26,20,0.48); backdrop-filter:blur(6px); color:#fff; border-radius:999px; padding:0 14px; font-size:13.5px; font-weight:500; display:inline-flex; align-items:center; gap:7px; cursor:pointer; }
    #seeRealBtn:hover { background:rgba(35,63,50,0.9); }
    #startFilm[hidden] ~ #seeRealBtn { display:none; }
    .ls-note { font-size:12.5px; color:var(--muted); margin-top:10px; }
    .ls-chap-head { display:flex; align-items:center; justify-content:space-between; gap:10px; margin:24px 0 14px; }
    .ls-chap-head h2 { margin:0; font-size:clamp(22px,1.9vw,30px); }
    #stepProgress { font-size:13px; color:var(--brown); font-weight:600; }
    .ls-chaps { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; }
    .ls-chap-btn { border:none; background:transparent; text-align:left; cursor:pointer; color:#49513f; font-size:13.5px; font-weight:500; padding:0; }
    .ls-scene { display:block; position:relative; aspect-ratio:1.58; border-radius:10px; margin-bottom:8px; background-image:url("/sf-v7/img/hero-duc-sen.jpg"); background-repeat:no-repeat; background-size:203% auto; transition:outline .15s; }
    .ls-scene.s0 { background-position:0 18%; } .ls-scene.s1 { background-position:100% 17%; }
    .ls-scene.s2 { background-position:0 89%; } .ls-scene.s3 { background-position:100% 86%; }
    .ls-scene small { position:absolute; right:6px; bottom:6px; background:rgba(36,34,27,0.82); color:#fff; border-radius:5px; font-size:11px; padding:2px 6px; font-variant-numeric:tabular-nums; }
    .ls-chap-btn[aria-pressed="true"] .ls-scene, .ls-chap-btn:hover .ls-scene { outline:2px solid var(--brand); outline-offset:3px; }
    .ls-chap-btn[aria-pressed="true"] { color:var(--brown); font-weight:600; }
    #stepInfo { padding:16px 18px; background:#f6f0e6; border-radius:12px; margin-top:16px; font-size:14px; }
    #stepInfo strong { display:block; font-size:15px; color:#75402c; margin-bottom:4px; }
    #stepInfo p { color:#474b41; line-height:1.65; }
    #kitPanel { background:#fff; border:1px solid #dedfd4; border-radius:19px; padding:clamp(18px,1.9vw,30px); box-shadow:0 6px 30px rgba(70,58,34,0.06); position:sticky; top:94px; }
    .kit-head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    .kit-head h2 { margin:0; font-size:clamp(21px,1.8vw,28px); }
    .kit-badge { background:#f0f2e8; color:var(--brand); font-size:12px; font-weight:600; padding:5px 11px; border-radius:999px; white-space:nowrap; }
    .kit-modes { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:16px 0 10px; }
    .kit-modes button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px; border:1px solid #dedfd4; border-radius:10px; background:var(--bg); font-size:14px; font-weight:500; color:var(--brand); cursor:pointer; }
    .kit-modes button[aria-pressed="true"] { background:var(--brand); color:#fff; border-color:var(--brand); }
    #modeHelp { font-size:13px; color:var(--muted); margin-bottom:8px; }
    .mat-row { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 0; border-bottom:1px solid #ebeae2; }
    .mat-row label { display:flex; align-items:center; gap:11px; flex:1; font-size:14.5px; font-weight:500; color:#283428; cursor:pointer; }
    .mat-row small { display:block; font-weight:400; font-size:12px; color:var(--muted); margin-top:1px; }
    .mat-row input[type="checkbox"] { width:18px; height:18px; accent-color:var(--brand); flex-shrink:0; }
    #kitPanel[data-mode="kit"] .mat-row input[type="checkbox"] { display:none; }
    .mat-sample { width:46px; height:46px; border-radius:10px; flex-shrink:0; background-image:url("/sf-v7/img/hero-duc-sen.jpg"); background-repeat:no-repeat; }
    .mat-sample.wax { background-size:505%; background-position:28% 6%; }
    .mat-sample.mold { background-size:409%; background-position:2% 24%; }
    .mat-sample.wick { background-size:720%; background-position:36% 30%; }
    .mat-sample.bar { background-size:510%; background-position:81% 10%; }
    .mat-sample.dye { background-image:url("/sf-v7/img/hoa-sen-hai-mau.jpg"); background-size:430%; background-position:66% 45%; }
    #kitPanel[data-tint="pink"] .mat-sample.dye { background-position:12% 23%; }
    .mat-row.in-use:not(.off) .mat-sample { outline:2px solid #ba7747; outline-offset:2px; }
    .mat-row.off .mat-sample { opacity:.48; }
    .mat-row.off label { color:#7a7f74; }
    .mat-check { width:24px; height:24px; border-radius:50%; background:#eef1e7; color:var(--brand); display:grid; place-items:center; flex-shrink:0; }
    .kit-line { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:14px; font-size:14px; font-weight:500; color:var(--brand); }
    .tint-btns { display:flex; gap:8px; }
    .tint-btns button { display:inline-flex; align-items:center; gap:6px; padding:7px 13px; border:1px solid #dedfd4; border-radius:999px; background:#fff; font-size:13px; cursor:pointer; }
    .tint-btns button i { width:14px; height:14px; border-radius:50%; display:inline-block; background:#f5bf33; }
    .tint-btns button + button i { background:#de7197; }
    .tint-btns button[aria-pressed="true"] { border-color:var(--brand); background:#f4f6ee; font-weight:600; }
    #openReview { width:100%; min-height:50px; border-radius:999px; margin-top:18px; }
    .ls-more { padding-top:34px; border-top:1px solid #dedfd4; margin-top:38px; margin-bottom:18px; }
    .ls-finished { background:#f9f1e4; border-radius:16px; display:grid; grid-template-columns:38% 1fr; overflow:hidden; align-items:center; }
    .ls-finished img { width:100%; height:100%; object-fit:cover; display:block; }
    .ls-finished > div { padding:22px 20px; }
    .ls-finished h2 { margin:6px 0 12px; font-size:24px; }
    .ls-finished a { color:var(--brown); font-weight:600; font-size:14px; text-decoration:underline; text-underline-offset:4px; }
    #finishedDlg { width:min(94vw,560px); }
    #finishedDlg img { width:100%; max-height:74dvh; object-fit:contain; display:block; background:#1c1e18; }
    #buyCheckDlg { width:min(94vw,470px); padding:24px; }
    .rev-box { background:#f0f3e9; border-radius:12px; padding:14px 16px; margin:14px 0; }
    .rev-row { display:flex; justify-content:space-between; gap:10px; border-top:1px solid #d9dfcd; padding:7px 0; font-size:14px; color:var(--brand); }
    #buyCheckDlg textarea { width:100%; border:1px solid #cecfc3; border-radius:9px; padding:10px; margin-top:7px; font-size:14px; resize:vertical; background:#fff; }
    @media (max-width:960px) {
      .ls-grid, .ls-more { grid-template-columns:1fr; }
      #kitPanel { position:static; }
    }
    @media (max-width:560px) {
      .ls-chaps { gap:8px; }
      .ls-chap-btn { font-size:11.5px; }
      .ls-scene { aspect-ratio:1.08; }
      .ls-finished { grid-template-columns:1fr; }
      .ls-finished img { max-height:220px; }
    }
  `

  const bodyContentHtml = `
    <div class="ls-grid">
      <article>
        <div class="ls-head">
          <div>
            <div class="over-eyebrow">Cùng làm tại nhà</div>
            <h1>Tự làm nến <em>hoa sen</em></h1>
          </div>
          <button type="button" id="keepLesson" aria-pressed="false" aria-label="Lưu hướng dẫn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14v18l-7-5-7 5Z"/></svg>
            <span>Lưu</span>
          </button>
        </div>

        <div class="ls-frame">
          <video id="film" controls playsinline preload="metadata" poster="/sf-v7/img/poster-lam-nen-sen.jpg" aria-label="Clip minh họa bốn bước làm nến hoa sen" src="/sf-v7/clip/lam-nen-sen.mp4"></video>
          <button type="button" id="startFilm" aria-label="Phát clip hướng dẫn làm nến hoa sen">
            <span class="ls-play-btn"><svg width="28" height="28" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.8Q6 2.2 7.6 3L21 11.2Q22.4 12 21 12.8L7.6 21Q6 21.8 6 20.2Z"/></svg></span>
            <span class="ls-badge-top">Clip minh họa</span>
            <span class="ls-badge-time" id="runtime">00:48</span>
          </button>
          <button type="button" id="seeRealBtn" aria-haspopup="dialog">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16v14H4zM4 17l5-5 4 4 2-2 5 5M17 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z"/></svg>
            <span>Xem mẫu thật</span>
          </button>
        </div>
        <p class="ls-note">Clip minh họa cách đúc nến một màu (48 giây). Mẫu thật của xưởng có hai tông vàng trắng &amp; hồng trắng.</p>

        <div class="ls-chap-head">
          <h2>4 bước thực hiện</h2>
          <span id="stepProgress">Bước 1 / 4</span>
        </div>
        <div class="ls-chaps" id="chapters" aria-label="Chuyển tới bước trong clip"></div>
        <div id="stepInfo"></div>
      </article>

      <aside id="kitPanel" data-mode="kit" data-tint="yellow" aria-labelledby="kitHeading">
        <div class="kit-head">
          <h2 id="kitHeading">Nguyên liệu &amp; dụng cụ</h2>
          <span class="kit-badge" id="kitBadge">5 món</span>
        </div>
        <div class="kit-modes" role="group" aria-label="Cách chọn nguyên liệu">
          <button type="button" data-buy="kit" aria-pressed="true">Trọn bộ</button>
          <button type="button" data-buy="parts" aria-pressed="false">Từng món</button>
        </div>
        <p id="modeHelp">Bạn chuẩn bị thêm dụng cụ nấu sáp.</p>
        <div id="materialsList"></div>

        <div class="kit-line" id="tintRow">
          <span>Màu nến</span>
          <div class="tint-btns">
            <button type="button" data-color="Vàng" aria-pressed="true"><i></i>Vàng</button>
            <button type="button" data-color="Hồng" aria-pressed="false"><i></i>Hồng</button>
          </div>
        </div>
        <div class="kit-line" id="boxRow">
          <label for="kitBoxes">Số bộ</label>
          <div class="v7-step">
            <button type="button" id="boxDec" aria-label="Giảm 1 bộ">−</button>
            <input type="number" id="kitBoxes" min="1" max="99" value="1" />
            <button type="button" id="boxInc" aria-label="Tăng 1 bộ">+</button>
          </div>
        </div>
        <div class="kit-line" id="partsRow" hidden>
          <span id="nSelected">Đã chọn 5 / 5 món</span>
          <button type="button" id="resetChoices" style="border:none;background:transparent;color:var(--brown);font-size:13px;font-weight:600;cursor:pointer;">Bỏ chọn tất cả</button>
        </div>

        <button type="button" id="openReview" class="btn btn-pri">Hỏi giá trọn bộ</button>
        <p class="ls-note" style="text-align:center;">Bạn có thể xem lại, sao chép hoặc tải danh sách trước khi gửi xưởng.</p>
      </aside>
    </div>

    <section class="ls-more">
      <div>
        <h2 style="margin-top:0;">Trước khi bắt đầu</h2>
        <p style="color:var(--muted);font-size:14.5px;margin-bottom:14px;">Chuẩn bị riêng cân, ca rót, nhiệt kế và dụng cụ đun cách thủy. Dùng khuôn sạch, khô trên mặt phẳng chịu nhiệt. Dụng cụ nấu sáp cần dùng riêng với đồ nấu ăn.</p>
        <details class="faq" open>
          <summary>Cần bao nhiêu sáp cho mỗi bông?</summary>
          <p>Lượng sáp tùy dung tích khuôn và loại sáp (sáp bơ thực vật hay sáp tạo hình). Hãy báo kích thước khuôn và số bông dự định làm để xưởng tư vấn định lượng chính xác.</p>
        </details>
        <details class="faq">
          <summary>Làm sao để đúc nến an toàn tại nhà?</summary>
          <p>Giữ trẻ nhỏ và vật nuôi tránh xa khu vực nấu sáp. Luôn trông chừng khi đun cách thủy, không để nước rơi vào sáp nóng, theo dõi nhiệt độ rót và đặt nến trên đế chịu nhiệt khi đốt.</p>
        </details>
        <details class="faq">
          <summary>Xem toàn bộ hướng dẫn 4 bước bằng chữ</summary>
          <ol id="transcriptList" style="padding-left:20px;margin-top:10px;color:var(--muted);font-size:14px;display:grid;gap:8px;"></ol>
        </details>
      </div>
      <div class="ls-finished">
        <img src="/sf-v7/img/hoa-sen-hai-mau.jpg" loading="lazy" alt="Mẫu nến hoa sen hai tông vàng trắng và hồng trắng làm sẵn tại xưởng" />
        <div>
          <div class="over-eyebrow">Thành phẩm</div>
          <h2>Thích hoa sen làm sẵn?</h2>
          <p style="font-size:13.5px;color:var(--muted);margin-bottom:14px;">Chọn nến bơ, nến sáp hoặc hoa sen trang trí đúc sẵn hai màu từ xưởng Bơ Mộc.</p>
          <a href="/hoa-sen/?loai=sap">Xem các dòng hoa sen →</a>
        </div>
      </div>
    </section>

    <dialog id="finishedDlg" class="v7-dlg" aria-label="Ảnh thật nến hoa sen tại xưởng">
      <div style="position:relative;">
        <button type="button" id="closeFinished" class="v7-x-btn" aria-label="Đóng ảnh" style="position:absolute;right:12px;top:12px;">✕</button>
        <img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="Nến hoa sen hai tông vàng trắng và hồng trắng trong chén trong suốt" />
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;gap:12px;flex-wrap:wrap;font-size:14px;">
        <span>Ảnh thật từ xưởng Bơ Mộc Decor</span>
        <a href="/hoa-sen/?loai=sap" style="color:var(--brown);font-weight:600;text-decoration:underline;">Xem nến làm sẵn →</a>
      </div>
    </dialog>

    <dialog id="buyCheckDlg" class="v7-dlg" role="dialog" aria-modal="true" aria-label="Danh sách hỏi mua nguyên liệu">
      <div class="kit-head">
        <h2 style="font-size:24px;">Danh sách hỏi mua</h2>
        <button type="button" id="closeBuyCheck" class="v7-x-btn" aria-label="Đóng danh sách">✕</button>
      </div>
      <div class="rev-box" id="reviewItems"></div>
      <label for="kitExtras" style="font-size:13.5px;font-weight:600;color:var(--brand);">Ghi chú cho xưởng <small style="font-weight:400;color:var(--muted);">(tùy chọn)</small></label>
      <textarea id="kitExtras" maxlength="420" rows="3" placeholder="Ví dụ: Mình muốn làm 10 bông, nhờ xưởng tư vấn lượng sáp phù hợp."></textarea>
      <p style="font-size:12.5px;color:var(--muted);margin:10px 0 12px;">Sao chép danh sách rồi gửi trực tiếp qua trang liên hệ hoặc Zalo/Shopee của xưởng để nhận báo giá.</p>
      <button type="button" id="copyKitBtn" class="btn btn-pri" style="width:100%;">Sao chép danh sách</button>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:14px;font-size:13.5px;font-weight:600;color:var(--brown);">
        <button type="button" id="downloadKitBtn" style="border:none;background:transparent;color:var(--brown);font-weight:600;cursor:pointer;text-decoration:underline;">Tải tệp .txt</button>
        ${meta.zaloUrl ? `<a href="${escapeHtmlSeo(meta.zaloUrl)}" target="_blank" rel="noopener noreferrer" style="color:#0068ff;text-decoration:underline;">Nhắn Zalo gửi xưởng ↗</a>` : ''}
        <a href="/?tab=CONTACT" style="text-decoration:underline;">Gửi tin nhắn cho xưởng →</a>
      </div>
      <div id="reviewStatus" role="status" style="font-size:13px;color:var(--brand);margin-top:10px;"></div>
    </dialog>
    <div id="lessonToast" class="v7-toast-bar" role="status"></div>
  `

  const extraBodyScript = `<script>
  (function(){
    var chapters = [
      [0, 'Chuẩn bị', 'Chuẩn bị khuôn', 'Chọn sáp đúc khuôn và bấc phù hợp. Lau khuôn thật khô, đặt trên mặt phẳng rồi cân sáp theo dung tích khuôn.', ['mold','wax']],
      [12, 'Căn bấc', 'Căn giữa bấc', 'Luồn bấc qua lỗ ở tâm khuôn, bịt kín quanh lỗ theo hướng dẫn của khuôn. Đặt thanh giữ ngang miệng khuôn để bấc đứng thẳng.', ['wick','bar']],
      [24, 'Rót sáp', 'Nấu và rót sáp', 'Đun cách thủy có giám sát. Dùng nhiệt kế, pha màu theo chỉ dẫn. Chờ đúng nhiệt độ rót rồi rót chậm, giữ bấc ở giữa.', ['wax','dye']],
      [36, 'Gỡ khuôn', 'Gỡ từng cánh', 'Đợi sáp nguội và cứng hoàn toàn. Tháo thanh giữ, đỡ đế nến và tách nhẹ khuôn khỏi từng cánh. Tránh kéo bấc.', ['mold']]
    ];
    var goods = [
      ['wax', 'Sáp đúc khuôn', 'Dành cho nến tạo hình', 'gói'],
      ['mold', 'Khuôn sen silicone', 'Tạo hình cánh hoa', 'khuôn'],
      ['wick', 'Bấc nến', 'Chọn cỡ theo khuôn', 'gói'],
      ['bar', 'Thanh giữ bấc', 'Giữ bấc đứng giữa khuôn', 'thanh'],
      ['dye', 'Màu chuyên dụng cho nến', 'Chọn màu bên dưới', 'gói']
    ];
    var film = document.getElementById('film');
    var startBtn = document.getElementById('startFilm');
    var chapBox = document.getElementById('chapters');
    var transBox = document.getElementById('transcriptList');
    var stepProg = document.getElementById('stepProgress');
    var stepInfo = document.getElementById('stepInfo');
    var toastEl = document.getElementById('lessonToast');
    var toastTimer = null;
    var activeIdx = -1;
    function say(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function() { toastEl.textContent = ''; }, 2800);
    }
    function fmtClock(sec) {
      var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    function updateStep() {
      var t = (film && Number.isFinite(film.currentTime)) ? film.currentTime : 0;
      var idx = 0;
      for (var i = 0; i < chapters.length; i++) { if (t >= chapters[i][0]) idx = i; }
      if (idx === activeIdx) return;
      activeIdx = idx;
      var inUse = chapters[idx][4];
      var rows = document.querySelectorAll('.mat-row');
      for (var r = 0; r < rows.length; r++) {
        rows[r].classList.toggle('in-use', inUse.indexOf(rows[r].getAttribute('data-key')) >= 0);
      }
      var btns = document.querySelectorAll('.ls-chap-btn');
      for (var b = 0; b < btns.length; b++) { btns[b].setAttribute('aria-pressed', b === idx ? 'true' : 'false'); }
      if (stepProg) stepProg.textContent = 'Bước ' + (idx + 1) + ' / ' + chapters.length;
      if (stepInfo) stepInfo.innerHTML = '<strong>' + chapters[idx][2] + '</strong><p>' + chapters[idx][3] + '</p>';
    }
    function playAt(sec) {
      if (!film) return;
      if (startBtn) startBtn.hidden = true;
      var seekAndPlay = function() {
        if (sec > 0 || film.currentTime > 0.1) {
          try { film.currentTime = sec; } catch (e) {}
        }
        updateStep();
        var p = film.play();
        if (p && p.catch) p.catch(function() { say('Nhấn phát trên khung video để tiếp tục.'); });
      };
      if (sec > 0 && film.readyState < 1) {
        film.addEventListener('loadedmetadata', seekAndPlay, { once: true });
        try { film.load(); } catch (e) { seekAndPlay(); }
        return;
      }
      seekAndPlay();
    }
    if (chapBox) {
      chapBox.innerHTML = chapters.map(function(c, i) {
        return '<button type="button" class="ls-chap-btn" data-chap="' + i + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '"><span class="ls-scene s' + i + '"><small>' + fmtClock(c[0]) + '</small></span><span>' + (i + 1) + '. ' + c[1] + '</span></button>';
      }).join('');
      chapBox.addEventListener('click', function(ev) {
        var btn = ev.target.closest('[data-chap]');
        if (!btn) return;
        var idx = Number(btn.getAttribute('data-chap')) || 0;
        playAt(chapters[idx][0]);
      });
    }
    if (transBox) {
      transBox.innerHTML = chapters.map(function(c) { return '<li><strong>' + c[2] + ':</strong> ' + c[3] + '</li>'; }).join('');
    }
    if (startBtn) startBtn.addEventListener('click', function() { playAt(0); });
    if (film) {
      film.addEventListener('loadedmetadata', function() {
        var rt = document.getElementById('runtime');
        if (rt && Number.isFinite(film.duration)) rt.textContent = fmtClock(film.duration);
      });
      film.addEventListener('play', function() { if (startBtn) startBtn.hidden = true; activeIdx = -1; updateStep(); });
      film.addEventListener('timeupdate', updateStep);
      film.addEventListener('seeked', updateStep);
    }
    var finDlg = document.getElementById('finishedDlg');
    var seeReal = document.getElementById('seeRealBtn');
    var closeFin = document.getElementById('closeFinished');
    if (seeReal && finDlg) seeReal.addEventListener('click', function() { finDlg.showModal(); });
    if (closeFin && finDlg) closeFin.addEventListener('click', function() { finDlg.close(); });
    if (finDlg) finDlg.addEventListener('click', function(e) { if (e.target === finDlg) finDlg.close(); });

    var saveKey = 'bo-moc-ideas-v1';
    var saveBtn = document.getElementById('keepLesson');
    function getSaved() { try { return JSON.parse(localStorage.getItem(saveKey) || '[]'); } catch (e) { return []; } }
    function syncSaveBtn() {
      if (!saveBtn) return;
      var arr = getSaved();
      var on = arr.indexOf('lam-nen-sen') >= 0;
      saveBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var sp = saveBtn.querySelector('span');
      if (sp) sp.textContent = on ? 'Đã lưu' : 'Lưu';
      if (window.__syncSubBadges) window.__syncSubBadges();
    }
    if (saveBtn) {
      saveBtn.addEventListener('click', function() {
        var arr = getSaved();
        var i = arr.indexOf('lam-nen-sen');
        if (i >= 0) { arr.splice(i, 1); say('Đã bỏ lưu hướng dẫn'); }
        else { arr.push('lam-nen-sen'); say('Đã lưu hướng dẫn vào Ý tưởng đã lưu'); }
        try { localStorage.setItem(saveKey, JSON.stringify(arr)); } catch (e) {}
        syncSaveBtn();
      });
    }
    syncSaveBtn();

    var whole = true, tint = 'Vàng';
    var state = goods.map(function() { return { on: true, qty: 1 }; });
    var panel = document.getElementById('kitPanel');
    var matBox = document.getElementById('materialsList');
    var boxesInp = document.getElementById('kitBoxes');
    function clampInt(v, max) { var n = Math.floor(Number(v) || 1); return Math.max(1, Math.min(max || 99, n)); }
    function selectedItems() {
      var out = [];
      for (var i = 0; i < goods.length; i++) {
        if (whole || state[i].on) {
          out.push({ key: goods[i][0], name: goods[i][1] + (goods[i][0] === 'dye' ? ' · ' + tint : ''), count: state[i].qty, unit: goods[i][3] });
        }
      }
      return out;
    }
    if (matBox) {
      matBox.innerHTML = goods.map(function(g, i) {
        return '<div class="mat-row" data-key="' + g[0] + '" data-idx="' + i + '">' +
          '<label><input type="checkbox" checked /><span class="mat-sample ' + g[0] + '" aria-hidden="true"></span><span>' + g[1] + '<small>' + g[2] + '</small></span></label>' +
          '<span class="mat-check" aria-hidden="true">✓</span>' +
          '<div class="v7-step mat-qty" hidden><button type="button" data-qdelta="-1" aria-label="Giảm">−</button><input type="number" min="1" max="99" value="1" /><button type="button" data-qdelta="1" aria-label="Tăng">+</button></div>' +
        '</div>';
      }).join('');
      matBox.addEventListener('change', function(ev) {
        var row = ev.target.closest('.mat-row');
        if (!row) return;
        var idx = Number(row.getAttribute('data-idx'));
        if (ev.target.type === 'checkbox') state[idx].on = ev.target.checked;
        if (ev.target.type === 'number') { state[idx].qty = clampInt(ev.target.value, 99); ev.target.value = state[idx].qty; }
        refreshKit();
      });
      matBox.addEventListener('click', function(ev) {
        var b = ev.target.closest('[data-qdelta]');
        if (!b) return;
        var row = b.closest('.mat-row');
        var idx = Number(row.getAttribute('data-idx'));
        state[idx].qty = clampInt(state[idx].qty + Number(b.getAttribute('data-qdelta')), 99);
        row.querySelector('input[type="number"]').value = state[idx].qty;
        refreshKit();
      });
    }
    function refreshKit() {
      var sel = selectedItems();
      var n = sel.length;
      if (panel) {
        panel.setAttribute('data-mode', whole ? 'kit' : 'parts');
        panel.setAttribute('data-tint', tint === 'Vàng' ? 'yellow' : 'pink');
      }
      var badge = document.getElementById('kitBadge');
      if (badge) badge.textContent = n + ' món';
      var boxR = document.getElementById('boxRow');
      var partsR = document.getElementById('partsRow');
      var tintR = document.getElementById('tintRow');
      if (boxR) boxR.hidden = !whole;
      if (partsR) partsR.hidden = whole;
      if (tintR) tintR.hidden = !whole && !state[4].on;
      var mh = document.getElementById('modeHelp');
      if (mh) mh.textContent = whole ? 'Bạn chuẩn bị thêm dụng cụ nấu sáp.' : 'Bỏ chọn món đã có, điều chỉnh số lượng cần mua.';
      var ns = document.getElementById('nSelected');
      if (ns) ns.textContent = 'Đã chọn ' + n + ' / 5 món';
      var rc = document.getElementById('resetChoices');
      if (rc) rc.textContent = n ? 'Bỏ chọn tất cả' : 'Chọn tất cả';
      var modeBtns = document.querySelectorAll('[data-buy]');
      for (var i = 0; i < modeBtns.length; i++) modeBtns[i].setAttribute('aria-pressed', (modeBtns[i].getAttribute('data-buy') === 'kit') === whole ? 'true' : 'false');
      var colBtns = document.querySelectorAll('[data-color]');
      for (var c = 0; c < colBtns.length; c++) colBtns[c].setAttribute('aria-pressed', colBtns[c].getAttribute('data-color') === tint ? 'true' : 'false');
      var rows = document.querySelectorAll('.mat-row');
      for (var r = 0; r < rows.length; r++) {
        var cb = rows[r].querySelector('input[type="checkbox"]');
        var isOn = whole || state[r].on;
        cb.checked = isOn; cb.disabled = whole;
        rows[r].classList.toggle('off', !isOn);
        rows[r].querySelector('.mat-check').hidden = !whole;
        rows[r].querySelector('.mat-qty').hidden = whole || !isOn;
        rows[r].querySelector('small').textContent = whole ? goods[r][2] : ('Tính theo ' + goods[r][3]);
      }
      var revBtn = document.getElementById('openReview');
      if (revBtn) {
        revBtn.textContent = whole ? 'Hỏi giá trọn bộ' : (n ? ('Hỏi giá ' + n + ' món') : 'Chọn ít nhất một món');
        revBtn.disabled = !n;
      }
    }
    var mBtns = document.querySelectorAll('[data-buy]');
    for (var i = 0; i < mBtns.length; i++) mBtns[i].addEventListener('click', function() { whole = this.getAttribute('data-buy') === 'kit'; refreshKit(); });
    var cBtns = document.querySelectorAll('[data-color]');
    for (var j = 0; j < cBtns.length; j++) cBtns[j].addEventListener('click', function() { tint = this.getAttribute('data-color'); refreshKit(); });
    var boxDec = document.getElementById('boxDec'), boxInc = document.getElementById('boxInc');
    if (boxDec && boxesInp) boxDec.addEventListener('click', function() { boxesInp.value = clampInt(Number(boxesInp.value) - 1, 99); });
    if (boxInc && boxesInp) boxInc.addEventListener('click', function() { boxesInp.value = clampInt(Number(boxesInp.value) + 1, 99); });
    var resetBtn = document.getElementById('resetChoices');
    if (resetBtn) resetBtn.addEventListener('click', function() { var on = !selectedItems().length; state.forEach(function(s) { s.on = on; }); refreshKit(); });

    var buyDlg = document.getElementById('buyCheckDlg');
    function reqText() {
      var boxes = clampInt(boxesInp ? boxesInp.value : 1, 99);
      var head = whole ? (boxes + ' bộ tự làm nến hoa sen') : 'Nguyên liệu lẻ cho nến hoa sen';
      var lines = selectedItems().map(function(it) { return '• ' + it.name + (whole ? '' : (' – ' + it.count + ' ' + it.unit)); });
      var ext = (document.getElementById('kitExtras') && document.getElementById('kitExtras').value || '').trim();
      return ['Chào Bơ Mộc Decor, mình muốn hỏi mua ' + head + '.'].concat(lines, ext ? [ext] : [], ['Nhờ xưởng xác nhận quy cách, lượng nguyên liệu, giá và thời gian giao. Cảm ơn xưởng!']).join('\\n');
    }
    var openRev = document.getElementById('openReview');
    if (openRev && buyDlg) {
      openRev.addEventListener('click', function() {
        var sel = selectedItems();
        if (!sel.length) return;
        if (film && !film.paused) film.pause();
        var boxes = clampInt(boxesInp ? boxesInp.value : 1, 99);
        var head = whole ? (boxes + ' bộ tự làm nến hoa sen') : 'Nguyên liệu lẻ cho nến hoa sen';
        var box = document.getElementById('reviewItems');
        if (box) {
          box.innerHTML = '<div style="font-weight:700;color:var(--brand);margin-bottom:8px;">' + head + '</div>' +
            sel.map(function(it) { return '<div class="rev-row"><span>' + it.name + '</span><span>' + (whole ? '✓' : (it.count + ' ' + it.unit)) + '</span></div>'; }).join('');
        }
        var st = document.getElementById('reviewStatus'); if (st) st.textContent = '';
        buyDlg.showModal();
      });
    }
    var closeBuy = document.getElementById('closeBuyCheck');
    if (closeBuy && buyDlg) closeBuy.addEventListener('click', function() { buyDlg.close(); });
    if (buyDlg) buyDlg.addEventListener('click', function(e) { if (e.target === buyDlg) buyDlg.close(); });
    var copyBtn = document.getElementById('copyKitBtn');
    if (copyBtn) copyBtn.addEventListener('click', function() {
      var txt = reqText();
      var st = document.getElementById('reviewStatus');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function() {
          if (st) st.textContent = 'Đã sao chép danh sách. Bạn có thể dán trực tiếp khi nhắn xưởng!';
        }).catch(function() { if (st) st.textContent = 'Không thể tự sao chép, vui lòng tải tệp .txt bên dưới.'; });
      }
    });
    var dlBtn = document.getElementById('downloadKitBtn');
    if (dlBtn) dlBtn.addEventListener('click', function() {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\\uFEFF', reqText()], { type: 'text/plain;charset=utf-8' }));
      a.download = 'Bo-Moc-Nguyen-lieu-nen-sen.txt';
      a.click();
      setTimeout(function() { URL.revokeObjectURL(a.href); }, 1500);
    });
    updateStep();
    refreshKit();
    try {
      if (new URLSearchParams(location.search).get('phat') === '1' && film) {
        film.muted = true;
        playAt(0);
      }
    } catch (e) {}
  })();
  </script>`

  return buildSharedSubpageLayoutHtml({
    ...meta,
    pageTitle: `Hướng dẫn tự làm nến hoa sen 4 bước | ${meta.brandName}`,
    metaDescription:
      'Xem clip 4 bước tự đúc nến hoa sen tại nhà, chọn trọn bộ 5 nguyên liệu hoặc mua lẻ từng món sáp, khuôn silicone, bấc cotton tại xưởng Bơ Mộc Decor.',
    canonicalUrl,
    ogImage: `https://${meta.domain}/sf-v7/img/hoa-sen-hai-mau.jpg`,
    structuredDataObj,
    activeNav: 'GUIDE',
    wideContainer: true,
    pageId: 'lam-nen-sen',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Thư viện ý tưởng', href: '/thu-vien/' },
      { label: 'Tự làm nến hoa sen', href: '/huong-dan-lam-nen-sen/' },
    ],
    bodyContentHtml,
    extraHeadCss,
    extraBodyScript,
  })
}

// ============================================================================
// 2. /thu-vien/ — Pinterest-Style Idea Library + Local Clips + Gift Calculator
// ============================================================================
export function generateIdeaLibraryPageHtml(snapshot) {
  const meta = sharedMeta(snapshot)
  const catalog = extractSafeCatalogPayload(snapshot)
  const canonicalUrl = `https://${meta.domain}/thu-vien/`
  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Thư viện ý tưởng', item: canonicalUrl },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `Thư viện ý tưởng phối quà & nến thủ công — ${meta.brandName}`,
        description: meta.wsAllowed
          ? 'Tuyển tập clip ngắn và ý tưởng phối hũ Búp Sen, khay thạch cao oval và nến bơ thực vật, hỗ trợ tính giá sỉ tự động 1 đến 500 phần.'
          : 'Tuyển tập clip ngắn và ý tưởng phối hũ Búp Sen, khay thạch cao oval và nến bơ thực vật, hỗ trợ ước tính chi phí bộ quà 1 đến 500 phần.',
        url: canonicalUrl,
      },
    ],
  }

  const extraHeadCss = `
    ${SHARED_DIALOG_BASE_CSS}
    .lib-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px 16px; margin-top:8px; width:100%; min-width:0; }
    .lib-head h1 { margin:0; font-size:clamp(26px,2.7vw,44px); white-space:nowrap; }
    .lib-search { flex:1; min-width:180px; max-width:520px; display:flex; align-items:center; gap:10px; border:1px solid #d6d9cc; background:#fff; border-radius:999px; padding:0 16px; color:var(--brand); }
    .lib-search:focus-within { outline:2px solid var(--brand); }
    .lib-search input { width:100%; min-width:0; height:44px; border:none; outline:none; background:transparent; font-size:14.5px; }
    .lib-head-right { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
    .lib-gallery-lnk { font-size:14px; font-weight:500; color:var(--brown); white-space:nowrap; }
    .lib-gallery-lnk:hover { text-decoration:underline; text-underline-offset:4px; }
    .lib-pill { display:inline-flex; align-items:center; gap:7px; min-height:42px; padding:0 16px; border-radius:999px; border:1px solid #cfd5c8; background:#fffefa; color:var(--brand); font-size:13.5px; font-weight:500; cursor:pointer; white-space:nowrap; }
    .lib-pill[aria-pressed="true"] { background:var(--brand); color:#fff; border-color:var(--brand); }
    .lib-tools { display:flex; align-items:center; gap:8px; width:100%; max-width:100%; min-width:0; overflow-x:auto; scrollbar-width:none; padding:4px 0; margin:16px 0 22px; -webkit-overflow-scrolling:touch; }
    .lib-tools button { min-height:38px; padding:0 16px; border-radius:999px; border:none; background:#f2f1e9; color:#454c3f; font-size:13px; font-weight:500; cursor:pointer; white-space:nowrap; flex-shrink:0; }
    .lib-tools button:hover { background:#e7e9dc; }
    .lib-tools button[aria-pressed="true"] { background:var(--brand); color:#fff; }
    .lib-tt-lnk { margin-left:auto; font-size:13px; font-weight:500; color:var(--brand); white-space:nowrap; padding-left:10px; flex-shrink:0; }
    .lib-tt-lnk:hover { text-decoration:underline; }
    .lib-wall { display:grid; width:100%; max-width:100%; min-width:0; grid-template-columns:minmax(520px,50%) minmax(0,1fr); gap:clamp(16px,1.8vw,28px); align-items:start; }
    #pinCard { display:grid; width:100%; max-width:100%; min-width:0; grid-template-columns:minmax(0,1.02fr) minmax(0,1fr); position:sticky; top:94px; border:1px solid #e1dfd4; border-radius:18px; background:#fff; overflow:hidden; box-shadow:0 8px 26px rgba(66,40,9,0.06); }
    .pin-media { position:relative; background:#1d2119; aspect-ratio:9/15; width:100%; }
    .pin-media.still { background:#f7f4ee; }
    .pin-media img, .pin-media video { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; display:block; }
    .pin-watch { position:absolute; inset:0; width:100%; height:100%; border:none; padding:0; cursor:pointer; background:transparent; }
    .pin-play { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); width:68px; height:68px; border-radius:50%; background:rgba(255,253,245,0.95); color:var(--brand); display:grid; place-items:center; box-shadow:0 4px 20px rgba(29,23,14,0.22); transition:transform .2s; }
    .pin-watch:hover .pin-play { transform:translate(-50%,-50%) scale(1.08); }
    .pin-clock { position:absolute; left:14px; bottom:14px; background:rgba(30,33,29,0.78); color:#fff; border-radius:999px; padding:4px 10px; font-size:12.5px; font-weight:500; font-variant-numeric:tabular-nums; }
    .pin-info { padding:22px; display:flex; flex-direction:column; min-width:0; }
    .pin-acts { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:18px; }
    .pin-nav-btns { display:flex; gap:4px; }
    .pin-nav-btns button { width:36px; height:36px; border-radius:50%; border:none; background:transparent; color:var(--brand); cursor:pointer; display:grid; place-items:center; }
    .pin-nav-btns button:hover { background:#eef1e7; }
    .pin-save { display:inline-flex; align-items:center; gap:6px; min-height:38px; padding:0 15px; border-radius:999px; border:none; background:var(--brown); color:#fff; font-size:13.5px; font-weight:500; cursor:pointer; }
    .pin-save[aria-pressed="true"] { background:#f5eae0; color:#8c4128; }
    .pin-author { display:flex; align-items:center; gap:10px; font-size:14px; font-weight:600; color:var(--brand); }
    .pin-author img { width:36px; height:36px; border-radius:50%; object-fit:cover; border:1px solid var(--line); }
    .pin-author small { display:block; font-size:12px; font-weight:400; color:var(--muted); }
    .pin-info h2 { font-size:clamp(22px,1.9vw,32px); margin:16px 0 8px; line-height:1.22; }
    .pin-info p { font-size:14px; color:#535448; line-height:1.65; margin-bottom:16px; }
    .pin-info .btn { flex:0 0 auto; width:100%; min-height:46px; }
    .pin-shop { border-top:1px solid #e1dfd4; padding-top:14px; margin-top:16px; }
    .pin-shop-title { font-size:13px; font-weight:650; color:var(--brand); margin-bottom:10px; display:block; }
    .pin-prod-row { display:flex; align-items:center; gap:10px; padding:7px 6px; border-radius:10px; transition:background .15s; }
    .pin-prod-row:hover { background:#f5f2e9; }
    .pin-prod-row img { width:46px; height:46px; border-radius:8px; object-fit:cover; background:var(--mist); flex-shrink:0; }
    .pin-prod-row span { flex:1; font-size:13.5px; font-weight:600; color:var(--brand); line-height:1.35; }
    .pin-prod-row small { display:block; font-size:12px; font-weight:400; color:var(--muted); }
    .lib-grid { display:grid; width:100%; max-width:100%; min-width:0; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px 14px; }
    .lib-wall > section { min-width:0; max-width:100%; }
    .lib-card { position:relative; min-width:0; }
    .lib-tile { display:block; text-align:left; width:100%; border:none; background:transparent; cursor:pointer; padding:0; }
    .lib-cover { position:relative; border-radius:14px; overflow:hidden; aspect-ratio:4/5; background:#ecece3; }
    .lib-cover img { width:100%; height:100%; object-fit:cover; display:block; transition:transform .35s; }
    .lib-tile:hover .lib-cover img { transform:scale(1.04); }
    .lib-time { position:absolute; top:10px; left:10px; background:rgba(255,253,245,0.94); color:#272b21; border-radius:999px; padding:3px 8px; font-size:11px; font-weight:600; display:inline-flex; align-items:center; gap:4px; }
    .lib-mark { position:absolute; top:9px; right:9px; width:32px; height:32px; border-radius:50%; border:none; background:rgba(255,253,245,0.92); color:var(--brand); cursor:pointer; display:grid; place-items:center; box-shadow:0 2px 6px rgba(35,23,7,0.14); }
    .lib-mark[aria-pressed="true"] { color:#a44b2e; background:#fff; }
    .lib-mark[aria-pressed="true"] svg { fill:currentColor; }
    .lib-title { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; font-size:13.5px; font-weight:500; color:var(--brand); margin-top:8px; line-height:1.4; }
    #giftSheetDlg { width:min(460px,94vw); padding:24px; }
    .gf-presets { display:flex; gap:8px; margin:12px 0 18px; }
    .gf-presets button { flex:1; min-height:36px; border-radius:999px; border:1px solid #d6d9cc; background:#fff; font-size:13.5px; font-weight:500; cursor:pointer; }
    .gf-presets button[aria-pressed="true"] { background:var(--brand); color:#fff; border-color:var(--brand); }
    .gf-row { display:grid; grid-template-columns:52px minmax(0,1fr) auto; gap:10px; align-items:center; padding:8px 0; border-bottom:1px solid #eceae0; font-size:13.5px; }
    .gf-row img { width:52px; height:52px; border-radius:8px; object-fit:cover; }
    .gf-sum { background:#eff2e9; border-radius:12px; padding:14px 16px; margin:16px 0; color:var(--brand); }
    @media (max-width:1080px) {
      .lib-wall { grid-template-columns:minmax(0,1fr); }
      #pinCard { position:static; grid-template-columns:minmax(260px,42%) minmax(0,1fr); }
    }
    @media (max-width:680px) {
      .lib-head h1 { white-space:normal; font-size:clamp(24px,6.6vw,30px); }
      .lib-search { order:3; flex:0 0 100%; width:100%; min-width:0; max-width:100%; }
      .lib-head-right { gap:8px; }
      .lib-gallery-lnk { font-size:12.5px; }
      .lib-pill { min-height:38px; padding:0 12px; font-size:12.5px; }
      #pinCard { grid-template-columns:minmax(0,1fr); }
      .pin-media { aspect-ratio:4/5; max-height:62vh; }
      .lib-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px 10px; }
    }
  `

  const bodyContentHtml = `
    <div class="lib-head">
      <h1>Thư viện ý tưởng</h1>
      <label class="lib-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16.5 16.5 5 5"/></svg>
        <input id="libQ" type="search" placeholder="Tìm hũ, khay, cách phối quà…" aria-label="Tìm trong thư viện" />
      </label>
      <div class="lib-head-right">
        <a href="/goc-thanh-pham/" class="lib-gallery-lnk">Góc thành phẩm ↗</a>
        <button type="button" class="lib-pill" id="mySavesBtn" aria-pressed="false">Đã lưu</button>
      </div>
    </div>

    <div class="lib-tools" id="libTools" role="group" aria-label="Lọc ý tưởng">
      <button type="button" data-kind="all" aria-pressed="true">Tất cả</button>
      <button type="button" data-kind="video" aria-pressed="false">Video</button>
      <button type="button" data-kind="hu" aria-pressed="false">Hũ &amp; cốc</button>
      <button type="button" data-kind="khay" aria-pressed="false">Khay &amp; đế</button>
      <button type="button" data-kind="nen" aria-pressed="false">Nến</button>
      <button type="button" data-kind="decor" aria-pressed="false">Trang trí</button>
      <a class="lib-tt-lnk" href="${escapeHtmlSeo(meta.tiktokUrl || 'https://www.tiktok.com/@bomocdecor')}" target="_blank" rel="noopener">TikTok @bomocdecor ↗</a>
    </div>

    <div class="lib-wall" id="libWall">
      <article id="pinCard" aria-label="Ý tưởng đang xem"></article>
      <section aria-label="Gợi ý trong thư viện">
        <div class="lib-grid" id="relatedGrid"></div>
      </section>
    </div>

    <div id="libEmpty" hidden style="text-align:center;padding:56px 12px;">
      <h2 id="libEmptyTitle">Chưa có ý tưởng phù hợp</h2>
      <p id="libEmptyDesc" style="color:var(--muted);margin:10px 0 20px;"></p>
      <button type="button" id="libResetBtn" class="btn btn-pri">Xem tất cả ý tưởng</button>
    </div>

    <dialog id="giftSheetDlg" class="v7-dlg" aria-label="Tính chi phí làm theo mẫu"></dialog>
    <div id="libToast" class="v7-toast-bar" role="status"></div>
  `

  const extraBodyScript = `<script>
  (function(){
    var CAT = ${safeJsonEmbed(catalog)};
    var bySku = {};
    CAT.products.forEach(function(p) { bySku[p.sku] = p; });
    function findProd(sku) { return bySku[String(sku || '').toUpperCase()] || null; }
    function fmtVND(n) { return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('vi-VN') + ' ₫'; }
    function normVi(s) {
      var t = String(s || '').toLowerCase();
      try { t = t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); } catch (e) {}
      return t.replace(/đ/g, 'd').trim();
    }
    function esc(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
    function discPct(totalQty) {
      if (!CAT.wsEnabled) return 0;
      for (var i = 0; i < CAT.tiers.length; i++) { if (totalQty >= CAT.tiers[i].minQty) return CAT.tiers[i].discountPercent; }
      return 0;
    }
    function netPrice(base, totalQty) {
      var d = discPct(totalQty);
      return d > 0 ? Math.round((base * (100 - d)) / 100 / 100) * 100 : Math.round(base);
    }

    var recipes = {
      sen: { name: 'Búp sen trên khay', note: 'Mỗi phần gồm 1 Hũ Búp Sen trắng mộc và 1 Khay oval 18 cm màu be.', skus: ['BM-DEC-SEN-TRANG','BM-DEC-OVAL-BE'] },
      dat: { name: 'Đôi hũ hai màu', note: 'Mỗi phần gồm 1 Hũ trụ nắp đĩa cam đất và 1 Hũ trụ nắp đĩa trắng mộc.', skus: ['BM-DEC-VAT-BACAU-CAM','BM-DEC-VAT-BACAU-TRANG'] },
      hoa: { name: 'Sen nhỏ tặng bạn', note: 'Mỗi phần có 1 Hoa sen trắng mộc 9cm — thích hợp gói cùng thiệp cảm ơn.', skus: ['BM-SEN-01-TRANG'] },
      nen: { name: 'Hai viên nến mỗi phần', note: 'Mỗi phần gồm 2 viên nến bơ Tealight. Hệ thống tự ghép hộp 10, 50 và 100 viên tiết kiệm nhất.', skus: ['BM-TEA-10','BM-TEA-50','BM-TEA-100'] }
    };

    function calcRecipe(key, n) {
      function quoteRows(rows) {
        var qty = rows.reduce(function(s, r) { return s + r[1]; }, 0);
        var base = rows.reduce(function(s, r) { return s + r[1] * r[0].price; }, 0);
        return { rows: rows, qty: qty, total: netPrice(base, qty), extra: 0 };
      }
      if (key !== 'nen') {
        var rows = (recipes[key].skus || []).map(findProd).filter(Boolean).map(function(p) { return [p, n]; });
        return quoteRows(rows);
      }
      var p10 = findProd('BM-TEA-10'), p50 = findProd('BM-TEA-50'), p100 = findProd('BM-TEA-100');
      var packs = Math.ceil((n * 2) / 10);
      var best = null;
      for (var a = 0; a * 10 <= packs; a++) {
        for (var b = 0; b * 5 <= packs - a * 10; b++) {
          var c = packs - 10 * a - 5 * b;
          var r = [];
          if (a > 0 && p100) r.push([p100, a]);
          if (b > 0 && p50) r.push([p50, b]);
          if (c > 0 && p10) r.push([p10, c]);
          if (!r.length) continue;
          var opt = quoteRows(r);
          if (!best || opt.total < best.total || (opt.total === best.total && opt.qty < best.qty)) best = opt;
        }
      }
      if (best) best.extra = packs * 10 - n * 2;
      return best || { rows: [], qty: 0, total: 0, extra: 0 };
    }

    function addRowsToCmsCart(rows) {
      var key = 'openvn_sf_cart_v1_' + CAT.cid;
      var cur = [];
      try { var raw = localStorage.getItem(key); cur = raw ? JSON.parse(raw) : []; } catch (e) { cur = []; }
      if (!Array.isArray(cur)) cur = [];
      rows.forEach(function(pair) {
        var p = pair[0], q = pair[1];
        if (!p || q <= 0) return;
        var hit = cur.find(function(x) { return x.productId === p.id || x.sku === p.sku; });
        if (hit) hit.quantity = Math.min(10000, (Number(hit.quantity) || 0) + q);
        else cur.push({ productId: p.id, sku: p.sku, quantity: q });
      });
      try { localStorage.setItem(key, JSON.stringify(cur)); } catch (e) {}
      if (window.__syncSubBadges) window.__syncSubBadges();
      say('Đã thêm vào giỏ hàng!', true);
    }

    var ideas = [
      { id:'lam-nen-sen', title:'Tự làm nến hoa sen', desc:'Từ căn bấc đến tách cánh hoa, xem bốn bước đúc nến sáp và chọn riêng những món bạn còn thiếu.', skus:[], img:'/sf-v7/img/hoa-sen-hai-mau.jpg', duration:48, lesson:true, topics:['nen'] },
      { id:'sen', title:'Một búp sen trên khay', desc:'Đặt hũ lệch về một đầu khay, chừa khoảng nhỏ gác nhẫn. Ghép hũ trắng mộc với khay be để giữ sắc quà dịu ấm.', skus:['BM-DEC-SEN-TRANG','BM-DEC-OVAL-BE'], img:'/sf-v7/img/hero-sen-khay.jpg', duration:16, clip:'/sf-v7/clip/sen.mp4', recipe:'sen', topics:['hu','khay'] },
      { id:'dat', title:'Cam đất và trắng mộc', desc:'Cùng một dáng hũ trụ nắp đĩa, màu cam đất hợp nền gỗ còn trắng mộc dễ phối với phụ kiện nhiều màu.', skus:['BM-DEC-VAT-BACAU-CAM','BM-DEC-VAT-BACAU-TRANG'], img:'/sf-v7/img/hero-doi-hu.jpg', duration:12, clip:'/sf-v7/clip/dat.mp4', recipe:'dat', topics:['hu'] },
      { id:'hoa', title:'Hoa sen bên khay nhỏ', desc:'Ngắm ba sắc cánh sen dưới ánh sáng tự nhiên và chọn màu hài hòa nhất cho góc bàn trà.', skus:['BM-SEN-01-TRANG','BM-SEN-01-NAU','BM-SEN-01-VANG'], img:'/sf-v7/img/promo-khay.jpg', duration:16, clip:'/sf-v7/clip/hoa.mp4', recipe:'hoa', topics:['khay','decor'] },
      { id:'nen', title:'Chia nến cho từng hộp', desc:'Mỗi hộp quà gồm hai viên nến bơ thơm dịu — tính nhanh số hộp cho 5, 25 hay 50 phần quà.', skus:['BM-TEA-10','BM-TEA-50','BM-TEA-100'], img:'/sf-v7/img/promo-nen.jpg', duration:16, clip:'/sf-v7/clip/nen.mp4', recipe:'nen', topics:['nen'] },
      { id:'hoa-sen', title:'Hoa sen hai màu', desc:'Chọn nến bơ, nến sáp hoặc hoa trang trí. Xem ngay 6 nhóm nguyên liệu gợi ý theo từng mẫu.', skus:[], img:'/sf-v7/img/hoa-sen-hai-mau.jpg', lotus:true, topics:['nen','decor'] }
    ];
    CAT.products.slice(0, 14).forEach(function(p) {
      if (!p.img) return;
      ideas.push({
        id: 'sku-' + p.sku.toLowerCase(),
        title: p.name + (p.variant ? ' · ' + p.variant : ''),
        desc: 'Mẫu thủ công mã ' + p.sku + ' · Niêm yết ' + fmtVND(p.price) + '/' + p.unit + (CAT.wsEnabled ? '. Có thể gộp tự do từ 10 sản phẩm để hưởng chiết khấu sỉ tận xưởng.' : '. Mua sỉ vui lòng liên hệ trực tiếp qua Zalo.'),
        skus: [p.sku],
        img: p.img,
        topics: [p.type]
      });
    });

    var saveKey = 'bo-moc-ideas-v1';
    var saved = [];
    try { saved = JSON.parse(localStorage.getItem(saveKey) || '[]'); if (!Array.isArray(saved)) saved = []; } catch (e) { saved = []; }
    var kind = 'all', onlySaved = (location.hash === '#da-luu'), current = null, list = [];
    var toastTimer = null;
    function say(msg, withCartLink) {
      var el = document.getElementById('libToast');
      if (!el) return;
      el.innerHTML = '<span>' + esc(msg) + '</span>' + (withCartLink ? '<a href="/?openCart=1">Xem giỏ &amp; Đặt mua →</a>' : '');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function() { el.innerHTML = ''; }, 3600);
    }
    function toggleSave(id) {
      var idx = saved.indexOf(id);
      if (idx >= 0) { saved.splice(idx, 1); say('Đã bỏ lưu ý tưởng'); }
      else { saved.push(id); say('Đã lưu vào Ý tưởng đã lưu'); }
      try { localStorage.setItem(saveKey, JSON.stringify(saved)); } catch (e) {}
      if (window.__syncSubBadges) window.__syncSubBadges();
      render(current ? current.id : '', true);
    }
    function openGiftSheet(recipeKey) {
      var r = recipes[recipeKey];
      var dlg = document.getElementById('giftSheetDlg');
      if (!r || !dlg) return;
      var curN = 5;
      function draw() {
        var bill = calcRecipe(recipeKey, curN);
        var d = discPct(bill.qty);
        var metaLine = recipeKey === 'nen'
          ? ('Cần ' + (curN * 2) + ' viên · ' + (bill.extra ? ('Dư ' + bill.extra + ' viên') : 'Vừa đủ'))
          : ('Chuẩn bị ' + bill.qty + ' sản phẩm (gộp mẫu)');
        dlg.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;"><div class="over-eyebrow" style="margin:0;">Làm theo mẫu</div><button type="button" class="v7-x-btn" id="gfClose" aria-label="Đóng">✕</button></div>' +
          '<h2 style="margin:10px 0 6px;font-size:26px;">' + esc(r.name) + '</h2>' +
          '<p style="font-size:13.5px;color:var(--muted);margin-bottom:14px;">' + esc(r.note) + '</p>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;"><label for="gfQty" style="font-weight:600;font-size:14px;">Số phần quà</label><div class="v7-step"><button type="button" id="gfDec">−</button><input id="gfQty" type="number" min="1" max="500" value="' + curN + '" /><button type="button" id="gfInc">+</button></div></div>' +
          '<div class="gf-presets">' + [1,5,10,25,50].map(function(v) { return '<button type="button" data-pick="' + v + '" aria-pressed="' + (curN === v ? 'true' : 'false') + '">' + v + '</button>'; }).join('') + '</div>' +
          '<div style="font-size:13px;font-weight:650;color:var(--brand);margin-bottom:6px;">' + esc(metaLine) + '</div>' +
          bill.rows.map(function(pair) {
            var p = pair[0], q = pair[1];
            return '<div class="gf-row">' + (p.img ? '<img src="' + esc(p.img) + '" alt="" />' : '<span></span>') + '<div><strong>' + esc(p.name) + '</strong><div style="font-size:12px;color:var(--muted);">' + q + ' × ' + esc(p.variant || p.unit) + '</div></div><strong>' + fmtVND(netPrice(p.price * q, bill.qty)) + '</strong></div>';
          }).join('') +
          '<div class="gf-sum"><div style="display:flex;justify-content:space-between;align-items:center;font-size:15px;"><span>Tạm tính ' + curN + ' phần</span><strong style="font-size:18px;">' + fmtVND(bill.total) + '</strong></div><div style="display:flex;justify-content:space-between;font-size:12.5px;margin-top:5px;"><span>≈ ' + fmtVND(Math.round(bill.total / curN)) + ' / phần</span><span>' + (d > 0 ? ('Đã giảm sỉ ' + d + '%') : (CAT.wsEnabled ? 'Giá bán lẻ' : 'Liên hệ báo giá SL lớn')) + '</span></div></div>' +
          '<button type="button" id="gfAddBtn" class="btn btn-pri" style="width:100%;">+ Thêm vào Giỏ hàng / Sổ dự tính</button>' +
          (recipeKey === 'sen' ? '<a href="/?tab=GIFT_STUDIO&gs=PAIR" style="display:block;text-align:center;color:var(--brown);font-size:13.5px;font-weight:600;margin-top:12px;">Đổi màu hũ và khay →</a>' : '');
        dlg.querySelector('#gfClose').onclick = function() { dlg.close(); };
        dlg.querySelector('#gfDec').onclick = function() { curN = Math.max(1, curN - 1); draw(); };
        dlg.querySelector('#gfInc').onclick = function() { curN = Math.min(500, curN + 1); draw(); };
        dlg.querySelector('#gfQty').onchange = function() { curN = Math.max(1, Math.min(500, Math.floor(Number(this.value) || 1))); draw(); };
        var picks = dlg.querySelectorAll('[data-pick]');
        for (var i = 0; i < picks.length; i++) picks[i].onclick = function() { curN = Number(this.getAttribute('data-pick')) || 5; draw(); };
        dlg.querySelector('#gfAddBtn').onclick = function() { addRowsToCmsCart(bill.rows); dlg.close(); };
      }
      draw();
      dlg.onclick = function(e) { if (e.target === dlg) dlg.close(); };
      dlg.showModal();
    }

    function drawPin(p) {
      var box = document.getElementById('pinCard');
      if (!box || !p) return;
      var isSaved = saved.indexOf(p.id) >= 0;
      var prods = (p.skus || []).map(findProd).filter(Boolean);
      var mediaHtml = p.duration
        ? '<button type="button" class="pin-watch" id="pinPlayBtn" aria-label="Phát clip ' + esc(p.title) + '"><img src="' + esc(p.img) + '" alt="' + esc(p.title) + '" /><span class="pin-play"><svg width="26" height="26" fill="currentColor" viewBox="0 0 24 24"><path d="M7 4 20 12 7 20Z"/></svg></span><span class="pin-clock">0:' + (p.duration < 10 ? '0' : '') + p.duration + '</span></button>'
        : '<img src="' + esc(p.img) + '" alt="' + esc(p.title) + '" />';
      var ctaHtml = p.recipe
        ? '<button type="button" class="btn btn-pri" id="pinGiftBtn" style="width:100%;">Làm theo mẫu này →</button>'
        : p.lesson
          ? '<a class="btn btn-pri" href="/huong-dan-lam-nen-sen/" style="width:100%;">Xem hướng dẫn 4 bước →</a>'
          : p.lotus
            ? '<a class="btn btn-pri" href="/hoa-sen/" style="width:100%;">Xem mẫu &amp; nguyên liệu hoa sen →</a>'
            : prods[0]
              ? '<a class="btn btn-pri" href="/san-pham/' + esc(prods[0].slug) + '/" style="width:100%;">Xem mẫu &amp; giá chi tiết →</a>'
              : '<a class="btn btn-pri" href="/" style="width:100%;">Khám phá sản phẩm →</a>';
      box.innerHTML =
        '<div class="pin-media' + (p.duration ? '' : ' still') + '" id="pinMediaBox">' + mediaHtml + '</div>' +
        '<div class="pin-info">' +
          '<div class="pin-acts">' +
            '<div class="pin-nav-btns">' +
              '<button type="button" id="pinPrev" aria-label="Ý tưởng trước">‹</button>' +
              '<button type="button" id="pinNext" aria-label="Ý tưởng sau">›</button>' +
              '<button type="button" id="pinShare" aria-label="Chia sẻ">↗</button>' +
            '</div>' +
            '<button type="button" class="pin-save" id="pinSaveBtn" aria-pressed="' + (isSaved ? 'true' : 'false') + '">' + (isSaved ? 'Đã lưu' : 'Lưu') + '</button>' +
          '</div>' +
          '<div class="pin-author"><img src="/sf-v7/img/logo-avatar.jpg" alt="" /><div>Bơ Mộc Decor<small>' + (p.lesson ? 'Clip hướng dẫn minh họa' : p.clip ? 'Clip từ ảnh sản phẩm' : 'Ảnh từ xưởng') + '</small></div></div>' +
          '<h2>' + esc(p.title) + '</h2>' +
          '<p>' + esc(p.desc) + '</p>' +
          ctaHtml +
          (prods.length ? '<div class="pin-shop"><span class="pin-shop-title">Gợi ý từ xưởng</span>' + prods.slice(0, 3).map(function(pr) {
            return '<a class="pin-prod-row" href="/san-pham/' + esc(pr.slug) + '/">' +
              (pr.img ? '<img src="' + esc(pr.img) + '" alt="" loading="lazy" />' : '') +
              '<span>' + esc(pr.name) + '<small>' + esc(pr.variant ? (pr.variant + ' · ') : '') + fmtVND(pr.price) + '</small></span><span>›</span></a>';
          }).join('') + '</div>' : '') +
        '</div>';
      var playBtn = document.getElementById('pinPlayBtn');
      if (playBtn) {
        playBtn.onclick = function() {
          if (p.lesson) { location.href = '/huong-dan-lam-nen-sen/?phat=1'; return; }
          var m = document.getElementById('pinMediaBox');
          if (m && p.clip) {
            m.innerHTML = '<video playsinline controls autoplay src="' + esc(p.clip) + '" aria-label="' + esc(p.title) + '"></video>';
          }
        };
      }
      var gBtn = document.getElementById('pinGiftBtn');
      if (gBtn) gBtn.onclick = function() { openGiftSheet(p.recipe); };
      document.getElementById('pinSaveBtn').onclick = function() { toggleSave(p.id); };
      document.getElementById('pinPrev').onclick = function() {
        if (list.length < 2) return;
        var idx = (list.indexOf(current) - 1 + list.length) % list.length;
        location.hash = list[idx].id;
      };
      document.getElementById('pinNext').onclick = function() {
        if (list.length < 2) return;
        var idx = (list.indexOf(current) + 1) % list.length;
        location.hash = list[idx].id;
      };
      document.getElementById('pinShare').onclick = function() {
        var url = location.href.split('#')[0] + '#' + p.id;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function() { say('Đã chép liên kết ý tưởng'); }).catch(function() {});
        }
      };
    }

    function render(wantedId, keepPin) {
      var q = normVi((document.getElementById('libQ') && document.getElementById('libQ').value) || '');
      var toks = q.split(/\\s+/).filter(Boolean);
      list = ideas.filter(function(p) {
        if (onlySaved && saved.indexOf(p.id) < 0) return false;
        if (kind === 'video' && !p.duration) return false;
        if (kind !== 'all' && kind !== 'video' && (p.topics || []).indexOf(kind) < 0) return false;
        if (toks.length) {
          var hay = normVi(p.title + ' ' + p.desc + ' ' + (p.skus || []).join(' '));
          if (!toks.every(function(tk) { return hay.indexOf(tk) >= 0; })) return false;
        }
        return true;
      });
      var mySaves = document.getElementById('mySavesBtn');
      if (mySaves) {
        mySaves.textContent = 'Đã lưu' + (saved.length ? (' · ' + saved.length) : '');
        mySaves.setAttribute('aria-pressed', onlySaved ? 'true' : 'false');
      }
      var prev = current;
      current = list.find(function(x) { return x.id === wantedId; }) || list[0] || null;
      var wall = document.getElementById('libWall');
      var empty = document.getElementById('libEmpty');
      if (wall) wall.hidden = !current;
      if (empty) empty.hidden = !!current;
      if (!current) {
        document.getElementById('libEmptyTitle').textContent = onlySaved && !saved.length ? 'Bạn chưa lưu ý tưởng nào' : 'Chưa tìm thấy ý tưởng phù hợp';
        document.getElementById('libEmptyDesc').textContent = onlySaved && !saved.length ? 'Nhấn nút Lưu trên ảnh hoặc clip để xem lại nhanh trên thiết bị này.' : 'Thử từ khóa khác hoặc xem toàn bộ thư viện.';
        return;
      }
      if (!keepPin || !prev || prev.id !== current.id) drawPin(current);
      else {
        var sb = document.getElementById('pinSaveBtn');
        var on = saved.indexOf(current.id) >= 0;
        if (sb) { sb.setAttribute('aria-pressed', on ? 'true' : 'false'); sb.textContent = on ? 'Đã lưu' : 'Lưu'; }
      }
      var grid = document.getElementById('relatedGrid');
      var others = list.filter(function(x) { return x.id !== current.id; });
      if (grid) {
        grid.innerHTML = others.map(function(p) {
          var on = saved.indexOf(p.id) >= 0;
          return '<div class="lib-card">' +
            '<button type="button" class="lib-tile" data-open="' + esc(p.id) + '">' +
              '<div class="lib-cover"><img src="' + esc(p.img) + '" alt="' + esc(p.title) + '" loading="lazy" />' +
              (p.duration ? '<span class="lib-time">▶ 0:' + (p.duration < 10 ? '0' : '') + p.duration + '</span>' : '') +
              '</div><span class="lib-title">' + esc(p.title) + '</span>' +
            '</button>' +
            '<button type="button" class="lib-mark" data-save="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="Lưu ý tưởng">' +
              '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h12v18l-6-4-6 4V3Z"/></svg>' +
            '</button>' +
          '</div>';
        }).join('');
      }
    }

    document.getElementById('libTools').addEventListener('click', function(ev) {
      var b = ev.target.closest('[data-kind]');
      if (!b) return;
      kind = b.getAttribute('data-kind');
      var all = document.querySelectorAll('#libTools [data-kind]');
      for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', all[i] === b ? 'true' : 'false');
      render(current ? current.id : '', true);
    });
    document.getElementById('relatedGrid').addEventListener('click', function(ev) {
      var sv = ev.target.closest('[data-save]');
      if (sv) { toggleSave(sv.getAttribute('data-save')); return; }
      var op = ev.target.closest('[data-open]');
      if (op) { location.hash = op.getAttribute('data-open'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });
    document.getElementById('mySavesBtn').onclick = function() { onlySaved = !onlySaved; render(current ? current.id : '', true); };
    document.getElementById('libQ').oninput = function() { render(current ? current.id : '', true); };
    document.getElementById('libResetBtn').onclick = function() {
      kind = 'all'; onlySaved = false; document.getElementById('libQ').value = '';
      var all = document.querySelectorAll('#libTools [data-kind]');
      for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', all[i].getAttribute('data-kind') === 'all' ? 'true' : 'false');
      render('');
    };
    window.addEventListener('hashchange', function() {
      var h = location.hash.slice(1);
      if (h === 'da-luu') { onlySaved = true; render(''); return; }
      onlySaved = false;
      render(h);
    });
    render(location.hash.slice(1) === 'da-luu' ? '' : location.hash.slice(1));
  })();
  </script>`

  return buildSharedSubpageLayoutHtml({
    ...meta,
    pageTitle: `Thư viện ý tưởng & Clip phối quà | ${meta.brandName}`,
    metaDescription: meta.wsAllowed
      ? 'Xem clip ngắn và ý tưởng phối bộ quà hũ Búp Sen, khay oval, nến bơ thủ công. Chọn làm theo mẫu 1–500 phần và tự tính chiết khấu giá sỉ tận xưởng.'
      : 'Xem clip ngắn và ý tưởng phối bộ quà hũ Búp Sen, khay oval, nến bơ thủ công. Liên hệ trực tiếp xưởng để được tư vấn và báo giá theo số lượng.',
    canonicalUrl,
    ogImage: `https://${meta.domain}/sf-v7/img/hero-sen-khay.jpg`,
    structuredDataObj,
    activeNav: 'LIBRARY',
    wideContainer: true,
    pageId: 'thu-vien',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Thư viện ý tưởng', href: '/thu-vien/' },
    ],
    bodyContentHtml,
    extraHeadCss,
    extraBodyScript,
  })
}

// ============================================================================
// 3. /hoa-sen/ — Two-Tone Lotus Collection (Nến bơ / Nến sáp / Trang trí)
// ============================================================================
export function generateLotusShowcasePageHtml(snapshot) {
  const meta = sharedMeta(snapshot)
  const canonicalUrl = `https://${meta.domain}/hoa-sen/`
  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Sản phẩm', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 3, name: 'Bộ sưu tập Hoa Sen', item: canonicalUrl },
        ],
      },
      {
        '@type': 'WebPage',
        name: `Nến bơ, Nến sáp & Hoa sen trang trí — ${meta.brandName}`,
        url: canonicalUrl,
      },
    ],
  }

  const extraHeadCss = `
    ${SHARED_DIALOG_BASE_CSS}
    .sen-display { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.02fr); gap:clamp(24px,4.5vw,64px); align-items:start; margin:12px 0 36px; }
    .sen-pic { position:relative; display:block; width:100%; aspect-ratio:1/1; border-radius:16px; overflow:hidden; border:1px solid var(--line); background:#f5f2ea; cursor:zoom-in; padding:0; }
    .sen-pic img { width:100%; height:100%; object-fit:cover; display:block; transition:transform .35s ease, object-position .35s ease; }
    .sen-pic[data-crop="gold"] img { transform:scale(1.55); transform-origin:66% 42%; }
    .sen-pic[data-crop="rose"] img { transform:scale(1.65); transform-origin:15% 24%; }
    .sen-zoom-tag { position:absolute; right:14px; bottom:14px; background:rgba(255,253,246,0.95); color:var(--brand); border-radius:999px; padding:7px 13px; font-size:13px; font-weight:500; box-shadow:0 3px 12px rgba(0,0,0,0.12); }
    .sen-thumbs { display:flex; align-items:center; gap:10px; margin-top:12px; }
    .sen-thumbs button { width:68px; height:68px; border-radius:10px; overflow:hidden; border:2px solid transparent; padding:0; cursor:pointer; background:#f2eee4; }
    .sen-thumbs button[aria-pressed="true"] { border-color:var(--brand); }
    .sen-thumbs img { width:100%; height:100%; object-fit:cover; display:block; }
    .sen-thumbs button[data-crop="gold"] img { transform:scale(1.6); transform-origin:66% 42%; }
    .sen-thumbs button[data-crop="rose"] img { transform:scale(1.7); transform-origin:15% 24%; }
    .sen-thumbs span { margin-left:auto; font-size:12.5px; color:var(--muted); }
    .sen-kinds { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0 14px; }
    .sen-kinds button { min-height:40px; padding:0 18px; border-radius:999px; border:1px solid #cfd5c8; background:#fff; color:var(--brand); font-size:14px; font-weight:500; cursor:pointer; }
    .sen-kinds button[aria-pressed="true"] { background:var(--brand); color:#fff; border-color:var(--brand); }
    .sen-lesson-bar { display:inline-flex; align-items:center; gap:9px; background:#f5efe3; color:var(--brand); padding:10px 14px; border-radius:10px; font-size:13.5px; font-weight:500; margin:10px 0 14px; }
    .sen-lesson-bar:hover { background:#ece2d0; }
    .lotus-tabs { display:flex; gap:24px; border-bottom:1px solid var(--line); margin:10px 0 18px; }
    .lotus-tabs button { border:none; background:transparent; padding:10px 0; font-size:14.5px; font-weight:500; color:var(--muted); border-bottom:2px solid transparent; cursor:pointer; }
    .lotus-tabs button[aria-pressed="true"] { color:var(--brown); border-bottom-color:var(--brown); font-weight:600; }
    .sen-colors { display:flex; gap:10px; margin:10px 0 18px; flex-wrap:wrap; }
    .sen-colors button { display:inline-flex; align-items:center; gap:8px; min-height:42px; padding:0 16px; border-radius:999px; border:1px solid #d2d6c9; background:#fff; font-size:14px; cursor:pointer; }
    .sen-colors button[aria-pressed="true"] { border-color:var(--brand); background:#eff2e9; font-weight:600; }
    .sen-colors i { width:16px; height:16px; border-radius:50%; display:inline-block; background:linear-gradient(135deg,#f4bf36 50%,#fff7df 50%); box-shadow:inset 0 0 0 1px rgba(0,0,0,0.12); }
    .sen-colors button[data-shade="rose"] i { background:linear-gradient(135deg,#dd6b93 50%,#fff5f8 50%); }
    .sen-supplies { display:grid; grid-template-columns:1fr 1fr; gap:10px 18px; margin:10px 0 18px; }
    .sen-supplies label { display:flex; align-items:center; gap:9px; font-size:14px; color:var(--brand); cursor:pointer; }
    .sen-supplies input { width:17px; height:17px; accent-color:var(--brand); }
    .sen-qty { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:16px 0; font-weight:600; color:var(--brand); }
    .prepare-note { background:#f3f2e9; border-radius:12px; padding:14px 16px; margin-bottom:16px; }
    .prepare-note p { font-weight:600; color:var(--brand); font-size:14.5px; }
    .prepare-note small { display:block; color:var(--muted); font-size:12.5px; margin-top:4px; }
    #origDlg { width:min(94vw,640px); }
    #origDlg img { width:100%; max-height:85dvh; object-fit:contain; display:block; }
    #msgDlg { width:min(94vw,480px); padding:24px; }
    #msgDlg textarea { width:100%; border:1px solid #cbd0c2; border-radius:10px; padding:10px; margin:12px 0; font-size:14px; resize:vertical; }
    @media (max-width:860px) { .sen-display { grid-template-columns:1fr; } }
    @media (max-width:520px) { .sen-supplies { grid-template-columns:1fr; } }
  `

  const bodyContentHtml = `
    <div class="sen-display">
      <div>
        <button type="button" class="sen-pic" id="senPic" data-crop="all" aria-label="Phóng to ảnh thật mẫu hoa sen">
          <img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="Hoa sen cánh nhiều lớp với hai phối màu vàng trắng và hồng trắng" />
          <span class="sen-zoom-tag">🔍 Xem ảnh gốc</span>
        </button>
        <div class="sen-thumbs">
          <button type="button" data-crop="all" aria-pressed="true" aria-label="Toàn bộ ảnh"><img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="" /></button>
          <button type="button" data-crop="gold" aria-pressed="false" aria-label="Cận cảnh vàng trắng"><img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="" /></button>
          <button type="button" data-crop="rose" aria-pressed="false" aria-label="Cận cảnh hồng trắng"><img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="" /></button>
          <span>Ảnh thật từ xưởng</span>
        </div>
      </div>

      <section>
        <div class="over-eyebrow">Mẫu mới tại xưởng</div>
        <h1 id="flowerTitle">Nến bơ hoa sen</h1>
        <div class="sen-kinds" id="senKinds" role="group" aria-label="Chọn dòng sản phẩm">
          <button type="button" data-kind="bo" aria-pressed="true">Nến bơ</button>
          <button type="button" data-kind="sap" aria-pressed="false">Nến sáp</button>
          <button type="button" data-kind="decor" aria-pressed="false">Trang trí</button>
        </div>
        <p style="font-size:14.5px;color:var(--muted);">Có hai tông màu vàng trắng và hồng trắng. Giá bán được báo theo loại hoa (nến bơ, nến sáp hoặc trang trí) và số lượng đặt — nhắn Zalo để xem ảnh cận từng dòng và báo giá nhanh. Ba dòng sản phẩm dùng chung ảnh minh họa kiểu dáng từ xưởng.</p>
        ${meta.zaloUrl ? `<p style="margin-top:8px;"><a href="${escapeHtmlSeo(meta.zaloUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;background:#0068ff;color:#fff;font-size:13.5px;font-weight:600;text-decoration:none;">Hỏi giá &amp; ảnh thật qua Zalo ↗</a></p>` : ''}
        <a id="seeLessonBar" class="sen-lesson-bar" href="/huong-dan-lam-nen-sen/">
          <span>▶</span><span>Xem cách đúc nến sáp và chọn mua trọn bộ →</span>
        </a>

        <div class="lotus-tabs" role="tablist">
          <button type="button" data-mode="done" aria-pressed="true">Chọn thành phẩm</button>
          <button type="button" data-mode="make" aria-pressed="false">Nguyên liệu tự làm</button>
        </div>

        <div id="senOrders">
          <div style="font-size:14px;font-weight:600;color:var(--brand);">Chọn màu hoa</div>
          <div class="sen-colors">
            <button type="button" data-shade="gold" aria-pressed="true"><i></i>Vàng – trắng</button>
            <button type="button" data-shade="rose" aria-pressed="false"><i></i>Hồng – trắng</button>
          </div>
        </div>
        <div id="senKit" hidden>
          <div style="font-size:14px;font-weight:600;color:var(--brand);">Bạn cần hỏi nhóm nguyên liệu nào?</div>
          <div class="sen-supplies" id="senSupplies"></div>
        </div>

        <div class="sen-qty">
          <label for="petalN">Số lượng dự kiến</label>
          <div class="v7-step">
            <button type="button" id="petalDec" aria-label="Giảm 1">−</button>
            <input type="number" id="petalN" min="1" max="500" value="1" />
            <button type="button" id="petalInc" aria-label="Tăng 1">+</button>
          </div>
        </div>

        <div class="prepare-note">
          <p id="senTally"></p>
          <small id="senAdvice"></small>
        </div>

        <button type="button" id="prepareQuoteBtn" class="btn btn-pri" style="width:100%;">Soạn yêu cầu báo giá →</button>
      </section>
    </div>

    <dialog id="origDlg" class="v7-dlg" aria-label="Ảnh gốc hoa sen">
      <div style="position:relative;">
        <button type="button" id="closeOrig" class="v7-x-btn" aria-label="Đóng ảnh" style="position:absolute;right:12px;top:12px;">✕</button>
        <img src="/sf-v7/img/hoa-sen-hai-mau.jpg" alt="Ảnh đầy đủ các mẫu hoa sen vàng trắng và hồng trắng" />
      </div>
    </dialog>

    <dialog id="msgDlg" class="v7-dlg" aria-label="Lời nhắn gửi xưởng">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <h2 style="margin:0;font-size:24px;">Lời nhắn gửi xưởng</h2>
        <button type="button" id="closeMsg" class="v7-x-btn" aria-label="Đóng">✕</button>
      </div>
      <p style="font-size:13.5px;color:var(--muted);margin-top:8px;">Bạn có thể chỉnh sửa lại rồi sao chép để gửi trực tiếp cho xưởng.</p>
      <textarea id="msgText" rows="7" aria-label="Nội dung yêu cầu"></textarea>
      <button type="button" id="copyMsgBtn" class="btn btn-pri" style="width:100%;">Sao chép lời nhắn</button>
      <div id="msgFeedback" role="status" style="font-size:13px;color:var(--brand);margin-top:10px;"></div>
      ${meta.zaloUrl ? `<a class="btn btn-zalo" href="${escapeHtmlSeo(meta.zaloUrl)}" target="_blank" rel="noopener noreferrer" style="width:100%;margin-top:10px;">Nhắn Zalo gửi xưởng ↗</a>` : ''}
      <a href="/?tab=CONTACT" style="display:block;text-align:center;color:var(--brown);font-weight:600;margin-top:12px;text-decoration:underline;">Mở trang liên hệ xưởng →</a>
    </dialog>
  `

  const extraBodyScript = `<script>
  (function(){
    var ranges = {
      bo: { key:'bo', name:'Nến bơ hoa sen', mats:['nen','bac','mau','khuon','chen','hop'] },
      sap: { key:'sap', name:'Nến sáp hoa sen', mats:['nen','bac','mau','khuon','chen','hop'] },
      decor: { key:'decor', name:'Hoa sen trang trí', mats:['duc','mau','khuon','chen','hop'] }
    };
    var labels = {
      nen: ['Bơ làm nến', 'Sáp làm nến'],
      bac: ['Bấc và đế bấc'],
      duc: ['Vật liệu đúc phù hợp'],
      mau: ['Màu và hương', 'Màu trang trí'],
      khuon: ['Khuôn hoa sen'],
      chen: ['Chén hoặc đế'],
      hop: ['Hộp quà và thiệp']
    };
    var sp = new URLSearchParams(location.search);
    var curKey = ranges[sp.get('loai')] ? sp.get('loai') : 'bo';
    var diy = sp.get('chon') === 'tu-lam';
    var initGroup = sp.get('nhom') || '';
    var shade = 'gold';
    var checkedMap = {};

    function getQty() { return Math.max(1, Math.min(500, Math.floor(Number(document.getElementById('petalN').value) || 1))); }
    function getNeeded() {
      var boxes = document.querySelectorAll('#senSupplies input:checked');
      var out = [];
      for (var i = 0; i < boxes.length; i++) out.push(boxes[i].value);
      return out;
    }
    function setCrop(c) {
      document.getElementById('senPic').setAttribute('data-crop', c);
      var tb = document.querySelectorAll('.sen-thumbs button');
      for (var i = 0; i < tb.length; i++) tb[i].setAttribute('aria-pressed', tb[i].getAttribute('data-crop') === c ? 'true' : 'false');
      if (c !== 'all') shade = c;
      var cb = document.querySelectorAll('[data-shade]');
      for (var j = 0; j < cb.length; j++) cb[j].setAttribute('aria-pressed', cb[j].getAttribute('data-shade') === shade ? 'true' : 'false');
      updateDetails();
    }
    function updateDetails() {
      var n = getQty();
      var r = ranges[curKey];
      var sTxt = shade === 'gold' ? 'vàng trắng' : 'hồng trắng';
      var needed = getNeeded();
      document.getElementById('senTally').textContent = diy
        ? ('Đã chọn ' + needed.length + ' nhóm · Dự làm ' + n + ' sản phẩm')
        : (n + ' × ' + r.name + ' · ' + sTxt);
      document.getElementById('senAdvice').textContent = diy
        ? 'Danh sách gợi ý. Xưởng sẽ xác nhận vật liệu, định lượng và giá theo quy cách.'
        : 'Hỏi xưởng qua Zalo về kích thước, giá số lượng lớn và thời gian chuẩn bị.';
      document.getElementById('prepareQuoteBtn').disabled = diy && !needed.length;
    }
    function render(first) {
      var r = ranges[curKey];
      document.getElementById('flowerTitle').textContent = r.name;
      var kbs = document.querySelectorAll('[data-kind]');
      for (var i = 0; i < kbs.length; i++) kbs[i].setAttribute('aria-pressed', kbs[i].getAttribute('data-kind') === curKey ? 'true' : 'false');
      var mbs = document.querySelectorAll('[data-mode]');
      for (var j = 0; j < mbs.length; j++) mbs[j].setAttribute('aria-pressed', (mbs[j].getAttribute('data-mode') === 'make') === diy ? 'true' : 'false');
      document.getElementById('seeLessonBar').hidden = curKey === 'decor';
      document.getElementById('senOrders').hidden = diy;
      document.getElementById('senKit').hidden = !diy;
      if (!checkedMap[curKey]) {
        checkedMap[curKey] = (first && initGroup && r.mats.indexOf(initGroup) >= 0) ? [initGroup] : r.mats.slice();
      }
      var selSet = checkedMap[curKey];
      document.getElementById('senSupplies').innerHTML = r.mats.map(function(mk) {
        var lbl = mk === 'nen' ? labels.nen[curKey === 'sap' ? 1 : 0] : (mk === 'mau' && curKey === 'decor' ? labels.mau[1] : labels[mk][0]);
        var on = selSet.indexOf(mk) >= 0;
        return '<label><input type="checkbox" data-part="' + mk + '" value="' + lbl + '" ' + (on ? 'checked' : '') + ' /><span>' + lbl + '</span></label>';
      }).join('');
      updateDetails();
    }
    document.getElementById('senKinds').addEventListener('click', function(e) {
      var b = e.target.closest('[data-kind]'); if (!b) return;
      curKey = b.getAttribute('data-kind'); render(false);
    });
    var tabs = document.querySelectorAll('[data-mode]');
    for (var i = 0; i < tabs.length; i++) tabs[i].onclick = function() { diy = this.getAttribute('data-mode') === 'make'; render(false); };
    var shades = document.querySelectorAll('[data-shade]');
    for (var j = 0; j < shades.length; j++) shades[j].onclick = function() { setCrop(this.getAttribute('data-shade')); };
    var thumbs = document.querySelectorAll('.sen-thumbs button');
    for (var k = 0; k < thumbs.length; k++) thumbs[k].onclick = function() { setCrop(this.getAttribute('data-crop')); };
    document.getElementById('senSupplies').addEventListener('change', function(e) {
      var mk = e.target.getAttribute('data-part');
      var arr = checkedMap[curKey] || [];
      if (e.target.checked) { if (arr.indexOf(mk) < 0) arr.push(mk); }
      else { checkedMap[curKey] = arr.filter(function(x) { return x !== mk; }); }
      updateDetails();
    });
    document.getElementById('petalDec').onclick = function() { var inp = document.getElementById('petalN'); inp.value = Math.max(1, getQty() - 1); updateDetails(); };
    document.getElementById('petalInc').onclick = function() { var inp = document.getElementById('petalN'); inp.value = Math.min(500, getQty() + 1); updateDetails(); };
    document.getElementById('petalN').onchange = updateDetails;

    var origDlg = document.getElementById('origDlg');
    document.getElementById('senPic').onclick = function() { origDlg.showModal(); };
    document.getElementById('closeOrig').onclick = function() { origDlg.close(); };
    origDlg.onclick = function(e) { if (e.target === origDlg) origDlg.close(); };

    var msgDlg = document.getElementById('msgDlg');
    document.getElementById('prepareQuoteBtn').onclick = function() {
      var n = getQty(), r = ranges[curKey], sTxt = shade === 'gold' ? 'vàng trắng' : 'hồng trắng';
      var txt = diy
        ? ('Chào Bơ Mộc Decor, mình muốn tự làm ' + n + ' sản phẩm theo mẫu ' + r.name + '.\\nNhờ xưởng tư vấn các nhóm sau:\\n• ' + getNeeded().join('\\n• ') + '\\nNhờ xưởng báo quy cách, định lượng và giá từng món nhé!')
        : ('Chào Bơ Mộc Decor, mình muốn hỏi ' + n + ' sản phẩm mẫu ' + r.name + ', màu ' + sTxt + '.\\nNhờ xưởng báo kích thước, giá theo số lượng, đóng hộp quà và thời gian chuẩn bị nhé!');
      document.getElementById('msgText').value = txt;
      document.getElementById('msgFeedback').textContent = '';
      msgDlg.showModal();
    };
    document.getElementById('closeMsg').onclick = function() { msgDlg.close(); };
    msgDlg.onclick = function(e) { if (e.target === msgDlg) msgDlg.close(); };
    document.getElementById('copyMsgBtn').onclick = function() {
      var ta = document.getElementById('msgText');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(function() {
          document.getElementById('msgFeedback').textContent = 'Đã sao chép lời nhắn. Bạn có thể dán ngay khi nhắn cho xưởng!';
        }).catch(function() { ta.select(); });
      }
    };
    render(true);
    setCrop('all');
  })();
  </script>`

  return buildSharedSubpageLayoutHtml({
    ...meta,
    pageTitle: `Nến bơ, Nến sáp & Hoa sen trang trí | ${meta.brandName}`,
    metaDescription:
      'Khám phá 3 dòng mẫu Hoa Sen hai màu vàng trắng và hồng trắng tại Bơ Mộc Decor: Nến bơ, Nến sáp, Hoa trang trí và 6 nhóm nguyên liệu tự làm tại nhà.',
    canonicalUrl,
    ogImage: `https://${meta.domain}/sf-v7/img/hoa-sen-hai-mau.jpg`,
    structuredDataObj,
    activeNav: 'LOTUS',
    pageId: 'hoa-sen',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Sản phẩm', href: '/' },
      { label: 'Bộ sưu tập Hoa Sen', href: '/hoa-sen/' },
    ],
    bodyContentHtml,
    extraHeadCss,
    extraBodyScript,
  })
}

// ============================================================================
// 4. /goc-thanh-pham/ — Curated Workshop Showcase + Local Device Card Builder
// ============================================================================
export function generateCustomerShowcasePageHtml(snapshot) {
  const meta = sharedMeta(snapshot)
  const catalog = extractSafeCatalogPayload(snapshot)
  const canonicalUrl = `https://${meta.domain}/goc-thanh-pham/`
  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Thư viện ý tưởng', item: `https://${meta.domain}/thu-vien/` },
          { '@type': 'ListItem', position: 3, name: 'Góc thành phẩm', item: canonicalUrl },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `Góc thành phẩm & Phối quà thủ công — ${meta.brandName}`,
        url: canonicalUrl,
      },
    ],
  }

  const extraHeadCss = `
    ${SHARED_DIALOG_BASE_CSS}
    .proj-cover { background:#eeefe4; border-radius:20px; padding:clamp(22px,3.2vw,44px); display:grid; grid-template-columns:1fr 1.05fr; gap:clamp(20px,3.6vw,48px); align-items:center; margin:8px 0 32px; }
    .proj-cover h1 { font-size:clamp(30px,3.4vw,54px); margin-bottom:10px; }
    .proj-cover p { color:#555d53; font-size:15px; max-width:44ch; margin-bottom:22px; }
    .proj-photos { position:relative; display:grid; grid-template-columns:1fr 1fr; gap:12px; align-items:center; }
    .proj-photos img { width:100%; aspect-ratio:1/1; object-fit:cover; display:block; }
    .proj-photos img:first-child { border-radius:46% 46% 6px 6px; }
    .proj-photos img:nth-child(2) { border-radius:6px 6px 46% 46%; }
    .proj-photos span { position:absolute; left:12px; bottom:12px; background:rgba(40,39,30,0.78); color:#fff; border-radius:999px; font-size:11.5px; padding:5px 12px; }
    .proj-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:20px; }
    .proj-bar h2 { margin:0; font-size:clamp(24px,2.3vw,36px); }
    .proj-tabs { display:inline-flex; background:#f1f1e8; padding:4px; border-radius:999px; gap:4px; }
    .proj-tabs button { min-height:38px; padding:0 16px; border-radius:999px; border:none; background:transparent; font-size:13.5px; font-weight:500; color:var(--brand); cursor:pointer; }
    .proj-tabs button[aria-pressed="true"] { background:var(--brand); color:#fff; }
    .proj-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:26px 20px; margin-bottom:26px; }
    .plan-card { text-align:left; border:none; background:transparent; padding:0; cursor:pointer; display:flex; flex-direction:column; color:var(--brand); }
    .plan-img { width:100%; aspect-ratio:1.3; border-radius:14px; overflow:hidden; background:#f1eee4; }
    .plan-img img { width:100%; height:100%; object-fit:cover; display:block; transition:transform .35s; }
    .plan-card:hover .plan-img img { transform:scale(1.045); }
    .plan-meta { font-size:12px; color:var(--muted); margin-top:12px; }
    .plan-name { font-family:var(--lora); font-size:clamp(19px,1.5vw,24px); font-weight:500; margin:4px 0 10px; line-height:1.28; }
    .plan-foot { display:flex; align-items:center; justify-content:space-between; padding-top:10px; margin-top:auto; border-top:1px solid var(--line); font-size:13.5px; color:var(--brown); font-weight:500; }
    .plan-plus { width:30px; height:30px; border-radius:50%; background:#ecf0e6; color:var(--brand); display:grid; place-items:center; font-size:18px; }
    .plan-card:hover .plan-plus { background:var(--brand); color:#fff; }
    #ideaSheetDlg { width:min(840px,94vw); }
    #ideaSheetDlg[open] { display:grid; grid-template-columns:48% 52%; }
    .is-photo { background:#f1eee4; min-height:360px; position:relative; }
    .is-photo img { width:100%; height:100%; object-fit:cover; display:block; position:absolute; inset:0; }
    .is-body { padding:26px; position:relative; }
    .is-row { display:flex; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid #ebeae0; font-size:13.5px; }
    .is-row img { width:48px; height:48px; border-radius:8px; object-fit:cover; }
    #submitDlg { width:min(520px,94vw); padding:24px; }
    #submitDlg label { display:block; font-size:13.5px; font-weight:600; color:var(--brand); margin:14px 0 5px; }
    #submitDlg input, #submitDlg textarea, #submitDlg select { width:100%; border:1px solid #c5cbbb; border-radius:8px; padding:9px 11px; font-size:14px; background:#fff; }
    @media (max-width:900px) { .proj-cover, #ideaSheetDlg[open] { grid-template-columns:1fr; } .proj-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .is-photo { min-height:240px; } }
    @media (max-width:540px) { .proj-grid { grid-template-columns:1fr; } }
  `

  const bodyContentHtml = `
    <section class="proj-cover">
      <div>
        <a class="over-eyebrow" href="/thu-vien/">Thư viện ý tưởng</a>
        <h1>Góc thành phẩm</h1>
        <p>Một bộ quà bạn vừa gói hay góc bàn trà bạn yêu thích? Xem các gợi ý phối sẵn của xưởng hoặc thử ghép ảnh thành phẩm của riêng bạn trên thiết bị.</p>
        <button type="button" id="openSubmitBtn" class="btn btn-pri">+ Thử ảnh của bạn</button>
      </div>
      <div class="proj-photos">
        <img src="/sf-v7/img/hero-doi-hu.jpg" alt="Hũ trụ cam đất và trắng mộc" />
        <img src="/sf-v7/img/promo-khay.jpg" alt="Hoa sen bên khay oval" />
        <span>Ảnh của xưởng</span>
      </div>
    </section>

    <div class="proj-bar">
      <h2 id="projHeading">Gợi ý từ xưởng</h2>
      <div class="proj-tabs" role="tablist">
        <button type="button" data-tab="studio" aria-pressed="true">Mẫu của xưởng</button>
        <button type="button" data-tab="guest" aria-pressed="false">Ảnh của khách</button>
      </div>
    </div>

    <div class="proj-grid" id="projGrid"></div>
    <div id="noGuestBox" hidden style="text-align:center;padding:44px 12px;background:#fff;border:1px solid var(--line);border-radius:16px;margin-bottom:24px;">
      <h3 style="font-family:var(--lora);font-size:24px;color:var(--brand);margin-bottom:8px;">Chờ thành phẩm đầu tiên</h3>
      <p style="color:var(--muted);max-width:460px;margin:0 auto 18px;font-size:14.5px;">Ảnh của khách sẽ xuất hiện ở đây sau khi chủ ảnh đồng ý chia sẻ và xưởng duyệt đăng.</p>
      <button type="button" id="openSubmitBtn2" class="btn btn-out">Thử ảnh của bạn</button>
    </div>

    <dialog id="ideaSheetDlg" class="v7-dlg" aria-label="Chi tiết gợi ý phối quà"></dialog>

    <dialog id="submitDlg" class="v7-dlg" aria-label="Thử ảnh thành phẩm của bạn">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <h2 style="margin:0;font-size:24px;">Thử ảnh của bạn</h2>
        <button type="button" id="closeSubmit" class="v7-x-btn" aria-label="Đóng">✕</button>
      </div>
      <p style="font-size:13px;color:var(--muted);margin-top:6px;">Bản xem thử chỉ hiển thị cục bộ trên trình duyệt của bạn — ảnh không tự tải lên máy chủ.</p>
      <form id="workForm">
        <label for="photoFile">Chọn ảnh thành phẩm (JPG/PNG/WebP, tối đa 8 MB)</label>
        <input type="file" id="photoFile" accept="image/jpeg,image/png,image/webp" required />
        <label for="workName">Tên thành phẩm *</label>
        <input id="workName" maxlength="65" required placeholder="Ví dụ: Góc bàn trà bên cửa sổ" />
        <label for="workAuthor">Tên hiển thị (tùy chọn)</label>
        <input id="workAuthor" maxlength="32" placeholder="Ẩn danh" />
        <label for="workTip">Mẹo phối màu của bạn *</label>
        <textarea id="workTip" maxlength="350" rows="3" required placeholder="Bạn đã chọn màu hũ, khay hoặc gói quà như thế nào?"></textarea>
        <label for="workProdSel">Sản phẩm tiêu biểu đã dùng</label>
        <select id="workProdSel" required></select>
        <button type="submit" class="btn btn-pri" style="width:100%;margin-top:16px;">Xem thử bài đăng →</button>
      </form>
      <div id="workPreviewBox" hidden style="margin-top:14px;">
        <div id="workCardPreview"></div>
        <button type="button" id="editWorkBtn" style="border:none;background:transparent;color:var(--brown);font-weight:600;padding:10px 0;cursor:pointer;">← Sửa lại</button>
        <label style="display:flex;gap:8px;align-items:flex-start;font-weight:400;font-size:13px;margin:8px 0 14px;">
          <input type="checkbox" id="allowWorkCb" style="width:18px;height:18px;margin-top:2px;" />
          <span>Tôi có quyền sử dụng ảnh và đồng ý để Bơ Mộc Decor đăng ảnh, tên hiển thị và mẹo phối màu này trong Góc thành phẩm.</span>
        </label>
        <button type="button" id="downloadWorkBtn" class="btn btn-pri" style="width:100%;" disabled>Tải mô tả gửi xưởng (.txt)</button>
        ${meta.zaloUrl ? `<a class="btn btn-zalo" href="${escapeHtmlSeo(meta.zaloUrl)}" target="_blank" rel="noopener noreferrer" style="width:100%;margin-top:10px;">Nhắn Zalo gửi xưởng ↗</a>` : ''}
        <a href="/lien-he/" style="display:block;text-align:center;color:var(--brown);font-weight:600;margin-top:12px;text-decoration:underline;">Mở trang liên hệ xưởng ↗</a>
      </div>
      <div id="workErr" role="alert" style="color:#963116;font-size:13px;margin-top:10px;"></div>
    </dialog>
    <div id="projToast" class="v7-toast-bar" role="status"></div>
  `

  const extraBodyScript = `<script>
  (function(){
    var CAT = ${safeJsonEmbed(catalog)};
    var bySku = {};
    CAT.products.forEach(function(p) { bySku[p.sku] = p; });
    function findProd(sku) { return bySku[String(sku || '').toUpperCase()] || null; }
    function fmtVND(n) { return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('vi-VN') + ' ₫'; }
    function esc(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
    var plans = [
      { title:'Búp sen trên khay', cover:'/sf-v7/img/hero-sen-khay.jpg', tip:'Phối hũ trắng mộc với khay oval be. Đặt hũ lệch một bên để chừa chỗ gác nhẫn.', items:[['BM-DEC-SEN-TRANG',1],['BM-DEC-OVAL-BE',1]], recipe:'sen' },
      { title:'Hũ sọc nắp chóp', cover:(findProd('BM-DEC-LAMA-LUN') && findProd('BM-DEC-LAMA-LUN').img) || '/sf-v7/img/hero-sen-khay.jpg', tip:'Chọn giấy lót màu ngà làm nổi đường gân thân hũ, buộc dây gai mảnh quanh hộp.', items:[['BM-DEC-LAMA-LUN',1]] },
      { title:'Đôi cốc trắng mộc', cover:(findProd('BM-DEC-COC-TRON') && findProd('BM-DEC-COC-TRON').img) || '/sf-v7/img/hero-doi-hu.jpg', tip:'Một cốc đựng cọ nhỏ, một cốc đựng bút — quấn dải giấy màu dịu tạo cặp quà tinh gọn.', items:[['BM-DEC-COC-TRON',2]] },
      { title:'Đôi hũ hai màu', cover:'/sf-v7/img/hero-doi-hu.jpg', tip:'Ghép hũ cam đất và trắng mộc thành một đôi, chèn vách ngăn carton khi đóng hộp quà.', items:[['BM-DEC-VAT-BACAU-CAM',1],['BM-DEC-VAT-BACAU-TRANG',1]], recipe:'dat' },
      { title:'Một đóa sen nhỏ', cover:'/sf-v7/img/promo-khay.jpg', tip:'Đặt hoa sen trắng 9cm cạnh gương để đựng nhẫn kèm tấm thiệp viết tay.', items:[['BM-SEN-01-TRANG',1]], recipe:'hoa' },
      { title:'Khay bên cửa sổ', cover:(findProd('BM-DEC-OVAL-BE') && findProd('BM-DEC-OVAL-BE').img) || '/sf-v7/img/promo-khay.jpg', tip:'Đặt tấm thiệp giấy cói vào lòng khay oval 18cm để người nhận thấy lời nhắn ngay khi mở hộp.', items:[['BM-DEC-OVAL-BE',1]] }
    ];
    function addToCmsCart(rows) {
      var key = 'openvn_sf_cart_v1_' + CAT.cid;
      var cur = [];
      try { var raw = localStorage.getItem(key); cur = raw ? JSON.parse(raw) : []; } catch (e) { cur = []; }
      if (!Array.isArray(cur)) cur = [];
      rows.forEach(function(pair) {
        var p = pair[0], q = pair[1];
        if (!p || q <= 0) return;
        var hit = cur.find(function(x) { return x.productId === p.id || x.sku === p.sku; });
        if (hit) hit.quantity = Math.min(10000, (Number(hit.quantity) || 0) + q);
        else cur.push({ productId: p.id, sku: p.sku, quantity: q });
      });
      try { localStorage.setItem(key, JSON.stringify(cur)); } catch (e) {}
      if (window.__syncSubBadges) window.__syncSubBadges();
      var t = document.getElementById('projToast');
      if (t) {
        t.innerHTML = '<span>Đã thêm sản phẩm vào giỏ hàng!</span><a href="/?openCart=1">Xem giỏ &amp; Đặt mua →</a>';
        setTimeout(function() { t.innerHTML = ''; }, 3600);
      }
    }
    function openPlan(p) {
      var dlg = document.getElementById('ideaSheetDlg');
      var rows = p.items.map(function(pair) { var pr = findProd(pair[0]); return pr ? [pr, pair[1]] : null; }).filter(Boolean);
      var total = rows.reduce(function(s, r) { return s + r[0].price * r[1]; }, 0);
      dlg.innerHTML =
        '<div class="is-photo"><img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" /></div>' +
        '<div class="is-body">' +
          '<button type="button" class="v7-x-btn" id="isClose" aria-label="Đóng" style="position:absolute;right:14px;top:14px;">✕</button>' +
          '<small style="color:var(--muted);">Ảnh của xưởng</small>' +
          '<h2 style="margin:6px 0 8px;font-size:26px;">' + esc(p.title) + '</h2>' +
          '<p style="font-size:14px;color:#555a4f;margin-bottom:16px;">' + esc(p.tip) + '</p>' +
          '<div style="font-weight:650;font-size:13.5px;color:var(--brand);margin-bottom:8px;">Sản phẩm gợi ý</div>' +
          rows.map(function(r) {
            return '<a class="is-row" href="/san-pham/' + esc(r[0].slug) + '/">' +
              (r[0].img ? '<img src="' + esc(r[0].img) + '" alt="" />' : '') +
              '<span style="flex:1;"><strong>' + esc(r[0].name) + '</strong><small style="display:block;color:var(--muted);">' + r[1] + ' × ' + esc(r[0].variant || r[0].unit) + '</small></span>' +
              '<strong>' + fmtVND(r[0].price * r[1]) + '</strong></a>';
          }).join('') +
          '<div style="display:flex;justify-content:space-between;background:#eff1e8;padding:12px 14px;border-radius:10px;margin:14px 0;font-weight:650;color:var(--brand);"><span>Tạm tính</span><strong>' + fmtVND(total) + '</strong></div>' +
          '<button type="button" id="isAddBtn" class="btn btn-pri" style="width:100%;">+ Thêm sản phẩm vào giỏ hàng</button>' +
          (p.recipe ? '<a href="/thu-vien/#' + esc(p.recipe) + '" style="display:block;text-align:center;color:var(--brown);font-size:13.5px;font-weight:600;margin-top:12px;">Xem clip phối mẫu →</a>' : '') +
        '</div>';
      dlg.querySelector('#isClose').onclick = function() { dlg.close(); };
      dlg.querySelector('#isAddBtn').onclick = function() { addToCmsCart(rows); dlg.close(); };
      dlg.onclick = function(e) { if (e.target === dlg) dlg.close(); };
      dlg.showModal();
    }
    function renderTab(tab) {
      var grid = document.getElementById('projGrid');
      var noG = document.getElementById('noGuestBox');
      document.getElementById('projHeading').textContent = tab === 'guest' ? 'Thành phẩm của khách' : 'Gợi ý từ xưởng';
      var btns = document.querySelectorAll('.proj-tabs button');
      for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-tab') === tab ? 'true' : 'false');
      if (tab === 'guest') { grid.innerHTML = ''; noG.hidden = false; return; }
      noG.hidden = true;
      grid.innerHTML = plans.map(function(p, idx) {
        return '<button type="button" class="plan-card" data-pidx="' + idx + '">' +
          '<div class="plan-img"><img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" loading="lazy" /></div>' +
          '<span class="plan-meta">Ảnh của xưởng</span>' +
          '<span class="plan-name">' + esc(p.title) + '</span>' +
          '<span class="plan-foot"><span>Xem cách phối và sản phẩm</span><span class="plan-plus">+</span></span>' +
        '</button>';
      }).join('');
    }
    document.getElementById('projGrid').addEventListener('click', function(ev) {
      var c = ev.target.closest('[data-pidx]');
      if (c) openPlan(plans[Number(c.getAttribute('data-pidx'))]);
    });
    var tBtns = document.querySelectorAll('.proj-tabs button');
    for (var i = 0; i < tBtns.length; i++) tBtns[i].onclick = function() { renderTab(this.getAttribute('data-tab')); };
    renderTab('studio');

    var sel = document.getElementById('workProdSel');
    if (sel) {
      sel.innerHTML = '<option value="">Chọn mẫu sản phẩm đã dùng</option>' +
        CAT.products.map(function(p) { return '<option value="' + esc(p.sku) + '">' + esc(p.name + (p.variant ? ' · ' + p.variant : '')) + '</option>'; }).join('');
    }
    var subDlg = document.getElementById('submitDlg');
    var form = document.getElementById('workForm');
    var prevBox = document.getElementById('workPreviewBox');
    var errEl = document.getElementById('workErr');
    var objUrl = '', workData = null;
    function openSub() { errEl.textContent = ''; form.hidden = false; prevBox.hidden = true; subDlg.showModal(); }
    document.getElementById('openSubmitBtn').onclick = openSub;
    document.getElementById('openSubmitBtn2').onclick = openSub;
    document.getElementById('closeSubmit').onclick = function() { subDlg.close(); };
    subDlg.onclick = function(e) { if (e.target === subDlg) subDlg.close(); };
    subDlg.addEventListener('close', function() { if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = ''; } form.reset(); });
    form.onsubmit = function(ev) {
      ev.preventDefault();
      errEl.textContent = '';
      var f = document.getElementById('photoFile').files[0];
      if (!f || f.size > 8 * 1024 * 1024) { errEl.textContent = 'Vui lòng chọn ảnh JPG/PNG/WebP tối đa 8 MB.'; return; }
      if (objUrl) URL.revokeObjectURL(objUrl);
      objUrl = URL.createObjectURL(f);
      workData = {
        fileName: f.name,
        title: document.getElementById('workName').value.trim(),
        author: document.getElementById('workAuthor').value.trim() || 'Ẩn danh',
        tip: document.getElementById('workTip').value.trim(),
        sku: document.getElementById('workProdSel').value
      };
      document.getElementById('workCardPreview').innerHTML =
        '<div class="plan-img" style="margin-bottom:10px;"><img src="' + objUrl + '" alt="" style="object-fit:contain;background:#f4f2e9;" /></div>' +
        '<small style="color:var(--muted);">Ảnh của ' + esc(workData.author) + '</small>' +
        '<h3 style="font-family:var(--lora);font-size:22px;color:var(--brand);margin:4px 0 6px;">' + esc(workData.title) + '</h3>' +
        '<p style="font-size:14px;color:#555a4f;">' + esc(workData.tip) + '</p>';
      document.getElementById('allowWorkCb').checked = false;
      document.getElementById('downloadWorkBtn').disabled = true;
      form.hidden = true; prevBox.hidden = false;
    };
    document.getElementById('editWorkBtn').onclick = function() { form.hidden = false; prevBox.hidden = true; };
    document.getElementById('allowWorkCb').onchange = function() { document.getElementById('downloadWorkBtn').disabled = !this.checked; };
    document.getElementById('downloadWorkBtn').onclick = function() {
      if (!workData) return;
      var lines = ['GÓC THÀNH PHẨM / BƠ MỘC DECOR', workData.title, 'Tên hiển thị: ' + workData.author, 'Tên tệp ảnh: ' + workData.fileName, 'Mã sản phẩm: ' + workData.sku, '', workData.tip];
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\\uFEFF', lines.join('\\n')], { type: 'text/plain;charset=utf-8' }));
      a.download = 'Bo-Moc-Thanh-pham.txt';
      a.click();
      setTimeout(function() { URL.revokeObjectURL(a.href); }, 1500);
    };
  })();
  </script>`

  return buildSharedSubpageLayoutHtml({
    ...meta,
    pageTitle: `Góc thành phẩm & Phối quà thủ công | ${meta.brandName}`,
    metaDescription:
      'Xem 6 bộ gợi ý phối quà thủ công của xưởng Bơ Mộc Decor và công cụ thử ghép ảnh thành phẩm cục bộ trên trình duyệt.',
    canonicalUrl,
    ogImage: `https://${meta.domain}/sf-v7/img/hero-doi-hu.jpg`,
    structuredDataObj,
    activeNav: 'SHOWCASE',
    pageId: 'thanh-pham',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Thư viện ý tưởng', href: '/thu-vien/' },
      { label: 'Góc thành phẩm', href: '/goc-thanh-pham/' },
    ],
    bodyContentHtml,
    extraHeadCss,
    extraBodyScript,
  })
}

// ============================================================================
// 5. /nguyen-lieu/ — 7 Craft Material Groups + DIY Tutorial Feature Card
// ============================================================================
export function generateMaterialsHubPageHtml(snapshot) {
  const meta = sharedMeta(snapshot)
  const products = Array.isArray(snapshot?.products) ? snapshot.products : []
  const canonicalUrl = `https://${meta.domain}/nguyen-lieu/`
  const structuredDataObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Trang chủ', item: `https://${meta.domain}/` },
          { '@type': 'ListItem', position: 2, name: 'Nguyên liệu & dụng cụ', item: canonicalUrl },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `Nguyên liệu & Dụng cụ Đúc Nến Thủ công — ${meta.brandName}`,
        url: canonicalUrl,
      },
    ],
  }

  const vessels = products
    .filter((p) => /hũ|cốc|nến/i.test(String(p.cleanTitle || p.name || '')))
    .slice(0, 4)

  const extraHeadCss = `
    .mat-hero { background:#203629 url("/sf-v7/img/bg-sen-xanh.jpg") center / cover no-repeat; color:#fffcf1; border-radius:20px; padding:clamp(28px,4vw,56px) clamp(22px,4.5vw,56px); margin:8px 0 24px; position:relative; overflow:hidden; }
    .mat-hero::before { content:""; position:absolute; inset:0; background:linear-gradient(90deg,rgba(21,41,29,0.82),rgba(21,41,29,0.5)); }
    .mat-hero > * { position:relative; z-index:1; }
    .mat-hero .over-eyebrow { color:#f2d5a0; }
    .mat-hero h1 { color:#fffcf1; font-size:clamp(30px,3.6vw,54px); margin-bottom:10px; }
    .mat-hero p { color:#eef2e6; max-width:56ch; font-size:15px; }
    .supply7 { display:grid; grid-template-columns:clamp(180px,22vw,280px) 1fr auto; align-items:center; gap:22px; background:#f4efe4; border-radius:16px; overflow:hidden; padding-right:26px; margin-bottom:28px; color:var(--brand); transition:box-shadow .2s; }
    .supply7:hover { box-shadow:0 10px 26px rgba(35,63,50,0.09); }
    .supply7-pic { width:100%; height:100%; min-height:152px; background:url("/sf-v7/img/hero-duc-sen.jpg") 0 15% / 202% auto no-repeat; }
    .supply7 h2 { margin:4px 0 6px; font-size:clamp(22px,2vw,30px); }
    .supply7 p { font-size:14px; color:#585848; }
    .supply7-cta { font-size:14px; font-weight:600; color:var(--brown); white-space:nowrap; }
    .mat-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)); gap:16px; margin:16px 0 34px; }
    .mat-card { background:#fff; border:1px solid var(--line); border-radius:16px; padding:20px; display:flex; flex-direction:column; gap:10px; transition:border-color .18s, transform .18s; }
    .mat-card:hover { border-color:var(--brand); transform:translateY(-2px); }
    .mat-ico { width:44px; height:44px; border-radius:12px; background:#f0f3e9; color:var(--brand); display:grid; place-items:center; }
    .mat-card h3 { font-family:var(--lora); font-size:20px; font-weight:500; color:var(--brand); margin:0; }
    .mat-card p { font-size:13.5px; color:var(--muted); line-height:1.6; }
    .mat-card a { margin-top:auto; padding-top:8px; font-size:13.5px; font-weight:600; color:var(--brown); }
    .mat-card a:hover { text-decoration:underline; text-underline-offset:4px; }
    @media (max-width:760px) {
      .supply7 { grid-template-columns:1fr; padding-right:0; }
      .supply7-pic { min-height:140px; }
      .supply7 > div:nth-child(2) { padding:0 18px; }
      .supply7-cta { padding:0 18px 18px; }
    }
  `

  const groupCardsHtml = CRAFT_GROUPS.map(
    (g) => `<article class="mat-card">
      <div class="mat-ico">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${g.path}"/></svg>
      </div>
      <h3>${escapeHtmlSeo(g.title)}</h3>
      <p>${escapeHtmlSeo(g.text)}</p>
      <a href="/hoa-sen/?loai=${g.key === 'duc' ? 'decor' : 'sap'}&amp;chon=tu-lam&amp;nhom=${g.key}">Hỏi xưởng nhóm này →</a>
    </article>`
  ).join('')

  const vesselCardsHtml = vessels.length
    ? `<section>
        <h2>Hũ thạch cao &amp; Nến bơ có sẵn tại xưởng</h2>
        <div class="grid-cards">
          ${vessels
            .map((p) => {
              const slug = buildProductSeoSlug(p)
              const title = p.variantLabel ? `${p.cleanTitle || p.name} (${p.variantLabel})` : p.cleanTitle || p.name
              return `<a class="p-card" href="/san-pham/${escapeHtmlSeo(slug)}/">
                ${p.image ? `<img src="${escapeHtmlSeo(p.image)}" alt="${escapeHtmlSeo(title)}" loading="lazy" referrerpolicy="no-referrer" />` : ''}
                <div class="p-card-b">
                  <div class="p-card-t">${escapeHtmlSeo(title)}</div>
                  <div class="p-card-p">${Math.round(Number(p.retailPrice) || 0).toLocaleString('vi-VN')} ₫</div>
                </div>
              </a>`
            })
            .join('')}
        </div>
      </section>`
    : ''

  const bodyContentHtml = `
    <section class="mat-hero">
      <div class="over-eyebrow">Cùng làm tại nhà</div>
      <h1>Nguyên liệu &amp; dụng cụ thủ công</h1>
      <p>Chọn trọn bộ 5 món đúc nến hoa sen hoặc hỏi riêng từng nhóm nguyên liệu sáp, bấc cotton, khuôn silicone, màu hương và hộp quà tại xưởng Bơ Mộc.</p>
    </section>

    <a class="supply7" href="/huong-dan-lam-nen-sen/">
      <div class="supply7-pic" aria-hidden="true"></div>
      <div style="padding:14px 0;">
        <div style="font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--brown);">Hướng dẫn 4 bước · 00:48</div>
        <h2>Tự làm nến hoa sen tại nhà</h2>
        <p>Xem clip từng công đoạn căn bấc, rót sáp, gỡ cánh và tự chọn trọn bộ hay từng món còn thiếu.</p>
      </div>
      <span class="supply7-cta">Xem hướng dẫn &amp; chọn bộ →</span>
    </a>

    <h2>7 nhóm nguyên liệu gợi ý</h2>
    <div class="mat-grid">${groupCardsHtml}</div>
    ${vesselCardsHtml}
  `

  return buildSharedSubpageLayoutHtml({
    ...meta,
    pageTitle: `Nguyên liệu & Dụng cụ Đúc Nến Thủ công | ${meta.brandName}`,
    metaDescription:
      '7 nhóm nguyên liệu và dụng cụ tự làm nến hoa sen, đúc thạch cao tại nhà: sáp đúc khuôn, bấc cotton, khuôn silicone, màu hương, hũ chén và hộp quà.',
    canonicalUrl,
    ogImage: `https://${meta.domain}/sf-v7/img/hero-duc-sen.jpg`,
    structuredDataObj,
    activeNav: 'MATERIALS',
    pageId: 'nguyen-lieu',
    breadcrumbs: [
      { label: 'Trang chủ', href: '/' },
      { label: 'Nguyên liệu & dụng cụ', href: '/nguyen-lieu/' },
    ],
    bodyContentHtml,
    extraHeadCss,
  })
}
