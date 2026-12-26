import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Note } from '../types';
import { saveTextToDevice } from './utils';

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

export function backupFileName(): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return `NOTE-backup-${stamp}.json`;
}

/**
 * Save the whole notebook (notes + attachments as data URLs) as one JSON file.
 * In the APK this lands in Documents/NOTE; on the web it downloads normally.
 * Returns true when saved natively.
 */
export async function downloadBackupJson(notes: Note[]): Promise<boolean> {
  return saveTextToDevice(backupFileName(), serializeBackup(notes));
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
/*  Native folder picker (Android APK)                                */
/*  A small Kotlin Capacitor plugin (FolderPickerPlugin) opens the    */
/*  system SAF folder dialog, persists read/write permission, and     */
/*  writes files into the chosen folder — works in «فایل‌های من».     */
/* ------------------------------------------------------------------ */

interface FolderPickerPlugin {
  pickFolder(): Promise<{ cancelled?: boolean; path?: string; uri?: string }>;
  saveToFolder(options: { name: string; text: string }): Promise<{ ok?: boolean; uri?: string }>;
  getChosenFolder(): Promise<{ path: string; uri?: string }>;
}

const FolderPicker = registerPlugin<FolderPickerPlugin>('FolderPicker');

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/** Opens the system folder dialog. Returns the chosen folder path, or null when cancelled. */
export async function pickNativeFolder(): Promise<string | null> {
  const r = await FolderPicker.pickFolder();
  if (r.cancelled || !r.path) return null;
  return r.path;
}

/** The folder chosen in a previous session (permission persists), or '' when none. */
export async function getNativeChosenFolder(): Promise<string> {
  try {
    const r = await FolderPicker.getChosenFolder();
    return r.path || '';
  } catch {
    return '';
  }
}

/** Writes the backup JSON directly into the user-chosen folder. */
export async function saveBackupToNativeFolder(notes: Note[]): Promise<{ fileName: string }> {
  const fileName = backupFileName();
  await FolderPicker.saveToFolder({ name: fileName, text: serializeBackup(notes) });
  return { fileName };
}

/* ------------------------------------------------------------------ */
/*  Directory-handle persistence (IndexedDB) — desktop Chrome/Edge    */
/*  File System Access flow. Kept for the web build; the APK uses     */
/*  the native SAF picker above instead.                              */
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

/** Desktop: write the backup JSON file into the chosen folder handle. */
export async function saveBackupJsonToFolderHandle(
  dirHandle: any,
  notes: Note[],
): Promise<{ fileName: string; notesCount: number }> {
  if (!(await ensureWritePermission(dirHandle))) {
    throw new Error('permission-denied');
  }
  const fileName = backupFileName();
  const fh = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(serializeBackup(notes));
  await writable.close();
  return { fileName, notesCount: notes.length };
}
