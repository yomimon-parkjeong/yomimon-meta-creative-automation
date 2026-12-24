import type { Layer, Placement, Project } from './model';
import { currentProduct } from './model';
import type { Notice } from './render';

export function landingURL(value: string, utm: Project['brief']['utm']) {
  if (!value.trim()) return '';
  const url = new URL(value.trim());
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('http(s) 주소를 입력하세요.');
  for (const [key, field] of Object.entries(utm)) if (field.trim()) url.searchParams.set(`utm_${key}`, field.trim());
  return url.toString();
}

function dayInTimezone(time: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
}

export function visibleText(placement: Placement): Layer[] {
  const byId = new Map(placement.layers.map(layer => [layer.id, layer]));
  function visible(layer: Layer): boolean {
    if (!layer.visible || layer.opacity === 0) return false;
    return layer.parentId ? visible(byId.get(layer.parentId)!) : true;
  }
  return placement.layers.filter(layer => layer.kind === 'text' && layer.text.trim() && visible(layer));
}

export function review(project: Project, placement: Placement, now = new Date()): Notice[] {
  const notices: Notice[] = [];
  const texts = visibleText(placement);
  const add = (message: string, layerId?: string) => notices.push({ message, layerId });
  const product = currentProduct(project);
  if (product.name.trim() === '') add('사용할 상품명을 입력하세요.');
  if (!texts.some(layer => layer.role === 'headline')) add('표시할 제목 문구를 확인하세요.');
  if (placement.layers.some(layer => layer.role === 'ctaShape' && layer.visible)) {
    if (!texts.some(layer => layer.role === 'ctaText')) add('CTA 버튼 문구를 입력하세요.');
  }
  if (!project.brief.confirmed) add('내보내기에서 실제로 확인한 문구인지 체크하세요.');
  const banned = project.brand.banned.split(/[,\n]/).map(part => part.trim().toLowerCase()).filter(Boolean);
  for (const layer of texts) {
    const matched = banned.find(term => layer.text.toLowerCase().includes(term));
    if (matched) add(`${layer.name}의 금지 표현 '${matched}'를 수정하세요.`, layer.id);
  }
  try { landingURL(project.brief.landing || product.url, project.brief.utm); }
  catch { add('랜딩 주소를 https:// 또는 http://로 시작하는 절대 URL로 입력하세요.'); }
  const offer = project.offer;
  if (!offer.enabled) return notices;
  try {
    const today = dayInTimezone(now, project.brief.timezone);
    if (!isDate(offer.begin) || !isDate(offer.end)) add('혜택 시작일과 종료일을 모두 지정하세요.');
    else if (offer.begin > offer.end) add('혜택 종료일은 시작일과 같거나 이후여야 합니다.');
    else if (today > offer.end) add('혜택 기간이 만료됐습니다. 기간을 변경하거나 혜택을 끄세요.');
  } catch {
    add('유효한 시간대를 입력하세요. 예: Asia/Seoul');
  }
  if (offer.coupon.trim() && !offer.terms.trim()) add('쿠폰 적용 및 중복 조건을 입력하세요.');
  if (!texts.some(layer => layer.role === 'offerText')) add('표시할 혜택 문구를 확인하세요.');
  const priceValues = [offer.normal, offer.sale].map(value => value.trim().replaceAll(',', ''));
  const [normal, sale] = priceValues.map(value => value === '' ? null : Number(value));
  const percent = offer.percent.trim() ? Number(offer.percent) : null;
  if (priceValues.some(value => value && !/^\d+$/.test(value)) || (normal !== null && (!Number.isSafeInteger(normal) || normal <= 0))
    || (sale !== null && !Number.isSafeInteger(sale))) add('가격은 올바른 원 단위 정수로 입력하세요.');
  if (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 100)) add('할인율은 0~100%로 입력하세요.');
  if (normal !== null && sale !== null) {
    if (sale > normal) add('할인가는 정상가와 같거나 낮아야 합니다.');
    else if (percent !== null && Math.abs((1 - sale / normal) * 100 - percent) > .6) add('입력한 가격과 할인율이 일치하지 않습니다.');
  }
  return notices;
}

function csvField(value: string) {
  const sanitized = /^\s*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${sanitized.replaceAll('"', '""')}"`;
}

export function makeCSV(project: Project, placement: Placement) {
  const product = currentProduct(project);
  const texts = visibleText(placement);
  const value = (role: string) => texts.find(layer => layer.role === role)?.text ?? '';
  const rows = [
    ['소재명', '지면', '크기', '상품', '제목', '보조 카피', 'CTA', '혜택', '랜딩 URL'],
    [project.title, placement.label, `${placement.width}×${placement.height}`, product.name, value('headline'), value('subheading'), value('ctaText'), value('offerText'), landingURL(project.brief.landing || product.url, project.brief.utm)],
  ];
  return '\ufeff' + rows.map(row => row.map(csvField).join(',')).join('\r\n');
}
