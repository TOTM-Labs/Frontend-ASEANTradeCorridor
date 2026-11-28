// Verify page card: the latest eLCs that arrived in the Inbox, each one click away from its checks
// (same pattern as the partner portal's verification page).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileJson, FileKey2, ShieldCheck } from 'lucide-react';
import { PORTAL, partyName } from '@/config/portal';
import { Button, Card, Spinner, StatusPill } from '@/shared/components';
import { fmtDateTime } from '@/shared/services/format';
import { parseCredentialText } from '@/shared/services/verification';
import { trustApi, type InboxFile } from '@/shared/services/trustApi';
import { useAsync } from '@/shared/services/useAsync';
import { notifyInboxChanged } from '@/shared/services/inboxBadge';

const VERIFIABLE = ['application/json', 'application/jwt', 'application/vc+jwt'];
const SHOWN = 5;

export function RecentInbox({ onOpen }: { onOpen: (vc: unknown, fileName: string) => Promise<void> | void }) {
  const inbox = useAsync(() => trustApi.inbox(50).then((r) => r.data.files), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!PORTAL.features.inbox) return null;

  const files = (inbox.data ?? [])
    .filter((f) => VERIFIABLE.includes(f.contentType))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .slice(0, SHOWN);

  const open = async (f: InboxFile) => {
    setBusy(f.fileId);
    setError(null);
    try {
      const { blob } = await trustApi.inboxFile(f.fileId);
      const vc = parseCredentialText(await blob.text(), f.fileName);
      if (!f.readAt) { await trustApi.inboxAck(f.fileId).catch(() => undefined); notifyInboxChanged(); }
      await onOpen(vc, f.fileName);
    } catch (e) {
      setError(`Could not open ${f.fileName}: ${(e as Error).message}`);
      setBusy(null);
    }
  };

  return (
    <Card className="recent-inbox">
      <div className="recent-inbox__head">
        <div>
          <h3>Recent eLCs in the Inbox</h3>
          <span>Open one to see its checks.</span>
        </div>
        <Link to="/inbox" className="recent-inbox__all">View all <ArrowRight size={14} /></Link>
      </div>
      {inbox.loading && !inbox.data ? (
        <div className="recent-inbox__empty"><Spinner size={14} /> Loading…</div>
      ) : inbox.error ? (
        <div className="recent-inbox__empty">Could not load the Inbox: {inbox.error.message}</div>
      ) : !files.length ? (
        <div className="recent-inbox__empty">No eLCs in the Inbox yet.</div>
      ) : (
        <ul className="recent-inbox__list">
          {files.map((f) => (
            <li key={f.fileId}>
              <span className="recent-inbox__icon">{f.fileName.endsWith('.jwt') ? <FileKey2 size={16} /> : <FileJson size={16} />}</span>
              <span className="recent-inbox__text">
                <strong>{f.fileName}</strong>
                <span>From {partyName(f.from)} · {fmtDateTime(f.sentAt)}</span>
              </span>
              {!f.readAt && <StatusPill status="new" />}
              <Button size="sm" variant="secondary" icon={busy === f.fileId ? <Spinner size={14} /> : <ShieldCheck size={14} />}
                disabled={!!busy} onClick={() => void open(f)}>Verify</Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="recent-inbox__error">{error}</p>}
    </Card>
  );
}
