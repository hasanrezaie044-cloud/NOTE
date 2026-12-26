import type { Note } from '../types';
import { safeFileName, saveTextToDevice } from './utils';

export interface BackupPayload {
  app: 'NOTE';
  version: 1;
  exportedAt: string;
  notes: Note[];
}

export function serializeBackup(notes: Note[]): string {
  const payload: BackupPayload = {
    app: 'NOTE',
    version: 1,
    exportedAt: new Date().toISOString(),
    notes,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Save the whole notebook (notes + attachments as data URLs) as one JSON file.
 * In the APK this lands in Documents/NOTE; on the web it downloads normally.
 * Returns true when saved natively.
 */
export async function downloadBackupJson(notes: Note[]): Promise<boolean> {
  const stamp = new Date().toISOString().slice(0, 10);
  return saveTextToDevice(`NOTE-backup-${stamp}.json`, serializeBackup(notes));
}

/** Parse + validate a backup JSON text. Throws on invalid files. */
export function parseBackup(text: string): Note[] {
  const data = JSON.parse(text);
  const rawNotes: unknown[] = Array.isArray(data) ? data : data?.notes;
  if (!Array.isArray(rawNotes)) throw new Error('invalid-backup');
  return rawNotes.map((r: any, i: number) => ({
    id: typeof r?.id === 'string' && r.id ? r.id : `imported-${i}-${Date.now()}`,
    title: typeof r?.title === 'string' ? r.title : '',
    body: typeof r?.body === 'string' ? r.body : '',
    color: typeof r?.color === 'string' ? r.color : 'butter',
    pinned: Boolean(r?.pinned),
    createdAt: typeof r?.createdAt === 'number' ? r.createdAt : Date.now(),
    updatedAt: typeof r?.updatedAt === 'number' ? r.updatedAt : Date.now(),
    attachments: Array.isArray(r?.attachments)
      ? r.attachments
          .filter((a: any) => a && typeof a.dataUrl === 'string' && typeof a.name === 'string')
          .map((a: any) => ({
            id: typeof a.id === 'string' ? a.id : Math.random().toString(36).slice(2, 10),
            name: a.name,
            type: typeof a.type === 'string' ? a.type : 'application/octet-stream',
            size: typeof a.size === 'number' ? a.size : 0,
            dataUrl: a.dataUrl,
          }))
      : [],
  }));
}

export async function importBackupFile(file: File): Promise<Note[]> {
  return parseBackup(await file.text());
}

/* ------------------------------------------------------------------ */
/*  Directory-handle persistence (IndexedDB) — lets the user pick a   */
/*  folder once (on their phone/desktop files) and reuse it later.    */
/* ------------------------------------------------------------------ */

const DB_NAME = 'note-app';
const STORE = 'kv';
const DIR_KEY = 'backup-dir-handle';

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSavedDirectoryHandle(): Promise<any | null> {
  try {
    return await idbGet<any>(DIR_KEY);
  } catch {
    return null;
  }
}

export async function saveDirectoryHandle(handle: any): Promise<void> {
  try {
    await idbSet(DIR_KEY, handle);
  } catch {
    /* private mode / unsupported — the handle still works for this session */
  }
}

/** True when the File System Access directory picker is available (desktop Chrome/Edge). */
export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

async function ensureWritePermission(handle: any): Promise<boolean> {
  const opts = { mode: 'readwrite' as const };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return (await handle.requestPermission(opts)) === 'granted';
}

async function writeFile(dir: any, name: string, content: string | Blob) {
  const fh = await dir.getFileHandle(name, { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
}

export interface FolderBackupResult {
  folderName: string;
  notesCount: number;
  attachmentsCount: number;
}

/**
 * Save a full backup INTO the user-chosen folder:
 *   <chosen>/NOTE-backup-2026-…/notes.json
 *   <chosen>/NOTE-backup-2026-…/README.txt
 *   <chosen>/NOTE-backup-2026-…/attachments/<note>/<files…>
 */
export async function saveBackupToFolder(dirHandle: any, notes: Note[]): Promise<FolderBackupResult> {
  if (!(await ensureWritePermission(dirHandle))) {
    throw new Error('permission-denied');
  }
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const folderName = `NOTE-backup-${stamp}`;
  const root = await dirHandle.getDirectoryHandle(folderName, { create: true });

  await writeFile(root, 'notes.json', serializeBackup(notes));
  await writeFile(
    root,
    'README.txt',
    [
      'پشتیبان اپ دفترچه یادداشت NOTE',
      `تاریخ تهیه: ${new Date().toLocaleString('fa-IR')}`,
      `تعداد یادداشت‌ها: ${notes.length}`,
      '',
      'برای بازیابی در اپ:',
      'تنظیمات و پشتیبان‌گیری ← بازیابی از فایل پشتیبان ← همین فایل notes.json را انتخاب کن.',
      '',
      'پیوست‌ها (عکس و فایل‌های هر یادداشت) در پوشه attachments ذخیره شده‌اند.',
    ].join('\n'),
  );

  let attachmentsCount = 0;
  const withAttachments = notes.filter((n) => n.attachments.length > 0);
  if (withAttachments.length) {
    const attRoot = await root.getDirectoryHandle('attachments', { create: true });
    for (const note of withAttachments) {
      const noteDir = await attRoot.getDirectoryHandle(
        `${safeFileName(note.title || 'یادداشت', 'note')}-${note.id.slice(-6)}`,
        { create: true },
      );
      for (const att of note.attachments) {
        try {
          const blob = await (await fetch(att.dataUrl)).blob();
          await writeFile(noteDir, `${att.id.slice(-6)}-${att.name}`, blob);
          attachmentsCount++;
        } catch {
          /* skip a broken attachment, keep backing up the rest */
        }
      }
    }
  }

  return { folderName, notesCount: notes.length, attachmentsCount };
}
