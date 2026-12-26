import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { Note } from '../types';
import { buildNotePdf, pdfFileName } from './pdf';
import { noteTextContent, safeFileName, triggerDownload } from './utils';

/* ------------------------------------------------------------------ */
/*  Real sharing (native APK share sheet via @capacitor/share, with  */
/*  Web Share API on the web) + PDF/TXT file output.                  */
/*  Temp files for sharing go to the Cache directory, which the      */
/*  app's FileProvider already exposes (res/xml/file_paths.xml).     */
/* ------------------------------------------------------------------ */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

/**
 * Save the note as a real PDF file.
 * APK: Documents/NOTE/<title>.pdf — Web: browser download.
 * Returns true when saved natively.
 */
export async function saveNotePdf(note: Note): Promise<boolean> {
  const bytes = await buildNotePdf(note);
  const name = pdfFileName(note);
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      path: `NOTE/${name}`,
      data: bytesToBase64(bytes),
      directory: Directory.Documents,
      recursive: true,
    });
    return true;
  }
  const blob = new Blob([bytes], { type: 'application/pdf' });
  triggerDownload(URL.createObjectURL(blob), name);
  return false;
}

async function writeCacheText(name: string, text: string): Promise<string> {
  await Filesystem.writeFile({
    path: name,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
  return uri;
}

async function writeCacheBytes(name: string, bytes: Uint8Array): Promise<string> {
  await Filesystem.writeFile({
    path: name,
    data: bytesToBase64(bytes),
    directory: Directory.Cache,
  });
  const { uri } = await Filesystem.getUri({ path: name, directory: Directory.Cache });
  return uri;
}

/** Share the note as a PDF file. Returns false when direct sharing is unavailable (caller falls back to saveNotePdf). */
export async function sharePdfFile(note: Note): Promise<boolean> {
  const bytes = await buildNotePdf(note);
  const name = pdfFileName(note);
  if (Capacitor.isNativePlatform()) {
    const uri = await writeCacheBytes(name, bytes);
    await Share.share({ title: name, files: [uri], dialogTitle: 'اشتراک‌گذاری PDF' });
    return true;
  }
  const file = new File([bytes], name, { type: 'application/pdf' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: note.title || name });
    return true;
  }
  return false;
}

/** Share the note as a .txt file. Returns false when direct sharing is unavailable (caller falls back to downloadNoteAsText). */
export async function shareTextFile(note: Note): Promise<boolean> {
  const name = `${safeFileName(note.title)}.txt`;
  const text = noteTextContent(note);
  if (Capacitor.isNativePlatform()) {
    const uri = await writeCacheText(name, text);
    await Share.share({ title: name, files: [uri], dialogTitle: 'اشتراک‌گذاری فایل متنی' });
    return true;
  }
  const file = new File([text], name, { type: 'text/plain;charset=utf-8' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: note.title || name });
    return true;
  }
  return false;
}

/** Share the note body as plain text. Returns false when no share target exists (caller falls back to copy). */
export async function sharePlainText(note: Note): Promise<boolean> {
  const payload = { title: note.title || 'یادداشت', text: note.body };
  if (Capacitor.isNativePlatform()) {
    await Share.share({ ...payload, dialogTitle: 'اشتراک‌گذاری' });
    return true;
  }
  if (typeof navigator.share === 'function') {
    await navigator.share(payload);
    return true;
  }
  return false;
}
