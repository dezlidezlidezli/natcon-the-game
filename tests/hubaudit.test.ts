import { describe, expect, it } from 'vitest';
import { auditHub, countByKind } from '../src/data/hubAudit';

describe('campus overlap audit (docs/AUDIT_OVERLAPS.md)', () => {
  const problems = auditHub();
  it('finds no problems outside the commented allowlist', () => {
    if (process.env.HUB_AUDIT_PRINT) {
      for (const p of problems) console.log(`${p.allowed ? 'ALLOWED ' : ''}${p.kind}\t${p.ids.join(' | ')}\t@${p.at.x},${p.at.z}\t${p.amount}${p.note ? `\t${p.note}` : ''}`);
      console.log(JSON.stringify(countByKind(problems)));
    }
    expect(problems.filter((p) => !p.allowed).map((p) => `${p.kind}: ${p.ids.join(' | ')} @${p.at.x},${p.at.z} (${p.amount})`)).toEqual([]);
  });
  it('every allowlist entry is still needed', async () => {
    const { ALLOW } = await import('../src/data/hubAudit');
    for (const a of ALLOW) expect(problems.some((p) => p.allowed === a.why && p.kind === a.kind), `${a.kind} ${a.ids.join(',')}`).toBe(true);
  });
});
