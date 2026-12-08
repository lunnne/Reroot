import { useEffect, useRef, useState } from 'react';
import { type Application } from '../shared/applications';
import type { Job } from '../shared/journal';
import {
  DRAFT_EVIDENCE_LIMIT,
  DRAFT_LIMIT,
  draftScaffold,
  draftSlot,
  evidenceMap,
  type DocumentType,
  type Draft,
  type DraftLanguage,
} from '../shared/preparation';
import { type PanelProps } from './client';

const categories = {
  supported: '근거가 연결된 요건',
  transferable: '전이 가능한 사례 후보 · 부분 충족',
  mandatory_gap: '필수 요건 차이',
  optional_gap: '우대 요건 차이',
  unknown: '확인 필요',
} as const;
const kinds = {
  mandatory: '필수',
  preferred: '우대',
  responsibility: '담당 업무',
  unclear: '미분류',
} as const;
const checklist = [
  '원문에서 공고 유효성, 회사명, 직무명과 수신인을 확인했습니다.',
  '경력·기술·수치·날짜·자격·취업 허가·언어 수준은 확인 가능한 내용만 남겼습니다.',
  '선택한 근거와 문장을 대조하고 번역, 문장 다듬기와 빈칸 처리를 마쳤습니다.',
];

type Map = ReturnType<typeof evidenceMap>;

function Evidence({ map }: { map: Map }) {
  return (
    <section aria-label="요건과 근거 지도">
      <h3>요건과 근거 지도</h3>
      {Object.entries(categories).map(([category, heading]) => {
        const items = map.requirements.filter((r) => r.category === category);
        if (!items.length) return null;
        return (
          <details
            key={category}
            open={category === 'supported' || category === 'transferable'}
          >
            <summary>
              {heading} ({items.length})
            </summary>
            {items.map((item) => (
              <div key={item.quote}>
                <p>
                  {kinds[item.kind]}
                  {item.unsupported && ' · 검토에 유효한 근거가 부족합니다.'}
                </p>
                <blockquote>{item.quote}</blockquote>
                {item.evidence.map((fact) => (
                  <div key={fact.id}>
                    <p>
                      <strong>확인한 경력 기록</strong> · {fact.text}
                    </p>
                    {fact.quote && fact.quote !== fact.text && (
                      <blockquote>{fact.quote}</blockquote>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </details>
        );
      })}
      {map.conditions.length > 0 && (
        <details>
          <summary>내 필수 조건</summary>
          <ul>
            {map.conditions.map(({ fact, status }) => (
              <li key={fact.id}>
                {fact.text} ·{' '}
                {
                  {
                    met: '조건 충족으로 기록',
                    gap: '조건 불일치',
                    unknown: '확인 필요',
                  }[status]
                }
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Editor({
  props,
  job,
  map,
  slot,
  saved,
  onEdit,
}: {
  props: PanelProps;
  job: Job;
  map: Map;
  slot: {
    applicationId: string;
    language: DraftLanguage;
    documentType: DocumentType;
  };
  saved: Draft | undefined;
  onEdit: (dirty: boolean) => void;
}) {
  const [content, setContent] = useState(saved?.content ?? '');
  const savedIds = saved?.stale ? [] : (saved?.evidenceIds ?? []);
  const [ids, setIds] = useState(savedIds);
  const [checks, setChecks] = useState<boolean[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState('');
  const isEdited = (value: string, selected: string[]) =>
    value !== (saved?.content ?? '') || selected.join() !== savedIds.join();
  const editing = isEdited(content, ids);
  const reviewed = saved?.status === 'reviewed' && !editing;
  const hasText = !!content.trim();
  const ready = map.status === 'current';
  const save = (reviewConfirmed: boolean) =>
    props.run(async () => {
      await props.save({
        action: 'draft_save',
        ...slot,
        content,
        evidenceIds: ids,
        reviewConfirmed,
      });
      onEdit(false);
    });
  const edit = (value: string, selected: string[]) => {
    setContent(value);
    setIds(selected);
    setChecks([]);
    setNotice('');
    onEdit(isEdited(value, selected));
  };
  const makeScaffold = () => {
    const scaffold = draftScaffold(
      job,
      map,
      slot.language,
      slot.documentType,
      ids,
    );
    if (!scaffold) return;
    if (
      content.trim() &&
      !window.confirm('편집 중인 본문을 서식으로 바꿀까요?')
    )
      return;
    edit(scaffold, ids);
  };
  const exportText = () => {
    const url = URL.createObjectURL(
      new Blob([content], { type: 'text/plain;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `reroot-${slot.documentType}-${slot.language}.txt`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setNotice('현재 본문을 복사했습니다.');
    } catch {
      setNotice('복사 권한을 확인하거나 텍스트 다운로드를 사용하세요.');
    }
  };

  return (
    <>
      {saved?.stale && (
        <p role="alert">
          저장본을 현재 경력과 공고 검토에 다시 대조해야 합니다. 본문은 그대로
          열립니다.
          {saved.evidenceIds.length > 0 &&
            ' 근거는 다시 선택해야 새 저장본에 연결됩니다.'}
        </p>
      )}
      <p>
        상태 ·{' '}
        {reviewed
          ? '검토 완료'
          : saved || editing
            ? '초안'
            : '저장된 초안 없음'}
        {saved && editing && ' · 저장하지 않은 변경'}
      </p>
      {saved?.stale && saved.evidenceIds.length > 0 && (
        <details>
          <summary>이전 저장본의 근거 ID ({saved.evidenceIds.length})</summary>
          <ul>
            {saved.evidenceIds.map((id) => (
              <li key={id}>{id}</li>
            ))}
          </ul>
        </details>
      )}
      <fieldset>
        <legend>초안에 연결할 근거 (최대 {DRAFT_EVIDENCE_LIMIT}개)</legend>
        {map.selectable.size === 0 && (
          <p>
            현재 선택할 수 있는 근거가 없습니다. 직접 초안을 작성할 수 있습니다.
          </p>
        )}
        {[...map.selectable.values()].map((fact) => (
          <label className="check" key={fact.id}>
            <input
              type="checkbox"
              checked={ids.includes(fact.id)}
              disabled={
                !ids.includes(fact.id) && ids.length >= DRAFT_EVIDENCE_LIMIT
              }
              onChange={(e) =>
                edit(
                  content,
                  e.target.checked
                    ? [...ids, fact.id]
                    : ids.filter((id) => id !== fact.id),
                )
              }
            />
            <span>{fact.text}</span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        disabled={!ready || !ids.length}
        onClick={makeScaffold}
      >
        선택한 근거로 서식 만들기
      </button>
      <label>
        초안 본문
        <textarea
          rows={12}
          value={content}
          maxLength={DRAFT_LIMIT}
          onChange={(e) => edit(e.target.value, ids)}
        />
      </label>
      <p>
        서식은 선택한 근거 원문과 다시 쓸 위치를 표시합니다. 직접 편집한 문장의
        사실 여부는 본인이 확인합니다.
      </p>
      <button type="button" disabled={!hasText} onClick={() => save(false)}>
        초안 저장
      </button>
      <button type="button" disabled={!hasText} onClick={() => void copy()}>
        본문 복사
      </button>
      <button type="button" disabled={!hasText} onClick={exportText}>
        텍스트 다운로드
      </button>
      {notice && <p role="status">{notice}</p>}
      <fieldset className="record">
        <legend>저장 전 본인 검토</legend>
        <p>검토 완료는 이 작업 공간에만 기록됩니다.</p>
        {checklist.map((line, index) => (
          <label className="check" key={line}>
            <input
              type="checkbox"
              disabled={!ready || !hasText}
              checked={!!checks[index]}
              onChange={(e) =>
                setChecks(
                  checklist.map((_, i) =>
                    i === index ? e.target.checked : !!checks[i],
                  ),
                )
              }
            />
            <span>{line}</span>
          </label>
        ))}
        <button
          type="button"
          disabled={!ready || !hasText || !checklist.every((_, i) => checks[i])}
          onClick={() => save(true)}
        >
          검토 완료로 저장
        </button>
      </fieldset>
      {saved &&
        (confirmDelete ? (
          <p role="alert">
            선택한 문서의 저장본을 삭제할까요?{' '}
            <button
              type="button"
              onClick={() =>
                props.run(async () => {
                  await props.save({
                    action: 'draft_remove',
                    ...slot,
                    confirm: true,
                  });
                  onEdit(false);
                })
              }
            >
              초안 삭제 확인
            </button>{' '}
            <button type="button" onClick={() => setConfirmDelete(false)}>
              취소
            </button>
          </p>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)}>
            초안 삭제
          </button>
        ))}
    </>
  );
}

export function ApplicationPreparation({
  app,
  job,
  props,
  close,
  openReview,
}: {
  app: Application;
  job: Job;
  props: PanelProps;
  close: () => void;
  openReview: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [language, setLanguage] = useState<DraftLanguage>('de');
  const [documentType, setDocumentType] = useState<DocumentType>('cv');
  const [dirty, setDirty] = useState(false);
  const { facts, profileKey, profileRevision, drafts } = props.state;
  const map = evidenceMap(job, facts, profileKey, profileRevision);
  const slot = { applicationId: app.id, language, documentType };
  const saved = drafts.find(
    (d) =>
      d.applicationId === app.id &&
      d.language === language &&
      d.documentType === documentType,
  );
  const leaveEditor = (next: () => void) => {
    if (dirty && !window.confirm('저장하지 않은 변경을 버릴까요?')) return;
    setDirty(false);
    next();
  };
  return (
    <article>
      <button type="button" onClick={() => leaveEditor(close)}>
        지원 목록으로
      </button>
      <h2 tabIndex={-1} ref={heading}>
        지원서 준비 · {job.title}
      </h2>
      <p>{job.company || '회사명 미확인'} · 공고 유효성 미확인</p>
      {job.url && (
        <a href={job.url} target="_blank" rel="noreferrer">
          공고 원문 열기
        </a>
      )}
      <details>
        <summary>저장된 공고 원문</summary>
        <blockquote>{job.description}</blockquote>
      </details>
      <p>
        독일어와 영어 서식은 AI 요청 없이 만들며, 경력 근거는 원문으로
        표시합니다.
      </p>
      {map.status !== 'current' && (
        <p role="alert">
          {map.status === 'stale'
            ? '경력 기록이 바뀌어 공고 검토가 오래되었습니다.'
            : '저장된 요건별 검토가 없습니다.'}{' '}
          근거 기반 서식을 만들거나 검토 완료로 저장하려면 공고 검토를 다시
          저장하세요.
        </p>
      )}
      <button type="button" onClick={() => leaveEditor(openReview)}>
        이 공고 검토 열기
      </button>
      <Evidence map={map} />
      <section aria-label="문서 편집">
        <h3>편집할 문서</h3>
        <label>
          문서 종류
          <select
            value={documentType}
            onChange={(e) => {
              const type = draftSlot.documentType.parse(e.target.value);
              leaveEditor(() => setDocumentType(type));
            }}
          >
            <option value="cv">이력서 항목</option>
            <option value="letter">지원 편지</option>
          </select>
        </label>
        <label>
          문서 언어
          <select
            value={language}
            onChange={(e) => {
              const value = draftSlot.language.parse(e.target.value);
              leaveEditor(() => setLanguage(value));
            }}
          >
            <option value="de">독일어</option>
            <option value="en">영어</option>
          </select>
        </label>
        <Editor
          key={`${language}/${documentType}/${saved?.updatedAt ?? ''}`}
          {...{ props, job, map, slot, saved }}
          onEdit={setDirty}
        />
      </section>
    </article>
  );
}
