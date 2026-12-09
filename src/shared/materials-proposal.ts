import { z } from 'zod';
import { languages } from './cv';
import { hasContact, hasInstructionLike, hasSensitive, unsupportedClaims } from './identity';
import type { Fact } from './journal';
import { factText } from './cv';
import { materialKinds, type MLine } from './materials';

/**
 * Semantic drafting of a motivation letter or email body by a model: a prepared contract, tested
 * offline and HARD DISABLED. It has no route, reads no key, calls no fetch and never touches the
 * budget guard. The flag is a constant, not an environment setting. Enabling it later is a
 * reviewed code change that follows the owner-approved smoke protocol
 * (docs/AI_LIVE_SMOKE_PROTOCOL.md) and the same reservation, reconciliation and store:false path
 * as every other task.
 *
 * Whatever a model proposes becomes an UNVERIFIED owner edit: it is never a "fact" line, so it
 * can never be reviewed or exported until the owner has read it, and a number, title or credential
 * that no cited fact contains blocks review. A model never receives contact details, the
 * recipient's e-mail address or raw records, only the ids and text of confirmed facts the owner
 * selected and the exact requirement lines of the stored job.
 */
export const MATERIAL_LIVE_ENABLED = false as boolean;
export const MATERIAL_PROMPT_VERSION = 'material-proposal-v1';

export const materialProposal = z.strictObject({
  kind: z.enum(materialKinds),
  language: z.enum(languages),
  paragraphs: z
    .array(
      z.strictObject({
        lines: z.array(z.strictObject({ text: z.string().min(1).max(1200), factIds: z.array(z.uuid()).min(1).max(4) })).min(1).max(4),
      }),
    )
    .min(1)
    .max(6),
});
export type MaterialProposal = z.infer<typeof materialProposal>;

export type ProposalRejection =
  | 'DISABLED' | 'INVALID_SHAPE' | 'FOREIGN_FACT' | 'UNCONFIRMED_FACT' | 'CONTACT_OR_URL'
  | 'INSTRUCTION_LIKE' | 'SENSITIVE_ATTRIBUTE' | 'CLAIMS_ATTACHMENT' | 'UNSUPPORTED_NUMBER' | 'UNSUPPORTED_TITLE' | 'UNSUPPORTED_CREDENTIAL';

// A text must never state that something is attached, enclosed, sent or already submitted.
const attachmentClaim = /\b(attached|enclosed|anbei|angeh[äa]ngt|beigef[üu]gt|im anhang|hiermit sende|have sent|gesendet)\b/i;

export type ProposalVerdict =
  | { ok: true; lines: Array<{ paragraph: number; line: MLine }> }
  | { ok: false; code: ProposalRejection; lineIndex?: number };

/** Mechanical consistency only. Whether a proposed sentence is TRUE is the owner's judgement. */
export function reviewMaterialProposal(raw: unknown, facts: Fact[]): ProposalVerdict {
  const parsed = materialProposal.safeParse(raw);
  if (!parsed.success) return { ok: false, code: 'INVALID_SHAPE' };
  return reviewProposedParagraphs(parsed.data.paragraphs, facts);
}

/** The shared mechanical checks, also used by the profile and portfolio proposal contract. */
export function reviewProposedParagraphs(paragraphs: MaterialProposal['paragraphs'], facts: Fact[]): ProposalVerdict {
  const out: Array<{ paragraph: number; line: MLine }> = [];
  let n = 0;
  for (const [pi, p] of paragraphs.entries()) {
    for (const l of p.lines) {
      const idx = n++;
      const cited: Fact[] = [];
      for (const id of new Set(l.factIds)) {
        const f = facts.find((x) => x.id === id);
        if (!f) return { ok: false, code: 'FOREIGN_FACT', lineIndex: idx };
        if (f.mode !== 'fact') return { ok: false, code: 'UNCONFIRMED_FACT', lineIndex: idx };
        cited.push(f);
      }
      if (hasContact(l.text)) return { ok: false, code: 'CONTACT_OR_URL', lineIndex: idx };
      if (hasInstructionLike(l.text)) return { ok: false, code: 'INSTRUCTION_LIKE', lineIndex: idx };
      if (hasSensitive(l.text)) return { ok: false, code: 'SENSITIVE_ATTRIBUTE', lineIndex: idx };
      if (attachmentClaim.test(l.text)) return { ok: false, code: 'CLAIMS_ATTACHMENT', lineIndex: idx };
      const claims = unsupportedClaims(l.text, cited.map(factText).join('\n'));
      if (claims.includes('number')) return { ok: false, code: 'UNSUPPORTED_NUMBER', lineIndex: idx };
      if (claims.includes('title')) return { ok: false, code: 'UNSUPPORTED_TITLE', lineIndex: idx };
      if (claims.includes('credential')) return { ok: false, code: 'UNSUPPORTED_CREDENTIAL', lineIndex: idx };
      out.push({
        paragraph: pi,
        line: { id: `ai-${idx + 1}`, text: l.text, origin: 'owner_edit', factIds: [...new Set(l.factIds)], verified: false },
      });
    }
  }
  return { ok: true, lines: out };
}

/** The only entry point a future route may use. While disabled it does nothing at all. */
export function requestMaterialProposal(): { ok: false; code: 'DISABLED' } {
  if (!MATERIAL_LIVE_ENABLED) return { ok: false, code: 'DISABLED' };
  // Intentionally unreachable until a reviewed change wires the budget guard and the smoke protocol.
  return { ok: false, code: 'DISABLED' };
}
