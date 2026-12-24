import { useEffect, useId, useRef, type ChangeEvent, type ReactNode } from 'react';
import { ImagePlus, X } from 'lucide-react';

export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`field${wide ? ' field-wide' : ''}`}><span>{label}</span>{children}</label>;
}

export function Upload({ label, onFile, zip = false }: { label: string; onFile: (file: File) => void; zip?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  function changed(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) onFile(file);
    event.target.value = '';
  }
  return <>
    <button type="button" className="button button-outline upload-button" onClick={() => ref.current?.click()}>
      <ImagePlus size={16} />{label}
    </button>
    <input ref={ref} className="sr-only" type="file" aria-label={label + ' 파일 선택'} tabIndex={-1} accept={zip ? '.zip,application/zip' : 'image/png,image/jpeg,.png,.jpg,.jpeg'} onChange={changed} />
  </>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog className="dialog" ref={ref} aria-labelledby={id} onCancel={onClose} onClick={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <div className="dialog-inner">
      <header className="dialog-head"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="닫기" onClick={onClose}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>;
}
