import { ArrowDown, ArrowUp, Box, ChevronDown, Copy, Eye, EyeOff, Folder, Group, ImageIcon, Layers3, Lock, Plus, Shapes, Trash2, Type, Ungroup, Unlock } from 'lucide-react';
import { useState } from 'react';
import { Field, Upload } from './controls';
import { layerTitle, type Layer, type Placement, type Product } from './model';

const glyphs = { shape: Box, text: Type, image: ImageIcon, group: Folder };
const kindLabel = { shape: '도형', text: '텍스트', image: '이미지', group: '그룹' };
const ALIGN = { left: '왼쪽', center: '가운데', right: '오른쪽' } as const;

type Props = {
  placement: Placement; selected: string[]; onSelect: (id: string, multi: boolean) => void;
  mark: (id: string, edit: Partial<Layer>) => void; patch: (id: string, edit: Partial<Layer>) => void;
  add: (type: 'text' | 'shape' | 'image' | 'product') => void;
  reorder: (direction: 1 | -1) => void; copy: () => void; remove: () => void;
  group: () => void; ungroup: () => void; replace: (id: string, file: File) => void;
  products: Product[]; assign: (id: string, asset: string) => void;
};

export function Layers(props: Props) {
  const { placement, selected, onSelect, mark, patch, add, reorder, copy, remove, group, ungroup, replace, products, assign } = props;
  const [addOpen, setAddOpen] = useState(false);
  const current = placement.layers.find(layer => layer.id === selected[0]);
  const parent = (layer: Layer) => placement.layers.find(item => item.id === layer.parentId);
  function isLocked(layer: Layer): boolean {
    const group = parent(layer);
    return layer.locked || (group ? isLocked(group) : false);
  }
  const choice = (id: string, edit: Partial<Layer>) => patch(id, edit);
  function list(parentId: string | null = null, depth = 0) {
    return placement.layers.filter(layer => layer.parentId === parentId).toReversed().map(layer => {
      const Icon = glyphs[layer.kind];
      return <div key={layer.id}>
        <div className={`layer-row${selected.includes(layer.id) ? ' is-selected' : ''}${layer.visible ? '' : ' is-hidden'}`}>
          <button className="layer-main" style={{ paddingInlineStart: 8 + depth * 13 }} aria-pressed={selected.includes(layer.id)}
            onClick={event => onSelect(layer.id, event.shiftKey || event.ctrlKey || event.metaKey)}>
            <span className={`layer-glyph ${layer.kind}`}><Icon size={14} /></span><span>{layerTitle(layer)}</span>
          </button>
          <button className="icon-button layer-icon" aria-label={`${layerTitle(layer)} ${layer.visible ? '숨기기' : '표시'}`} onClick={() => mark(layer.id, { visible: !layer.visible })}>
            {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
          <button className="icon-button layer-icon" aria-label={`${layerTitle(layer)} ${layer.locked ? '잠금 해제' : '잠금'}`} onClick={() => mark(layer.id, { locked: !layer.locked })}>
            {layer.locked ? <Lock size={13} /> : <Unlock size={13} />}
          </button>
        </div>
        {layer.kind === 'group' && list(layer.id, depth + 1)}
      </div>;
    });
  }
  return <aside className="right-panel">
    <div className="layers-panel">
      <div className="panel-head"><div className="section-title"><Layers3 size={17} /><h2>레이어</h2><span className="count">{placement.layers.length}</span></div>
        <div className="popover-parent">
          <button className="icon-button bordered" type="button" aria-label="레이어 추가" aria-expanded={addOpen} onClick={() => setAddOpen(value => !value)}><Plus size={18} /></button>
          {addOpen && <div className="popover layer-menu">{([
            ['text', Type, '텍스트'], ['shape', Shapes, '도형'], ['image', ImageIcon, '이미지 업로드'], ['product', Box, '등록 상품 이미지'],
          ] as const).map(([kind, Icon, label]) => <button key={kind} onClick={() => { setAddOpen(false); add(kind); }}><Icon size={16} />{label}</button>)}</div>}
        </div>
      </div>
      <div className="layer-list" aria-label="편집 레이어 목록">{list()}</div>
      <div className="layer-tools">
        <button className="icon-button" aria-label="레이어 위로" disabled={selected.length !== 1 || !current || isLocked(current)} onClick={() => reorder(1)}><ArrowUp size={15} /></button>
        <button className="icon-button" aria-label="레이어 아래로" disabled={selected.length !== 1 || !current || isLocked(current)} onClick={() => reorder(-1)}><ArrowDown size={15} /></button>
        <button className="icon-button" aria-label="선택 레이어 그룹화" title="Shift + 클릭으로 같은 그룹의 레이어 선택" disabled={selected.length < 2} onClick={group}><Group size={15} /></button>
        <button className="icon-button" aria-label="그룹 해제" disabled={selected.length !== 1 || current?.kind !== 'group' || isLocked(current)} onClick={ungroup}><Ungroup size={15} /></button>
        <div className="tool-spacer" />
        <button className="icon-button" aria-label="레이어 복제" disabled={selected.length !== 1 || !current} onClick={copy}><Copy size={15} /></button>
        <button className="icon-button" aria-label="레이어 삭제" disabled={!selected.length} onClick={remove}><Trash2 size={15} /></button>
      </div>
    </div>
    <div className="inspector">
      <div className="panel-head"><h2>레이어 속성</h2>{current && <span className="type-pill">{kindLabel[current.kind]}</span>}</div>
      {!current ? <p className="inspector-empty">캔버스나 목록에서 편집할 레이어를 선택하세요.</p>
      : selected.length > 1 ? <p className="inspector-empty">{selected.length}개 레이어 선택됨</p>
      : <fieldset className="inspector-fields" disabled={isLocked(current)}>
        <Field label="레이어 이름"><input maxLength={120} value={current.name} onChange={event => choice(current.id, { name: event.target.value })} /></Field>
        {current.kind === 'text' && <>
          <Field label="문구"><textarea value={current.text} maxLength={2500} onChange={event => choice(current.id, { text: event.target.value })} /></Field>
          <div className="compact-grid">
            <Numeric label="크기" value={current.size} min={4} max={900} onChange={size => choice(current.id, { size })} />
            <Field label="굵기"><select value={current.weight} onChange={event => choice(current.id, { weight: +event.target.value })}>
              {[...new Set([400, 500, 600, 700, 800, 900, current.weight])].sort((a, b) => a - b).map(weight => <option key={weight}>{weight}</option>)}
            </select></Field>
          </div>
          <div className="compact-grid">
            <Field label="글자 색"><input type="color" value={current.fill} onChange={event => choice(current.id, { fill: event.target.value })} /></Field>
            <Field label="정렬"><select value={current.align} onChange={event => choice(current.id, { align: event.target.value as Layer['align'] })}>
              {Object.entries(ALIGN).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></Field>
          </div>
        </>}
        {current.kind === 'shape' && <div className="compact-grid">
          <Field label="도형"><select value={current.shape} onChange={event => choice(current.id, { shape: event.target.value as Layer['shape'] })}>
            <option value="box">사각형</option><option value="circle">원형</option><option value="star">반짝임</option>
          </select></Field>
          <Field label="채우기"><input type="color" value={current.fill} onChange={event => choice(current.id, { fill: event.target.value })} /></Field>
          <Numeric label="모서리" value={current.radius} min={0} max={4096} onChange={radius => choice(current.id, { radius })} />
          <Field label="그라데이션"><input type="color" value={current.gradient || current.fill} onChange={event => choice(current.id, { gradient: event.target.value })} /></Field>
          {current.gradient && <button className="text-button" onClick={() => choice(current.id, { gradient: '' })}>그라데이션 해제</button>}
        </div>}
        {current.kind === 'image' && <>
          <Upload label="이미지 교체" onFile={file => replace(current.id, file)} />
          {products.some(item => item.assetId) && <Field label="등록 상품으로 교체"><select value="" onChange={event => {
            if (event.target.value) assign(current.id, event.target.value);
          }}><option value="">상품 선택</option>{products.filter(item => item.assetId).map(item => <option key={item.id} value={item.assetId!}>{item.name}</option>)}</select></Field>}
        </>}
        <details className="advanced"><summary>위치 및 상세 설정 <ChevronDown size={14} /></summary>
          <div className="compact-grid">
            <Numeric label="X 위치" value={current.x} min={-16000} max={16000} onChange={x => choice(current.id, { x })} />
            <Numeric label="Y 위치" value={current.y} min={-16000} max={16000} onChange={y => choice(current.id, { y })} />
            {current.kind !== 'group' && <>
              <Numeric label="너비" value={current.w} min={1} max={16000} onChange={w => choice(current.id, current.kind === 'image' && current.keepRatio ? { w, h: Math.min(16000, Math.max(1, Math.round(w * current.h / current.w))) } : { w })} />
              <Numeric label="높이" value={current.h} min={1} max={16000} onChange={h => choice(current.id, current.kind === 'image' && current.keepRatio ? { h, w: Math.min(16000, Math.max(1, Math.round(h * current.w / current.h))) } : { h })} />
            </>}
            <Numeric label="회전 (°)" value={current.rotation} min={-360} max={360} onChange={rotation => choice(current.id, { rotation })} />
            <Numeric label="투명도 (%)" value={Math.round(current.opacity * 100)} min={0} max={100} onChange={opacity => choice(current.id, { opacity: opacity / 100 })} />
            {current.kind === 'text' && <>
              <Numeric label="행간" value={current.lineHeight} min={.6} max={3} step={.05} onChange={lineHeight => choice(current.id, { lineHeight })} />
              <Numeric label="자간" value={current.tracking} min={-40} max={150} step={.1} onChange={tracking => choice(current.id, { tracking })} />
              <Field label="글꼴" wide><select value={current.font} onChange={event => choice(current.id, { font: event.target.value as Layer['font'] })}>
                <option value="Noto Sans KR Variable">Noto Sans KR</option><option value="sans-serif">시스템 기본 글꼴</option>
              </select></Field>
            </>}
            {current.kind === 'image' && <>
              <Field label="크롭 방식"><select value={current.fit} onChange={event => choice(current.id, { fit: event.target.value as Layer['fit'] })}>
                <option value="contain">전체 보이기</option><option value="cover">영역 채우기</option>
              </select></Field>
              <Field label="마스크"><select value={current.mask} onChange={event => choice(current.id, { mask: event.target.value as Layer['mask'] })}>
                <option value="box">직각</option><option value="rounded">둥근 모서리</option><option value="circle">원형</option>
              </select></Field>
              <Numeric label="가로 크롭 (%)" value={current.cropX * 100} min={0} max={100} onChange={cropX => choice(current.id, { cropX: cropX / 100 })} />
              <Numeric label="세로 크롭 (%)" value={current.cropY * 100} min={0} max={100} onChange={cropY => choice(current.id, { cropY: cropY / 100 })} />
            </>}
          </div>
          {!current.parentId && current.kind !== 'group' && <div className="button-row center-controls">
            <button className="button button-outline" onClick={() => choice(current.id, { x: Math.round((placement.width - current.w) / 2) })}>가로 중앙</button>
            <button className="button button-outline" onClick={() => choice(current.id, { y: Math.round((placement.height - current.h) / 2) })}>세로 중앙</button>
          </div>}
          {current.kind === 'image' && <label className="checkbox"><input type="checkbox" checked={current.keepRatio} onChange={event => choice(current.id, { keepRatio: event.target.checked })} /> 크기 비율 유지</label>}
        </details>
      </fieldset>}
    </div>
  </aside>;
}

export function Numeric({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (number: number) => void }) {
  return <Field label={label}><input type="number" min={min} max={max} step={step} key={value} defaultValue={value}
    onBlur={event => {
      const entered = event.target.valueAsNumber;
      const valueInRange = Number.isFinite(entered) ? Math.min(max, Math.max(min, entered)) : value;
      event.target.value = String(valueInRange);
      if (valueInRange !== value) onChange(valueInRange);
    }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></Field>;
}
