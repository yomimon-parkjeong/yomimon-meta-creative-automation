import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive, ArrowDownToLine, ArrowLeft, ArrowRight, BadgePercent, Box, Check, ChevronDown,
  CircleAlert, ClipboardList, Columns2, Copy, FileText, FolderOpen, ImageIcon, LayoutTemplate,
  Maximize2, Package, Palette, Plus, Save, ScanLine, Sparkles, X,
} from 'lucide-react';
import { CanvasEditor } from './CanvasEditor';
import { Dialog, Field, Upload } from './controls';
import { BrandForm, BriefForm, HookForm, OfferForm, ProductForm } from './Forms';
import { Layers, Numeric } from './Layers';
import {
  adaptPlacement, blankFor, currentPlacement, currentProduct, DEMO_ASSET,
  makeLayer, makeProject, offerText, PRESETS, removeLayers, uid,
  type DocumentRecord, type Layer, type Placement, type Project,
} from './model';
import { canvasBlob, decodeImages, loadPlacementFonts, render, type Images, type Notice } from './render';
import { makeCSV, review } from './review';
import { createBackup, download, fileStem, getSavedProjects, readBackup, readUpload, restoreLastProject, saveProject, setActive } from './storage';

type Panel = 'projects' | 'product' | 'brief' | 'brand' | 'offer' | 'hook' | 'custom' | 'export' | 'image' | 'placeProduct';
const PANEL_TITLE: Record<Panel, string> = {
  projects: '프로젝트', product: '상품 관리', brief: '기획 상세', brand: '브랜드 설정', offer: '혜택 설정',
  hook: '후킹 문구 설정', custom: '사용자 지정 지면', export: '소재 내보내기', image: '이미지 레이어 추가', placeProduct: '등록 상품 배치',
};
const TYPES = [['evergreen', '상시'], ['seasonal', '시즌'], ['custom', '직접 설정']] as const;
const EMPTY_NOTICES: Notice[] = [];
const ISSUE_URL = import.meta.env.VITE_GITHUB_ISSUES_URL;

async function demoRecord(): Promise<DocumentRecord> {
  const response = await fetch(`${import.meta.env.BASE_URL}sample-player.png`);
  if (!response.ok) throw new Error('예제 이미지를 불러올 수 없습니다.');
  const blob = new Blob([await response.arrayBuffer()], { type: 'image/png' });
  return { project: makeProject(true), assets: { [DEMO_ASSET]: blob } };
}

export function App() {
  const [record, setRecord] = useState<DocumentRecord>(() => ({ project: makeProject(true), assets: {} }));
  const [selected, setSelected] = useState<string[]>([]);
  const [canvasSelection, setCanvasSelection] = useState(false);
  const [images, setImages] = useState<Images>({});
  const [assetLoading, setAssetLoading] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [library, setLibrary] = useState<DocumentRecord[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [safe, setSafe] = useState(false);
  const [notices, setNotices] = useState<Notice[]>(EMPTY_NOTICES);
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const [exportType, setExportType] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [custom, setCustom] = useState({ width: 1200, height: 628 });
  const [replaceDraft, setReplaceDraft] = useState(false);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const latest = useRef(record);
  const revision = useRef(0);
  const operation = useRef(false);
  const { project, assets } = record;
  const placement = currentPlacement(project);
  const product = currentProduct(project);
  const productImage = product.assetId ? images[product.assetId] : undefined;

  const notify = useCallback((message: string, error = false) => setToast({ message, error }), []);
  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let active = true;
    const initial = async () => {
      let item: DocumentRecord | undefined;
      try { item = await restoreLastProject(); }
      catch { if (active) notify('브라우저 저장소를 열 수 없습니다. ZIP 백업을 사용할 수 있습니다.', true); }
      const restored = Boolean(item);
      try { item ??= await demoRecord(); }
      catch { item = { project: makeProject(), assets: {} }; if (active) notify('예제를 불러오지 못했습니다. 내 상품으로 시작할 수 있습니다.', true); }
      if (!active) return;
      latest.current = item;
      setRecord(item);
      setSelected(currentPlacement(item.project).layers.filter(layer => layer.role === 'headline').map(layer => layer.id));
      setSaved(restored);
      setReady(true);
    };
    void initial();
    return () => { active = false; };
  }, [notify]);
  useEffect(() => {
    let active = true;
    let decoded: Images | null = null;
    setAssetLoading(true);
    void decodeImages(assets).then(images => {
      if (active) {
        decoded = images;
        setImages(images);
        setAssetLoading(false);
      } else for (const img of Object.values(images)) URL.revokeObjectURL(img.src);
    });
    return () => {
      active = false;
      if (decoded) for (const img of Object.values(decoded)) URL.revokeObjectURL(img.src);
    };
  }, [assets]);
  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  function commit(next: DocumentRecord, changed = true) {
    latest.current = next;
    revision.current++;
    setRecord(next);
    if (changed) {
      setDirty(true);
      setSaved(false);
    }
  }
  function change(edit: (project: Project) => Project, needsReview = false) {
    const original = latest.current;
    const modified = edit(original.project);
    const next = { ...modified, updated: Date.now(), brief: needsReview ? { ...modified.brief, confirmed: false } : modified.brief };
    commit({ ...original, project: next });
  }
  function changeLayers(edit: (layers: Layer[]) => Layer[], needsReview = false) {
    change(item => ({ ...item, placements: item.placements.map(place => place.id === item.active ? { ...place, layers: edit(place.layers) } : place) }), needsReview);
  }
  function changeBrief(partial: Partial<Project['brief']>) {
    change(item => ({ ...item, brief: { ...item.brief, ...partial } }), partial.confirmed === undefined);
  }
  function changeOffer(partial: Partial<Project['offer']>) {
    change(item => {
      const offer = { ...item.offer, ...partial };
      const placements = item.placements.map(place => ({
        ...place,
        layers: place.layers.map(layer => {
          if (layer.role === 'offerText') return { ...layer, text: offerText(offer), visible: offer.enabled };
          if (layer.role === 'offerShape') return { ...layer, visible: offer.enabled };
          return layer;
        }),
      }));
      return { ...item, offer, placements };
    }, true);
  }

  function fail(error: unknown) {
    notify(error instanceof Error ? error.message : '작업을 완료하지 못했습니다.', true);
  }
  async function run(action: () => Promise<void>) {
    if (operation.current) return;
    setToast(null);
    operation.current = true;
    setBusy(true);
    try { await action(); }
    catch (error) { fail(error); }
    finally { operation.current = false; setBusy(false); }
  }
  function closePanel() {
    setPanel(null);
    setToast(null);
    setDiscard(null);
  }
  function openPanel(next: Panel) {
    setToast(null);
    setDiscard(null);
    setPanel(next);
    if (next === 'projects') void getSavedProjects().then(setLibrary).catch(() => notify('브라우저 저장 목록에 접근할 수 없습니다.', true));
  }
  function openRecord(item: DocumentRecord, persisted: boolean, markDirty = false) {
    commit(item, markDirty);
    setDirty(markDirty);
    setSaved(persisted);
    setNotices(EMPTY_NOTICES);
    setSelected(currentPlacement(item.project).layers.filter(layer => layer.role === 'headline').map(layer => layer.id));
    setCanvasSelection(false);
    setActive(item.project.id);
    closePanel();
  }
  function switchRecord(action: () => void) {
    if (dirty) setDiscard(() => action);
    else action();
  }
  function save() {
    void run(async () => {
      const { project, assets } = latest.current;
      const start = revision.current;
      await saveProject(project, assets);
      if (start === revision.current) {
        setDirty(false);
        setSaved(true);
      }
      notify('현재 브라우저에 저장했습니다.');
      if (panel === 'projects') setLibrary(await getSavedProjects());
    });
  }
  function saveCopy(template = false) {
    void run(async () => {
      const { project, assets } = latest.current;
      const item = { ...project, id: uid(), template, title: `${project.title.slice(0, 108)} ${template ? '템플릿' : '복제본'}`, updated: Date.now() };
      await saveProject(item, assets);
      if (template) {
        setActive(project.id);
        setLibrary(await getSavedProjects());
        notify('템플릿을 프로젝트 목록에 저장했습니다.');
      } else {
        openRecord({ project: item, assets }, true);
        notify('복제본을 브라우저에 저장했습니다.');
      }
    });
  }
  function importZip(file: File) {
    void run(async () => {
      const imported = await readBackup(file);
      const decoded = await decodeImages(imported.assets);
      const passes = Object.keys(decoded).length === Object.keys(imported.assets).length;
      for (const img of Object.values(decoded)) URL.revokeObjectURL(img.src);
      if (!passes) throw new Error('ZIP에서 손상된 이미지를 찾았습니다.');
      const item = { ...imported, project: { ...imported.project, id: uid() } };
      switchRecord(() => {
        openRecord(item, false, true);
        notify('ZIP에서 프로젝트를 복원했습니다.');
      });
    });
  }
  function addAsset(file: File, attach: (asset: { id: string; width: number; height: number }) => void) {
    const projectId = latest.current.project.id;
    void run(async () => {
      const { blob, width, height } = await readUpload(file);
      if (latest.current.project.id !== projectId) return;
      const id = uid();
      commit({ ...latest.current, assets: { ...latest.current.assets, [id]: blob } });
      attach({ id, width, height });
    });
  }

  function choosePlacement(target: Omit<Placement, 'layers'>) {
    if (target.id === project.active) return;
    if (!project.placements.some(item => item.id === target.id) && project.placements.length >= 16) {
      notify('프로젝트당 지면을 16개까지 만들 수 있습니다.', true);
      return;
    }
    change(item => ({
      ...item, active: target.id,
      placements: item.placements.some(place => place.id === target.id) ? item.placements : [...item.placements, adaptPlacement(currentPlacement(item), target)],
    }));
    setNotices(EMPTY_NOTICES);
    setCanvasSelection(false);
  }
  function selectLayer(id: string, multi: boolean) {
    setCanvasSelection(true);
    setSelected(old => multi ? old.includes(id) ? old.filter(value => value !== id) : [...old, id] : [id]);
  }
  function canEdit(id: string, layers = placement.layers): boolean {
    const layer = layers.find(item => item.id === id);
    return Boolean(layer && !layer.locked && (!layer.parentId || canEdit(layer.parentId, layers)));
  }
  function patchLayer(id: string, edit: Partial<Layer>, allowLocked = false) {
    if (!allowLocked && !canEdit(id)) return;
    changeLayers(layers => layers.map(layer => layer.id === id ? { ...layer, ...edit } : layer), edit.text !== undefined || edit.visible !== undefined);
  }
  function moveLayer(id: string, dx: number, dy: number) {
    const target = placement.layers.find(layer => layer.id === id);
    if (target) patchLayer(id, { x: Math.max(-16000, Math.min(16000, target.x + dx)), y: Math.max(-16000, Math.min(16000, target.y + dy)) });
  }
  function appendLayer(layer: Layer) {
    if (currentPlacement(latest.current.project).layers.length >= 200) return notify('지면당 레이어를 200개까지 추가할 수 있습니다.', true);
    changeLayers(layers => [...layers, layer], layer.kind === 'text');
    setSelected([layer.id]);
    setCanvasSelection(true);
  }
  function addLayer(kind: 'text' | 'shape' | 'image' | 'product') {
    if (kind === 'image') return openPanel('image');
    if (kind === 'product') return openPanel('placeProduct');
    appendLayer(makeLayer(kind, {
      x: Math.round(placement.width * .18), y: Math.round(placement.height * .48), w: Math.round(placement.width * .62),
      h: kind === 'text' ? 130 : 220, size: Math.min(64, Math.round(placement.width * .07)), fill: project.brand.text,
    }));
  }
  function addImage(assetId: string, name: string, aspect = 1) {
    const w = Math.min(PlacementSize(placement.width), PlacementSize(placement.height) * aspect);
    appendLayer(makeLayer('image', {
      name, assetId, role: 'product', x: (placement.width - w) / 2, y: placement.height * .5 - w / aspect / 2, w: Math.max(1, w), h: Math.max(1, w / aspect),
    }));
    closePanel();
  }
  function reorderLayer(direction: 1 | -1) {
    const id = selected[0];
    if (!canEdit(id)) return;
    changeLayers(layers => {
      const target = layers.find(layer => layer.id === id)!;
      const peers = layers.filter(layer => layer.parentId === target.parentId);
      const neighbor = peers[peers.indexOf(target) + direction];
      return neighbor ? layers.map(layer => layer.id === id ? neighbor : layer.id === neighbor.id ? target : layer) : layers;
    });
  }
  function duplicateLayer() {
    const item = placement.layers.find(layer => layer.id === selected[0]);
    if (!item) return;
    const copies = new Map<string, Layer>();
    const addCopies = (source: Layer, parent: string | null, top = false) => {
      const copy = { ...source, parentId: parent, id: uid(), name: top ? `${source.name.slice(0, 110)} 복제` : source.name,
        x: top ? Math.min(16000, source.x + 24) : source.x, y: top ? Math.min(16000, source.y + 24) : source.y };
      copies.set(source.id, copy);
      for (const child of placement.layers.filter(layer => layer.parentId === source.id)) addCopies(child, copy.id);
    };
    addCopies(item, item.parentId, true);
    if (placement.layers.length + copies.size > 200) return notify('지면의 레이어 수가 한도를 넘습니다.', true);
    changeLayers(layers => layers.flatMap(layer => copies.has(layer.id) ? [layer, copies.get(layer.id)!] : [layer]), item.kind === 'text');
    setSelected([copies.get(item.id)!.id]);
    setCanvasSelection(true);
  }
  function deleteSelection() {
    const allowed = selected.filter(id => canEdit(id));
    if (!allowed.length) return notify('삭제할 레이어의 잠금을 먼저 해제하세요.', true);
    changeLayers(layers => removeLayers(layers, allowed), true);
    setSelected([]);
  }
  function groupSelection() {
    const chosen = placement.layers.filter(layer => selected.includes(layer.id));
    if (placement.layers.length >= 200 || chosen.length < 2 || chosen.some(layer => layer.parentId !== chosen[0].parentId || !canEdit(layer.id))) {
      return notify('같은 그룹에 있는 잠금 해제 레이어를 둘 이상 선택하세요.', true);
    }
    const group = makeLayer('group', { parentId: chosen[0].parentId, x: 0, y: 0 });
    const anchor = chosen.at(-1)?.id;
    changeLayers(layers => layers.flatMap(layer => !selected.includes(layer.id) ? [layer] :
      layer.id === anchor ? [{ ...layer, parentId: group.id }, group] : [{ ...layer, parentId: group.id }]));
    setSelected([group.id]);
  }
  function ungroupSelection() {
    const group = placement.layers.find(layer => layer.id === selected[0] && layer.kind === 'group');
    if (!group || !canEdit(group.id)) return;
    const children = placement.layers.filter(layer => layer.parentId === group.id);
    const angle = group.rotation * Math.PI / 180;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const relocated = children.map(layer => {
      const cx = layer.kind === 'group' ? 0 : layer.w / 2;
      const cy = layer.kind === 'group' ? 0 : layer.h / 2;
      return {
        ...layer, parentId: group.parentId, rotation: (layer.rotation + group.rotation) % 360, opacity: layer.opacity * group.opacity,
        visible: layer.visible && group.visible,
        x: Math.min(16000, Math.max(-16000, group.x + (layer.x + cx) * cs - (layer.y + cy) * sn - cx)),
        y: Math.min(16000, Math.max(-16000, group.y + (layer.x + cx) * sn + (layer.y + cy) * cs - cy)),
      };
    });
    changeLayers(layers => layers.flatMap(layer => layer.id === group.id ? relocated : layer.parentId === group.id ? [] : [layer]));
    setSelected([]);
  }
  function generate() {
    const item = latest.current.project;
    if (!currentProduct(item).name.trim()) {
      openPanel('product');
      notify('초안에 사용할 상품명을 입력하세요.', true);
      return;
    }
    if (dirty && !replaceDraft) {
      setReplaceDraft(true);
      return;
    }
    const next = blankFor(currentPlacement(item), item);
    change(current => ({ ...current, placements: current.placements.map(value => value.id === next.id ? next : value) }), true);
    setSelected(next.layers.filter(layer => layer.role === 'headline').map(layer => layer.id));
    setCanvasSelection(false);
    setReplaceDraft(false);
    notify('현재 지면에 새 초안을 만들었습니다.');
  }
  const exportNotices = panel === 'export' ? [...review(project, placement), ...notices] : [];
  function exportFile(kind: 'image' | 'csv' | 'zip') {
    void run(async () => {
      const { project } = latest.current;
      const name = fileStem(project.title);
      if (kind === 'zip') {
        download(await createBackup(project, latest.current.assets), `${name}.zip`);
        notify('재편집 ZIP을 내보냈습니다.');
        return;
      }
      if (assetLoading) throw new Error('이미지를 불러오는 중입니다. 잠시 후 다시 시도하세요.');
      const placement = currentPlacement(project);
      const canvas = document.createElement('canvas');
      await loadPlacementFonts(placement).catch(() => { throw new Error('한글 폰트를 불러올 수 없습니다. 글꼴을 바꾸거나 잠시 후 다시 시도하세요.'); });
      const result = render(canvas, placement, images, { jpg: exportType === 'image/jpeg' });
      const findings = [...review(project, placement, new Date()), ...result.notices];
      if (findings.length) throw new Error(findings[0].message);
      if (kind === 'csv') {
        download(new Blob([makeCSV(project, placement)], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
        notify('광고 카피 CSV를 내보냈습니다.');
        return;
      }
      const blob = await canvasBlob(canvas, exportType);
      download(blob, `${name}-${placement.width}x${placement.height}.${exportType === 'image/png' ? 'png' : 'jpg'}`);
      notify('광고 이미지를 내보냈습니다.');
    });
  }
  const receiveNotices = useCallback((items: Notice[]) => {
    setNotices(old => JSON.stringify(old) === JSON.stringify(items) ? old : items);
  }, []);

  return <div className="app">
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><Sparkles size={21} strokeWidth={2.15} /></span><div><strong>요미몬</strong><span> 소재 스튜디오</span></div></div>
      <div className="project-crumb">
        <button onClick={() => openPanel('projects')} className="crumb-button"><FolderOpen size={16} /> 프로젝트 <ChevronDown size={13} /></button>
        <span className="crumb-divider">/</span>
        <input aria-label="프로젝트 이름" value={project.title} maxLength={120} onChange={event => {
          const title = event.target.value;
          change(item => ({ ...item, title }));
        }} onBlur={() => {
          if (!latest.current.project.title.trim()) change(item => ({ ...item, title: '새 광고 소재' }));
        }} />
      </div>
      <div className="header-actions">
        <span className="save-state"><i className={saved ? 'saved' : ''} />{saved ? '브라우저에 저장됨' : dirty ? '저장 전 변경 있음' : '브라우저 작업 중'}</span>
        <button className="button button-outline save-action" disabled={!ready || busy} onClick={save}><Save size={16} /><span>저장</span></button>
        <button className="button button-primary export-action" disabled={!ready} onClick={() => openPanel('export')}><ArrowDownToLine size={16} /><span>내보내기</span></button>
      </div>
    </header>

    <div className="workspace">
      <aside className="left-panel">
        <div className="left-title"><h1>소재 만들기</h1><p>상품과 기획을 선택해 초안을 만드세요.</p></div>
        <section className="left-section">
          <div className="section-title left-subtitle"><Package size={16} /><h2>상품</h2></div>
          <button className="product-card" onClick={() => openPanel('product')}>
            <span className="product-thumb">{productImage ? <img src={productImage.src} alt="" /> : <Box size={22} />}</span>
            <span className="product-label"><strong>{product.name || '내 상품 등록'}</strong><small>{product.assetId === DEMO_ASSET ? '예제 상품' : product.sku || (product.name ? '등록 상품' : '이름 · 이미지 추가')}</small></span>
            <ChevronDown size={15} />
          </button>
        </section>
        <section className="left-section">
          <div className="section-title left-subtitle"><ClipboardList size={16} /><h2>기획</h2></div>
          <div className="segments plan-tabs" aria-label="기획 유형">{TYPES.map(([value, label]) => <button key={value} aria-pressed={project.brief.type === value} onClick={() => changeBrief({ type: value })}>{label}</button>)}</div>
          <Field label="후킹 유형"><select value={project.brief.hook} onChange={event => {
            if (event.target.value === '__custom') {
              openPanel('hook');
            } else changeBrief({ hook: event.target.value });
          }}>
            {project.brief.hooks.map(label => <option key={label}>{label}</option>)}
            <option value="__custom">후킹 목록 편집…</option>
          </select></Field>
          <button className="settings-link" onClick={() => openPanel('brief')}><span>기획 상세</span><ArrowRight size={14} /></button>
        </section>
        <section className="left-section settings-section">
          <button className="settings-card" onClick={() => openPanel('offer')}><BadgePercent size={17} /><span>혜택 설정</span><small>{project.offer.enabled ? '사용' : '선택'}</small></button>
          <button className="settings-card" onClick={() => openPanel('brand')}><Palette size={17} /><span>브랜드 설정</span><ArrowRight size={14} /></button>
        </section>
        <div className="generate-area">
          {replaceDraft ? <div className="replace-box">
            <p>현재 지면의 레이어를 새 초안으로 교체할까요?</p>
            <div className="button-row"><button className="button button-outline" onClick={() => setReplaceDraft(false)}>취소</button>
              <button className="button button-primary" onClick={generate}>초안으로 교체</button></div>
          </div> : <button className="button button-primary generate-button" onClick={generate} disabled={!ready}><Sparkles size={17} /> 초안 만들기</button>}
          <p>상품 정보와 선택한 기획을 조합합니다.</p>
        </div>
        <div className="privacy"><span className="privacy-dot" /> 작업 파일은 이 브라우저에 저장됩니다.</div>
      </aside>

      <main className="center-panel">
        <div className="canvas-toolbar">
          <div className="preview-label"><Columns2 size={16} /><span>미리보기</span></div>
          <div className="sizes">
            <div className="segments size-tabs" aria-label="출력 비율">
              {PRESETS.map(item => <button key={item.id} aria-label={`${item.label} ${item.ratio}`} title={item.label} aria-pressed={item.id === placement.id} onClick={() => choosePlacement(item)}>{item.ratio}</button>)}
              {!PRESETS.some(item => item.id === placement.id) && <button aria-pressed="true" onClick={() => openPanel('custom')}>{placement.label}</button>}
            </div>
            <button className="icon-button bordered custom-size" aria-label="사용자 지정 지면" title="사용자 지정 지면" onClick={() => openPanel('custom')}><Plus size={16} /></button>
          </div>
          <button className={`icon-button guide-toggle ${safe ? 'guide-on' : ''}`} aria-pressed={safe} aria-label="안전 영역 표시" title="안전 영역 표시" onClick={() => setSafe(value => !value)}><ScanLine size={18} /></button>
        </div>
        <CanvasEditor placement={placement} images={images} selected={canvasSelection ? selected : []} safe={safe}
          onSelect={selectLayer} onMove={moveLayer} onNotices={receiveNotices} />
        <div className="canvas-footer"><span><Maximize2 size={13} /> {placement.width} × {placement.height} px</span>
          <span className="canvas-footer-label">{placement.label}</span>
          {notices.length > 0 && !assetLoading && <button className="text-button warning-text" onClick={() => openPanel('export')}><CircleAlert size={14} /> 검수 {notices.length}건</button>}</div>
      </main>

      <Layers placement={placement} selected={selected} onSelect={selectLayer}
        mark={(id, edit) => patchLayer(id, edit, true)} patch={patchLayer} add={addLayer} reorder={reorderLayer} copy={duplicateLayer}
        remove={deleteSelection} group={groupSelection} ungroup={ungroupSelection} products={project.products}
        replace={(id, file) => addAsset(file, asset => patchLayer(id, { assetId: asset.id, visible: true }))}
        assign={(id, assetId) => patchLayer(id, { assetId, visible: true })} />
    </div>

    {toast && !panel && <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}>
      {toast.error ? <CircleAlert size={18} /> : <Check size={18} />}<span>{toast.message}</span><button className="icon-button" aria-label="알림 닫기" onClick={() => setToast(null)}><X size={16} /></button>
    </div>}

    {panel && <Dialog title={PANEL_TITLE[panel]} onClose={closePanel}>
      {toast && <div role={toast.error ? 'alert' : 'status'} className={`inline-notice ${toast.error ? 'error' : ''}`}>{toast.error ? <CircleAlert size={16} /> : <Check size={16} />}{toast.message}</div>}
      {discard && <div className="replace-box">
        <p>저장하지 않은 변경이 있습니다. 다른 프로젝트를 열까요?</p>
        <div className="button-row"><button className="button button-outline" onClick={() => setDiscard(null)}>계속 편집</button><button className="button button-primary" onClick={discard}>다른 프로젝트 열기</button></div>
      </div>}
      {panel === 'projects' && <div className="form-stack">
        <div className="start-grid">
          <button className="start-card" disabled={busy} onClick={() => switchRecord(() => { void run(async () => openRecord(await demoRecord(), false)); })}>
            <span className="start-glyph"><LayoutTemplate size={23} /></span><strong>예제로 시작</strong><small>편집 가능한 샘플 열기</small>
          </button>
          <button className="start-card" onClick={() => switchRecord(() => {
            openRecord({ project: makeProject(), assets: {} }, false);
            openPanel('product');
          })}>
            <span className="start-glyph"><Plus size={23} /></span><strong>내 상품으로 시작</strong><small>상품과 브랜드 자료 등록</small>
          </button>
        </div>
        <div className="button-row library-tools">
          <Upload zip label="ZIP 가져오기" onFile={importZip} />
          <button className="button button-outline" disabled={busy} onClick={() => saveCopy()}><Copy size={16} /> 프로젝트 복제</button>
          <button className="button button-outline" disabled={busy} onClick={() => saveCopy(true)}><Archive size={16} /> 템플릿 저장</button>
        </div>
        <h3 className="form-subtitle">이 브라우저에 저장됨</h3>
        {library.length === 0 && <p className="hint">아직 저장한 프로젝트가 없습니다.</p>}
        {library.map(item => <button className="library-item" key={item.project.id} onClick={() => switchRecord(() => {
          const template = item.project.template;
          openRecord(template ? { ...item, project: { ...item.project, id: uid(), template: false, title: `${item.project.title.slice(0, 108)} 사본` } } : item, !template, template);
        })}>
          {item.project.template ? <LayoutTemplate size={18} /> : <FileText size={18} />}<span>{item.project.title}</span>
          <small>{item.project.template ? '템플릿 사용' : new Date(item.project.updated).toLocaleDateString('ko-KR')}</small><ArrowRight size={15} />
        </button>)}
        {ISSUE_URL && <a className="inline-link issue-link" href={ISSUE_URL} target="_blank" rel="noreferrer">GitHub에서 오류 제보 <ArrowRight size={14} /></a>}
      </div>}
      {panel === 'product' && <ProductForm project={project} images={images} onChange={edit => change(edit, true)} addAsset={addAsset} />}
      {panel === 'brief' && <BriefForm project={project} update={changeBrief} />}
      {panel === 'offer' && <OfferForm offer={project.offer} change={changeOffer} />}
      {panel === 'brand' && <BrandForm brand={project.brand} addAsset={addAsset} update={edit => change(item => ({ ...item, brand: { ...item.brand, ...edit } }), true)} />}
      {panel === 'hook' && <HookForm hooks={project.brief.hooks} onApply={hooks => {
        changeBrief({ hooks, hook: hooks.includes(project.brief.hook) ? project.brief.hook : hooks[0] });
        closePanel();
      }} />}
      {panel === 'custom' && <div className="form-stack">
        <div className="form-grid">
          <Numeric label="너비 (px)" value={custom.width} min={160} max={4096} onChange={width => setCustom(item => ({ ...item, width: Math.round(width) }))} />
          <Numeric label="높이 (px)" value={custom.height} min={160} max={4096} onChange={height => setCustom(item => ({ ...item, height: Math.round(height) }))} />
        </div>
        {project.placements.filter(item => !PRESETS.some(value => value.id === item.id)).map(item =>
          <button key={item.id} className="library-item" onClick={() => { choosePlacement(item); closePanel(); }}><span>{item.width} × {item.height} px</span><ArrowRight size={15} /></button>,
        )}
        <button className="button button-primary" onClick={() => {
          const id = `custom-${custom.width}-${custom.height}`;
          closePanel();
          choosePlacement({ id, label: '사용자 지정', ...custom });
        }}>지면 추가</button>
      </div>}
      {panel === 'image' && <div className="form-stack">
        <p className="hint">PNG·JPG 원본을 추가합니다. 각 레이어의 크롭과 위치는 별도로 편집할 수 있습니다.</p>
        <Upload label="이미지 업로드" onFile={file => addAsset(file, asset => addImage(asset.id, file.name.slice(0, 120), asset.width / asset.height))} />
      </div>}
      {panel === 'placeProduct' && <div className="form-stack">
        {!project.products.some(item => item.assetId) && <p className="hint">상품 관리에서 제품 이미지를 먼저 등록하세요.</p>}
        {project.products.filter(item => item.assetId).map(item => <button key={item.id} className="library-item" onClick={() => {
          const image = images[item.assetId!];
          addImage(item.assetId!, item.name || '제품 이미지', image ? image.naturalWidth / image.naturalHeight : 1);
        }}><ImageIcon size={16} /><span>{item.name || '이름 없는 상품'}</span><Plus size={15} /></button>)}
      </div>}
      {panel === 'export' && <div className="form-stack">
        <div className="export-summary"><div><strong>{project.title}</strong><span>{placement.label} · {placement.width} × {placement.height} px</span></div><span className="type-pill">현재 지면</span></div>
        <label className="checkbox review-confirm"><input type="checkbox" checked={project.brief.confirmed} onChange={event => changeBrief({ confirmed: event.target.checked })} /> 상품 특징·가격·후기 등 표시된 문구의 근거를 확인했습니다.</label>
        {exportNotices.length > 0 ? <ul className="review-list">
          {exportNotices.map((item, i) => <li key={i}><CircleAlert size={15} />{item.layerId ?
            <button className="text-button" onClick={() => { selectLayer(item.layerId!, false); closePanel(); }}>{item.message}</button> : item.message}</li>)}
        </ul> : <p className="review-ok"><Check size={16} /> 내보내기 검수를 통과했습니다.</p>}
        <div className="segments export-types">
          <button aria-pressed={exportType === 'image/png'} onClick={() => setExportType('image/png')}>PNG</button>
          <button aria-pressed={exportType === 'image/jpeg'} onClick={() => setExportType('image/jpeg')}>JPG</button>
        </div>
        <p className="hint">{exportType === 'image/png' ? '배경 레이어를 숨기면 투명 배경을 유지합니다.' : '비어 있는 배경은 흰색으로 저장합니다.'}</p>
        <button className="button button-primary" disabled={busy || assetLoading || exportNotices.length > 0} onClick={() => exportFile('image')}><ArrowDownToLine size={17} /> 이미지 다운로드</button>
        <div className="button-row">
          <button className="button button-outline" disabled={busy} onClick={() => exportFile('zip')}><Archive size={16} /> 재편집 ZIP</button>
          <button className="button button-outline" disabled={busy || assetLoading || exportNotices.length > 0} onClick={() => exportFile('csv')}><FileText size={16} /> 광고 카피 CSV</button>
        </div>
        <p className="hint">ZIP에는 모든 지면, 레이어 정보와 원본 이미지가 포함됩니다.</p>
      </div>}
      {['product', 'brief', 'offer', 'brand'].includes(panel) && <div className="dialog-footer"><button className="button button-primary" onClick={closePanel}><Check size={16} /> 편집기로 돌아가기</button></div>}
      {panel === 'placeProduct' && <button className="text-button inline-link" onClick={() => openPanel('product')}><ArrowLeft size={14} /> 상품 관리</button>}
    </Dialog>}
  </div>;
}

const PlacementSize = (pixels: number) => pixels * .65;
