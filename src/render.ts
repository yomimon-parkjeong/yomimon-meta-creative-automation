import type { Assets, Layer, Placement } from './model';

export type Images = Record<string, HTMLImageElement>;
export type Notice = { message: string; layerId?: string };
type Hit = { id: string; matrix: DOMMatrix; w: number; h: number; draggable: boolean };
export type Drawing = { hits: Hit[]; notices: Notice[] };

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
const graphemes = (value: string) => [...segmenter.segment(value)].map(item => item.segment);
type TextStyle = CanvasRenderingContext2D & { letterSpacing?: string };

function textLines(ctx: TextStyle, layer: Layer) {
  const font = layer.font === 'sans-serif' ? 'sans-serif' : '"Noto Sans KR Variable", sans-serif';
  ctx.font = `${layer.weight} ${layer.size}px ${font}`;
  const nativeSpacing = 'letterSpacing' in ctx;
  if (nativeSpacing) ctx.letterSpacing = `${layer.tracking}px`;
  const measure = (s: string) => ctx.measureText(s).width + (nativeSpacing ? 0 : Math.max(0, graphemes(s).length - 1) * layer.tracking);
  const lines: string[] = [];
  for (const paragraph of layer.text.split('\n')) {
    let line = '';
    for (const word of paragraph.match(/[^\S\n]+|\S+/gu) ?? []) {
      if (measure(line + word) <= layer.w) {
        line += word;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (!word.trim()) continue;
      for (const char of graphemes(word)) {
        if (line && measure(line + char) > layer.w) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return { lines, measure, nativeSpacing };
}

function paintText(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { lines, measure, nativeSpacing } = textLines(ctx, layer);
  const step = layer.size * layer.lineHeight;
  const overflow = step * lines.length > layer.h + 1 || lines.some(line => measure(line) > layer.w + 1);
  ctx.beginPath();
  ctx.rect(0, 0, layer.w, layer.h);
  ctx.clip();
  ctx.fillStyle = layer.fill;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  lines.forEach((line, i) => {
    const width = measure(line);
    const x = layer.align === 'left' ? 0 : layer.align === 'center' ? (layer.w - width) / 2 : layer.w - width;
    const y = step * (i + 0.5);
    if (nativeSpacing || !layer.tracking) {
      ctx.fillText(line, x, y);
      return;
    }
    let cursor = x;
    for (const char of graphemes(line)) {
      ctx.fillText(char, cursor, y);
      cursor += ctx.measureText(char).width + layer.tracking;
    }
  });
  return overflow;
}

function shapePath(ctx: CanvasRenderingContext2D, w: number, h: number, shape: Layer['shape'], radius: number) {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'star') {
    ctx.moveTo(w / 2, 0);
    ctx.quadraticCurveTo(w * .55, h * .43, w, h / 2);
    ctx.quadraticCurveTo(w * .55, h * .57, w / 2, h);
    ctx.quadraticCurveTo(w * .45, h * .57, 0, h / 2);
    ctx.quadraticCurveTo(w * .45, h * .43, w / 2, 0);
    ctx.closePath();
  } else {
    ctx.roundRect(0, 0, w, h, Math.min(radius, w / 2, h / 2));
  }
}

function paintImage(ctx: CanvasRenderingContext2D, layer: Layer, image: HTMLImageElement) {
  if (layer.mask !== 'box') {
    shapePath(ctx, layer.w, layer.h, layer.mask === 'circle' ? 'circle' : 'box', layer.radius || Math.min(layer.w, layer.h) / 8);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(0, 0, layer.w, layer.h);
    ctx.clip();
  }
  const ratios = [layer.w / image.naturalWidth, layer.h / image.naturalHeight];
  const scale = layer.fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.drawImage(image, (layer.w - width) * layer.cropX, (layer.h - height) * layer.cropY, width, height);
}

export function render(
  canvas: HTMLCanvasElement, placement: Placement, images: Images,
  options: { selected?: string[]; safe?: boolean; jpg?: boolean; dragging?: { id: string; dx: number; dy: number } } = {},
): Drawing {
  if (canvas.width !== placement.width) canvas.width = placement.width;
  if (canvas.height !== placement.height) canvas.height = placement.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저는 Canvas 편집을 지원하지 않습니다.');
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (options.jpg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const hits: Hit[] = [];
  const notices: Notice[] = [];
  const tree = new Map<string | null, Layer[]>();
  for (const layer of placement.layers) {
    const list = tree.get(layer.parentId) ?? [];
    list.push(layer);
    tree.set(layer.parentId, list);
  }
  const paint = (parentId: string | null, parentLocked = false) => {
    for (const layer of tree.get(parentId) ?? []) {
      if (!layer.visible) continue;
      ctx.save();
      const drag = options.dragging?.id === layer.id ? options.dragging : undefined;
      ctx.translate(layer.x + (drag?.dx ?? 0), layer.y + (drag?.dy ?? 0));
      if (layer.rotation) {
        const cx = layer.kind === 'group' ? 0 : layer.w / 2;
        const cy = layer.kind === 'group' ? 0 : layer.h / 2;
        ctx.translate(cx, cy);
        ctx.rotate(layer.rotation * Math.PI / 180);
        ctx.translate(-cx, -cy);
      }
      ctx.globalAlpha *= layer.opacity;
      const locked = layer.locked || parentLocked;
      if (layer.kind === 'group') {
        paint(layer.id, locked);
      } else {
        const matrix = ctx.getTransform();
        hits.push({ id: layer.id, matrix, w: layer.w, h: layer.h, draggable: !locked });
        if (layer.kind === 'text' && paintText(ctx, layer)) notices.push({ layerId: layer.id, message: `${layer.name} 글자가 영역을 넘었습니다. 크기나 글자 영역을 조정하세요.` });
        if (layer.kind === 'shape') {
          shapePath(ctx, layer.w, layer.h, layer.shape, layer.radius);
          let fill: string | CanvasGradient = layer.fill;
          if (layer.gradient) {
            fill = ctx.createLinearGradient(0, 0, layer.w * 0.7, layer.h);
            fill.addColorStop(0, layer.fill);
            fill.addColorStop(1, layer.gradient);
          }
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (layer.kind === 'image') {
          const image = layer.assetId ? images[layer.assetId] : undefined;
          if (image) paintImage(ctx, layer, image);
          else notices.push({ layerId: layer.id, message: `${layer.name}에 사용할 이미지 파일을 확인하세요.` });
        }
        if (layer.kind === 'text' && layer.text.trim() && layer.role !== 'background') {
          const corners = [[0, 0], [layer.w, 0], [0, layer.h], [layer.w, layer.h]];
          if (corners.some(([x, y]) => {
            const point = matrix.transformPoint(new DOMPoint(x, y));
            return point.x < -2 || point.y < -2 || point.x > canvas.width + 2 || point.y > canvas.height + 2;
          })) notices.push({ layerId: layer.id, message: `${layer.name}이 캔버스 밖으로 나갔습니다. 위치나 크기를 조정하세요.` });
        }
      }
      ctx.restore();
    }
  };
  paint(null);
  if (options.safe) {
    const top = placement.height * (placement.height / placement.width > 1.5 ? .14 : .05);
    ctx.strokeStyle = '#713fe8';
    ctx.lineWidth = placement.width / 240;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(placement.width * .06, top, placement.width * .88, placement.height - top * 2);
    ctx.setLineDash([]);
  }
  for (const hit of hits) {
    if (!options.selected?.includes(hit.id)) continue;
    ctx.save();
    ctx.setTransform(hit.matrix);
    ctx.strokeStyle = '#7b4af4';
    ctx.lineWidth = placement.width / 300;
    ctx.strokeRect(0, 0, hit.w, hit.h);
    ctx.restore();
  }
  return { hits, notices };
}

export function pick(hits: Drawing['hits'], x: number, y: number) {
  const point = new DOMPoint(x, y);
  return hits.findLast(hit => {
    const local = hit.matrix.inverse().transformPoint(point);
    return hit.draggable && local.x >= 0 && local.y >= 0 && local.x <= hit.w && local.y <= hit.h;
  });
}

export const canvasBlob = (canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg') =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob && blob.type === type ? resolve(blob) :
    reject(new Error('이미지 파일을 만들 수 없습니다.')), type, .93));

export async function decodeImages(assets: Assets) {
  const entries = await Promise.all(Object.entries(assets).map(async ([id, blob]) => {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 40_000_000) {
        URL.revokeObjectURL(url);
        return null;
      }
      return [id, img] as const;
    } catch {
      URL.revokeObjectURL(url);
      return null;
    }
  }));
  return Object.fromEntries(entries.filter(entry => entry !== null)) as Images;
}

export async function loadPlacementFonts(placement: Placement) {
  const groups = new Map<number, string>();
  for (const layer of placement.layers) {
    if (layer.kind === 'text' && layer.visible && layer.font !== 'sans-serif' && layer.text.trim()) {
      groups.set(layer.weight, (groups.get(layer.weight) ?? '') + layer.text);
    }
  }
  await Promise.all([...groups].map(([weight, text]) => document.fonts.load(`${weight} 30px "Noto Sans KR Variable"`, text)));
}
