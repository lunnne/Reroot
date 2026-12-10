import type { Application } from './applications';
import { assess, type Level } from './assessment';
import {
  EVIDENCE_KINDS,
  buildConnections,
  buildFamilyConnections,
  checkConnection,
  type Connection,
  type ConnectionState,
  type Relation,
  type Strength,
  type StoredConnection,
} from './connections';
import type { Fact } from './journal';
import { MARKET_MIN_SAMPLE, conceptLabel, sampleEntries, type EntryStatus } from './market';
import { buildGrowthPlan, type GrowthPlan } from './growth-plan';

/**
 * S7: the Career Atlas view model. A computed, read-only map of the path from the owner's confirmed
 * experiences (My Dots) through connections to the market (requirements, role families, saved
 * vacancies), the gaps, and the next actions. Nothing here is stored, nothing writes a record and
 * nothing calls a model or the network.
 *
 * Rules:
 * - a node exists only because a stored record exists (fact, saved vacancy, stored requirement
 *   line, saved family, application, owner-reviewed connection, computed growth-plan item). Nothing
 *   is invented, and no demand is claimed beyond the family sample summary;
 * - a requirement's state is the owner's own review (met, partial, gap, unknown). A connection never
 *   changes it and never proves competence. Unknown is not a gap, and role potential (a family) is
 *   never vacancy readiness (the job's own review);
 * - an edge is "owner_reviewed" (an owner-confirmed connection that still passes validation),
 *   "hypothesis" (a rule proposal the owner has not decided: never part of an active path unless
 *   asked for), "structural" (a stored relationship) or history ("stale", "invalid", "rejected":
 *   kept apart, never part of an active path);
 * - every limit is explicit: caps report what was left out, and a sample under five distinct
 *   identifiable vacancies is shown as examples only.
 */
export const ATLAS_VERSION = 'atlas-v1' as const;
export const MAX_FACTS = 40;
export const MAX_JOBS = 30;
export const MAX_REQS = 12;
/** The visual layer for real data stays disabled until the owner has evaluated S3/S4 usefulness and approved it. */
export const ATLAS_VISUAL_REAL_DATA = false as boolean;

export type NodeKind = 'fact' | 'skill' | 'requirement' | 'gap' | 'unknown' | 'job' | 'family' | 'action' | 'application';
export type EdgeType = 'evidences' | 'connects' | 'requires' | 'in_family' | 'next_step' | 'prepares';
export type EdgeStatus = 'owner_reviewed' | 'hypothesis' | 'structural' | 'stale' | 'invalid' | 'rejected';
export type Direction = 'forward' | 'backward';

export type AtlasNode = {
  id: string;
  kind: NodeKind;
  label: string;
  /** The exact stored text behind the node (a fact, a requirement quote), when it has one. */
  text: string | null;
  /** From the owner's own review only. Set on requirement, gap and unknown nodes. */
  ownerState: Level | null;
  /** Ids to open in the existing sections. Never writes anything. */
  ref: { factId?: string; jobId?: string; familyId?: string; applicationId?: string; skillKey?: string; quote?: string; kind?: 'mandatory' | 'preferred' };
  /** Role potential or sample facts, applicability notes, and so on. */
  note: string | null;
};
export type AtlasEdge = {
  id: string;
  type: EdgeType;
  from: string;
  to: string;
  status: EdgeStatus;
  provenance: 'owner' | 'rule' | 'record' | 'plan';
  relation: Relation | null;
  strength: Strength | null;
  why: string;
  limitation: string;
  /** The records the edge rests on, readable. */
  basis: string;
};
export type FamilySample = {
  familyId: string;
  name: string;
  selected: number;
  /** Distinct, identifiable, currently reviewed vacancies that count. */
  counted: number;
  excluded: Record<Exclude<EntryStatus, 'included' | 'example'>, number>;
  examples: number;
  threshold: number;
  /** False under five: the vacancies are examples, not a demand claim. */
  frequency: boolean;
};
export type Truncation = { facts: number; jobs: number; requirements: number };
export type AtlasModel = {
  version: typeof ATLAS_VERSION;
  nodes: AtlasNode[];
  edges: AtlasEdge[];
  /** Stale, invalid and rejected edges: kept for the owner's history, never walked. */
  history: AtlasEdge[];
  samples: FamilySample[];
  truncated: Truncation;
  empty: { facts: boolean; jobs: boolean; families: boolean };
  limits: string[];
};

export type AtlasInput = {
  state: ConnectionState;
  connections: StoredConnection[];
  applications: Application[];
};

// ---------------------------------------------------------------------------------------
// Stable ids
// ---------------------------------------------------------------------------------------

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};
export const nodeIds = {
  fact: (id: string) => `n:fact:${id}`,
  skill: (key: string) => `n:skill:${key}`,
  req: (jobId: string, quote: string) => `n:req:${jobId}:${hash(quote)}`,
  job: (id: string) => `n:job:${id}`,
  family: (id: string) => `n:family:${id}`,
  action: (kind: string, jobId: string, quote: string) => `n:action:${kind}:${jobId}:${hash(quote)}`,
  application: (id: string) => `n:app:${id}`,
};
const edgeId = (type: EdgeType, from: string, to: string, tag = '') => `e:${type}:${from}>${to}${tag ? ':' + tag : ''}`;

const oneLine = (t: string) => t.replace(/\s+/g, ' ').trim();
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
const isEvidenceFact = (f: Fact) => f.mode === 'fact' && (EVIDENCE_KINDS as readonly string[]).includes(f.kind);
const stateKo: Record<Level, string> = { met: '충족', partial: '부분 충족', gap: '차이(내가 표시)', unknown: '아직 모름' };
const relationKo: Record<Relation, string> = { direct: '직접', transferable: '전이', adjacent: '인접', gap: '차이', unknown: '모름' };

// ---------------------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------------------

export function buildAtlas(input: AtlasInput): AtlasModel {
  const { state } = input;
  const nodes = new Map<string, AtlasNode>();
  const edges = new Map<string, AtlasEdge>();
  const history: AtlasEdge[] = [];
  const add = (n: AtlasNode) => { if (!nodes.has(n.id)) nodes.set(n.id, n); };
  const link = (e: AtlasEdge) => { if (nodes.has(e.from) && nodes.has(e.to) && !edges.has(e.id)) edges.set(e.id, e); };

  // Facts: only confirmed experience-type facts. Aspirations are not experience.
  const allFacts = state.facts.filter(isEvidenceFact);
  const facts = allFacts.slice(0, MAX_FACTS);
  for (const f of facts)
    add({ id: nodeIds.fact(f.id), kind: 'fact', label: clip(oneLine(f.text), 90), text: f.text, ownerState: null, ref: { factId: f.id }, note: f.quote ? `원문 인용: ${clip(oneLine(f.quote), 160)}` : null });

  // Jobs and their exact requirement lines, with the owner's own state.
  const liveJobs = state.jobs.filter((j) => j.disposition !== 'dismissed');
  const jobs = liveJobs.slice(0, MAX_JOBS);
  let reqCut = 0;
  const applicationByJob = new Map(input.applications.map((a) => [a.jobId, a]));
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  for (const job of jobs) {
    add({ id: nodeIds.job(job.id), kind: 'job', label: `${job.title} · ${job.company}`, text: null, ownerState: null, ref: { jobId: job.id }, note: null });
    const a = assess(job, state.facts, state.profileKey, state.profileRevision);
    const lines = [...a.mandatory.map((i) => ({ i, kind: 'mandatory' as const })), ...a.preferred.map((i) => ({ i, kind: 'preferred' as const }))];
    reqCut += Math.max(0, lines.length - MAX_REQS);
    for (const { i, kind } of lines.slice(0, MAX_REQS)) {
      const id = nodeIds.req(job.id, i.quote);
      const nodeKind: NodeKind = i.state === 'gap' ? 'gap' : i.state === 'unknown' ? 'unknown' : 'requirement';
      add({
        id, kind: nodeKind, label: clip(oneLine(i.quote), 90), text: i.quote, ownerState: i.state,
        ref: { jobId: job.id, quote: i.quote, kind },
        note: `${kind === 'mandatory' ? '필수' : '우대'} 요건 · 내 현재 평가: ${stateKo[i.state]}${i.state === 'unknown' ? '. 모름은 차이가 아니며 먼저 확인이 필요합니다.' : ''}`,
      });
      link({ id: edgeId('requires', id, nodeIds.job(job.id)), type: 'requires', from: id, to: nodeIds.job(job.id), status: 'structural', provenance: 'record', relation: null, strength: null, why: '저장한 공고의 요건 원문입니다.', limitation: '요건의 상태는 내가 한 검토에서만 정해집니다.', basis: `공고 ${job.title} · 검토 ${job.reviewRevision ?? 0}` });
      // A next step only when a real in-app action exists: unknown means "review it".
      if (i.state === 'unknown') {
        const aid = nodeIds.action('verify', job.id, i.quote);
        add({ id: aid, kind: 'action', label: '공고 연구에서 이 요건 검토하기', text: null, ownerState: null, ref: { jobId: job.id, quote: i.quote }, note: '내가 검토한 뒤에만 상태가 바뀝니다. 이 지도는 아무것도 바꾸지 않습니다.' });
        link({ id: edgeId('next_step', id, aid), type: 'next_step', from: id, to: aid, status: 'structural', provenance: 'record', relation: null, strength: null, why: '아직 모르는 요건은 먼저 확인합니다.', limitation: '확인 결과를 미리 가정하지 않습니다.', basis: '요건 상태: 모름' });
      }
    }
    const app = applicationByJob.get(job.id);
    if (app) {
      const aid = nodeIds.application(app.id);
      add({ id: aid, kind: 'application', label: `지원 기록 · ${app.status}`, text: null, ownerState: null, ref: { applicationId: app.id, jobId: job.id }, note: app.appliedOn ? `지원 날짜 ${app.appliedOn}(내 기록)` : '지원 날짜 기록 없음' });
      link({ id: edgeId('prepares', nodeIds.job(job.id), aid), type: 'prepares', from: nodeIds.job(job.id), to: aid, status: 'structural', provenance: 'record', relation: null, strength: null, why: '이 공고에 대한 지원 기록이 있습니다.', limitation: '지원 서류 작성은 서류 작성 화면에서 내가 합니다. 어디에도 제출하지 않습니다.', basis: `지원 상태 ${app.status}` });
    }
  }

  // Families, their sample, and which saved vacancies belong to them.
  const samples: FamilySample[] = [];
  const sampleState = { jobs: state.jobs, profileKey: state.profileKey, profileRevision: state.profileRevision };
  for (const row of state.marketFamilies) {
    const fid = nodeIds.family(row.id);
    const entries = sampleEntries(sampleState, new Set(row.sampleJobIds));
    const counted = entries.filter((e) => e.status === 'included').length;
    const excluded = { duplicate: 0, dismissed: 0, missing: 0, stale: 0 };
    for (const e of entries) if (e.status in excluded) excluded[e.status as keyof typeof excluded] += 1;
    samples.push({ familyId: row.id, name: row.name, selected: row.sampleJobIds.length, counted, excluded, examples: entries.filter((e) => e.status === 'example').length, threshold: MARKET_MIN_SAMPLE, frequency: counted >= MARKET_MIN_SAMPLE });
    add({
      id: fid, kind: 'family', label: row.name, text: null, ownerState: null, ref: { familyId: row.id },
      note: `직군 가능성은 가설입니다(공고 준비도가 아님). 저장 표본 ${row.sampleJobIds.length}건 중 집계 ${counted}건${counted >= MARKET_MIN_SAMPLE ? '' : `: ${MARKET_MIN_SAMPLE}건 미만이라 예시일 뿐 수요를 뜻하지 않습니다`}.`,
    });
    for (const e of entries) {
      if (!jobById.has(e.job.id) || e.status === 'dismissed') continue;
      link({ id: edgeId('in_family', nodeIds.job(e.job.id), fid), type: 'in_family', from: nodeIds.job(e.job.id), to: fid, status: 'structural', provenance: 'record', relation: null, strength: null, why: `내가 고른 표본에 포함된 공고입니다(${e.status === 'included' ? '집계에 포함' : e.status === 'example' ? '예시로만 표시' : e.status === 'duplicate' ? '중복이라 집계 제외' : '검토가 오래되어 집계 제외'}).`, limitation: '표본은 수요 통계가 아닙니다.', basis: `직군 ${row.name}` });
    }
  }

  // Growth plan items as a computed preview. Only an existing plan item can become a next step.
  for (const row of state.marketFamilies) {
    let plan: GrowthPlan | undefined;
    try { plan = buildGrowthPlan({ state, familyId: row.id, connections: input.connections }); } catch { plan = undefined; }
    for (const item of plan?.items ?? []) {
      for (const r of item.refs) {
        const req = nodeIds.req(r.jobId, r.quote);
        if (!nodes.has(req)) continue;
        const aid = nodeIds.action('plan', r.jobId, r.quote + '|' + item.key);
        add({ id: aid, kind: 'action', label: `성장 계획 미리보기: ${clip(item.label, 70)}`, text: item.task, ownerState: null, ref: { jobId: r.jobId, quote: r.quote, skillKey: item.skillKey ?? undefined, familyId: row.id }, note: `${item.note} (기본 제약으로 계산한 미리보기이며 내가 수락한 계획이 아닙니다)` });
        link({ id: edgeId('next_step', req, aid), type: 'next_step', from: req, to: aid, status: 'structural', provenance: 'plan', relation: null, strength: null, why: item.priority.reason, limitation: '과제를 끝내도 역량이 확인된 것은 아닙니다.', basis: `성장 계획 미리보기 · 직군 ${row.name}` });
      }
    }
  }

  // Connections: owner-reviewed, hypothesis, and history.
  const storedKeys = new Set(input.connections.map((c) => c.key));
  const addSkill = (c: Connection) => add({ id: nodeIds.skill(c.skillKey), kind: 'skill', label: conceptLabel(c.skillKey) ?? c.skillLabel, text: null, ownerState: null, ref: { skillKey: c.skillKey }, note: c.skillSource === 'owner' ? '내가 붙인 라벨' : '규칙이 읽은 가설' });
  const connect = (c: Connection, status: EdgeStatus, provenance: 'owner' | 'rule', basisNote: string) => {
    if (c.relation === 'gap' || c.relation === 'unknown') return; // a gap or unknown is a requirement state, not a link
    const to = c.target.kind === 'job' ? nodeIds.req(c.target.jobId, c.target.quote) : nodeIds.family(c.target.roleFamilyId);
    const sid = nodeIds.skill(c.skillKey);
    const live = nodes.has(to) && c.evidence.some((e) => nodes.has(nodeIds.fact(e.factId)));
    if (!live && status !== 'stale' && status !== 'invalid' && status !== 'rejected') return;
    const active = !(status === 'stale' || status === 'invalid' || status === 'rejected');
    if (active) addSkill(c);
    const target: AtlasEdge[] = [];
    if (!active) {
      if (!nodes.has(sid)) addSkill(c);
    }
    const why = `${relationKo[c.relation]} 연결${c.strength ? ` · ${c.strength === 'strong' ? '강' : c.strength === 'moderate' ? '중' : '약'}` : ''}: ${c.rationale}`;
    const mk = (type: EdgeType, from: string, toId: string, tag: string): AtlasEdge => ({
      id: edgeId(type, from, toId, tag), type, from, to: toId, status, provenance, relation: c.relation, strength: c.strength, why, limitation: c.limitation, basis: basisNote,
    });
    for (const e of c.evidence) target.push(mk('evidences', nodeIds.fact(e.factId), sid, c.id));
    target.push(mk('connects', sid, to, c.id));
    if (active) for (const e of target) link(e);
    else history.push(...target.map((e) => ({ ...e, id: e.id })));
  };
  for (const row of input.connections) {
    const c = row.connection;
    if (row.decision === 'rejected') { connect(c, 'rejected', 'owner', '내가 거절한 연결'); continue; }
    if (row.state !== 'current') { connect(c, row.state === 'stale' ? 'stale' : 'invalid', 'owner', row.state === 'stale' ? '근거 기록이 바뀌어 다시 확인이 필요합니다' : '저장된 연결이 현재 기록과 맞지 않습니다'); continue; }
    const v = checkConnection(c, state);
    if (!v.ok) { connect(c, 'stale', 'owner', '근거 기록이 바뀌어 다시 확인이 필요합니다'); continue; }
    connect({ ...v.connection, status: 'confirmed' }, 'owner_reviewed', 'owner', `내가 ${row.decision === 'corrected' ? '고쳐서 ' : ''}확인한 연결`);
  }
  const baseline = [...buildConnections(state).connections, ...buildFamilyConnections(state)];
  for (const c of baseline) {
    if (storedKeys.has(c.id)) continue; // already decided
    connect(c, 'hypothesis', 'rule', '규칙이 만든 가설입니다. 내가 아직 결정하지 않았습니다');
  }

  const stable = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    version: ATLAS_VERSION,
    nodes: [...nodes.values()].sort(stable),
    edges: [...edges.values()].sort(stable),
    history: history.sort(stable),
    samples,
    truncated: { facts: Math.max(0, allFacts.length - MAX_FACTS), jobs: Math.max(0, liveJobs.length - MAX_JOBS), requirements: reqCut },
    empty: { facts: allFacts.length === 0, jobs: liveJobs.length === 0, families: state.marketFamilies.length === 0 },
    limits: [
      '지도는 저장된 기록에서 계산한 읽기 전용 보기이며 아무것도 저장하거나 바꾸지 않습니다.',
      '요건의 상태는 내가 한 검토에서만 정해집니다. 연결은 가설이거나 내가 확인한 연결이며 역량의 증명이 아닙니다. 아직 모름은 차이가 아닙니다.',
      '직군은 가능성의 가설이며 공고 준비도가 아닙니다. 표본은 서로 다른 식별 가능한 공고가 5건 이상일 때만 집계하며 수요 통계가 아닙니다.',
      '성장 계획은 기본 제약으로 계산한 미리보기이며 진행 기록이 아닙니다. 점수나 적합률은 만들지 않습니다.',
    ],
  };
}

// ---------------------------------------------------------------------------------------
// Exploration (pure functions over the model)
// ---------------------------------------------------------------------------------------

export type Filters = {
  factIds?: string[];
  familyId?: string;
  jobId?: string;
  skillKey?: string;
  relation?: Relation;
  /** Edge statuses to walk. Default: owner_reviewed and structural only. */
  statuses?: EdgeStatus[];
  /** Case-insensitive text search over labels and stored text. */
  query?: string;
};
const ACTIVE: EdgeStatus[] = ['owner_reviewed', 'structural'];

/** Edges are stored along the flow fact > skill > requirement > job > family/application/action. */
export function walk(model: AtlasModel, startId: string, dir: Direction, statuses: EdgeStatus[] = ACTIVE): { nodes: AtlasNode[]; edges: AtlasEdge[] } {
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  if (!byId.has(startId)) return { nodes: [], edges: [] };
  const ok = new Set(statuses);
  const seen = new Set([startId]);
  const outEdges: AtlasEdge[] = [];
  const queue = [startId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const e of model.edges) {
      if (!ok.has(e.status)) continue;
      const [a, b] = dir === 'forward' ? [e.from, e.to] : [e.to, e.from];
      if (a !== cur) continue;
      outEdges.push(e);
      if (!seen.has(b)) { seen.add(b); queue.push(b); }
    }
  }
  return { nodes: [...seen].map((id) => byId.get(id)!).filter(Boolean), edges: outEdges };
}

/** The nodes and edges that pass the owner's filters. Nothing is dropped silently: counts are returned. */
export function filterAtlas(model: AtlasModel, f: Filters): { nodes: AtlasNode[]; edges: AtlasEdge[]; hiddenNodes: number } {
  const statuses = f.statuses ?? ACTIVE;
  let keep = new Set(model.nodes.map((n) => n.id));
  const narrow = (ids: string[], dir: Direction) => {
    const next = new Set<string>();
    for (const id of ids) for (const n of walk(model, id, dir, statuses).nodes) next.add(n.id);
    keep = new Set([...keep].filter((x) => next.has(x)));
  };
  if (f.factIds?.length) narrow(f.factIds.map(nodeIds.fact), 'forward');
  if (f.skillKey) narrow([nodeIds.skill(f.skillKey)], 'forward');
  if (f.jobId) narrow([nodeIds.job(f.jobId)], 'backward');
  if (f.familyId) narrow([nodeIds.family(f.familyId)], 'backward');
  const q = f.query?.trim().toLowerCase();
  let edges = model.edges.filter((e) => statuses.includes(e.status) && (!f.relation || e.relation === f.relation || e.relation === null));
  if (f.relation) edges = edges.filter((e) => e.relation === f.relation || (e.relation === null && e.type !== 'evidences' && e.type !== 'connects'));
  const nodes = model.nodes.filter((n) => keep.has(n.id) && (!q || `${n.label} ${n.text ?? ''}`.toLowerCase().includes(q)));
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, edges: edges.filter((e) => ids.has(e.from) && ids.has(e.to)), hiddenNodes: model.nodes.length - nodes.length };
}

export const kindOrder: NodeKind[] = ['fact', 'skill', 'requirement', 'gap', 'unknown', 'job', 'family', 'application', 'action'];
export const kindKo: Record<NodeKind, string> = {
  fact: '내 경험(확정한 근거)', skill: '기술·개념', requirement: '충족·부분 충족한 요건', gap: '차이로 표시한 요건', unknown: '아직 모르는 요건', job: '저장한 공고', family: '직군(가설)', action: '다음 단계', application: '지원 기록',
};
export const edgeKo: Record<EdgeStatus, string> = { owner_reviewed: '내가 확인한 연결', hypothesis: '규칙 가설(미결정)', structural: '저장된 관계', stale: '다시 확인 필요', invalid: '현재 기록과 맞지 않음', rejected: '내가 거절함' };
