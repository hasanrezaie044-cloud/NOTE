import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { COLORS, SEED_NOTES, THEMES, colorOf } from './data';
import type { Attachment, Note } from './types';
import {
  downloadNoteAsText,
  formatDate,
  formatSize,
  isImage,
  readFileAsDataUrl,
  wordCount,
} from './lib/utils';
import {
  downloadBackupJson,
  importBackupFile,
  loadSavedDirectoryHandle,
  saveBackupToFolder,
  saveDirectoryHandle,
  supportsDirectoryPicker,
} from './lib/backup';
import {
  BackIcon,
  BookIcon,
  CheckIcon,
  CopyIcon,
  DatabaseIcon,
  DownloadIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  ImageIcon,
  LayoutGridIcon,
  LayoutLargeIcon,
  PaletteIcon,
  PaperclipIcon,
  PdfIcon,
  PinIcon,
  PlusIcon,
  SaveIcon,
  SearchIcon,
  ShareIcon,
  SlidersIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from './components/Icons';

const STORAGE_KEY = 'note-app-v1';
const THEME_KEY = 'note-theme-v1';
const LAYOUT_KEY = 'note-layout-v1';
const DEFAULT_COLOR_KEY = 'note-default-color-v1';

type LayoutMode = 'mini' | 'grid' | 'large';

function loadLayout(): LayoutMode {
  try {
    const v = localStorage.getItem(LAYOUT_KEY);
    // 'mini' (small neat tiles, header + title only) is the default now.
    // The old 'list' mode was replaced by 'mini'.
    if (v === 'grid' || v === 'large') return v;
    return 'mini';
  } catch {
    return 'mini';
  }
}

function loadDefaultColor(): string {
  try {
    const v = localStorage.getItem(DEFAULT_COLOR_KEY);
    return COLORS.some((c) => c.id === v) ? (v as string) : 'butter';
  } catch {
    return 'butter';
  }
}
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3MB per file — localStorage friendly

type Filter = 'all' | 'pinned' | 'attached';

const faNum = (n: number) => n.toLocaleString('fa-IR');

function loadNotes(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_NOTES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as Note[];
    return SEED_NOTES;
  } catch {
    return SEED_NOTES;
  }
}

function loadTheme(): string {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return THEMES.some((x) => x.id === t) ? (t as string) : 'cream';
  } catch {
    return 'cream';
  }
}

function isEmptyNote(n: Note) {
  return !n.title.trim() && !n.body.trim() && n.attachments.length === 0;
}

export default function App() {
  const [notes, setNotes] = useState<Note[]>(loadNotes);
  const [theme, setTheme] = useState<string>(loadTheme);
  const [layout, setLayout] = useState<LayoutMode>(loadLayout);
  const [defaultColor, setDefaultColor] = useState<string>(loadDefaultColor);
  const [colorPopOpen, setColorPopOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [printNote, setPrintNote] = useState<Note | null>(null);
  const [dragging, setDragging] = useState(false);

  // settings / backup panel
  const [panelOpen, setPanelOpen] = useState(false);
  const [dirHandle, setDirHandle] = useState<any>(null);
  const [dirName, setDirName] = useState<string>('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingImport, setPendingImport] = useState<Note[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  /* ---------- theme ---------- */
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', theme === 'dark' ? '#161410' : '#12110f');
  }, [theme]);

  /* persist layout + default notebook color */
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
    } catch {
      /* ignore */
    }
  }, [layout]);

  useEffect(() => {
    try {
      localStorage.setItem(DEFAULT_COLOR_KEY, defaultColor);
    } catch {
      /* ignore */
    }
  }, [defaultColor]);

  /* mark the page as native (APK) so CSS can pad above/below Android system bars */
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      document.documentElement.classList.add('native-app');
    }
  }, []);

  /*
   * Android hardware/gesture back button:
   * - settings panel open  -> close it
   * - editor open          -> back to the shelf (note is autosaved; empty notes are discarded)
   * - search active        -> clear search
   * - home                 -> double-press to exit (with a toast hint)
   */
  const lastBackAtRef = useRef(0);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | undefined;
    CapacitorApp.addListener('backButton', () => {
      if (colorPopOpen) {
        setColorPopOpen(false);
        return;
      }
      if (panelOpen) {
        setPanelOpen(false);
        return;
      }
      if (editingId) {
        closeEditor();
        return;
      }
      if (query) {
        setQuery('');
        return;
      }
      const now = Date.now();
      if (now - lastBackAtRef.current < 2000) {
        void CapacitorApp.exitApp();
      } else {
        lastBackAtRef.current = now;
        showToast('برای خروج از برنامه، برگرد را دوباره بزن.');
      }
    }).then((h) => {
      handle = h;
    });
    return () => {
      void handle?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen, editingId, query, colorPopOpen]);

  /* ---------- persistence ---------- */
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      showToast('فضای ذخیره‌سازی پر شده است؛ یک پیوست بزرگ را حذف کن.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  useEffect(() => {
    const onAfterPrint = () => setPrintNote(null);
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  useEffect(() => {
    if (editingId) {
      const t = window.setTimeout(() => titleRef.current?.focus(), 90);
      return () => window.clearTimeout(t);
    }
  }, [editingId]);

  /* remember the backup folder picked by the user */
  useEffect(() => {
    loadSavedDirectoryHandle().then((h) => {
      if (h) {
        setDirHandle(h);
        setDirName(h.name || 'پوشه انتخاب‌شده');
      }
    });
  }, []);

  /* ---------- helpers ---------- */
  function showToast(msg: string) {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }

  const editingNote = notes.find((n) => n.id === editingId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim();
    let list = notes.filter((n) => {
      if (filter === 'pinned' && !n.pinned) return false;
      if (filter === 'attached' && n.attachments.length === 0) return false;
      if (!q) return true;
      return n.title.includes(q) || n.body.includes(q);
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [notes, query, filter]);

  const totalAttachments = notes.reduce((s, n) => s + n.attachments.length, 0);
  const pinnedCount = notes.filter((n) => n.pinned).length;

  /* ---------- CRUD ---------- */
  function cycleLayout() {
    setLayout((l) => (l === 'mini' ? 'grid' : l === 'grid' ? 'large' : 'mini'));
    showToast(
      layout === 'mini'
        ? 'حالت نمایش: شبکه‌ای با پیش‌نمایش متن'
        : layout === 'grid'
          ? 'حالت نمایش: بزرگ'
          : 'حالت نمایش: کوچک (فقط سربرگ و عنوان)',
    );
  }

  function createNote() {
    const color = defaultColor;
    const note: Note = {
      id: Math.random().toString(36).slice(2, 9) + Date.now().toString(36),
      title: '',
      body: '',
      color,
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      attachments: [],
    };
    setNotes((prev) => [note, ...prev]);
    setFilter('all');
    setQuery('');
    setEditingId(note.id);
    setConfirmDelete(false);
  }

  function closeEditor() {
    if (editingId) {
      setNotes((prev) => prev.filter((n) => !(n.id === editingId && isEmptyNote(n))));
    }
    setEditingId(null);
    setConfirmDelete(false);
    setDragging(false);
    setColorPopOpen(false);
  }

  /** Explicit save button: persists right away and returns to the shelf. */
  function saveAndClose() {
    if (!editingNote) return;
    if (isEmptyNote(editingNote)) {
      closeEditor();
      showToast('یادداشتی نوشته نشده بود.');
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      showToast('فضای ذخیره‌سازی پر شده است؛ یک پیوست بزرگ را حذف کن.');
      return;
    }
    showToast('یادداشت ذخیره شد.');
    closeEditor();
  }

  function updateNote(id: string, patch: Partial<Note>) {
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
    );
  }

  function togglePin(e: React.MouseEvent, id: string, current: boolean) {
    e.stopPropagation();
    updateNote(id, { pinned: !current });
  }

  function deleteEditingNote() {
    if (!editingId) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      showToast('برای حذف قطعی، یک بار دیگر روی «حذف یادداشت» بزن.');
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== editingId));
    setEditingId(null);
    setConfirmDelete(false);
    showToast('یادداشت حذف شد.');
  }

  /* ---------- attachments (gallery or files) ---------- */
  async function addFiles(fileList: FileList | File[] | null) {
    if (!editingNote || !fileList?.length) return;
    const files = Array.from(fileList);
    const tooBig = files.find((f) => f.size > MAX_ATTACHMENT_BYTES);
    if (tooBig) {
      showToast(`فایل «${tooBig.name}» بزرگ است؛ حداکثر حجم هر پیوست ${formatSize(MAX_ATTACHMENT_BYTES)} است.`);
      return;
    }
    try {
      const added: Attachment[] = await Promise.all(
        files.map(async (f) => ({
          id: Math.random().toString(36).slice(2, 9) + Date.now().toString(36),
          name: f.name,
          type: f.type || 'application/octet-stream',
          size: f.size,
          dataUrl: await readFileAsDataUrl(f),
        })),
      );
      updateNote(editingNote.id, { attachments: [...editingNote.attachments, ...added] });
      showToast(faNum(added.length) + ' پیوست اضافه شد.');
    } catch {
      showToast('خواندن فایل‌ها ممکن نشد؛ دوباره تلاش کن.');
    }
  }

  function removeAttachment(attId: string) {
    if (!editingNote) return;
    updateNote(editingNote.id, {
      attachments: editingNote.attachments.filter((a) => a.id !== attId),
    });
  }

  /* ---------- export / share ---------- */
  function exportPdf(note: Note) {
    setPrintNote(note);
    window.setTimeout(() => window.print(), 120);
  }

  /** Copies ONLY the body text — the title is never included. */
  async function copyBodyText(note: Note) {
    if (!note.body.trim()) {
      showToast('متنی برای کپی‌کردن نیست؛ اول متن یادداشت را بنویس.');
      return;
    }
    try {
      await navigator.clipboard.writeText(note.body);
      showToast('فقط متن یادداشت کپی شد.');
      return;
    } catch {
      /* fall through to the legacy fallback below */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = note.body;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('فقط متن یادداشت کپی شد.');
    } catch {
      showToast('کپی‌کردن ممکن نشد.');
    }
  }

  async function shareNote(note: Note) {
    if (!note.body.trim()) {
      showToast('متنی برای اشتراک‌گذاری نیست؛ اول متن یادداشت را بنویس.');
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ text: note.body });
        return;
      } catch {
        return; // user dismissed
      }
    }
    await copyBodyText(note);
  }

  /* ---------- backup & restore ---------- */
  async function chooseFolder() {
    if (!supportsDirectoryPicker()) {
      showToast('این مرورگر انتخاب پوشه را پشتیبانی نمی‌کند؛ از «دانلود فایل پشتیبان» استفاده کن که در پوشه دانلودهای گوشی ذخیره می‌شود.');
      return;
    }
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      await saveDirectoryHandle(handle);
      setDirHandle(handle);
      setDirName(handle.name || 'پوشه انتخاب‌شده');
      showToast(`پوشه «${handle.name}» انتخاب شد؛ از حالا پشتیبان مستقیم همان‌جا ذخیره می‌شود.`);
    } catch {
      /* user cancelled the picker */
    }
  }

  async function saveBackupToChosenFolder() {
    if (!dirHandle) return;
    setBackupBusy(true);
    try {
      const r = await saveBackupToFolder(dirHandle, notes);
      showToast(
        `پشتیبان ذخیره شد: ${r.folderName} (${faNum(r.notesCount)} یادداشت، ${faNum(r.attachmentsCount)} پیوست)`,
      );
    } catch (e: any) {
      showToast(
        e?.message === 'permission-denied'
          ? 'اجازه نوشتن در پوشه داده نشد؛ دوباره تلاش کن.'
          : 'ذخیره در پوشه ممکن نشد؛ از دانلود فایل پشتیبان استفاده کن.',
      );
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleImportFile(file: File | null) {
    if (!file) return;
    try {
      const imported = await importBackupFile(file);
      if (!imported.length) {
        showToast('این فایل یادداشتی ندارد.');
        return;
      }
      setPendingImport(imported);
    } catch {
      showToast('این فایل پشتیبان معتبر نیست؛ فایل notes.json یا NOTE-backup را انتخاب کن.');
    }
  }

  function confirmImport() {
    if (!pendingImport) return;
    setNotes(pendingImport);
    setPendingImport(null);
    setPanelOpen(false);
    setEditingId(null);
    showToast(`بازیابی انجام شد؛ ${faNum(pendingImport.length)} یادداشت برگشت.`);
  }

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!editingId) searchRef.current?.focus();
      }
      if (e.key === 'Escape' && editingId) closeEditor();
      if (e.key === 'Escape' && panelOpen) setPanelOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, panelOpen]);

  const editingColor = editingNote ? colorOf(editingNote.color) : COLORS[0];
  const imageAttachments = (n: Note) => n.attachments.filter(isImage);

  return (
    <div className="app-shell">
      {/* ======================= HOME / NOTEBOOK SHELF ======================= */}
      <div className="screen">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden>
              <BookIcon size={22} />
            </span>
            <span className="brand-name">NOTE</span>
            <span className="brand-sub">دفترچه‌ی من</span>
          </div>
          <button
            className="ghost-btn"
            onClick={() => setPanelOpen(true)}
            title="تنظیمات، پس‌زمینه و پشتیبان‌گیری در پوشه دلخواه"
          >
            <SlidersIcon size={18} />
            <span className="ghost-btn-label">پشتیبان و پس‌زمینه</span>
          </button>
        </header>

        <section className="hero">
          <p className="hero-eyebrow">دفترچه‌ی یادداشت رنگی و مینیمال</p>
          <h1>امروز چی توی<br />ذهنته؟</h1>
          <p className="hero-desc">
            روی <strong>+</strong> بزن و بنویس.
          </p>

          <label className="search-box">
            <SearchIcon size={20} />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در عنوان و متن یادداشت‌ها…"
              aria-label="جستجو در یادداشت‌ها"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="پاک‌کردن جستجو">
                <XIcon size={16} />
              </button>
            )}
          </label>

          <div className="chips-row">
            <div className="chips">
              <button className={`chip ${filter === 'all' ? 'chip-active' : ''}`} onClick={() => setFilter('all')}>
                <BookIcon size={15} /> همه‌ی یادداشت‌ها <span className="chip-count">{faNum(notes.length)}</span>
              </button>
              <button className={`chip ${filter === 'pinned' ? 'chip-active' : ''}`} onClick={() => setFilter('pinned')}>
                <PinIcon size={15} /> سنجاق‌شده <span className="chip-count">{faNum(pinnedCount)}</span>
              </button>
              <button className={`chip ${filter === 'attached' ? 'chip-active' : ''}`} onClick={() => setFilter('attached')}>
                <PaperclipIcon size={15} /> پیوست‌دار <span className="chip-count">{faNum(notes.filter((n) => n.attachments.length).length)}</span>
              </button>
            </div>
            <div className="stats-side">
              <p className="stats-line">
                {faNum(notes.length)} یادداشت • {faNum(totalAttachments)} پیوست
              </p>
              <button
                className="icon-btn icon-btn-sm layout-toggle"
                onClick={cycleLayout}
                aria-label="تغییر حالت نمایش دفترچه‌ها"
                title="حالت نمایش دفترچه‌ها (کوچک / شبکه‌ای / بزرگ)"
              >
                {layout === 'mini' ? (
                  <LayoutGridIcon size={18} />
                ) : layout === 'grid' ? (
                  <BookIcon size={18} />
                ) : (
                  <LayoutLargeIcon size={18} />
                )}
              </button>
            </div>
          </div>
        </section>

        <main>
          {filtered.length === 0 ? (
            <div className="empty-state">
              <div className="empty-notebook" aria-hidden>
                <span className="empty-spine" />
                <span className="empty-line w70" />
                <span className="empty-line w50" />
                <span className="empty-line w60" />
              </div>
              {notes.length === 0 ? (
                <>
                  <h2>هنوز یادداشتی نداری</h2>
                  <p>اولین یادداشتت را بساز؛ عنوان، متن و رنگ دفترچه با توست.</p>
                  <button className="primary-btn" onClick={createNote}>
                    <PlusIcon size={18} /> اولین یادداشت
                  </button>
                </>
              ) : (
                <>
                  <h2>یادداشتی پیدا نشد</h2>
                  <p>جستجو یا فیلتر را عوض کن، یا یک یادداشت تازه بساز.</p>
                  <button className="primary-btn" onClick={createNote}>
                    <PlusIcon size={18} /> یادداشت جدید
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className={`note-grid layout-${layout}`}>
              {filtered.map((note, i) => {
                const c = colorOf(note.color);
                const imgs = imageAttachments(note);
                return (
                  <article
                    key={note.id}
                    className="notebook-card"
                    style={{ '--soft': c.soft, '--deep': c.deep, '--ink-on-deep': c.ink, '--tilt': `${i % 2 === 0 ? -0.4 : 0.4}deg` } as React.CSSProperties}
                    onClick={() => { setEditingId(note.id); setConfirmDelete(false); }}
                    tabIndex={0}
                    role="button"
                    aria-label={`بازکردن یادداشت ${note.title || 'بدون عنوان'}`}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setEditingId(note.id); setConfirmDelete(false); } }}
                  >
                    <div className="card-spiral" aria-hidden>
                      {Array.from({ length: 6 }).map((_, s) => (
                        <span key={s} className="spiral-hole" />
                      ))}
                    </div>
                    <div className="card-cover">
                      <span className="card-date">{formatDate(note.updatedAt)}</span>
                      <button
                        className={`pin-btn ${note.pinned ? 'pin-btn-active' : ''}`}
                        onClick={(e) => togglePin(e, note.id, note.pinned)}
                        aria-label={note.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن یادداشت'}
                        title={note.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن'}
                      >
                        <PinIcon size={17} filled={note.pinned} />
                      </button>
                    </div>

                    <div className="card-body">
                      <h3 className="card-title">{note.title.trim() || 'یادداشت بدون عنوان'}</h3>
                      {note.body.trim() ? (
                        <p className="card-text">{note.body}</p>
                      ) : (
                        <p className="card-text card-text-empty">متن خالی است؛ برای نوشتن لمس کن…</p>
                      )}

                      {imgs.length > 0 && (
                        <img className="card-photo" src={imgs[0].dataUrl} alt={imgs[0].name} />
                      )}

                      <div className="card-foot">
                        <span>{faNum(wordCount(note.body))} واژه</span>
                        {note.attachments.length > 0 && (
                          <span className="foot-att">
                            <PaperclipIcon size={14} /> {faNum(note.attachments.length)} پیوست
                          </span>
                        )}
                        <span className="foot-color-dot" style={{ background: c.deep }} title={c.name} />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        <footer className="footer">
          یادداشت‌ها روی همین گوشی ذخیره می‌شوند • از «پشتیبان و پس‌زمینه» بالا فایل‌هایت را در پوشه دلخواهت ذخیره کن
        </footer>
      </div>

      {/* ======================= FAB + ======================= */}
      <button className="fab" onClick={createNote} aria-label="ساخت یادداشت جدید" title="یادداشت جدید">
        <PlusIcon size={30} />
        <span className="fab-label">یادداشت جدید</span>
      </button>

      {/* ======================= EDITOR PAGE ======================= */}
      {editingNote && (
        <section
          className={`editor-overlay ${dragging ? 'editor-dragging' : ''}`}
          style={{ '--soft': editingColor.soft, '--deep': editingColor.deep } as React.CSSProperties}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(e.dataTransfer.files);
          }}
          aria-label="صفحه‌ی ویرایش یادداشت"
        >
          <header className="editor-topbar">
            <button className="icon-btn" onClick={closeEditor} aria-label="بازگشت به دفترچه‌ها">
              <BackIcon size={21} />
            </button>
            <span className="editor-topbar-title">{editingNote.title.trim() ? 'ویرایش یادداشت' : 'یادداشت جدید'}</span>
            <div className="editor-topbar-actions">
              <button
                className="icon-btn"
                onClick={() => setColorPopOpen((v) => !v)}
                aria-label="رنگ دفترچه"
                title={`رنگ دفترچه: ${editingColor.name}`}
              >
                <span className="palette-dot" style={{ background: editingColor.deep }} />
              </button>
              <button
                className={`icon-btn ${editingNote.pinned ? 'icon-btn-active' : ''}`}
                onClick={() => updateNote(editingNote.id, { pinned: !editingNote.pinned })}
                aria-label="سنجاق کردن"
                title="سنجاق کردن"
              >
                <PinIcon size={22} filled={editingNote.pinned} />
              </button>
            </div>
          </header>

          {colorPopOpen && (
            <div className="color-popover" role="dialog" aria-label="انتخاب رنگ دفترچه">
              <p className="color-popover-title"><PaletteIcon size={16} /> رنگ دفترچه: {editingColor.name}</p>
              <div className="color-dots color-dots-lg">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    className={`color-dot ${editingNote.color === c.id ? 'color-dot-active' : ''}`}
                    style={{ background: c.deep }}
                    title={c.name}
                    aria-label={`رنگ ${c.name}`}
                    onClick={() => {
                      updateNote(editingNote.id, { color: c.id });
                      setColorPopOpen(false);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="editor-scroll">
            {/* اول عنوان، بعد متن — رنگ دفترچه از دکمه پالت بالای صفحه انتخاب می‌شود */}
            <input
              ref={titleRef}
              className="title-input"
              value={editingNote.title}
              onChange={(e) => updateNote(editingNote.id, { title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  bodyRef.current?.focus();
                }
              }}
              placeholder="عنوان یادداشت…"
              aria-label="عنوان یادداشت"
              maxLength={140}
            />

            <textarea
              ref={bodyRef}
              className="body-textarea"
              value={editingNote.body}
              onChange={(e) => updateNote(editingNote.id, { body: e.target.value })}
              placeholder={'اینجا بنویس…\n\nهر چه در ذهنت است، خط‌به‌خط.'}
              aria-label="متن یادداشت"
            />

            {/* پیوست‌ها: گالری یا فایل‌های گوشی */}
            <div className="attachments-block">
              <h4 className="attachments-title">
                <PaperclipIcon size={17} /> پیوست‌ها
                {editingNote.attachments.length > 0 && (
                  <span className="chip-count">{faNum(editingNote.attachments.length)}</span>
                )}
              </h4>

              {editingNote.attachments.length > 0 && (
                <ul className="attachment-list">
                  {editingNote.attachments.map((att) => (
                    <li key={att.id} className="attachment-item">
                      {isImage(att) ? (
                        <img className="attachment-thumb" src={att.dataUrl} alt={att.name} />
                      ) : (
                        <span className="attachment-file-icon"><FileIcon size={22} /></span>
                      )}
                      <span className="attachment-meta">
                        <span className="attachment-name" title={att.name}>{att.name}</span>
                        <span className="attachment-size">{formatSize(att.size)}</span>
                      </span>
                      <a
                        className="icon-btn icon-btn-sm"
                        href={att.dataUrl}
                        download={att.name}
                        aria-label={`دانلود ${att.name}`}
                        title="دانلود پیوست"
                      >
                        <DownloadIcon size={17} />
                      </a>
                      <button
                        className="icon-btn icon-btn-sm icon-btn-danger"
                        onClick={() => removeAttachment(att.id)}
                        aria-label={`حذف پیوست ${att.name}`}
                        title="حذف پیوست"
                      >
                        <XIcon size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="attach-choices">
                <button className="attach-choice" onClick={() => galleryInputRef.current?.click()}>
                  <ImageIcon size={22} /> از گالری عکس
                </button>
                <button className="attach-choice" onClick={() => fileInputRef.current?.click()}>
                  <FolderIcon size={22} /> از فایل‌های گوشی
                </button>
              </div>

              <button
                className={`dropzone ${dragging ? 'dropzone-active' : ''}`}
                onClick={() => galleryInputRef.current?.click()}
              >
                <span className="dropzone-icon"><PaperclipIcon size={22} /></span>
                <span className="dropzone-text">
                  <strong>پیوست اضافه کن</strong>
                  <small>عکس از گالری، PDF یا هر فایل از مدیریت فایل — یا بکش و اینجا رها کن (حداکثر {formatSize(MAX_ATTACHMENT_BYTES)})</small>
                </span>
                <ImageIcon size={20} className="dropzone-ghost" />
              </button>

              {/* gallery picker (photos) */}
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }}
              />
              {/* file-manager picker (any file) */}
              <input
                ref={fileInputRef}
                type="file"
                accept="*/*"
                multiple
                hidden
                onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }}
              />
            </div>
          </div>

          {/* نوار ابزار پایین — سمت راست: پیوست، ذخیره (مشکی)، کپی متن، PDF، خروجی متن، اشتراک، حذف */}
          <footer className="editor-toolbar">
            <button className="tool-btn" onClick={() => galleryInputRef.current?.click()}>
              <PaperclipIcon size={22} /><span>پیوست</span>
            </button>
            <button className="tool-btn tool-btn-primary" onClick={saveAndClose} aria-label="ذخیره یادداشت" title="ذخیره یادداشت و بازگشت به دفترچه‌ها">
              <SaveIcon size={22} /><span>ذخیره</span>
            </button>
            <button className="tool-btn" onClick={() => void copyBodyText(editingNote)} aria-label="کپی متن یادداشت" title="کپی فقط متن یادداشت، بدون عنوان">
              <CopyIcon size={22} /><span>کپی متن</span>
            </button>
            <button className="tool-btn" onClick={() => exportPdf(editingNote)}>
              <PdfIcon size={22} /><span>خروجی PDF</span>
            </button>
            <button className="tool-btn" onClick={() => { void downloadNoteAsText(editingNote).then((native) => showToast(native ? 'در پوشه Documents/NOTE ذخیره شد.' : 'فایل متن یادداشت دانلود شد.')).catch(() => showToast('ذخیره فایل ممکن نشد.')); }}>
              <FileTextIcon size={22} /><span>خروجی متن</span>
            </button>
            <button className="tool-btn" onClick={() => void shareNote(editingNote)}>
              <ShareIcon size={22} /><span>اشتراک</span>
            </button>
            <button
              className={`tool-btn tool-btn-danger ${confirmDelete ? 'tool-btn-confirm' : ''}`}
              onClick={deleteEditingNote}
            >
              <TrashIcon size={22} /><span>{confirmDelete ? 'حذف کن؟' : 'حذف'}</span>
            </button>
          </footer>
        </section>
      )}

      {/* ======================= SETTINGS / BACKUP SHEET ======================= */}
      {panelOpen && (
        <div className="sheet-overlay" onClick={() => setPanelOpen(false)}>
          <section
            className="settings-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="تنظیمات، پس‌زمینه و پشتیبان‌گیری"
          >
            <header className="sheet-head">
              <span className="sheet-title"><SlidersIcon size={22} /> تنظیمات و پشتیبان‌گیری</span>
              <button className="icon-btn icon-btn-sm" onClick={() => setPanelOpen(false)} aria-label="بستن">
                <XIcon size={17} />
              </button>
            </header>

            <div className="sheet-scroll">
              {/* پس‌زمینه‌ها */}
              <section className="sheet-section">
                <h3 className="sheet-section-title"><PaletteIcon size={18} /> پس‌زمینه‌ی اپ</h3>
                <p className="sheet-desc">یک مدل انتخاب کن.</p>
                <div className="theme-grid">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      className={`theme-tile ${theme === t.id ? 'theme-tile-active' : ''}`}
                      style={{ background: t.preview }}
                      onClick={() => setTheme(t.id)}
                      aria-label={`پس‌زمینه ${t.name}`}
                    >
                      <span className="theme-tile-name">{t.name}</span>
                      {theme === t.id && (
                        <span className="theme-check"><CheckIcon size={14} /></span>
                      )}
                    </button>
                  ))}
                </div>
              </section>

              {/* حالت نمایش دفترچه‌ها */}
              <section className="sheet-section">
                <h3 className="sheet-section-title"><LayoutLargeIcon size={18} /> حالت نمایش دفترچه‌ها</h3>
                <p className="sheet-desc">یکی را انتخاب کن.</p>
                <div className="layout-options">
                  <button
                    className={`layout-option ${layout === 'mini' ? 'layout-option-active' : ''}`}
                    onClick={() => setLayout('mini')}
                    aria-label="نمایش کوچک دفترچه‌ها"
                  >
                    <LayoutGridIcon size={26} />
                    <span>کوچک</span>
                    <small>فقط سربرگ و عنوان، مرتب کنار هم</small>
                  </button>
                  <button
                    className={`layout-option ${layout === 'grid' ? 'layout-option-active' : ''}`}
                    onClick={() => setLayout('grid')}
                    aria-label="نمایش شبکه‌ای دفترچه‌ها"
                  >
                    <BookIcon size={26} />
                    <span>شبکه‌ای</span>
                    <small>با پیش‌نمایش متن یادداشت</small>
                  </button>
                  <button
                    className={`layout-option ${layout === 'large' ? 'layout-option-active' : ''}`}
                    onClick={() => setLayout('large')}
                    aria-label="نمایش بزرگ دفترچه‌ها"
                  >
                    <LayoutLargeIcon size={26} />
                    <span>بزرگ</span>
                    <small>یک دفترچه در هر ردیف، کامل</small>
                  </button>
                </div>
              </section>

              {/* رنگ پیش‌فرض دفترچه‌های جدید */}
              <section className="sheet-section">
                <h3 className="sheet-section-title"><PaletteIcon size={18} /> رنگ دفترچه‌ها</h3>
                <p className="sheet-desc">رنگ پیش‌فرض یادداشت‌های جدید.</p>
                <div className="color-dots color-dots-lg">
                  {COLORS.map((c) => (
                    <button
                      key={c.id}
                      className={`color-dot ${defaultColor === c.id ? 'color-dot-active' : ''}`}
                      style={{ background: c.deep }}
                      title={c.name}
                      aria-label={`رنگ پیش‌فرض ${c.name}`}
                      onClick={() => setDefaultColor(c.id)}
                    />
                  ))}
                </div>
                <p className="sheet-note">رنگ پیش‌فرض فعلی: {colorOf(defaultColor).name}</p>
              </section>

              {/* پشتیبان‌گیری */}
              <section className="sheet-section">
                <h3 className="sheet-section-title"><DatabaseIcon size={18} /> پشتیبان‌گیری و بازیابی</h3>
                <p className="sheet-desc">
                  یک نسخه کامل از همه یادداشت‌ها و پیوست‌ها ذخیره کن؛ در APK داخل پوشه Documents/NOTE گوشی ذخیره می‌شود.
                </p>

                <div className="folder-status">
                  <FolderIcon size={18} />
                  {dirHandle ? (
                    <span>پوشه انتخاب‌شده: <strong>{dirName}</strong></span>
                  ) : (
                    <span>هنوز پوشه‌ای انتخاب نشده است.</span>
                  )}
                </div>

                <div className="sheet-actions">
                  <button className="sheet-btn" onClick={() => void chooseFolder()} disabled={backupBusy}>
                    <FolderOpenIcon size={22} /> انتخاب پوشه در فایل‌های من
                  </button>
                  <button
                    className="sheet-btn sheet-btn-primary"
                    onClick={() => void saveBackupToChosenFolder()}
                    disabled={!dirHandle || backupBusy}
                  >
                    <SaveIcon size={22} /> {backupBusy ? 'در حال ذخیره…' : 'ذخیره پشتیبان در پوشه انتخابی'}
                  </button>
                  <button
                    className="sheet-btn"
                    onClick={() => { void downloadBackupJson(notes).then((native) => showToast(native ? 'پشتیبان در پوشه Documents/NOTE ذخیره شد.' : 'فایل پشتیبان دانلود شد؛ از پوشه دانلودها به پوشه دلخواهت منتقلش کن.')).catch(() => showToast('ذخیره پشتیبان ممکن نشد.')); }}
                    disabled={backupBusy}
                  >
                    <DownloadIcon size={22} /> دانلود فایل پشتیبان
                  </button>
                  <button className="sheet-btn" onClick={() => importInputRef.current?.click()} disabled={backupBusy}>
                    <UploadIcon size={22} /> بازیابی از فایل پشتیبان
                  </button>
                </div>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => { void handleImportFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
                />

                {pendingImport && (
                  <div className="confirm-box">
                    <p>
                      در این فایل پشتیبان <strong>{faNum(pendingImport.length)} یادداشت</strong> پیدا شد.
                      اگر بازیابی کنی، همه یادداشت‌های فعلی جایگزین می‌شوند. ادامه بدهم؟
                    </p>
                    <div className="confirm-row">
                      <button className="sheet-btn sheet-btn-primary sheet-btn-sm" onClick={confirmImport}>
                        بله، بازیابی کن
                      </button>
                      <button className="sheet-btn sheet-btn-sm" onClick={() => setPendingImport(null)}>
                        لغو
                      </button>
                    </div>
                  </div>
                )}

                <p className="sheet-note">
                  فایل پشتیبان شامل همه یادداشت‌ها و پیوست‌هاست؛ عکس‌ها داخل همان فایل ذخیره می‌شوند.
                </p>
              </section>
            </div>
          </section>
        </div>
      )}

      {/* ======================= PRINT SHEET (PDF) ======================= */}
      {printNote && (
        <div className="print-sheet" aria-hidden="true">
          <div className="print-cover" style={{ background: colorOf(printNote.color).deep }} />
          <h1>{printNote.title.trim() || 'یادداشت بدون عنوان'}</h1>
          <p className="print-meta">آخرین ویرایش: {formatDate(printNote.updatedAt, true)}</p>
          <div className="print-body">{printNote.body}</div>
          {printNote.attachments.map((att) =>
            isImage(att) ? (
              <figure key={att.id} className="print-figure">
                <img src={att.dataUrl} alt={att.name} />
                <figcaption>{att.name}</figcaption>
              </figure>
            ) : (
              <p key={att.id} className="print-att">پیوست: {att.name} ({formatSize(att.size)})</p>
            ),
          )}
          <p className="print-foot">ساخته‌شده با NOTE — دفترچه یادداشت</p>
        </div>
      )}

      {/* ======================= TOAST ======================= */}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
