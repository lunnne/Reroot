import { useState } from 'react';
import type { PanelProps } from './client';
import { CvStudio } from './CvStudio';
import { Materials } from './Materials';
import { Profiles } from './Profiles';
import { InterviewPractice } from './Interview';
import { Communication } from './Communication';

/**
 * 서류 작성: one studio at a time. Every studio stays mounted (the inactive ones are only hidden), so text the
 * owner has typed, an open draft or a half-filled form survives switching studios. Nothing is saved or sent by
 * switching. Each studio keeps its own save, review and export rules.
 */
const studios = [
  { id: 'cv', name: 'CV·자기소개서', hint: '마스터 기록으로 만드는 CV와 공고별 자기소개서' },
  { id: 'materials', name: '지원 자료', hint: '동기서와 지원 이메일' },
  { id: 'profile', name: '프로필·포트폴리오', hint: 'LinkedIn식 프로필과 사례 소개' },
  { id: 'interview', name: '면접 연습', hint: '공고에 맞춘 질문과 STAR 답변 연습' },
  { id: 'communication', name: '후속·감사 메일', hint: '지원 후 후속 연락과 면접 감사 메일' },
] as const;
type StudioId = (typeof studios)[number]['id'];

export function Studios(props: PanelProps) {
  const [active, setActive] = useState<StudioId>('cv');
  const current = studios.find((s) => s.id === active)!;
  const pane = (id: StudioId, node: React.ReactNode) => (
    <div className="studio-pane" hidden={active !== id} data-studio={id}>
      {node}
    </div>
  );
  return (
    <div className="studios">
      <div className="studio-picker no-print" role="group" aria-label="작업 종류">
        {studios.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={active === s.id}
            onClick={() => setActive(s.id)}
          >
            {s.name}
          </button>
        ))}
      </div>
      <p className="studio-hint no-print" role="note">
        {current.hint}. 다른 작업으로 옮겨도 쓰던 내용은 그대로 남고, 저장은 각 작업에서 직접 합니다.
      </p>
      {pane('cv', <CvStudio {...props} />)}
      {pane('materials', <Materials {...props} />)}
      {pane('profile', <Profiles {...props} />)}
      {pane('interview', <InterviewPractice {...props} />)}
      {pane('communication', <Communication {...props} />)}
    </div>
  );
}
