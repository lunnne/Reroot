import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { factInput, kinds, modes } from '../shared/journal';
import type { Fact } from '../shared/journal';
import { nextQuestion } from '../shared/analysis';
import { dimensionKo, planProbe } from '../shared/identity';
import { IdentityReview } from './Identity';
import { readCV } from './cv-file';
import { labels, modesKo, request, type PanelProps } from './client';

type Entry = z.infer<typeof factInput>;
const blank: Entry = {
  kind: 'employment',
  mode: 'fact',
  text: '',
  quote: '',
  source: 'manual',
};
export function Profile({ state, run, save, focusEvidence }: PanelProps & { focusEvidence?: boolean }) {
  const editorHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusEvidence) editorHeading.current?.focus();
  }, [focusEvidence]);
  const [entry, set] = useState<Entry>(blank),
    [id, edit] = useState<string>(),
    [cv, setCV] = useState('');
  const [proposals, setProposals] = useState<
      { kind: Fact['kind']; quote: string }[]
    >([]),
    [questions, setQuestions] = useState<string[]>([]);
  const stage = (value: Entry, key?: string) => {
    set(value);
    edit(key);
    document.getElementById('fact-editor')?.scrollIntoView();
  };
  return (
    <>
      <h1>경력 노트</h1>
      <div className="columns">
        <article>
          <h2>확인한 기록</h2>
          {!state.facts.length && (
            <p>첫 경험을 기록하면 공고 요건에 연결할 수 있습니다.</p>
          )}
          {state.facts.map((f) => (
            <div className="record" key={f.id}>
              <small>
                {labels[f.kind]} · {modesKo[f.mode]}
              </small>
              <p>{f.text}</p>
              {f.quote && <blockquote>{f.quote}</blockquote>}
              <button onClick={() => stage(f, f.id)}>수정</button>{' '}
              <button
                onClick={() => {
                  if (window.confirm('이 기록을 삭제할까요?'))
                    run(() => save({ action: 'remove', id: f.id }));
                }}
              >
                삭제
              </button>
            </div>
          ))}
          <form
            id="fact-editor"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await save({
                  action: 'fact',
                  id,
                  fact: factInput.parse({
                    kind: entry.kind,
                    mode: entry.mode,
                    text: entry.text,
                    quote: entry.quote,
                    source: entry.source,
                  }),
                });
                set(blank);
                edit(undefined);
              });
            }}
          >
            <h2 tabIndex={-1} ref={editorHeading}>{id ? '기록 수정' : '근거 확인'}</h2>
            <label>
              분류
              <select
                value={entry.kind}
                onChange={(e) =>
                  set({
                    ...entry,
                    kind: factInput.shape.kind.parse(e.target.value),
                  })
                }
              >
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              조건 구분
              <select
                value={entry.mode}
                onChange={(e) =>
                  set({
                    ...entry,
                    mode: factInput.shape.mode.parse(e.target.value),
                  })
                }
              >
                {modes.map((k) => (
                  <option key={k} value={k}>
                    {modesKo[k]}
                  </option>
                ))}
              </select>
            </label>
            {entry.quote && <blockquote>{entry.quote}</blockquote>}
            <label>
              확인할 내용
              <textarea
                required
                maxLength={2000}
                value={entry.text}
                onChange={(e) => set({ ...entry, text: e.target.value })}
              />
            </label>
            <button>확인하고 저장</button>{' '}
            {id && (
              <button
                type="button"
                onClick={() => {
                  edit(undefined);
                  set(blank);
                }}
              >
                수정 취소
              </button>
            )}
          </form>
        </article>
        <aside>
          <h2>이력서에서 가져오기</h2>
          <p>
            연락처를 지운 텍스트를 준비하세요. 원문에서 가져올 항목을 선택해
            검토할 수 있습니다.
          </p>
          <label>
            이력서 파일 (PDF, TXT)
            <input
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file)
                  run(async () => {
                    setCV(await readCV(file));
                    setProposals([]);
                    setQuestions([]);
                  });
              }}
            />
          </label>
          <label>
            이력서 원문
            <textarea
              value={cv}
              maxLength={24000}
              onChange={(e) => {
                setCV(e.target.value);
                setProposals([]);
                setQuestions([]);
              }}
            />
          </label>
          <button
            disabled={!cv.trim()}
            onClick={() => {
              setProposals(
                cv
                  .split(/\r?\n/)
                  .map((x) => x.trim())
                  .filter((x) => x.length > 0 && x.length <= 2000)
                  .map((quote) => ({ kind: 'employment', quote })),
              );
            }}
          >
            원문 줄 선택
          </button>
          <button
            disabled={!state.usage.aiConfigured || !cv.trim()}
            onClick={() =>
              run(async () => {
                const out = z
                  .object({
                    proposals: z.array(
                      z.object({
                        kind: factInput.shape.kind,
                        quote: z.string(),
                      }),
                    ),
                    questions: z.array(z.string()),
                  })
                  .parse(await request('/ai', { task: 'cv', text: cv }));
                setProposals(out.proposals);
                setQuestions(out.questions);
              })
            }
          >
            AI로 분류 요청
          </button>
          {questions.map((q) => (
            <p key={q}>{q}</p>
          ))}
          {proposals.map((p, i) => (
            <div className="record" key={i}>
              <p>{p.quote}</p>
              <button
                onClick={() =>
                  stage({ ...blank, ...p, text: p.quote, source: 'cv' })
                }
              >
                근거로 검토
              </button>
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}

export function Interview({ state, save, run, refresh }: PanelProps) {
  const [custom, setCustom] = useState(''),
    [answer, setAnswer] = useState(''),
    [picked, pick] = useState<string>();
  const plan = planProbe(state.facts, state.turns);
  const probe = plan.kind === 'probe' ? plan.probe : undefined;
  // Planned, fact-based question first; the earlier generic question list is the fallback.
  const question = custom || probe?.question || nextQuestion(state.facts, state.turns);
  const answered = state.turns.filter((t) => !t.skipped && t.answer.trim());
  const reviewTurn = picked ?? answered[answered.length - 1]?.id;
  const record = (skipped: boolean) =>
    run(async () => {
      if (!question) return;
      await save({ action: 'turn', question, answer, skipped });
      setAnswer('');
      setCustom('');
    });
  return (
    <>
      <h1>커리어 인터뷰</h1>
      <div className="columns">
        <article>
          {question ? (
            <>
              <h2>{question}</h2>
              {!custom && probe && probe.question === question && (
                <p>
                  <small>
                    {dimensionKo[probe.dimension]} · {probe.purpose} 모르면 건너뛰어도 됩니다.
                  </small>
                </p>
              )}
              {!state.facts.length && (
                <p>
                  <small>먼저 근무 이력이나 프로젝트를 한 가지 기록하면 그 경험에 맞춘 질문을 드립니다.</small>
                </p>
              )}
              <label>
                내 답변
                <textarea
                  value={answer}
                  maxLength={2000}
                  onChange={(e) => setAnswer(e.target.value)}
                />
              </label>
              <button disabled={!answer.trim()} onClick={() => record(false)}>
                답변 기록
              </button>{' '}
              <button onClick={() => record(true)}>건너뛰기</button>
            </>
          ) : (
            <p>현재 준비된 질문을 마쳤습니다.</p>
          )}
          <IdentityReview
            {...{ state, save, run, refresh }}
            turnId={reviewTurn}
            ask={setCustom}
          />
          <button
            disabled={!state.usage.aiConfigured}
            onClick={() =>
              run(async () =>
                setCustom(
                  z
                    .object({ question: z.string() })
                    .parse(await request('/ai', { task: 'interview' }))
                    .question,
                ),
              )
            }
          >
            AI 후속 질문 요청
          </button>
        </article>
        <aside>
          <h2>지난 대화</h2>
          {state.turns.map((t) => (
            <div key={t.id} className="record">
              <strong>{t.question}</strong>
              <p>{t.skipped ? '건너뜀' : t.answer}</p>
              {!t.skipped && (
                <button aria-pressed={reviewTurn === t.id} onClick={() => pick(t.id)}>
                  이 답변의 후보 검토
                </button>
              )}{' '}
              {!t.skipped &&
                !state.facts.some(
                  (f) => f.source === 'interview' && f.quote === t.answer,
                ) && (
                  <button
                    onClick={() =>
                      run(() =>
                        save({
                          action: 'fact',
                          fact: {
                            kind: 'achievement',
                            mode: 'fact',
                            text: t.answer,
                            quote: t.answer,
                            source: 'interview',
                          },
                        }),
                      )
                    }
                  >
                    내 답변을 경력 근거로 확인
                  </button>
                )}
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
export function Library({ state, refresh, run }: PanelProps) {
  const evidence = (ids: string[]) =>
    ids.map((id) => (
      <blockquote key={id}>
        {state.facts.find((f) => f.id === id)?.text}
      </blockquote>
    ));
  return (
    <>
      <h1>강점과 진로</h1>
      <p>확인한 경험을 바탕으로 검토할 해석과 진로 가설입니다.</p>
      <button
        disabled={!state.usage.aiConfigured || !state.facts.length}
        onClick={() =>
          run(async () => {
            await request('/ai', { task: 'insights' });
            await refresh();
          })
        }
      >
        AI 해석 요청
      </button>
      <div className="columns">
        <article>
          <h2>강점 노트</h2>
          {!state.insights.points.length && (
            <p>근무 이력, 책임과 성과 또는 프로젝트를 먼저 확인하세요.</p>
          )}
          {state.insights.points.map((p, i) => (
            <div className="record" key={i}>
              <small>근거 기반 해석</small>
              <h3>{p.title}</h3>
              <p>{p.description}</p>
              {evidence(p.ids)}
              <p>
                {p.skill} · {p.value}
              </p>
              <p>{p.limit}</p>
              <p>{p.application}</p>
            </div>
          ))}
        </article>
        <aside>
          <h2>진로 탐색</h2>
          {!state.insights.directions.length && (
            <p>진로 목표를 경력 노트에 기록하세요.</p>
          )}
          {state.insights.directions.map((d, i) => (
            <div className="record" key={i}>
              <small>
                진로 가설 ·{' '}
                {
                  {
                    ready: '현재 도전',
                    stretch: '확장 기회',
                    future: '향후 가능성',
                  }[d.band]
                }
              </small>
              <h3>{d.title}</h3>
              <p>{d.reason}</p>
              {evidence(d.ids)}
              <p>{d.uncertainty}</p>
              <p>{d.development}</p>
              {d.de && <p lang="de">{d.de}</p>}
              {d.en && <p lang="en">{d.en}</p>}
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
