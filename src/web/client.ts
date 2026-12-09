import type { Command, Journal } from '../shared/journal';
export const labels = {
  objective: '커리어 목표',
  education: '교육',
  employment: '근무 이력',
  achievement: '책임과 성과',
  project: '프로젝트',
  technical: '기술',
  transferable: '전이 가능한 역량',
  language: '언어와 실무 경험',
  certification: '자격증',
  interest: '관심 분야',
  industry: '선호 산업',
  environment: '근무 환경',
  location: '근무 지역',
  hours: '근무 시간',
  salary: '희망 급여',
  transition: '전환 목표',
  unwanted: '원하지 않는 역할·조건',
};
export const modesKo = {
  fact: '확인한 사실',
  mandatory: '필수 조건',
  preferred: '조정 가능한 선호',
  explore: '탐색 관심사',
};
const errors: Record<string, string> = {
  ACCESS_UNAVAILABLE: '비공개 작업 공간에 연결하려면 Access 설정이 필요합니다.',
  UNAUTHORIZED: '로그인 후 다시 열어 주세요.',
  FORBIDDEN: '등록된 작업 공간 멤버만 열 수 있습니다.',
  REVIEW_CONFIRMED: '확인한 기록은 지우지 않습니다. 경력 노트에서 해당 근거를 수정하거나 삭제하세요.',
  MARKET_STALE: '경력 근거나 공고 검토가 바뀌었습니다. 직무군을 다시 열어 확인하세요. 같은 분류를 유지하려면 목록의 “현재 검토 기준으로 다시 확인”을 쓰세요.',
  REVIEW_COMPLETE: '이 기록은 이미 근거가 확인되어 있습니다.',
  REVIEW_EXISTS: '같은 근거 조합의 검토 기록이 이미 있습니다.',
  INVALID_FAMILY: '직무군 이름 또는 설정을 저장할 수 없습니다. 연락처나 민감한 내용은 넣을 수 없습니다.',
  DUPLICATE_FAMILY: '같은 이름의 직무군이 이미 저장되어 있습니다.',
  FAMILY_LIMIT: '저장할 수 있는 직무군 수에 도달했습니다. 사용하지 않는 직무군을 삭제하세요.',
  INVALID_TERM: '검색어를 저장할 수 없습니다. 연락처, 민감한 속성, 경력 문장은 넣을 수 없습니다.',
  INVALID_SAMPLE: '표본에 저장되지 않은 공고가 있거나 중복되었습니다.',
  INVALID_OBSERVATION: '요건 문장이 저장된 공고 검토와 일치하지 않아 저장하지 않았습니다.',
  INVALID_ENTRY: '마스터 기록 항목이 검증을 통과하지 못했습니다. 확정한 경력만 근거로 연결할 수 있고, 종료일은 시작일보다 빠를 수 없습니다.',
  ENTRY_LIMIT: '마스터 기록 항목은 60개까지 저장할 수 있습니다.',
  HEADER_EXISTS: '인적 사항 항목은 하나만 둘 수 있습니다. 기존 항목을 수정해 주세요.',
  INVALID_DOCUMENT: '문서가 현재 기록과 맞지 않아 저장하지 않았습니다. 직함·소속·기간·사실 문장은 마스터 기록과 같아야 합니다. 화면을 새로 고쳐 다시 만들어 주세요.',
  NOT_READY: '확인하지 않은 직접 수정 문장이 있거나 근거에 없는 숫자·직함·자격이 있어 검토 완료로 저장할 수 없습니다.',
  ATTACHMENT_MISSING: '첨부 목록에 있는 서류 버전이 더는 없습니다. 목록에서 빼거나 다시 선택해 주세요.',
  STALE_VERSION: '다른 곳에서 이 문서의 새 버전이 저장되었습니다. 화면을 새로 고쳐 최신 버전에서 이어 가세요.',
  VERSION_LIMIT: '한 문서의 저장 버전은 50개까지입니다.',
  UNKNOWN_PROPOSAL: '이 연결 제안은 지금의 경력·공고 기록으로는 더 이상 만들어지지 않습니다. 화면을 새로 고쳐 다시 확인하세요.',
  INVALID_CONNECTION: '이 연결은 현재 기록으로 검증되지 않아 저장하지 않았습니다.',
  INVALID_EDIT: '수정한 문장이 근거에 없는 내용을 담고 있거나 안전 검사에 걸려 저장하지 않았습니다. 근거에 있는 표현으로 다시 적어 주세요.',
  STALE_REVISION: '다른 창에서 변경했습니다. 새로고침 후 다시 검토하세요.',
  DUPLICATE_JOB: '같은 공고 원문이 이미 기록되어 있습니다.',
  PROFILE_REQUIRED: '먼저 경력 근거를 한 개 이상 확인하세요.',
  INVALID_EVIDENCE: '충족 또는 부분 충족에는 확인한 경력 근거가 필요합니다.',
  AI_NOT_CONFIGURED: '검증된 모델·가격과 서버 키 설정이 필요합니다.',
  MODEL_UNAVAILABLE: '설정한 모델에 대한 프로젝트 접근 권한을 확인할 수 없습니다.',
  AI_PROVIDER_ERROR: 'AI 요청이 실패했습니다. 비용이 확인될 때까지 예약액이 유지됩니다.',
  AI_UNAVAILABLE_OR_INVALID: '응답을 확인할 수 없습니다. 사용액과 예약액을 확인하세요.',
  AI_INCOMPLETE: 'AI 응답이 완료되지 않았습니다. 기록은 수동으로 검토할 수 있습니다.',
  INVALID_AI_OUTPUT: 'AI 결과의 원문 또는 경력 근거를 확인할 수 없어 반영하지 않았습니다.',
  INVALID_USAGE: '사용량을 확인할 수 없어 비용 예약을 유지합니다.',
  AI_REFUSED: 'AI가 요청을 거절했습니다. 비용은 기록되고, 기록은 수동으로 검토할 수 있습니다.',
  SMOKE_LIMIT: '스모크 검사의 요청 횟수 또는 비용 상한에 도달했습니다. 더 요청하지 않습니다.',
  INPUT_TOO_LARGE: '입력이 설정한 모델 컨텍스트보다 커서 요청하지 않았습니다. 비용은 발생하지 않았습니다.',
  SOURCE_UNAVAILABLE:
    'Arbeitnow 응답을 확인할 수 없습니다. 다시 시도하거나 공고를 직접 입력하세요.',
  ADZUNA_NOT_CONFIGURED:
    'Adzuna가 설정되지 않았습니다. 서버의 ADZUNA_APP_ID와 ADZUNA_APP_KEY를 설정하세요.',
  ADZUNA_REJECTED: 'Adzuna가 요청을 거부했습니다. 서버 키와 이용 조건을 확인하세요.',
  ADZUNA_RATE_LIMIT: 'Adzuna 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.',
  ADZUNA_UNAVAILABLE:
    'Adzuna 응답을 확인할 수 없습니다. 다시 시도하거나 Arbeitnow 또는 직접 입력을 사용하세요.',
  DISCOVERY_DEADLINE: '조회 시간 한도에 도달했습니다. 잠시 후 다시 시도하세요.',
  DRAFT_REVIEW_REQUIRED: '검토 완료로 저장하려면 공고 검토를 다시 저장하세요.',
  INVALID_DRAFT_EVIDENCE: '현재 요건 검토에서 연결된 확인 근거를 다시 선택하세요.',
  DUPLICATE_APPLICATION: '이 공고는 이미 지원 관리에 있습니다.',
  INVALID_TRANSITION:
    '일반적인 진행 순서가 아닙니다. 기록을 바로잡는 경우 “정정” 확인을 선택하세요.',
  INVALID_DATE:
    '지원일은 실제 달력 날짜여야 하며 오늘(베를린)보다 늦거나 준비 중 상태에 둘 수 없습니다.',
  BUDGET_LIMIT: '사용 한도에 도달했습니다. 수동 작업은 계속할 수 있습니다.',
  CALL_LIMIT: '이 모델의 최대 요청 비용이 건별 한도를 넘습니다.',
  INVALID_GROWTH_REFERENCE: '선택한 공고의 최신 요건 검토와 기술 분류를 확인하세요.',
  DUPLICATE_LEARNING_TASK: '이 요건에 연결된 학습 과제가 이미 있습니다.',
  LEARNING_ACCEPT_REQUIRED: '과제를 먼저 수락한 뒤 완료를 기록하세요.',
  BRIEFING_SEARCH_CONFIRM_REQUIRED: '직접 입력한 예약 검색 조건을 확인해 주세요.',
  BRIEFING_ACTIVE: '이미 진행 중인 브리핑이 있습니다. 실행 상태를 확인하세요.',
  BRIEFING_INPUT_CHANGED: '기록이 변경되었습니다. 새 브리핑을 시작하세요.',
  BRIEFING_WORKFLOW_UNAVAILABLE: '로컬 Workflow를 확인할 수 없습니다. 저장 지점부터 수동으로 재개할 수 있습니다.',
  INVALID_INPUT: '입력 길이와 형식을 확인하세요.',
  SPLIT_REQUIREMENTS: '원문을 요건별 줄로 나누어 입력하세요.',
  IDENTITY_STALE: '프로필이 바뀌어 이 후보는 더 이상 유효하지 않습니다. 새로고침 후 다시 검토하세요.',
  INVALID_IDENTITY: '원문 또는 근거를 확인할 수 없어 저장하지 않았습니다.',
  IDENTITY_NOT_CONFIRMABLE: '아직 모르는 항목은 저장할 수 없습니다. 질문에 먼저 답해 주세요.',
  ALREADY_CONFIRMED: '이미 같은 내용을 확인해 저장했습니다.',
  IDENTITY_LIVE_DISABLED: 'AI 후보 생성은 아직 사용할 수 없습니다. 규칙 기반 후보만 제공합니다.',
};
export function errorMessage(code: string) {
  return errors[code] ?? '출처에서 결과를 가져오지 못했습니다. (' + code + ')';
}
export async function request(path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(
    '/api/journal' + path,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data: unknown = await res.json();
  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'code' in data
        ? String(data.code)
        : '';
    throw new Error(
      errors[code] ??
        '작업을 완료하지 못했습니다. 다시 시도하세요. (' + code + ')',
    );
  }
  return data;
}
export interface PanelProps {
  state: Journal;
  save: (cmd: Command) => Promise<void>;
  run: (task: () => Promise<void>) => void;
  refresh: () => Promise<void>;
}
