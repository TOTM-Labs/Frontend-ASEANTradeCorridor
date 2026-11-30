// Turns API audit lines into the events the Audit log page shows.
import type { AuditLine } from './trustApi';

export type AuditCategory = 'issuing' | 'verification' | 'inbox' | 'partners' | 'access';
export type ResultTone = 'ok' | 'bad' | 'warn' | 'none';
/** id = full value with a copy button, check = result pill, text = plain value. */
export interface AuditDetail { label: string; value: string; kind: 'id' | 'check' | 'text'; tone?: ResultTone }

export interface AuditEvent {
  key: string;
  time: string;
  label: string;
  code: string;
  category: AuditCategory;
  by: string;
  txId: string | null;
  vcId: string | null;
  result: { text: string; tone: ResultTone } | null;
  problem: boolean;
  details: AuditDetail[];
  line: AuditLine;
}

const MAP: Record<string, { label: string; code: string; category: AuditCategory }> = {
  'elc.issue': { label: 'eLC issued', code: 'ELC_ISSUED', category: 'issuing' },
  'elc.send': { label: 'eLC sent to advising bank', code: 'ELC_SENT', category: 'issuing' },
  'admin.vc.register': { label: 'eLC registered', code: 'ELC_REGISTERED', category: 'issuing' },
  'admin.vc.suspend': { label: 'eLC suspended', code: 'ELC_SUSPENDED', category: 'issuing' },
  'vc.verify': { label: 'Content check', code: 'VERIFY_CONTENT', category: 'verification' },
  'vp.verification-context': { label: 'Status & trust check', code: 'VERIFY_STATUS', category: 'verification' },
  'pila.verify': { label: 'Partner eLC check', code: 'VERIFY_PARTNER', category: 'verification' },
  'inbox.send': { label: 'File sent to inbox', code: 'INBOX_SEND', category: 'inbox' },
  'inbox.download': { label: 'Inbox file downloaded', code: 'INBOX_DOWNLOAD', category: 'inbox' },
  'inbox.ack': { label: 'Inbox file marked read', code: 'INBOX_ACK', category: 'inbox' },
  'inbox.delete': { label: 'Inbox file deleted', code: 'INBOX_DELETE', category: 'inbox' },
  'partner.register': { label: 'Partner registered', code: 'PARTNER_REGISTER', category: 'partners' },
  'admin.otp.issue': { label: 'Registration code issued', code: 'PARTNER_OTP', category: 'partners' },
  'admin.partner.revoke': { label: 'Partner revoked', code: 'PARTNER_REVOKE', category: 'partners' },
  'auth.partner': { label: 'Access denied', code: 'AUTH_DENIED', category: 'access' },
  'auth.admin': { label: 'Access denied', code: 'AUTH_DENIED', category: 'access' },
  error: { label: 'Server error', code: 'ERROR', category: 'access' },
};

const SKIP = new Set(['time', 'requestId', 'partner', 'action', 'outcome', 'results', 'count', 'side']);
const LABELS: Record<string, string> = {
  vcId: 'VC ID', txId: 'Tx ID', issuerDid: 'Issuer DID', pilaRequestId: 'Partner request ID',
  fileId: 'File ID', sha256: 'File SHA-256', size: 'Size (bytes)',
};
const CHECKS = new Set(['integrity', 'signature', 'issuer']);
const nice = (k: string) => LABELS[k] ?? k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const check = (label: string, ok: boolean, value = ok ? 'Passed' : 'Failed'): AuditDetail => ({ label, value, kind: 'check', tone: ok ? 'ok' : 'bad' });
type Ctx = { vcId?: string; txId?: string; status?: string; trusted?: boolean };

/** Full IDs first, then one pill per check, then plain fields. Never any eLC content. */
function buildDetails(line: AuditLine, r: AuditEvent['result'], ctx: Ctx | undefined, category: AuditCategory): AuditDetail[] {
  const ids: AuditDetail[] = [{ label: 'Request ID', value: line.requestId, kind: 'id' }];
  const checks: AuditDetail[] = [];
  const text: AuditDetail[] = [];
  const seen = new Set<string>();
  const add = (k: string, v: unknown) => {
    if (seen.has(k) || SKIP.has(k) || v == null || v === '' || typeof v === 'object') return;
    seen.add(k);
    const s = String(v);
    if (CHECKS.has(k)) checks.push(check(nice(k), s === 'pass', s === 'pass' ? 'Passed' : s === 'fail' ? 'Failed' : s));
    else if (/id$|sha|did/i.test(k)) ids.push({ label: nice(k), value: s, kind: 'id' });
    else text.push({ label: nice(k), value: s, kind: 'text' });
  };
  add('vcId', line.vcId ?? ctx?.vcId);
  add('txId', line.txId ?? ctx?.txId);
  for (const [k, v] of Object.entries(line)) add(k, v);
  if (line.action === 'vp.verification-context' && ctx?.status) {
    checks.push(check('Status', ctx.status === 'active', ctx.status === 'active' ? 'Active' : ctx.status.replace('_', ' ')));
    checks.push(check('Trusted issuer', !!ctx.trusted));
  }
  if (category === 'verification' && r) checks.push({ label: 'Check result', value: r.tone === 'ok' ? 'Passed' : r.text, kind: 'check', tone: r.tone });
  text.push({ label: 'Content stored', value: 'None · IDs and result only', kind: 'text' });
  return [...ids, ...checks, ...text];
}
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

function result(line: AuditLine): { text: string; tone: ResultTone } | null {
  const o = line.outcome;
  if (line.action === 'vp.verification-context') {
    const r = (line.results as { status: string; trusted: boolean }[] | undefined)?.[0];
    if (r) return r.status === 'active' && r.trusted ? { text: 'Active', tone: 'ok' } : { text: r.status === 'active' ? 'Untrusted' : r.status.replace('_', ' '), tone: 'bad' };
  }
  if (o === 'pass') return { text: 'Passed', tone: 'ok' };
  if (o === 'fail') return { text: 'Failed', tone: 'bad' };
  if (o === 'denied') return { text: 'Denied', tone: 'bad' };
  if (o === 'failed') return { text: 'Failed', tone: 'bad' };
  if (line.action === 'pila.verify' && o === 'ok') return line.signature === 'pass' && line.issuer === 'pass' ? { text: 'Passed', tone: 'ok' } : { text: 'Failed', tone: 'bad' };
  if (line.action === 'elc.issue' && o === 'ok') return { text: 'Active', tone: 'ok' };
  if (o === 'ok') return { text: 'Done', tone: 'ok' };
  return null;
}

export function toEvent(line: AuditLine, i: number): AuditEvent {
  const m = MAP[line.action] ?? { label: line.action, code: line.action.toUpperCase().replace(/\W+/g, '_'), category: 'access' as const };
  const r = result(line);
  const ctx = (line.results as Ctx[] | undefined)?.[0];
  const details = buildDetails(line, r, ctx, m.category);
  return {
    key: `${line.time}-${line.requestId}-${i}`,
    time: line.time,
    label: m.label,
    code: m.code,
    category: m.category,
    by: line.partner ?? '—',
    txId: str(line.txId) ?? str(ctx?.txId),
    vcId: str(line.vcId) ?? str(ctx?.vcId),
    result: r,
    problem: r?.tone === 'bad',
    details,
    line,
  };
}
