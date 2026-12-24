import { expect, test, type Download, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';

async function bytes(download: Download) {
  const path = await download.path();
  if (!path) throw new Error('다운로드 파일이 없습니다.');
  return readFile(path);
}

async function sizeOf(page: Page, file: Buffer, mime: string) {
  return page.evaluate(async ({ data, mime }) => {
    const blob = await (await fetch(`data:${mime};base64,${data}`)).blob();
    const image = await createImageBitmap(blob);
    const size = { width: image.width, height: image.height };
    image.close();
    return size;
  }, { data: file.toString('base64'), mime });
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const ready = async (page: Page) => {
  await page.goto('/');
  await expect(page.locator('.product-thumb img')).toBeVisible();
  await expect(button(page, '저장')).toBeEnabled();
};

test('예제 편집 후 저장·복원하고 PNG/JPG 및 ZIP을 다운로드한다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await ready(page);
  const title = page.getByRole('textbox', { name: '문구', exact: true });
  await title.fill('오늘의\n이야기 시간');
  await button(page, '저장').click();
  await expect(page.getByRole('status')).toContainText('브라우저에 저장했습니다');
  await page.reload();
  await expect(title).toHaveValue('오늘의\n이야기 시간');
  await button(page, '정사각형 1:1').click();
  await expect(page.locator('.canvas-footer')).toContainText('1080 × 1080 px');
  await button(page, '내보내기').click();
  await page.getByRole('checkbox', { name: /상품 특징/ }).check();

  const pngEvent = page.waitForEvent('download');
  await button(page, '이미지 다운로드').click();
  const png = await bytes(await pngEvent);
  expect(await sizeOf(page, png, 'image/png')).toEqual({ width: 1080, height: 1080 });
  await button(page, 'JPG').click();
  const jpgEvent = page.waitForEvent('download');
  await button(page, '이미지 다운로드').click();
  const jpg = await bytes(await jpgEvent);
  expect(await sizeOf(page, jpg, 'image/jpeg')).toEqual({ width: 1080, height: 1080 });

  const zipEvent = page.waitForEvent('download');
  await button(page, '재편집 ZIP').click();
  const zip = await bytes(await zipEvent);
  const files = unzipSync(zip);
  expect(Buffer.from(files['assets/sample-player.png']).equals(await readFile('public/sample-player.png'))).toBe(true);
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  expect(manifest.placements).toHaveLength(2);
  expect(manifest.placements[0].layers.some((layer: { text: string }) => layer.text === '오늘의\n이야기 시간')).toBe(true);
  await button(page, '닫기').click();
  await button(page, '프로젝트').click();
  await page.getByLabel('ZIP 가져오기 파일 선택').setInputFiles({ name: 'test.zip', mimeType: 'application/zip', buffer: zip });
  await button(page, '다른 프로젝트 열기').click();
  await expect(title).toHaveValue('오늘의\n이야기 시간');

  await button(page, '프로젝트').click();
  await page.getByLabel('ZIP 가져오기 파일 선택').setInputFiles({ name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('invalid') });
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('ZIP 백업을 열 수 없습니다');
  await button(page, '닫기').click();
  await expect(title).toHaveValue('오늘의\n이야기 시간');
  expect(errors).toEqual([]);
});

test('모바일에서 내 상품을 등록하고 사용자 지정 지면과 만료 혜택을 검수한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const external: string[] = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://127.0.0.1:3912') && !request.url().startsWith('blob:')) external.push(request.url());
  });
  await button(page, '프로젝트').click();
  await page.getByRole('button', { name: /내 상품으로 시작/ }).click();
  await page.getByLabel('상품명', { exact: true }).fill('물방울 컵');
  await page.getByLabel('상품 랜딩 URL').fill('https://example.com/shop?a=1#item');
  await page.getByLabel('제품 이미지 파일 선택').setInputFiles('public/sample-player.png');
  await expect(page.getByAltText('등록된 제품 이미지')).toBeVisible();
  await button(page, '편집기로 돌아가기').click();

  await page.getByLabel('후킹 유형').selectOption('__custom');
  await page.getByLabel('후킹 유형 목록').fill('산책 준비\n선물');
  await button(page, '후킹 목록 적용').click();
  await button(page, '초안 만들기').click();
  await button(page, '초안으로 교체').click();
  await expect(page.getByRole('textbox', { name: '문구', exact: true })).toHaveValue('산책 준비\n물방울 컵');

  await button(page, '사용자 지정 지면').click();
  await button(page, '지면 추가').click();
  await expect(page.locator('.canvas-footer')).toContainText('1200 × 628 px');

  await page.getByRole('button', { name: /혜택 설정/ }).click();
  await page.getByLabel('소재에 혜택 표시').check();
  await page.getByLabel('행사명', { exact: true }).fill('시즌 기획');
  await page.getByLabel('시작일').fill('2020-01-01');
  await page.getByLabel('종료일').fill('2020-01-02');
  await button(page, '편집기로 돌아가기').click();
  await button(page, '내보내기').click();
  await expect(page.getByRole('dialog')).toContainText('혜택 기간이 만료됐습니다');
  await expect(button(page, '이미지 다운로드')).toBeDisabled();
  await button(page, '닫기').click();

  await page.getByRole('button', { name: /혜택 설정/ }).click();
  await page.getByLabel('소재에 혜택 표시').uncheck();
  await button(page, '편집기로 돌아가기').click();
  await button(page, '내보내기').click();
  await page.getByRole('checkbox', { name: /상품 특징/ }).check();
  const csvEvent = page.waitForEvent('download');
  await button(page, '광고 카피 CSV').click();
  const csv = (await bytes(await csvEvent)).toString();
  expect(csv).toContain('https://example.com/shop?a=1&utm_source=facebook&utm_medium=paid_social#item');
  expect(csv).toContain('산책 준비');
  const viewport = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, view: window.innerWidth }));
  expect(viewport.doc).toBe(viewport.view);
  expect(external).toEqual([]);
});

test('세로 지면을 출력하고 레이어 그룹과 텍스트 넘침을 검수한다', async ({ page }) => {
  await ready(page);
  await button(page, '스토리 9:16').click();
  await button(page, '내보내기').click();
  const event = page.waitForEvent('download');
  await button(page, '이미지 다운로드').click();
  expect(await sizeOf(page, await bytes(await event), 'image/png')).toEqual({ width: 1080, height: 1920 });
  await button(page, '닫기').click();

  const list = page.getByLabel('편집 레이어 목록');
  await list.getByRole('button', { name: '제목', exact: true }).click();
  await list.getByRole('button', { name: '보조 문구', exact: true }).click({ modifiers: ['Shift'] });
  await button(page, '선택 레이어 그룹화').click();
  await expect(list.getByRole('button', { name: '그룹', exact: true })).toBeVisible();
  await button(page, '그룹 해제').click();

  await list.getByRole('button', { name: '제목', exact: true }).click();
  await page.getByRole('textbox', { name: '문구', exact: true }).fill('여러 줄 제목입니다.\n'.repeat(15));
  await button(page, '내보내기').click();
  await expect(page.getByRole('dialog')).toContainText('글자가 영역을 넘었습니다');
  await expect(button(page, '이미지 다운로드')).toBeDisabled();
  await button(page, '재편집 ZIP').click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('재편집 ZIP을 내보냈습니다');
});
