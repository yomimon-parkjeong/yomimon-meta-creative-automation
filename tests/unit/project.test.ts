import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { adaptPlacement, currentPlacement, DEMO_ASSET, makeProject, PRESETS } from '../../src/model';
import { landingURL, review } from '../../src/review';
import { createBackup, readBackup } from '../../src/storage';

describe('광고 소재 검수', () => {
  it('기존 쿼리와 해시를 보존하고 같은 키의 UTM만 교체한다', () => {
    const output = landingURL('https://example.com/product?x=1&utm_source=old&utm_source=old2#offer', {
      source: 'facebook', medium: '', campaign: '가정의 달', content: '',
    });
    const url = new URL(output);
    expect(url.searchParams.get('x')).toBe('1');
    expect(url.searchParams.getAll('utm_source')).toEqual(['facebook']);
    expect(url.searchParams.get('utm_campaign')).toBe('가정의 달');
    expect(url.hash).toBe('#offer');
    expect(() => landingURL('javascript:alert(1)', { source: '', medium: '', campaign: '', content: '' })).toThrow();
  });

  it('서울 시간 기준 종료일을 계산하고, 기간과 가격이 잘못된 소재를 차단한다', () => {
    const project = makeProject(true);
    const placement = currentPlacement(project);
    const banner = placement.layers.find(layer => layer.role === 'offerText')!;
    banner.visible = true;
    banner.text = '시즌 할인';
    Object.assign(project.offer, { enabled: true, begin: '2030-05-01', end: '2030-05-05', normal: '20000', sale: '10000', percent: '50' });
    expect(review(project, placement, new Date('2030-05-05T14:59:59Z'))).toEqual([]);
    project.offer.percent = '10';
    project.offer.coupon = 'CHILDREN';
    const messages = review(project, placement, new Date('2030-05-05T15:00:00Z')).map(item => item.message);
    expect(messages.join(' ')).toMatch(/만료.*쿠폰.*일치/);
  });

  it('지면 변환은 이미지 비율과 텍스트 원문을 유지한다', () => {
    const original = currentPlacement(makeProject(true));
    const projected = adaptPlacement(original, PRESETS[2]);
    const find = (place: typeof original, role: string) => place.layers.find(layer => layer.role === role)!;
    expect(projected.height).toBe(1920);
    expect(find(projected, 'background').h).toBe(1920);
    expect(find(projected, 'headline').text).toBe(find(original, 'headline').text);
    expect(find(projected, 'product').w / find(projected, 'product').h).toBeCloseTo(find(original, 'product').w / find(original, 'product').h);
  });
});

describe('ZIP 백업', () => {
  it('한글 레이어·색·숨김과 PNG 원본을 그대로 복원한다', async () => {
    const project = makeProject(true);
    const title = currentPlacement(project).layers.find(layer => layer.role === 'headline')!;
    Object.assign(title, { text: '한글 재편집', fill: '#ffcc00', visible: false });
    const png = await readFile('public/sample-player.png');
    const backup = await createBackup(project, { [DEMO_ASSET]: new Blob([png], { type: 'image/png' }) });
    const restored = await readBackup(backup);
    expect(restored.project).toEqual(project);
    expect(Buffer.from(await restored.assets[DEMO_ASSET].arrayBuffer()).equals(png)).toBe(true);
  });

  it('형식이 다른 ZIP, 누락된 이미지와 유효하지 않은 그룹을 거부한다', async () => {
    const project = makeProject(true);
    const makeZip = (data: Record<string, Uint8Array>) => new Blob([zipSync(data)]);
    await expect(readBackup(makeZip({ '../manifest.json': strToU8('{}') }))).rejects.toThrow('ZIP');
    await expect(readBackup(makeZip({ 'manifest.json': strToU8(JSON.stringify(project)) }))).rejects.toThrow('원본 이미지');
    currentPlacement(project).layers[0].parentId = currentPlacement(project).layers[0].id;
    await expect(readBackup(makeZip({ 'manifest.json': strToU8(JSON.stringify(project)) }))).rejects.toThrow('레이어');
  });
});
