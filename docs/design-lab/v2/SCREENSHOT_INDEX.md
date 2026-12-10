# ReRoot 디자인 랩 v2 — 시각 인덱스 (이슈 #59·#60, PR #58)

**Quiet Intelligence(이슈 #60 Phase A)**: 차가운 중성 캔버스 + 절제된 더스티 인디고. 아래 화면은 모두 수정 후 렌더이며, 수정 전(채도 높은 보라 히어로) 비교본은 [screens-before-quiet](screens-before-quiet/)에 있습니다. **오너의 화면별 승인 전까지 Phase B(운영 앱 이식)는 시작하지 않습니다.**

이전 설명: 모든 이미지는 **합성 데이터**의 실제 Chromium 렌더입니다(1440×900, 390×844). 실제 앱이 아니며 운영 UI는 바뀌지 않았습니다.
실행: `docs/design-lab/v2/index.html`을 브라우저로 직접 열기(정적 파일, 서버·네트워크 불필요, 공개 호스팅 없음). 빈 상태는 `?data=empty`. 다시 만들기: `CHROMIUM_PATH=<chromium> node scripts/capture-design-lab-v2.mjs --frames`.

| 화면 | 데스크톱 1440×900 | 모바일 390×844 |
|---|---|---|
| 오늘(풍부) | [today-desktop](screens/today-desktop.png) | [today-mobile](screens/today-mobile.png) |
| 오늘(빈 상태) | [today-empty-desktop](screens/today-empty-desktop.png) | [today-empty-mobile](screens/today-empty-mobile.png) |
| 아틀라스 지도(모바일은 목록이 기본) | [atlas-desktop](screens/atlas-desktop.png) | [atlas-mobile](screens/atlas-mobile.png) |
| 아틀라스: 근거 선택·경로 강조·서랍/시트 | [atlas-path-desktop](screens/atlas-path-desktop.png) | [atlas-path-mobile](screens/atlas-path-mobile.png) |
| 아틀라스: 격차 요건 선택 | [atlas-gap-desktop](screens/atlas-gap-desktop.png) | [atlas-gap-mobile](screens/atlas-gap-mobile.png) |
| 아틀라스: 확인됨만 필터 | [atlas-filter-confirmed-desktop](screens/atlas-filter-confirmed-desktop.png) | [atlas-filter-confirmed-mobile](screens/atlas-filter-confirmed-mobile.png) |
| 아틀라스: 지도/목록 전환 | [atlas-map-view-desktop](screens/atlas-map-view-desktop.png), [atlas-list-desktop](screens/atlas-list-desktop.png) | [atlas-map-view-mobile](screens/atlas-map-view-mobile.png), [atlas-list-mobile](screens/atlas-list-mobile.png) |
| 아틀라스(빈 상태) | [atlas-empty-desktop](screens/atlas-empty-desktop.png) | [atlas-empty-mobile](screens/atlas-empty-mobile.png) |
| 작업실: 이력서 편집 + A4 | [studio-desktop](screens/studio-desktop.png) | [studio-mobile](screens/studio-mobile.png) |
| 작업실: 문장 제안 확인 단계 | [studio-suggestion-desktop](screens/studio-suggestion-desktop.png) | [studio-suggestion-mobile](screens/studio-suggestion-mobile.png) |
| 작업실: 지원서 | [studio-letter-desktop](screens/studio-letter-desktop.png) | [studio-letter-mobile](screens/studio-letter-mobile.png) |
| 작업실: 공고·근거 서랍 | [studio-context-desktop](screens/studio-context-desktop.png) | [studio-context-mobile](screens/studio-context-mobile.png) |
| 작업실: 모바일 미리보기 탭 | — | [studio-preview-mobile](screens/studio-preview-mobile.png) |
| 작업실(빈 상태) | [studio-empty-desktop](screens/studio-empty-desktop.png) | [studio-empty-mobile](screens/studio-empty-mobile.png) |
| 반응형 확인(오늘) | [1024](screens/today-1024.png) · [768](screens/today-768.png) | [375](screens/today-375.png) |

모션 프레임(노드 선택 후 0·70·140·300ms, 모션 허용 상태): [1](screens/motion-atlas-select-1-t0ms.png) · [2](screens/motion-atlas-select-2-t70ms.png) · [3](screens/motion-atlas-select-3-t140ms.png) · [4](screens/motion-atlas-select-4-t300ms.png).

## 한계
- 이 환경의 Playwright는 영상 인코더(ffmpeg)가 없어 녹화 영상은 없습니다. 위 프레임 4장과 Playwright 상호작용 검사(`tests/e2e/design-lab-v2.spec.ts`)가 모션의 증거이며, 실제 부드러움은 오너가 브라우저에서 직접 확인해야 합니다.
- 스크린 리더, 실기기 터치, 200% 확대는 검증하지 않았습니다. 서체는 시스템 글꼴이며 자체 호스팅 서체는 승인 전입니다.
- 모든 수치와 문장은 `data.js`의 가상 기록에서 센 값이며 점수나 확률이 아닙니다.

## 수정 전·후 비교 (이슈 #60 Phase A)

| 화면 | 수정 전 (790c20d) | 수정 후 |
|---|---|---|
| 오늘 데스크톱 | [before](screens-before-quiet/today-desktop.png) | [after](screens/today-desktop.png) |
| 오늘 모바일 390×844 | [before](screens-before-quiet/today-mobile.png) | [after](screens/today-mobile.png) |
| 오늘 빈 상태 모바일 | [before](screens-before-quiet/today-empty-mobile.png) | [after](screens/today-empty-mobile.png) |
| 아틀라스 경로 선택 데스크톱 | [before](screens-before-quiet/atlas-path-desktop.png) | [after](screens/atlas-path-desktop.png) |
| 아틀라스 경로 선택 모바일 | [before](screens-before-quiet/atlas-path-mobile.png) | [after](screens/atlas-path-mobile.png) |
| 작업실 데스크톱 | [before](screens-before-quiet/studio-desktop.png) | [after](screens/studio-desktop.png) |
| 작업실 모바일 | [before](screens-before-quiet/studio-mobile.png) | [after](screens/studio-mobile.png) |
