import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  fitsContext,
  hasContactDetails,
  MAX_OUTPUT_TOKENS,
  outputs,
  policy,
  readOutput,
  ServiceIssue,
  strictSchema,
  validateResult,
} from '../../src/worker/ai';
import { journalSchema } from '../../src/shared/journal';

// SYNTHETIC checks of the request/response contract. They show that this code follows the
// documented rules; they say nothing about live model quality or billing.
type Json = Record<string, unknown>;
const UNSUPPORTED = [
  'allOf',
  'not',
  'if',
  'then',
  'else',
  'dependentRequired',
  'dependentSchemas',
  'patternProperties',
  'oneOf',
  'minLength',
  'maxLength',
];
/** Rules summarised from the Structured Outputs guide (dated in docs/AI_READINESS.md). */
export function strictViolations(schema: Json): string[] {
  const found: string[] = [];
  if (schema.type !== 'object') found.push('root is not an object');
  if ('anyOf' in schema) found.push('root anyOf');
  let properties = 0;
  const walk = (node: unknown, path: string, depth: number) => {
    if (depth > 10) found.push(`${path}: nesting over 10`);
    if (Array.isArray(node))
      return node.forEach((n, i) => walk(n, `${path}[${i}]`, depth));
    if (!node || typeof node !== 'object') return;
    const o = node as Json;
    for (const key of UNSUPPORTED)
      if (key in o) found.push(`${path}: unsupported keyword ${key}`);
    if (o.format === 'uuid' && 'pattern' in o)
      found.push(`${path}: uuid carries a pattern`);
    if (o.type === 'object') {
      const props = Object.keys(o.properties ?? {});
      properties += props.length;
      if (o.additionalProperties !== false)
        found.push(`${path}: additionalProperties is not false`);
      const required = (o.required ?? []) as string[];
      if (props.some((p) => !required.includes(p)))
        found.push(`${path}: not every property is required`);
    }
    for (const [k, v] of Object.entries(o))
      walk(v, `${path}.${k}`, o.type === 'object' ? depth + 1 : depth);
  };
  walk(schema, '$', 1);
  if (properties > 5000) found.push('more than 5000 properties');
  return found;
}

describe('strict structured-output schemas', () => {
  it.each(Object.keys(outputs) as (keyof typeof outputs)[])(
    '%s conforms to the documented strict subset',
    (task) => {
      expect(strictViolations(strictSchema(task))).toEqual([]);
    },
  );
  it('the checker itself rejects non-conforming schemas', () => {
    expect(
      strictViolations({
        type: 'object',
        properties: { a: { type: 'string', maxLength: 3 } },
        required: [],
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('additionalProperties'),
        expect.stringContaining('not every property'),
        expect.stringContaining('maxLength'),
      ]),
    );
    expect(strictViolations({ anyOf: [] })).toContain('root anyOf');
  });
  it('local validation still enforces the length limits removed from the wire schema', () => {
    expect(
      outputs.interview.safeParse({ question: 'q'.repeat(501) }).success,
    ).toBe(false);
    expect(outputs.interview.safeParse({ question: '' }).success).toBe(false);
  });
});

describe('policy configuration', () => {
  const base = {
    model: 'synthetic',
    priceVersion: 'rate-sheet-test',
    validUntil: '2099-01-01T00:00:00Z',
    contextTokens: 10000,
    inputPerMillion: 1,
    cachedInputPerMillion: 1,
    outputPerMillion: 1,
  };
  const env = (override: Json) => ({
    OPENAI_API_KEY: 'synthetic',
    AI_POLICY: JSON.stringify({ default: { ...base, ...override } }),
  });
  it('accepts a complete, unexpired policy and nothing else', () => {
    expect(policy(env({}))?.model).toBe('synthetic');
    expect(policy({ AI_POLICY: env({}).AI_POLICY })).toBeNull();
    expect(policy(env({ validUntil: '2000-01-01T00:00:00Z' }))).toBeNull();
    expect(policy(env({ cachedInputPerMillion: 2 }))).toBeNull();
    expect(policy(env({ inputPerMillion: 0 }))).toBeNull();
    expect(policy(env({ outputPerMillion: 0 }))).toBeNull();
    expect(policy(env({ contextTokens: 10 }))).toBeNull();
    // Long-context pricing starts above 272000 input tokens.
    expect(policy(env({ contextTokens: 272000 }))?.contextTokens).toBe(272000);
    expect(policy(env({ contextTokens: 272001 }))).toBeNull();
  });
  it.each([
    ['model', 'REPLACE_WITH_VERIFIED_MODEL_ID'],
    ['model', 'your-model'],
    ['priceVersion', 'example-rate-sheet'],
    ['priceVersion', 'TODO'],
  ])('rejects a placeholder %s (%s)', (field, value) => {
    expect(policy(env({ [field]: value }))).toBeNull();
  });
  it('keeps the documented sample invalid until the owner replaces every value', () => {
    const doc = readFileSync('docs/AI_READINESS.md', 'utf8');
    const sample = /```json\n(\{"default".*?)\n```/s.exec(doc)?.[1];
    expect(sample, 'sample policy block').toBeDefined();
    expect(
      policy({ OPENAI_API_KEY: 'synthetic', AI_POLICY: sample }),
    ).toBeNull();
  });
});

describe('response parsing', () => {
  const message = (...content: unknown[]) => ({
    type: 'message',
    content,
  });
  const text = (value: string) => ({ type: 'output_text', text: value });
  it('joins output text and ignores reasoning items', () => {
    expect(
      readOutput({
        status: 'completed',
        output: [
          { type: 'reasoning', summary: [] },
          message(text('{"question":'), text('"Q?"}')),
        ],
      }),
    ).toEqual({ question: 'Q?' });
  });
  it.each([
    ['incomplete', 'AI_INCOMPLETE', []],
    ['failed', 'AI_PROVIDER_ERROR', []],
    ['cancelled', 'AI_PROVIDER_ERROR', []],
    ['completed', 'AI_REFUSED', [message({ type: 'refusal', refusal: 'no' })]],
    ['completed', 'INVALID_AI_OUTPUT', []],
    ['completed', 'INVALID_AI_OUTPUT', [message(text('not json'))]],
  ])('%s response -> %s', (status, code, output) => {
    expect(() => readOutput({ status, output })).toThrow(
      expect.objectContaining({ code }) as Error,
    );
    expect(() => readOutput({ status, output })).toThrow(ServiceIssue);
  });
});

describe('input budget', () => {
  it('uses bytes as an upper bound and leaves room for the output', () => {
    expect(fitsContext(10000 - MAX_OUTPUT_TOKENS - 256, 10000)).toBe(true);
    expect(fitsContext(10000 - MAX_OUTPUT_TOKENS - 255, 10000)).toBe(false);
    // Korean text is 3 bytes per character, so it is counted as more tokens, never fewer.
    expect(new TextEncoder().encode('경력').length).toBe(6);
  });
});

describe('semantic checks that JSON validity cannot give', () => {
  const evidence = '11111111-1111-4111-8111-111111111111';
  const preference = '22222222-2222-4222-8222-222222222222';
  const state = journalSchema.parse({
    revision: 1,
    profileKey: 'k',
    facts: [
      {
        id: evidence,
        kind: 'project',
        mode: 'fact',
        text: 'SQL 보고서를 작성했다',
        quote: '',
        source: 'manual',
      },
      {
        id: preference,
        kind: 'interest',
        mode: 'explore',
        text: 'Data analytics',
        quote: '',
        source: 'manual',
      },
    ],
    turns: [],
    jobs: [],
    insights: { points: [], directions: [] },
    usage: { spent: 0, held: 0, aiConfigured: false },
  });
  const point = (ids: string[]) => ({
    title: 't',
    description: 'd',
    ids,
    skill: 's',
    value: 'v',
    limit: 'l',
    application: 'a',
  });
  const direction = (band: 'ready' | 'stretch' | 'future', ids: string[]) => ({
    title: 't',
    band,
    ids,
    reason: 'r',
    uncertainty: 'u',
    development: 'd',
    de: 'Datenanalyse',
    en: 'data analyst',
  });
  const insights = (points: unknown[], directions: unknown[]) =>
    validateResult({ task: 'insights' }, { points, directions }, state);
  const bad = expect.objectContaining({ code: 'INVALID_AI_OUTPUT' }) as Error;

  it('requires distinct confirmed evidence for every selling point', () => {
    expect(insights([point([evidence])], [])).toHaveProperty(
      'points.length',
      1,
    );
    expect(() => insights([point([evidence, evidence])], [])).toThrow(bad);
    expect(() => insights([point([preference])], [])).toThrow(bad);
    expect(() => insights([point([])], [])).toThrow(bad);
  });
  it('lets only a confirmed fact support a ready direction', () => {
    expect(() => insights([], [direction('ready', [preference])])).toThrow(bad);
    expect(insights([], [direction('stretch', [preference])])).toHaveProperty(
      'directions.length',
      1,
    );
    expect(
      insights([], [direction('ready', [evidence, preference])]),
    ).toHaveProperty('directions.length', 1);
    expect(() =>
      insights([], [direction('ready', [evidence, evidence])]),
    ).toThrow(bad);
  });
  it('rejects malformed output with one stable error code', () => {
    for (const data of [null, 'text', [], { proposals: 'x' }])
      expect(() =>
        validateResult({ task: 'cv', text: 'SQL' }, data, state),
      ).toThrow(bad);
  });
  it.each([
    ['an e-mail address', 'Kontakt: erika@example.org', true],
    ['an international phone number', 'Tel. +49 170 1234567', true],
    ['a German landline', 'Telefon 030 1234567', true],
    ['a year range', 'Projektleitung 2019-2023 bei Beispiel GmbH', false],
    [
      'a percentage and a count',
      'Reduced errors by 35% across 12 teams',
      false,
    ],
    ['Korean experience text', 'SQL로 월간 보고서를 작성했다', false],
  ])('screens CV quotes for %s', (_label, quote, blocked) => {
    expect(hasContactDetails(quote)).toBe(blocked);
    const run = () =>
      validateResult(
        { task: 'cv', text: quote },
        { proposals: [{ kind: 'technical', quote }], questions: [] },
        state,
      );
    if (blocked) expect(run).toThrow(bad);
    else expect(run()).toHaveProperty('proposals.length', 1);
  });
});
