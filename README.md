# 요미몬 소재 스튜디오 V1

가입 없이 메타 정적 광고 소재를 제작하는 한국어 브라우저 편집기입니다. 요미몬 샘플을 열거나 자기 상품과 브랜드로 시작할 수 있습니다.

**[V1 공개 테스트 앱 열기](https://yomimon-parkjeong.github.io/yomimon-meta-creative-automation/)**

## 로컬 실행

Node.js 22.12 이상과 npm이 필요합니다.

```bash
npm ci
npm run dev
```

터미널에 출력된 Vite 주소를 브라우저로 엽니다. `npm test`로 검수를 실행하고, `npm run build`와 `npm run preview`로 정적 빌드를 확인할 수 있습니다.

Chromium에서 저장·다운로드·가져오기와 모바일 흐름을 재현하려면 `npm run build`, `npx playwright install chromium`, `npm run test:e2e`를 차례로 실행합니다.

## 사용 방법

1. 예제에서 시작하거나, 상단 **프로젝트 → 내 상품으로 시작**에서 상품명과 제품 PNG·JPG를 등록합니다. 파일당 최대 10MB, 최대 4,000만 픽셀을 지원합니다.
2. **기획**에서 상시·시즌·직접 설정과 후킹을 선택합니다. 혜택·쿠폰·기간 및 브랜드 설정은 선택 항목입니다. **초안 만들기**는 현재 지면에 새 레이어를 조립합니다.
3. **1:1**, **4:5**, **9:16**, **+**로 지면을 만듭니다. 새 지면은 현재 지면의 배치를 참고하며 이후 개별 편집합니다. 사용자 지정 가로·세로는 각 160~4096px입니다.
4. 오른쪽 레이어 목록에서 텍스트를 직접 수정하고 이미지·도형을 교체합니다. 데스크톱에서는 캔버스에서 드래그하거나 방향키로 이동할 수 있습니다. 모바일에서는 레이어의 **위치 및 상세 설정**을 사용할 수 있습니다. Shift 또는 Ctrl/Cmd로 같은 그룹의 항목을 여럿 선택해 그룹화할 수 있습니다.
5. **저장**은 이 주소의 현재 브라우저에 기록합니다. **내보내기 → 재편집 ZIP**으로 모든 지면과 원본을 백업하고, **프로젝트 → ZIP 가져오기**로 별도 프로젝트에 복원합니다. 브라우저나 배포 주소를 바꾸기 전에 ZIP으로 백업하세요.
6. 이미지와 CSV는 현재 지면을 내보냅니다. 미확인 문구나 만료된 혜택은 수정 후 출력합니다. PNG는 투명 배경을 지원하고 JPG는 흰색 바탕에 합성합니다.

브라우저별 글꼴과 미리보기 차이가 있을 수 있습니다. 메타의 지면별 안전 영역은 편집 가이드이며 게시 전 실제 지면에서 확인하세요. 사용 권한을 확보한 이미지와 정보만 사용하세요. 상품 자료와 프로젝트 파일은 브라우저 안에서 처리합니다.

## 공개 정적 배포

### GitHub Pages 테스트 사이트

저장소의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 선택합니다. **Actions → Publish V1 test site → Run workflow**를 실행하면 해당 저장소 경로에 맞춘 정적 빌드가 게시됩니다. 배포 결과의 **github-pages** 링크에서 앱을 실행할 수 있습니다. [GitHub Pages 배포 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

### Cloudflare 공개 정적 배포

`npm run build`가 생성하는 `dist/`를 정적 호스트에 올립니다. Cloudflare Workers Static Assets의 무료 플랜을 위한 `wrangler.jsonc`가 포함되어 있습니다. 운영자가 Cloudflare에 로그인한 뒤 `npx wrangler deploy`를 실행하면 콘솔에 실제 `workers.dev` 주소가 표시됩니다. 운영 URL에서 로그인 없이 샘플 편집·내보내기와 ZIP 복원을 확인하고 README에 실제 주소를 기재합니다. 이 프로젝트의 코드는 브라우저에서 실행되므로 실행 서버, 데이터베이스, 광고 계정 토큰, 유료 API가 필요하지 않습니다. [Cloudflare 배포 가이드](https://developers.cloudflare.com/workers/static-assets/get-started/)

## 호환성과 제보

Figma와 미리캔버스의 편집본 검수 계획은 [호환성 기록](docs/compatibility.md)을 참고하세요.

저장소를 공개한 뒤 빌드 환경 변수 `VITE_GITHUB_ISSUES_URL`에 실제 Issues 주소를 지정하면 앱의 **프로젝트 → GitHub에서 오류 제보** 링크가 표시됩니다. 브라우저·OS·앱 버전, 재현 순서, 기대 결과와 실제 결과를 공유해 주세요. 공개 제보에는 합성 샘플을 사용해 주세요.

제품 플레이어 샘플은 이 앱을 위해 만든 가상의 이미지입니다. Noto Sans KR 웹폰트는 SIL Open Font License 1.1로 제공됩니다. 원문은 [OFL-NotoSansKR.txt](public/OFL-NotoSansKR.txt)에 포함되어 있습니다.
