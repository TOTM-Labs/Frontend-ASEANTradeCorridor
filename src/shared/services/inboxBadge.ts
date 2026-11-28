// Unread count for the Inbox menu item: loaded on start, every minute, when the window regains focus,
// and whenever a page marks a file as read (notifyInboxChanged).
import { useEffect, useState } from 'react';
import { trustApi } from './trustApi';

const EVENT = 'inbox-changed';
export const notifyInboxChanged = () => window.dispatchEvent(new Event(EVENT));

export function useInboxUnread(enabled: boolean) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => trustApi.inbox(100).then(
      (r) => live && setUnread(r.data.files.filter((f) => !f.readAt).length),
      () => undefined,
    );
    void load();
    const t = setInterval(load, 60_000);
    window.addEventListener('focus', load);
    window.addEventListener(EVENT, load);
    return () => { live = false; clearInterval(t); window.removeEventListener('focus', load); window.removeEventListener(EVENT, load); };
  }, [enabled]);
  return unread;
}
