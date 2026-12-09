import { useMemo, useState } from 'react';
import { kinds, type Fact } from '../shared/journal';
import {
  aspirationKinds,
  dimensionKo,
  reviewProposal,
  ruleProposal,
  statusKo,
  type IdentityItem,
} from '../shared/identity';
import { hides } from '../shared/memory';
import { labels, type PanelProps } from './client';

/**
 * Review of rule-based candidates for one answered turn. Every card shows the owner's own
 * words first, then what is proposed, why, and what is not known. Nothing is stored until the
 * owner confirms. Rejecting only hides a card for this visit (it is not persisted yet).
 */
const decisionKo = { confirmed: '확인함', corrected: '정정해서 확인함', rejected: '거절함' } as const;
const tone: Record<IdentityItem['status'], string> = {
  observed: 'identity-observed',
  interpretation: 'identity-interpretation',
  aspiration: 'identity-aspiration',
  unknown: 'identity-unknown',
};
const marker: Record<IdentityItem['status'], string> = {
  observed: '■',
  interpretation: '◆',
  aspiration: '▲',
  unknown: '?',
};

function Card({
  item,
  state,
  save,
  run,
  ask,
}: PanelProps & {
  item: IdentityItem;
  ask: (question: string) => void;
}) {
  const basis = { profileKey: state.profileKey, profileRevision: state.profileRevision };
  // A rejection is stored: the same proposal on the same evidence does not come back.
  const reject = () => run(() => save({ action: 'identity_reject', item, basis }));
  const allowed: readonly Fact['kind'][] =
    item.status === 'aspiration' ? aspirationKinds : kinds;
  const start = item.status === 'interpretation' ? '' : (item.quote ?? '');
  const [text, setText] = useState(start);
  const [kind, setKind] = useState<Fact['kind']>(
    item.status === 'aspiration' ? 'interest' : 'achievement',
  );
  const corrected = text.trim() !== start.trim() && start !== '';
  const source =
    item.source?.type === 'turn'
      ? state.turns.find((t) => t.id === item.source?.id)
      : undefined;
  return (
    <section className={`record identity-card ${tone[item.status]}`} aria-label={statusKo[item.status]}>
      <p>
        <strong>
          <span aria-hidden="true">{marker[item.status]} </span>
          {statusKo[item.status]}
        </strong>
        {item.dimension && <small> · {dimensionKo[item.dimension]}</small>}
      </p>
      {item.quote && (
        <>
          <small>내가 쓴 원문</small>
          <blockquote lang="und">{item.quote}</blockquote>
        </>
      )}
      {source && <small>질문: {source.question}</small>}
      {item.skillLabel && (
        <p>
          제안된 역량: <strong>{item.skillLabel}</strong>
        </p>
      )}
      {item.status === 'unknown' ? (
        <>
          <p>{item.text}</p>
          <p>{item.followUp}</p>
          <button onClick={() => ask(item.followUp)}>이 질문에 답하기</button>{' '}
          <button onClick={reject}>지금은 넘기기</button>
        </>
      ) : (
        <>
          <p>
            <small>이유</small>
            <br />
            {item.explanation}
          </p>
          <p>
            <small>한계</small>
            <br />
            {item.limitation}
          </p>
          <label>
            {item.status === 'interpretation'
              ? '내 말로 직접 쓰기 (필수)'
              : '내 말로 확인 또는 정정'}
            <textarea
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label>
            기록 유형
            <select value={kind} onChange={(e) => setKind(e.target.value as Fact['kind'])}>
              {allowed.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!text.trim()}
            onClick={() =>
              run(() =>
                save({
                  action: 'identity_confirm',
                  item,
                  basis,
                  kind,
                  text: text.trim(),
                  reviewed: true,
                }),
              )
            }
          >
            {corrected ? '정정해서 저장' : '확인하고 저장'}
          </button>{' '}
          <button onClick={reject}>거절</button>
        </>
      )}
    </section>
  );
}

export function IdentityReview({
  turnId,
  ask,
  ...panel
}: PanelProps & { turnId: string | undefined; ask: (question: string) => void }) {
  const { state } = panel;
  const review = useMemo(() => {
    const snapshot = {
      facts: state.facts,
      turns: state.turns,
      profileKey: state.profileKey,
      profileRevision: state.profileRevision,
      revision: state.revision,
    };
    return reviewProposal(ruleProposal(snapshot, turnId), snapshot);
  }, [state, turnId]);
  const shown = (turnId ? review.accepted : []).filter(
    (i) =>
      !hides(state.identityReviews, i) &&
      !(i.status !== 'unknown' && state.facts.some((f) => f.quote === i.quote && f.source === 'interview')),
  );
  if (!turnId && !state.identityReviews.length) return null;
  return (
    <section aria-labelledby="identity-heading">
      <h2 id="identity-heading">답변에서 찾은 후보 검토</h2>
      <p>
        <small>
          키워드 규칙으로 만든 후보이며 AI 분석이 아닙니다. 의미가 맞는지는 직접 판단하세요.
          저장하기 전에는 아무것도 경력 근거가 되지 않습니다. 거절하면 기록으로 남아 같은 근거에서는 다시 나타나지 않으며, 아래 검토 기록에서 다시 검토할 수 있습니다.
        </small>
      </p>
      {turnId && !shown.length && <p>검토할 후보가 없습니다.</p>}
      {shown.map((item) => (
        <Card
          key={item.id}
          item={item}
          ask={ask}
          {...panel}
        />
      ))}
      {state.identityReviews.length > 0 && (
        <>
          <h3>검토 기록</h3>
          <ul>
            {state.identityReviews.map((r) => (
              <li key={r.id} className="record">
                <strong>
                  {statusKo[r.status]} · {decisionKo[r.decision]}
                </strong>
                {!r.current && <small> · 근거가 바뀌어 이 기록은 더 이상 숨기지 않습니다</small>}
                {r.quote && <blockquote lang="und">{r.quote}</blockquote>}
                {r.detail.skillLabel && <small>제안된 역량: {r.detail.skillLabel}</small>}
                {r.decision === 'rejected' && (
                  <button onClick={() => panel.run(() => panel.save({ action: 'identity_review_clear', id: r.id }))}>
                    다시 검토하기
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
