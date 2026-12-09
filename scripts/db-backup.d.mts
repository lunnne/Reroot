export class Refused extends Error {}
export interface Inspection {
  integrity: string[];
  foreignKeyViolations: number;
  counts: Record<string, number>;
  relationships: Record<string, number | null>;
  migrations: string[];
  ledger: { rows: number; microUsd: number; held: number } | null;
}
export interface Manifest extends Inspection {
  format: 'reroot-backup';
  version: 1;
  createdAt: string;
  sha256: string;
}
export function inspect(file: string): Inspection;
export function backup(options: { root?: string; db: string; name: string }): { file: string; manifest: Manifest };
export function restore(options: { root?: string; from: string; to: string }): { file: string; report: Inspection };
export function main(argv: string[]): unknown;
export function dirs(root: string): { backups: string; restore: string };
