import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MAX_ASSET, projectSchema, referencedAssets, type Assets, type DocumentRecord, type Project } from './model';

const MAX_ARCHIVE = 64 * 1024 * 1024;
const MAX_MANIFEST = 4 * 1024 * 1024;
const DATABASE = 'yomimon-studio-v1';
const COLLECTION = 'projects';
const ACTIVE_KEY = 'yomimon-studio-active';

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function database() {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(COLLECTION, { keyPath: 'project.id' });
  return result(request);
}

function finished(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('저장 작업이 중단됐습니다.'));
  });
}

export function setActive(id: string) {
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* IndexedDB projects remain available. */ }
}

export async function getSavedProjects() {
  const db = await database();
  try {
    const records = await result<DocumentRecord[]>(db.transaction(COLLECTION).objectStore(COLLECTION).getAll());
    return records.flatMap(record => {
      const parsed = projectSchema.safeParse(record.project);
      return parsed.success ? [{ ...record, project: parsed.data }] : [];
    }).sort((a, b) => b.project.updated - a.project.updated);
  } finally {
    db.close();
  }
}

export async function restoreLastProject() {
  const records = await getSavedProjects();
  let activeId: string | null = null;
  try { activeId = localStorage.getItem(ACTIVE_KEY); } catch { /* Fall back to most recent. */ }
  return records.find(item => item.project.id === activeId) ?? records[0];
}

export async function saveProject(project: Project, assets: Assets) {
  const db = await database();
  try {
    const record = { project: projectSchema.parse(project), assets: onlyReferenced(project, assets) };
    const transaction = db.transaction(COLLECTION, 'readwrite');
    const completion = finished(transaction);
    transaction.objectStore(COLLECTION).put(record);
    await completion;
    setActive(project.id);
  } finally {
    db.close();
  }
}

export function onlyReferenced(project: Project, assets: Assets): Assets {
  return Object.fromEntries([...referencedAssets(project)].filter(id => Object.hasOwn(assets, id)).map(id => [id, assets[id]]));
}

const isPng = (bytes: Uint8Array) => [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
const isJpeg = (bytes: Uint8Array) => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
const jpegSof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function dimensions(bytes: Uint8Array): [number, number] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (isPng(bytes) && bytes.length >= 24 && bytes[12] === 73 && bytes[13] === 72 && bytes[14] === 68 && bytes[15] === 82) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (isJpeg(bytes)) {
    let i = 2;
    while (i + 8 < bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 0xda || marker === 0xd9 || i + 7 >= bytes.length) break;
      const length = view.getUint16(i);
      if (length < 2 || i + length > bytes.length) break;
      if (jpegSof.has(marker) && length >= 8) return [view.getUint16(i + 5), view.getUint16(i + 3)];
      i += length;
    }
  }
  return [0, 0];
}

function imageBlob(bytes: Uint8Array, type: string) {
  if (bytes.length > MAX_ASSET || (type === 'image/png' ? !isPng(bytes) : !isJpeg(bytes))) {
    throw new Error('10MB 이하의 유효한 PNG 또는 JPG를 선택하세요.');
  }
  const [w, h] = dimensions(bytes);
  if (!w || !h || w * h > 40_000_000) throw new Error('이미지 크기가 올바르지 않습니다. 4,000만 픽셀 이하의 PNG·JPG를 사용하세요.');
  return new Blob([Uint8Array.from(bytes)], { type });
}

export async function readUpload(file: File) {
  if (file.size > MAX_ASSET) throw new Error('10MB 이하의 PNG 또는 JPG를 선택하세요.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const blob = imageBlob(bytes, isPng(bytes) ? 'image/png' : 'image/jpeg');
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { blob, width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    throw new Error('이미지를 열 수 없습니다. 다른 PNG 또는 JPG를 선택하세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function createBackup(project: Project, assets: Assets) {
  const clean = projectSchema.parse(project);
  const manifest = strToU8(JSON.stringify(clean, null, 2));
  if (manifest.length > MAX_MANIFEST) throw new Error('프로젝트 데이터가 ZIP 백업 한도를 넘었습니다.');
  const files: Record<string, Uint8Array> = { 'manifest.json': manifest };
  let total = manifest.length;
  for (const id of referencedAssets(clean)) {
    const blob = Object.hasOwn(assets, id) ? assets[id] : undefined;
    if (!blob) throw new Error('프로젝트에서 참조하는 원본 이미지를 찾을 수 없습니다.');
    total += blob.size;
    if (total > MAX_ARCHIVE - 1024 * 1024) throw new Error('ZIP 백업은 합계 63MB까지 지원합니다.');
    const extension = blob.type === 'image/png' ? 'png' : 'jpg';
    files[`assets/${id}.${extension}`] = new Uint8Array(await blob.arrayBuffer());
  }
  return new Blob([Uint8Array.from(zipSync(files, { level: 0 }))], { type: 'application/zip' });
}

export async function readBackup(file: Blob): Promise<DocumentRecord> {
  if (file.size > MAX_ARCHIVE) throw new Error('64MB 이하의 ZIP 백업을 선택하세요.');
  const paths = new Set<string>();
  let total = 0;
  let files: ReturnType<typeof unzipSync>;
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        const isManifest = entry.name === 'manifest.json';
        const isAsset = /^assets\/[a-zA-Z0-9_-]{1,100}\.(png|jpg)$/.test(entry.name);
        total += entry.originalSize;
        if ((!isManifest && !isAsset) || paths.has(entry.name) || paths.size >= 3300
          || (entry.compression === 0 && entry.size !== entry.originalSize)
          || entry.originalSize > (isManifest ? MAX_MANIFEST : MAX_ASSET) || total > MAX_ARCHIVE) {
          throw new Error('파일 위치, 개수 또는 압축 해제 크기를 확인하세요.');
        }
        paths.add(entry.name);
        return true;
      },
    });
  } catch {
    throw new Error('ZIP 백업을 열 수 없습니다. 이 앱에서 내보낸 ZIP을 선택하세요.');
  }
  let project: Project;
  try {
    project = projectSchema.parse(JSON.parse(strFromU8(files['manifest.json'])));
  } catch {
    throw new Error('지원하는 프로젝트 버전과 레이어 정보를 확인하세요.');
  }
  let unpacked = files['manifest.json'].length;
  const assets: Assets = {};
  for (const id of referencedAssets(project)) {
    const png = files[`assets/${id}.png`];
    const jpg = files[`assets/${id}.jpg`];
    if ((!png && !jpg) || (png && jpg)) throw new Error('백업에 포함된 원본 이미지 파일을 확인하세요.');
    const bytes = (png || jpg)!;
    unpacked += bytes.length;
    if (unpacked > MAX_ARCHIVE) throw new Error('압축 해제 크기가 너무 큽니다.');
    Object.defineProperty(assets, id, { value: imageBlob(bytes, png ? 'image/png' : 'image/jpeg'), enumerable: true, configurable: true });
  }
  return { project, assets };
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const fileStem = (title: string) => title.trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '') || 'yomimon-ad';
