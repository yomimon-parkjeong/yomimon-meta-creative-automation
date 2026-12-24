import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Focus, Minus, Plus } from 'lucide-react';
import type { Placement } from './model';
import { loadPlacementFonts, pick, render, type Drawing, type Images, type Notice } from './render';

type Drag = { id: string; startX: number; startY: number; dx: number; dy: number; spin: number; pointer: number };

export function CanvasEditor({ placement, images, selected, safe, onSelect, onMove, onNotices }: {
  placement: Placement; images: Images; selected: string[]; safe: boolean;
  onSelect: (id: string, multi: boolean) => void;
  onMove: (id: string, dx: number, dy: number) => void;
  onNotices: (notices: Notice[]) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Drawing>({ hits: [], notices: [] });
  const drag = useRef<Drag | null>(null);
  const [frame, setFrame] = useState({ w: 600, h: 620 });
  const [zoom, setZoom] = useState(1);
  const [dragState, setDragState] = useState<Drag | null>(null);
  const [fontRevision, setFontRevision] = useState(0);
  useEffect(() => {
    if (!board.current) return;
    const observer = new ResizeObserver(entries => {
      const box = entries[0].contentRect;
      setFrame({ w: box.width, h: box.height });
    });
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let cancel = false;
    void loadPlacementFonts(placement).then(() => {
      if (!cancel) setFontRevision(value => value + 1);
    }).catch(() => undefined);
    return () => { cancel = true; };
  }, [placement]);
  useEffect(() => {
    if (!canvas.current) return;
    drawing.current = render(canvas.current, placement, images, { selected, safe, dragging: dragState ?? undefined });
  }, [placement, images, selected, safe, dragState, fontRevision]);
  useEffect(() => onNotices(drawing.current.notices), [placement, images, onNotices, fontRevision]);

  const fit = Math.max(.05, Math.min((frame.w - 64) / placement.width, (frame.h - 70) / placement.height, 1));
  const scale = fit * zoom;
  const xy = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [(event.clientX - rect.left) * placement.width / rect.width, (event.clientY - rect.top) * placement.height / rect.height];
  };
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    const [x, y] = xy(event);
    const hit = pick(drawing.current.hits, x, y);
    if (!hit) return;
    onSelect(hit.id, event.shiftKey);
    const layer = placement.layers.find(item => item.id === hit.id);
    if (!layer || event.shiftKey || event.pointerType === 'touch') return;
    const spin = Math.atan2(hit.matrix.b, hit.matrix.a) - layer.rotation * Math.PI / 180;
    drag.current = { id: hit.id, startX: x, startY: y, dx: 0, dy: 0, spin, pointer: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const item = drag.current;
    if (!item || event.pointerId !== item.pointer) return;
    const [x, y] = xy(event);
    const sx = x - item.startX;
    const sy = y - item.startY;
    const dx = Math.cos(item.spin) * sx + Math.sin(item.spin) * sy;
    const dy = -Math.sin(item.spin) * sx + Math.cos(item.spin) * sy;
    drag.current = { ...item, dx, dy };
    setDragState(drag.current);
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    const item = drag.current;
    drag.current = null;
    setDragState(null);
    if (item && event.type === 'pointerup' && Math.hypot(item.dx, item.dy) > 2) onMove(item.id, Math.round(item.dx), Math.round(item.dy));
  }
  return <div className="canvas-field" ref={board}>
    <div className="canvas-scroll">
      <div className="canvas-fit" style={{ minWidth: placement.width * scale + 42, minHeight: placement.height * scale + 58 }}>
        <div className="canvas-card">
          <canvas ref={canvas} className="artboard" style={{ width: placement.width * scale, height: placement.height * scale }}
            aria-label="광고 소재 캔버스" tabIndex={0} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
            onKeyDown={event => {
              const directions: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
              const direction = directions[event.key];
              if (!direction || !selected[0]) return;
              event.preventDefault();
              const n = event.shiftKey ? 10 : 1;
              onMove(selected[0], n * direction[0], n * direction[1]);
            }} />
        </div>
      </div>
    </div>
    <div className="zoom-bar" aria-label="미리보기 확대 도구">
      <button className="icon-button" aria-label="축소" disabled={zoom <= .5} onClick={() => setZoom(value => Math.max(.5, value - .25))}><Minus size={16} /></button>
      <span>{Math.round(scale * 100)}%</span>
      <button className="icon-button" aria-label="확대" disabled={zoom >= 3} onClick={() => setZoom(value => Math.min(3, value + .25))}><Plus size={16} /></button>
      <span className="toolbar-divider" />
      <button className="icon-button" aria-label="화면 맞춤" onClick={() => setZoom(1)}><Focus size={17} /></button>
    </div>
  </div>;
}
