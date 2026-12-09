// D78: every action the server writes to the audit log has a label in words, so the audit screen never shows a code.
import fs from 'fs';
import path from 'path';
import { AUDIT_LABELS, AUDIT_GROUPS } from '@abutair/shared';

const SRC = path.resolve(__dirname, '../../../api/src');
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));

function actionsInCode() {
  const found = new Set<string>();
  for (const f of files(SRC)) {
    const text = fs.readFileSync(f, 'utf8');
    // audit(env, actor, 'x.y', ...), auditStmt(...), signInNotice(c, id, 'x.y') and set-based INSERT INTO audit_log ... 'x.y'
    for (const m of text.matchAll(/(?:audit|auditStmt)\(\s*[\w.]+,\s*[^,]+,\s*'([a-z_.]+)'/g)) found.add(m[1]);
    for (const m of text.matchAll(/signInNotice\([^)]*'([a-z_.]+)'/g)) found.add(m[1]);
    for (const m of text.matchAll(/INSERT INTO audit_log[^`]*?SELECT[^`]*?'([a-z_]+\.[a-z_.]+)'/g)) found.add(m[1]);
    // Template actions: `change.${decision}` and the like, listed with their values.
    if (text.includes('`change.${decision}`')) ['change.approve', 'change.reject'].forEach((a) => found.add(a));
    if (text.includes('`report.${action}`')) ['report.dismiss', 'report.remove_message', 'report.block_user'].forEach((a) => found.add(a));
    if (text.includes('`aid_request.${input.status}`')) ['aid_request.approved', 'aid_request.rejected', 'aid_request.done'].forEach((a) => found.add(a));
    if (text.includes("`campaign.${input.status === 'closed' ? 'close' : 'reopen'}`")) ['campaign.close', 'campaign.reopen'].forEach((a) => found.add(a));
  }
  return [...found];
}

describe('audit labels', () => {
  const actions = actionsInCode();
  it('finds the actions in the server code', () => { expect(actions.length).toBeGreaterThan(50); });
  it('labels every one', () => { expect(actions.filter((a) => !AUDIT_LABELS[a])).toEqual([]); });
  it('puts every one in a filter group', () => {
    expect(actions.filter((a) => !AUDIT_GROUPS.some((g) => g.prefixes.some((p) => a.startsWith(p))))).toEqual([]);
  });
});
