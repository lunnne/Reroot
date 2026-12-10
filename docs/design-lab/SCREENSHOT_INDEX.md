# REROOT 디자인 랩 — 시각 인덱스 (PR #58)

모든 이미지는 **합성 데이터**의 실제 Chromium 렌더입니다(1440×900, 390×844, 첫 화면 기준). 파일은 정적 HTML이며, 화면은 인터랙티브 목업이고 **실제 앱이 아닙니다**. 허브: [index.html](index.html) (디자인 근거·토큰·비교표·서체 제안 포함). 다시 만들기: `CHROMIUM_PATH=<chromium> node scripts/capture-design-lab.mjs`.

## 1 디스커버리 캔버스

| 화면 | 데스크톱 1440×900 | 모바일 390×844 |
|---|---|---|
| 오늘(풍부) | [d1-today-desktop](screens/d1-today-desktop.png) | [d1-today-mobile](screens/d1-today-mobile.png) |
| 오늘(빈 상태) | [d1-today-empty-desktop](screens/d1-today-empty-desktop.png) | [d1-today-empty-mobile](screens/d1-today-empty-mobile.png) |
| 탐색: 공고 상세와 근거 여백 | [d1-explore-desktop](screens/d1-explore-desktop.png) | [d1-explore-mobile](screens/d1-explore-mobile.png) |
| 서류 작업실: 이력서 + A4 독일어 미리보기 | [d1-studio-desktop](screens/d1-studio-desktop.png) | [d1-studio-mobile](screens/d1-studio-mobile.png) |
| 나의 이야기: 안내형 인터뷰 | [d1-story-desktop](screens/d1-story-desktop.png) | [d1-story-mobile](screens/d1-story-mobile.png) |

## 2 커리어 스튜디오

| 화면 | 데스크톱 1440×900 | 모바일 390×844 |
|---|---|---|
| 오늘(풍부) | [d2-today-desktop](screens/d2-today-desktop.png) | [d2-today-mobile](screens/d2-today-mobile.png) |
| 오늘(빈 상태) | [d2-today-empty-desktop](screens/d2-today-empty-desktop.png) | [d2-today-empty-mobile](screens/d2-today-empty-mobile.png) |
| 탐색: 목록·요건표·근거 서랍 | [d2-explore-desktop](screens/d2-explore-desktop.png) | [d2-explore-mobile](screens/d2-explore-mobile.png) |
| 지원: 이력서 블록 편집기 + A4 미리보기 | [d2-studio-desktop](screens/d2-studio-desktop.png) | [d2-studio-mobile](screens/d2-studio-mobile.png) |
| 지원: 지원 서신, 사실과 다른 문장 경고 | [d2-studio-letter-desktop](screens/d2-studio-letter-desktop.png) | [d2-studio-letter-mobile](screens/d2-studio-letter-mobile.png) |

## 3 퍼스널 아틀라스

| 화면 | 데스크톱 1440×900 | 모바일 390×844 |
|---|---|---|
| 오늘(풍부) | [d3-today-desktop](screens/d3-today-desktop.png) | [d3-today-mobile](screens/d3-today-mobile.png) |
| 오늘(빈 상태) | [d3-today-empty-desktop](screens/d3-today-empty-desktop.png) | [d3-today-empty-mobile](screens/d3-today-empty-mobile.png) |
| 아틀라스: 지도 | [d3-atlas-desktop](screens/d3-atlas-desktop.png) | [d3-atlas-mobile](screens/d3-atlas-mobile.png) |
| 아틀라스: 노드 선택·경로 강조 | [d3-atlas-path-desktop](screens/d3-atlas-path-desktop.png) | [d3-atlas-path-mobile](screens/d3-atlas-path-mobile.png) |

## 한계

- 한글 세리프가 이 렌더 환경에 없어 한글 제목은 산세리프로 보입니다(영문·숫자만 세리프). 서체는 승인 전까지 시스템 글꼴입니다.
- 전체 페이지 이미지는 만들지 않았습니다(첫 화면이 비교에 충분함). 스크린 리더, 실기기, 200% 확대, 자동 대비 측정은 하지 않았습니다.
- 오늘의 한 줄 통찰과 개수는 모두 `data.js`의 합성 기록에서 세어 만든 값이며 점수나 확률이 아닙니다.


## 보완 (2차)

- 아틀라스: 노드 라벨을 선과 겹치지 않게 재배치(증거는 점 왼쪽, 기술은 점 위, 공고는 점 오른쪽).
- 세 방향 모두 모바일 상단 안내 막대를 한 줄로 줄임(합성·목업 표시는 유지).
- 커리어 스튜디오: 지원 화면 추가. 문서를 하나씩 고르고, 블록마다 출처와 상태를 보며 편집하면 A4 독일어 미리보기가 즉시 바뀜. 기록과 다른 문장(독일어 B2)은 경고와 ‘기록에 맞게 고치기’ 제공.

## 발견 캔버스 다듬기 (3차)

색감을 한 톤 차분하게(종이색·초록·샴페인), 버튼·행·내비게이션·연결 그래프에 부드러운 반응을 추가했습니다. 모든 움직임은 transform·opacity 위주이고 `prefers-reduced-motion`에서는 꺼집니다.

| 화면 | 이미지 |
|---|---|
| 오늘 태블릿 820 | [d1-today-tablet](screens/d1-today-tablet.png) |
| 오늘 1024 | [d1-today-1024](screens/d1-today-1024.png) |
| 탐색 태블릿 820 | [d1-explore-tablet](screens/d1-explore-tablet.png) |

데스크톱·모바일 d1 이미지는 같은 파일명으로 갱신했습니다. 움직임은 정지 이미지로 보이지 않으므로 HTML을 직접 열어 확인해야 합니다.
