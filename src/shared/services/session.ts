// A file handed from the inbox to the verify page (in memory only).

// Signed eLCs are no longer kept in this browser: every eLC opened from the Overview shows IDs and status only,
// and its details appear after the user opens the signed file. Clear copies older builds left in this tab.
try { sessionStorage.removeItem('alpha-portal:signed-elcs'); } catch { /* blocked */ }

let handoff: { vc: unknown; fileName: string } | null = null;
export const setVerifyHandoff = (vc: unknown, fileName: string) => { handoff = { vc, fileName }; };
export const takeVerifyHandoff = () => { const h = handoff; handoff = null; return h; };
