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
import { labels, type PanelProps } from './client';

/**
 * Review of rule-based candidates for one answered turn. Every card shows the owner's own
 * words first, then what is proposed, why, and what is not known. Nothing is stored until the
 * owner confirms. Rejecting only hides a card for this visit (it is not persisted yet).
 */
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
  hide,
  ask,
}: PanelProps & {
  item: IdentityItem;
  hide: () => void;
  ask: (question: string) => void;
}) {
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
          <button onClick={hide}>지금은 넘기기</button>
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
              run(async () => {
                await save({
                  action: 'identity_confirm',
                  item,
                  basis: {
                    profileKey: state.profileKey,
                    profileRevision: state.profileRevision,
                  },
                  kind,
                  text: text.trim(),
                  reviewed: true,
                });
                hide();
              })
            }
          >
            {corrected ? '정정해서 저장' : '확인하고 저장'}
          </button>{' '}
          <button onClick={hide}>거절</button>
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
  const [hidden, setHidden] = useState<string[]>([]);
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
  const shown = review.accepted.filter(
    (i) =>
      !hidden.includes(i.id) &&
      !(i.status !== 'unknown' && state.facts.some((f) => f.quote === i.quote && f.source === 'interview')),
  );
  if (!turnId) return null;
  return (
    <section aria-labelledby="identity-heading">
      <h2 id="identity-heading">답변에서 찾은 후보 검토</h2>
      <p>
        <small>
          키워드 규칙으로 만든 후보이며 AI 분석이 아닙니다. 의미가 맞는지는 직접 판단하세요.
          저장하기 전에는 아무것도 경력 근거가 되지 않습니다. 거절은 이번 방문에서만 숨깁니다.
        </small>
      </p>
      {!shown.length && <p>검토할 후보가 없습니다.</p>}
      {shown.map((item) => (
        <Card
          key={item.id}
          item={item}
          ask={ask}
          hide={() => setHidden((h) => [...h, item.id])}
          {...panel}
        />
      ))}
    </section>
  );
}
