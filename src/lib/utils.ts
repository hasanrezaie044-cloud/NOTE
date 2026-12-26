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

/** Download a note as a plain-text (.txt) file — always works, offline. */
export function downloadNoteAsText(note: Note) {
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
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  triggerDownload(URL.createObjectURL(blob), `${safeFileName(note.title)}.txt`);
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
