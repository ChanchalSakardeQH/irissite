// 3.46: nothing is deleted without a reason and a copy. Before any delete, the person is asked why; a copy of the
// record (and of any file that lived only in the database) goes to the Society's Google Drive, <records>/Recycle Bin,
// with a line in its log and an email to the Society (Drive script version 20: actions recycle / memberRecycle).
// If the copy can't be kept, nothing is deleted.
import { loadDriveCfg, driveCall, toBase64 } from './drive.js';
import { auditNow } from './audit.js';
import { isReadOnly, errorText } from './firebase.js';

export const RECYCLE_SCRIPT_NEEDED = 20;

/** Asks why; at least 5 letters. null when cancelled (or after three empty answers). */
export function askReason(question) {
  let last = '';
  for (let tries = 0; tries < 3; tries++) {
    const v = prompt(`${question}\n\nWhy is it being deleted? (required: kept with a copy in the Recycle Bin, and emailed to the Society)`, last);
    if (v === null) return null;
    last = v.trim();
    if (last.length >= 5) return last.slice(0, 300);
    alert('Please write why it is being deleted (at least 5 letters).');
  }
  return null;
}

/** Firestore values made plain for JSON: times as ISO text, stored bytes as their size. */
export function plain(v) {
  return JSON.parse(JSON.stringify(v ?? null, (k, x) => {
    if (x && typeof x === 'object') {
      if (typeof x.toDate === 'function') { try { return x.toDate().toISOString(); } catch { return String(x); } }
      if (typeof x.toUint8Array === 'function') return `[${x.toUint8Array().length} bytes stored in the database]`;
      if ('seconds' in x && 'nanoseconds' in x && Object.keys(x).length === 2) return new Date(x.seconds * 1000).toISOString();
    }
    return x;
  }));
}

/**
 * Keeps the copy (throws if it can't: then do not delete). opts: { kind, title, reason, data, files: [Blob with name], member, unitId, audit }.
 * Returns the script's answer { folder, url, emailed }.
 */
export async function keepCopy(fb, opts) {
  if (isReadOnly()) throw new Error(errorText({ code: 'permission-denied' }));
  await loadDriveCfg(fb);
  const files = [];
  for (const f of opts.files || []) files.push({ name: f.name || 'file', mimeType: f.type || 'application/octet-stream', data: await toBase64(f) });
  let r;
  try {
    r = await driveCall(fb, opts.member ? 'memberRecycle' : 'recycle', { kind: opts.kind, title: String(opts.title || '').slice(0, 120), reason: opts.reason,
      data: plain(opts.data), files, ...(opts.unitId ? { unitId: opts.unitId } : {}) });
  } catch (err) {
    const m = String(err?.message || err);
    throw new Error(`Nothing was deleted: a copy could not be kept in the Recycle Bin (${/Unknown request/i.test(m) ? 'the Society’s Drive script must be updated to version 20' : m}).`);
  }
  if (!opts.member && opts.audit !== false) {
    await auditNow(fb, { action: 'recycle', reason: opts.reason, refNo: String(opts.kind).slice(0, 60), count: Array.isArray(opts.data) ? opts.data.length : undefined,
      refs: { recycleFolder: r.folderId || '' }, detail: `${opts.kind}: ${opts.title} — copy kept in Recycle Bin / ${r.folder}${r.emailed ? '; the Society was emailed' : ''}` });
  }
  return r;
}

/**
 * The one way to delete: asks why, keeps the copy, then runs del(reason). Returns false if cancelled.
 * Errors (copy not kept, or the delete refused) are thrown for the caller to show.
 */
export async function guardedDelete(fb, opts, del) {
  const reason = askReason(opts.question || `Delete “${opts.title}”?`);
  if (!reason) return false;
  const kept = await keepCopy(fb, { ...opts, reason });
  await del(reason, kept);
  return true;
}
