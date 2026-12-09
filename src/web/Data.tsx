import { useState } from 'react';
import { journalSchema } from '../shared/journal';
import { request, type PanelProps } from './client';

// Must match RESET_PHRASE in src/worker/privacy.ts. The server rejects anything else.
const PHRASE = 'DELETE MY REROOT DATA';

export function Data({ state, run, refresh }: PanelProps) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState(false);
  return (
    <section aria-labelledby="data-heading">
      <h2 id="data-heading" tabIndex={-1}>내 데이터</h2>
      <p>
        이 작업 공간의 기록은 당신만 볼 수 있습니다. 내보내기 파일은 이 브라우저로만 내려받고, 다른
        곳으로 전송하지 않습니다.
      </p>
      <h3>내보내기</h3>
      <p>
        경력 근거, 인터뷰, 공고와 검토, 지원 기록, 초안, 학습 과제, 브리핑과 예약 설정, AI 사용
        내역을 하나의 JSON 파일(버전 1)로 받습니다. 파일에는 개인 정보가 들어 있으니 안전한 곳에
        보관하세요.
      </p>
      <p>
        <a href="/api/journal/export" download>
          JSON 파일 내려받기
        </a>
      </p>
      <h3>개인 기록 모두 삭제</h3>
      <p>
        경력 근거, 인터뷰, 공고, 지원 기록, 초안, 학습 과제, 브리핑, 예약 설정과 저장된 AI 응답을
        삭제합니다. 삭제는 되돌릴 수 없습니다. 먼저 내보내기 파일을 받아 두세요.
      </p>
      <p>
        AI 비용 기록(건별 예약액, 확정 비용, 정산 대기액)과 계정 식별 정보는 사용 한도를 유지하기
        위해 남습니다. 삭제해도 사용액이나 정산 대기액이 줄어들지 않습니다. 이미 만든 백업과
        내보내기 파일은 삭제되지 않습니다. 진행 중인 브리핑이 있으면 삭제할 수 없습니다.
      </p>
      {done ? (
        <p role="status">개인 기록을 삭제했습니다. 비용 기록은 그대로 남아 있습니다.</p>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)}>
          삭제 절차 시작
        </button>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              journalSchema.parse(
                await request('/reset', { revision: state.revision, confirm: typed }),
              );
              setDone(true);
              setOpen(false);
              setTyped('');
              await refresh();
            });
          }}
        >
          <label>
            계속하려면 아래 문구를 그대로 입력하세요: <code lang="en">{PHRASE}</code>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <p>
            <button type="submit" disabled={typed !== PHRASE}>
              개인 기록 모두 삭제
            </button>{' '}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTyped('');
              }}
            >
              취소
            </button>
          </p>
        </form>
      )}
    </section>
  );
}
