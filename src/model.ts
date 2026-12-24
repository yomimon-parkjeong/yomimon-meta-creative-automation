import { z } from 'zod';

export const HOOKS = ['부모 고민', '사용 장면', '제품 가치', '선물'];
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const coord = z.number().finite().min(-16000).max(16000);
const dimension = z.number().int().min(160).max(4096);
const layerSchema = z.object({
  id,
  name: z.string().max(120),
  kind: z.enum(['text', 'image', 'shape', 'group']),
  role: z.string().max(45),
  parentId: id.nullable(),
  x: coord, y: coord, w: z.number().min(1).max(16000), h: z.number().min(1).max(16000),
  visible: z.boolean(), locked: z.boolean(), opacity: z.number().min(0).max(1),
  rotation: z.number().min(-360).max(360),
  fill: color, gradient: color.or(z.literal('')),
  shape: z.enum(['box', 'circle', 'star']),
  radius: z.number().min(0).max(4096),
  text: z.string().max(2500), size: z.number().min(4).max(900), weight: z.number().min(100).max(900),
  lineHeight: z.number().min(0.6).max(3), tracking: z.number().min(-40).max(150),
  align: z.enum(['left', 'center', 'right']),
  font: z.enum(['Noto Sans KR Variable', 'sans-serif']),
  assetId: id.nullable(), fit: z.enum(['contain', 'cover']),
  mask: z.enum(['box', 'rounded', 'circle']), cropX: z.number().min(0).max(1), cropY: z.number().min(0).max(1),
  keepRatio: z.boolean(),
});
const productSchema = z.object({
  id, name: z.string().max(120), sku: z.string().max(120),
  usp: z.string().max(500), evidence: z.string().max(500), quote: z.string().max(500),
  url: z.string().max(2200), assetId: id.nullable(), sceneId: id.nullable(),
});
const placementSchema = z.object({
  id, label: z.string().max(100), ratio: z.string().max(20).optional(), width: dimension, height: dimension,
  layers: layerSchema.array().max(200),
}).superRefine((placement, ctx) => {
  const byId = new Map(placement.layers.map(layer => [layer.id, layer]));
  if (byId.size !== placement.layers.length) {
    ctx.addIssue({ code: 'custom', message: '중복 레이어 ID가 있습니다.' });
  }
  for (const layer of placement.layers) {
    let parent = layer.parentId;
    const path = new Set([layer.id]);
    while (parent) {
      const node = byId.get(parent);
      if (node?.kind !== 'group' || path.has(parent)) {
        ctx.addIssue({ code: 'custom', message: '레이어 그룹 구조가 올바르지 않습니다.' });
        break;
      }
      path.add(parent);
      parent = node.parentId;
    }
  }
});
const shortText = z.string().max(500);
export const projectSchema = z.object({
  schemaVersion: z.literal(1), id, title: z.string().trim().min(1).max(120), template: z.boolean(),
  updated: z.number(), active: id, activeProduct: id,
  products: productSchema.array().min(1).max(40),
  placements: placementSchema.array().min(1).max(16),
  brand: z.object({ name: shortText, background: color, accent: color, text: color, logo: id.nullable(), margin: z.number().min(0).max(400), banned: shortText }),
  brief: z.object({
    type: z.enum(['evergreen', 'seasonal', 'custom']), hook: shortText,
    hooks: z.string().trim().min(1).max(100).array().min(1).max(24).default(HOOKS), event: shortText, goal: shortText,
    audience: shortText, scene: shortText, message: shortText, reference: z.string().max(2200),
    tags: shortText, cta: shortText, disclosure: shortText,
    landing: z.string().max(2200), timezone: z.string().max(75), confirmed: z.boolean(),
    utm: z.object({ source: shortText, medium: shortText, campaign: shortText, content: shortText }),
  }),
  offer: z.object({
    enabled: z.boolean(), name: shortText, normal: shortText, sale: shortText, percent: shortText,
    coupon: shortText, terms: shortText, begin: shortText, end: shortText,
  }),
}).refine(project => project.placements.some(place => place.id === project.active)
  && project.products.some(product => product.id === project.activeProduct)
  && new Set(project.placements.map(place => place.id)).size === project.placements.length
  && new Set(project.products.map(product => product.id)).size === project.products.length,
  '프로젝트에서 사용할 상품과 지면을 확인할 수 없습니다.');

export type Project = z.infer<typeof projectSchema>;
export type Product = z.infer<typeof productSchema>;
export type Placement = z.infer<typeof placementSchema>;
export type Layer = z.infer<typeof layerSchema>;
export type Assets = Record<string, Blob>;
export type DocumentRecord = { project: Project; assets: Assets };

export const PRESETS = [
  { id: 'square', label: '정사각형', ratio: '1:1', width: 1080, height: 1080 },
  { id: 'feed', label: '피드', ratio: '4:5', width: 1080, height: 1350 },
  { id: 'story', label: '스토리', ratio: '9:16', width: 1080, height: 1920 },
];
export const DEMO_ASSET = 'sample-player';
export const MAX_ASSET = 10 * 1024 * 1024;
export const uid = () => crypto.randomUUID();
export const currentPlacement = (project: Project) => project.placements.find(place => place.id === project.active)!;
export const currentProduct = (project: Project) => project.products.find(product => product.id === project.activeProduct)!;

export function makeProduct(): Product {
  return { id: uid(), name: '', sku: '', usp: '', evidence: '', quote: '', url: '', assetId: null, sceneId: null };
}

export function makeLayer(kind: Layer['kind'], options: Partial<Layer> = {}): Layer {
  return {
    id: uid(), name: { shape: '도형', text: '텍스트', image: '이미지', group: '그룹' }[kind],
    kind, role: '', parentId: null,
    x: 180, y: 180, w: 560, h: 240, visible: true, locked: false, opacity: 1, rotation: 0,
    fill: '#221637', gradient: '', shape: 'box', radius: 0, text: kind === 'text' ? '새 텍스트' : '',
    size: 64, weight: 700, lineHeight: 1.18, tracking: -1, align: 'left', font: 'Noto Sans KR Variable',
    assetId: null, fit: 'contain', mask: 'box', cropX: 0.5, cropY: 0.5, keepRatio: true,
    ...options,
  };
}

export function makeProject(demo = false): Project {
  const product = demo ? {
    ...makeProduct(), name: '토리 이야기 플레이어', sku: 'DEMO-001',
    usp: '동그란 손잡이와 부드러운 라벤더 컬러', evidence: '합성 예제 이미지에서 확인 가능한 디자인',
    assetId: DEMO_ASSET,
  } : makeProduct();
  const project: Project = {
    schemaVersion: 1, id: uid(), title: demo ? '토리의 이야기 시간' : '새 광고 소재', template: false, updated: Date.now(),
    active: 'feed', activeProduct: product.id, products: [product], placements: [],
    brand: { name: demo ? 'YOMIMON' : '', background: '#ffdf72', accent: '#6338d3', text: '#26154e', logo: null, margin: 76, banned: '' },
    brief: {
      type: 'evergreen', hook: '사용 장면', hooks: [...HOOKS], event: '', goal: '상품 소개', audience: '',
      scene: demo ? '하루 한 편 이야기' : '', message: '', reference: '', tags: '', cta: '자세히 보기',
      disclosure: '', landing: '', timezone: 'Asia/Seoul', confirmed: demo,
      utm: { source: 'facebook', medium: 'paid_social', campaign: '', content: '' },
    },
    offer: { enabled: false, name: '', normal: '', sale: '', percent: '', coupon: '', terms: '', begin: '', end: '' },
  };
  project.placements = [{ ...PRESETS[1], layers: makeComposition(project, demo) }];
  return project;
}

export function offerText(offer: Project['offer']) {
  return [
    offer.name,
    offer.normal.trim() ? `정상가 ${offer.normal.trim()}원` : '',
    offer.sale.trim() ? `${offer.sale.trim()}원` : '',
    offer.percent.trim() ? `${offer.percent.trim()}% 할인` : '',
    offer.coupon,
    offer.terms,
  ].filter(Boolean).join(' · ');
}

export function makeComposition(project: Project, demo = false): Layer[] {
  const { brand, brief, offer } = project;
  const product = currentProduct(project);
  const headline = brief.message.trim() || (demo ? '하루 한 편,\n이야기 시간' :
    brief.hook === '선물' ? `마음을 전하는 선물,\n${product.name || '상품명'}` :
    brief.hook === '부모 고민' ? `함께하는 일상에,\n${product.name || '상품명'}` :
    brief.hook === '사용 장면' && brief.scene ? `${brief.scene}\n${product.name || '상품명'}` :
    !HOOKS.includes(brief.hook) && brief.hook ? `${brief.hook}\n${product.name || '상품명'}` :
    product.name || '상품명을 입력하세요');
  const sub = demo ? '우리 집 작은 이야기 친구' : product.evidence.trim() ? product.usp : '';
  const x = brand.margin;
  const base = makeLayer('shape', { name: '배경', role: 'background', x: 0, y: 0, w: 1080, h: 1350, fill: brand.background, gradient: '#fff0b3', locked: true });
  const spotlight = makeLayer('shape', { name: '배경 원형', role: 'orbit', x: 173, y: 486, w: 769, h: 685, fill: '#ffed9e', gradient: '#ffc950', shape: 'circle', opacity: 0.87 });
  const starOne = makeLayer('shape', { name: '반짝임 장식', role: 'decor', x: 877, y: 510, w: 94, h: 103, fill: '#fff4cd', shape: 'star', rotation: 8 });
  const starTwo = makeLayer('shape', { name: '작은 반짝임', role: 'decor', x: 124, y: 806, w: 56, h: 67, fill: '#fff7d6', shape: 'star', rotation: -12 });
  const title = makeLayer('text', { name: '제목', role: 'headline', text: headline, x, y: 178, w: Math.min(920, 1080 - x * 2), h: 241, size: 103, weight: 900, lineHeight: 1.09, tracking: -5, fill: brand.text });
  const subtitle = makeLayer('text', { name: '보조 문구', role: 'subheading', text: sub, visible: Boolean(sub), x: x + 4, y: 452, w: 890, h: 48, size: 34, weight: 590, fill: '#563b60' });
  const image = makeLayer('image', { name: '제품 이미지', role: 'product', assetId: product.assetId, visible: Boolean(product.assetId), x: 130, y: 480, w: 850, h: 741 });
  const ctaShape = makeLayer('shape', { name: 'CTA 버튼', role: 'ctaShape', x, y: 1202, w: 267, h: 75, fill: brand.accent, radius: 38 });
  const ctaText = makeLayer('text', { name: 'CTA 문구', role: 'ctaText', x, y: 1218, w: 267, h: 44, text: brief.cta, size: 29, weight: 730, align: 'center', fill: '#ffffff' });
  const logo = brand.logo ?
    makeLayer('image', { name: '브랜드 로고', role: 'logo', x, y: 79, w: 249, h: 58, assetId: brand.logo }) :
    makeLayer('text', { name: '브랜드', role: 'logo', x, y: 79, w: 500, h: 55, text: brand.name, size: 32, weight: 850, tracking: 3, fill: brand.accent, visible: Boolean(brand.name) });
  const note = makeLayer('text', { name: '고지 문구', role: 'disclosure', x: 370, y: 1223, w: 634, h: 53, text: brief.disclosure || (demo ? '토리 이야기 플레이어' : ''), size: 24, weight: 670, align: 'right', fill: brand.text, visible: Boolean(brief.disclosure || demo) });
  const badge = makeLayer('shape', { name: '혜택 배지', role: 'offerShape', x: 136, y: 1069, w: 808, h: 73, radius: 23, fill: '#fff8e5', visible: offer.enabled });
  const badgeText = makeLayer('text', { name: '혜택 문구', role: 'offerText', text: offerText(offer), x: 151, y: 1085, w: 777, h: 42, size: 25, weight: 760, fill: brand.text, align: 'center', visible: offer.enabled });
  const scene = makeLayer('image', { name: '사용 장면', role: 'scene', assetId: product.sceneId, x: 300, y: 538, w: 600, h: 560, opacity: 0.37, fit: 'cover', mask: 'circle' });
  const event = brief.type !== 'evergreen' && brief.event.trim()
    ? [makeLayer('text', { name: '기획 라벨', role: 'event', x: 625, y: 82, w: 378, h: 52, text: brief.event, align: 'right', size: 27, fill: brand.accent })] : [];
  return [base, spotlight, ...(product.sceneId ? [scene] : []), starOne, starTwo, image, logo, ...event, title, subtitle, badge, badgeText, ctaShape, ctaText, note];
}

export function adaptPlacement(source: Placement, target: Omit<Placement, 'layers'>): Placement {
  const horizontal = target.width / source.width;
  const vertical = target.height / source.height;
  const scale = Math.min(horizontal, vertical);
  const layers = source.layers.map(layer => {
    if (layer.role === 'background' && !layer.parentId) return { ...layer, x: 0, y: 0, w: target.width, h: target.height };
    const w = Math.max(1, Math.round(layer.w * scale));
    const h = Math.max(1, Math.round(layer.h * scale));
    const x = layer.parentId ? layer.x * scale : (layer.x + layer.w / 2) * horizontal - w / 2;
    const y = layer.parentId ? layer.y * scale : (layer.y + layer.h / 2) * vertical - h / 2;
    return { ...layer, x: Math.round(x), y: Math.round(y), w, h, size: Math.max(4, Math.round(layer.size * scale)), radius: Math.round(layer.radius * scale), tracking: Math.round(layer.tracking * scale * 10) / 10 };
  });
  return { ...target, layers };
}

export function blankFor(placement: Placement, project: Project) {
  return adaptPlacement({ ...PRESETS[1], layers: makeComposition(project) }, placement);
}

export function layerTitle(layer: Layer) {
  return layer.name || { text: '텍스트', image: '이미지', shape: '도형', group: '그룹' }[layer.kind];
}

export function removeLayers(layers: Layer[], ids: string[]): Layer[] {
  const removed = new Set(ids);
  for (let pass = 0; pass < layers.length; pass++) {
    const count = removed.size;
    for (const layer of layers) if (layer.parentId && removed.has(layer.parentId)) removed.add(layer.id);
    if (removed.size === count) break;
  }
  return layers.filter(layer => !removed.has(layer.id));
}

export function referencedAssets(project: Project) {
  return new Set([
    project.brand.logo,
    ...project.products.flatMap(item => [item.assetId, item.sceneId]),
    ...project.placements.flatMap(place => place.layers.map(layer => layer.assetId)),
  ].filter((asset): asset is string => Boolean(asset)));
}
