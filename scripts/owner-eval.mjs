/* global process, console */
// Offline owner evaluation. Reads a label file you wrote by hand and prints metrics.
// No network, no model, no provider. The file must stay under the git-ignored private/ folder.
import { readFileSync, existsSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import {
  evaluate,
  evaluationFile,
  renderReport,
} from '../src/shared/evaluation.ts';

const root = resolve(import.meta.dirname, '..');
const target = resolve(process.argv[2] ?? 'private/evaluation/labels.json');
const inside = relative(root, target);
const underPrivate = inside.split(sep)[0] === 'private';
if (!inside.startsWith('..') && !underPrivate) {
  console.error(
    '라벨 파일은 Git이 무시하는 private/ 아래에 두세요. 저장소의 다른 위치는 허용하지 않습니다.',
  );
  process.exit(2);
}
if (!existsSync(target)) {
  console.error(
    '라벨 파일이 없습니다. docs/templates/owner-evaluation.template.json 을 private/evaluation/labels.json 으로 복사해 직접 채우세요.',
  );
  process.exit(1);
}
let data;
try {
  data = JSON.parse(readFileSync(target, 'utf8'));
} catch {
  console.error('라벨 파일이 올바른 JSON이 아닙니다.');
  process.exit(2);
}
const parsed = evaluationFile.safeParse(data);
if (!parsed.success) {
  // Report field paths only: never echo label values, which may be private.
  for (const issue of parsed.error.issues)
    console.error(`${issue.path.join('.') || '(root)'}: ${issue.code}`);
  process.exit(2);
}
console.log(renderReport(evaluate(parsed.data)));
