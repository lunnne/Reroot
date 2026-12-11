// Information architecture (DESIGN_SPEC section 8): five destinations group the existing pages.
// Every page keeps its name and its route-less state; nothing is removed.
export const destinations = [
  { id: 'today', name: '오늘', icon: 'today', pages: ['오늘의 브리핑', '커리어 브리핑'] },
  { id: 'story', name: '나의 경험', icon: 'story', pages: ['경력 노트', '인터뷰', '강점과 진로'] },
  { id: 'explore', name: '탐색', icon: 'explore', pages: ['공고 연구', '커리어 지도'] },
  { id: 'grow', name: '성장', icon: 'grow', pages: ['성장 탐색'] },
  { id: 'apply', name: '지원', icon: 'apply', pages: ['지원 관리', '서류 작성'] },
] as const;
// Privacy and data controls are secondary: reachable from the rail footer and the mobile top bar.
export const secondaryPages = ['내 데이터'] as const;
export type PageName =
  | (typeof destinations)[number]['pages'][number]
  | (typeof secondaryPages)[number];
export type DestinationId = (typeof destinations)[number]['id'];
export function destinationOf(page: PageName) {
  return destinations.find((d) => (d.pages as readonly string[]).includes(page));
}
