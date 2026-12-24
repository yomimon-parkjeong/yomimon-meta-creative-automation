import { useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { Field, Upload } from './controls';
import { currentProduct, makeProduct, type Product, type Project } from './model';
import type { Images } from './render';
import { landingURL } from './review';

type AssetResult = { id: string; width: number; height: number };
type AddAsset = (file: File, attach: (asset: AssetResult) => void) => void;

export function HookForm({ hooks, onApply }: { hooks: string[]; onApply: (hooks: string[]) => void }) {
  const [lines, setLines] = useState(hooks.join('\n'));
  const items = [...new Set(lines.split('\n').map(line => line.trim()).filter(Boolean))];
  const valid = items.length > 0 && items.length <= 24 && items.every(item => item.length <= 100);
  return <div className="form-stack">
    <Field label="후킹 유형 목록"><textarea value={lines} maxLength={2450} onChange={event => setLines(event.target.value)} rows={6} /></Field>
    <p className="hint">한 줄에 한 유형씩 추가하거나 삭제하세요. 최대 24개까지 저장할 수 있습니다.</p>
    <button className="button button-primary" disabled={!valid} onClick={() => onApply(items)}>후킹 목록 적용</button>
  </div>;
}

export function ProductForm({ project, images, onChange, addAsset }: {
  project: Project; images: Images; onChange: (edit: (project: Project) => Project) => void; addAsset: AddAsset;
}) {
  const product = currentProduct(project);
  const change = (edits: Partial<Product>) => onChange(value => ({
    ...value, products: value.products.map(item => item.id === product.id ? { ...item, ...edits } : item),
  }));
  const image = product.assetId && images[product.assetId];
  const scene = product.sceneId && images[product.sceneId];
  return <div className="form-stack">
    <div className="product-picker">
      <Field label="등록된 상품"><select value={product.id} onChange={event => {
        const newId = event.target.value;
        onChange(value => ({ ...value, activeProduct: newId }));
      }}>{project.products.map(item => <option key={item.id} value={item.id}>{item.name || '이름 없는 상품'}</option>)}</select></Field>
      <button className="button button-outline" disabled={project.products.length >= 40} onClick={() => {
        const next = makeProduct();
        onChange(value => ({ ...value, products: [...value.products, next], activeProduct: next.id }));
      }}><Plus size={16} /> 상품 추가</button>
    </div>
    <div className="form-grid">
      <Field label="상품명"><input value={product.name} maxLength={120} onChange={event => change({ name: event.target.value })} /></Field>
      <Field label="SKU"><input value={product.sku} maxLength={120} onChange={event => change({ sku: event.target.value })} /></Field>
      <Field label="검증된 상품 특징" wide><textarea placeholder="실제로 확인한 특징과 수치" value={product.usp} maxLength={500} onChange={event => change({ usp: event.target.value })} /></Field>
      <Field label="근거 또는 출처" wide><input value={product.evidence} maxLength={500} onChange={event => change({ evidence: event.target.value })} /></Field>
      <Field label="확인된 후기 (선택)" wide><textarea value={product.quote} maxLength={500} onChange={event => change({ quote: event.target.value })} /></Field>
      <Field label="상품 랜딩 URL" wide><input inputMode="url" placeholder="https://" value={product.url} maxLength={2200} onChange={event => change({ url: event.target.value })} /></Field>
    </div>
    <div className="upload-grid">
      <div className="upload-card">
        {image && <img src={image.src} alt="등록된 제품 이미지" />}
        <Upload label="제품 이미지" onFile={file => addAsset(file, asset => change({ assetId: asset.id }))} />
        {product.assetId && <button className="text-button" onClick={() => change({ assetId: null })}>이미지 연결 해제</button>}
      </div>
      <div className="upload-card">
        {scene && <img src={scene.src} alt="등록된 사용 장면" />}
        <Upload label="사용 장면 이미지" onFile={file => addAsset(file, asset => change({ sceneId: asset.id }))} />
        {product.sceneId && <button className="text-button" onClick={() => change({ sceneId: null })}>이미지 연결 해제</button>}
      </div>
    </div>
    <p className="hint">사용 권한이 있는 PNG·JPG를 선택하세요. 파일당 최대 10MB입니다.</p>
  </div>;
}

export function BriefForm({ project, update }: { project: Project; update: (edit: Partial<Project['brief']>) => void }) {
  const brief = project.brief;
  const fields: { key: keyof Pick<Project['brief'], 'event' | 'goal' | 'audience' | 'scene' | 'message' | 'tags' | 'reference' | 'cta' | 'disclosure' | 'landing' | 'timezone'>; label: string; wide?: boolean }[] = [
    { key: 'event', label: '시즌·행사명' }, { key: 'goal', label: '목적' }, { key: 'audience', label: '구매자' },
    { key: 'scene', label: '사용 상황' }, { key: 'message', label: '핵심 메시지 / 제목', wide: true },
    { key: 'tags', label: '키워드' }, { key: 'reference', label: '참고 링크' }, { key: 'cta', label: 'CTA 문구' },
    { key: 'timezone', label: '혜택 시간대' }, { key: 'disclosure', label: '고지 문구', wide: true }, { key: 'landing', label: '이 소재의 랜딩 URL', wide: true },
  ];
  let url = '';
  try { url = landingURL(brief.landing || currentProduct(project).url, brief.utm); } catch { /* The export review identifies malformed URLs. */ }
  return <div className="form-stack">
    <div className="form-grid">
      {fields.map(field => <Field key={field.key} label={field.label} wide={field.wide}>
        {field.key === 'message' ? <textarea maxLength={500} value={brief.message} onChange={event => update({ message: event.target.value })} />
          : <input value={brief[field.key]} maxLength={field.key === 'reference' || field.key === 'landing' ? 2200 : field.key === 'timezone' ? 75 : 500}
            onChange={event => update({ [field.key]: event.target.value })} />}
      </Field>)}
    </div>
    <h3 className="form-subtitle">UTM</h3>
    <div className="form-grid">{(Object.keys(brief.utm) as (keyof typeof brief.utm)[]).map(key =>
      <Field key={key} label={`utm_${key}`}><input maxLength={500} value={brief.utm[key]} onChange={event => update({ utm: { ...brief.utm, [key]: event.target.value } })} /></Field>,
    )}</div>
    {url && <a className="inline-link" href={url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> 랜딩 페이지 열기</a>}
  </div>;
}

export function OfferForm({ offer, change }: { offer: Project['offer']; change: (edit: Partial<Project['offer']>) => void }) {
  const fields = [
    ['name', '행사명', 'text'], ['coupon', '쿠폰', 'text'], ['normal', '정상가 (원)', 'number'],
    ['sale', '할인가 (원)', 'number'], ['percent', '할인율 (%)', 'number'], ['begin', '시작일', 'date'],
    ['end', '종료일', 'date'], ['terms', '적용·중복 조건', 'text'],
  ] as const;
  return <div className="form-stack">
    <label className="checkbox"><input type="checkbox" checked={offer.enabled} onChange={event => change({ enabled: event.target.checked })} /> 소재에 혜택 표시</label>
    {offer.enabled && <div className="form-grid">
      {fields.map(([key, label, type]) => <Field key={key} label={label} wide={key === 'terms'}>
        <input type={type} step={key === 'percent' ? '0.1' : undefined} maxLength={500} value={offer[key]} onChange={event => change({ [key]: event.target.value })} />
      </Field>)}
    </div>}
  </div>;
}

export function BrandForm({ brand, update, addAsset }: { brand: Project['brand']; update: (value: Partial<Project['brand']>) => void; addAsset: AddAsset }) {
  return <div className="form-stack">
    <div className="form-grid">
      <Field label="브랜드명"><input maxLength={500} value={brand.name} onChange={event => update({ name: event.target.value })} /></Field>
      <Field label="기본 여백 (px)"><input type="number" min={0} max={400} value={brand.margin} onChange={event => update({ margin: Math.max(0, Math.min(400, +event.target.value)) })} /></Field>
      {(['background', 'accent', 'text'] as const).map((key, i) => <Field key={key} label={['배경색', '강조색', '텍스트 색'][i]}>
        <input type="color" value={brand[key]} onChange={event => update({ [key]: event.target.value })} />
      </Field>)}
      <Field label="금지 표현 (쉼표 또는 줄바꿈으로 구분)" wide><textarea maxLength={500} value={brand.banned} onChange={event => update({ banned: event.target.value })} /></Field>
    </div>
    <div className="button-row"><Upload label="브랜드 로고 등록" onFile={file => addAsset(file, asset => update({ logo: asset.id }))} />
      {brand.logo && <button className="button button-outline" onClick={() => update({ logo: null })}><Trash2 size={15} /> 로고 분리</button>}</div>
    <p className="hint">브랜드 색상과 로고는 다음 초안에 반영됩니다. 현재 레이어는 속성에서 수정할 수 있습니다.</p>
  </div>;
}
