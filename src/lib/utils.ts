import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { Note } from '../types';

export function uid(): string {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}

export function formatDate(ts: number, withTime = false): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      day: 'numeric',
      month: 'long',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function formatSize(bytes: number): string {
  if (!bytes) return '۰ بایت';
  const units = ['بایت', 'کیلوبایت', 'مگابایت'];
  const i = Math.min(2, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} ${units[i]}`;
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function safeFileName(title: string, fallback = 'note'): string {
  const clean = title.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-');
  return (clean || fallback).slice(0, 60);
}

/**
 * Save a text file on the device.
 * - Native (APK): writes into the public Documents/NOTE folder (visible in Samsung My Files).
 * - Web: triggers a normal browser download.
 * Returns true when saved natively.
 */
export async function saveTextToDevice(filename: string, text: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      path: `NOTE/${filename}`,
      data: text,
      directory: Directory.Documents,
      recursive: true,
    });
    return true;
  }
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerDownload(URL.createObjectURL(blob), filename);
  return false;
}

/** Download a note as a plain-text (.txt) file — always works, offline. Returns true if saved natively (APK). */
export function noteTextContent(note: Note): string {
  const lines: string[] = [];
  lines.push(note.title.trim() || 'یادداشت بدون عنوان');
  lines.push('—'.repeat(24));
  lines.push(`تاریخ: ${formatDate(note.updatedAt, true)}`);
  lines.push('');
  lines.push(note.body || '');
  if (note.attachments.length) {
    lines.push('');
    lines.push('پیوست‌ها:');
    note.attachments.forEach((a) => lines.push(`- ${a.name} (${formatSize(a.size)})`));
  }
  return lines.join('\n');
}

/** Download a note as a plain-text (.txt) file — always works, offline. Returns true if saved natively (APK). */
export async function downloadNoteAsText(note: Note): Promise<boolean> {
  return saveTextToDevice(`${safeFileName(note.title)}.txt`, noteTextContent(note));
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Read a File as data URL (for local attachment storage). */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });
}

export function isImage(att: { type: string }): boolean {
  return att.type.startsWith('image/');
}
