// 4.0: files attached to a public notice (a PDF circular, a photo of the signed notice …).
//
// Kept in the database itself, in parts of under 1 MB, so anyone reading the notice can open them without signing in
// (a notice is public). Only the committee, or staff with the Website permission, can add or remove them.
//
//   noticeFiles/{id}             { name, mime, bytes, parts, noticeId, uploadedAt, uploadedBy }
//   noticeFiles/{id}/parts/{n}   { n, data: Bytes }
//   public/site.notices[i].attachments = [{ id, name, mime, bytes, parts }]

const PART = 900 * 1024;                 // a database document holds at most 1 MiB
export const NOTICE_FILE_MAX_MB = 5;     // everyone who opens it downloads it: keep it small
export const NOTICE_FILES_MAX = 3;
export const NOTICE_FILE_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

export function checkNoticeFile(file) {
  const mime = NOTICE_FILE_TYPES[file.type] ? file.type : /\.pdf$/i.test(file.name) ? 'application/pdf' : '';
  if (!mime) throw new Error(`“${file.name}”: only PDF, JPEG or PNG files can be attached.`);
  if (file.size > NOTICE_FILE_MAX_MB * 1024 * 1024) throw new Error(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB. Attachments must be under ${NOTICE_FILE_MAX_MB} MB (compress the scan or PDF first).`);
  return mime;
}

/** Saves one file in parts, then its record last (so a half-finished upload never shows). Returns the attachment. */
export async function uploadNoticeFile(fb, file, noticeId, onProgress = () => {}) {
  const { F, db, auth } = fb;
  const mime = checkNoticeFile(file);
  const buf = new Uint8Array(await file.arrayBuffer());
  const id = `${noticeId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const parts = Math.max(1, Math.ceil(buf.length / PART));
  for (let i = 0; i < parts; i++) {
    await F.setDoc(F.doc(db, 'noticeFiles', id, 'parts', String(i).padStart(3, '0')), { n: i, data: F.Bytes.fromUint8Array(buf.subarray(i * PART, (i + 1) * PART)) });
    onProgress(i + 1, parts);
  }
  const att = { id, name: file.name.slice(0, 150), mime, bytes: buf.length, parts };
  await F.setDoc(F.doc(db, 'noticeFiles', id), { ...att, noticeId, uploadedAt: F.serverTimestamp(), uploadedBy: auth.currentUser?.uid || '' });
  return att;
}

/** Rebuilds the file from its parts. */
export async function noticeFileBlob({ F, db }, att) {
  const s = await F.getDocs(F.collection(db, 'noticeFiles', att.id, 'parts'));
  const parts = s.docs.map((d) => d.data()).sort((a, b) => a.n - b.n);
  if (parts.length !== att.parts) throw new Error('This attachment is incomplete. Ask the committee to attach it again.');
  return new Blob(parts.map((p) => p.data.toUint8Array()), { type: att.mime });
}

export async function deleteNoticeFile({ F, db }, att) {
  for (let i = 0; i < (att.parts || 0); i++) await F.deleteDoc(F.doc(db, 'noticeFiles', att.id, 'parts', String(i).padStart(3, '0'))).catch(() => {});
  await F.deleteDoc(F.doc(db, 'noticeFiles', att.id)).catch(() => {});
}

export const attSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
