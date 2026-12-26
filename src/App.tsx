import { useEffect, useMemo, useRef, useState } from 'react';
import { COLORS, SEED_NOTES, colorOf } from './data';
import type { Attachment, Note } from './types';
import {
  downloadNoteAsText,
  formatDate,
  formatSize,
  isImage,
  readFileAsDataUrl,
  safeFileName,
  triggerDownload,
  uid,
  wordCount,
} from './lib/utils';
import {
  BackIcon,
  BookIcon,
  CheckIcon,
  DatabaseIcon,
  DownloadIcon,
  FileIcon,
  FileTextIcon,
  ImageIcon,
  PaperclipIcon,
  PdfIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  ShareIcon,
  TrashIcon,
  XIcon,
} from './components/Icons';

const STORAGE_KEY = 'note-app-v1';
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

function isEmptyNote(n: Note) {
  return !n.title.trim() && !n.body.trim() && n.attachments.length === 0;
}

export default function App() {
  const [notes, setNotes] = useState<Note[]>(loadNotes);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [printNote, setPrintNote] = useState<Note | null>(null);
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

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

  /* ---------- helpers ---------- */
  function showToast(msg: string) {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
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
  function createNote() {
    const color = COLORS[notes.length % COLORS.length].id;
    const note: Note = {
      id: uid(),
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

  /* ---------- attachments ---------- */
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
          id: uid(),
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

  async function shareNote(note: Note) {
    const text = `${note.title || 'یادداشت بدون عنوان'}\n\n${note.body}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: note.title || 'یادداشت', text });
        return;
      } catch {
        return; // user dismissed
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('متن یادداشت کپی شد.');
    } catch {
      showToast('کپی‌کردن ممکن نشد.');
    }
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(notes, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerDownload(URL.createObjectURL(blob), 'note-backup.json');
    showToast('پشتیبان همه‌ی یادداشت‌ها دانلود شد.');
  }

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!editingId) searchRef.current?.focus();
      }
      if (e.key === 'Escape' && editingId) closeEditor();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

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
          <button className="ghost-btn" onClick={exportBackup} title="دانلود پشتیبان همه‌ی یادداشت‌ها (JSON)">
            <DatabaseIcon size={18} />
            <span className="ghost-btn-label">پشتیبان‌گیری</span>
          </button>
        </header>

        <section className="hero">
          <p className="hero-eyebrow">دفترچه‌ی یادداشت رنگی و مینیمال</p>
          <h1>امروز چی توی<br />ذهنته؟</h1>
          <p className="hero-desc">
            روی علامت <strong>+</strong> بزن، عنوان و متن را بنویس، عکس و فایل ضمیمه کن
            و هر وقت خواستی خروجی PDF یا متن بگیر.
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
                همه‌ی یادداشت‌ها <span className="chip-count">{faNum(notes.length)}</span>
              </button>
              <button className={`chip ${filter === 'pinned' ? 'chip-active' : ''}`} onClick={() => setFilter('pinned')}>
                سنجاق‌شده <span className="chip-count">{faNum(pinnedCount)}</span>
              </button>
              <button className={`chip ${filter === 'attached' ? 'chip-active' : ''}`} onClick={() => setFilter('attached')}>
                پیوست‌دار <span className="chip-count">{faNum(notes.filter((n) => n.attachments.length).length)}</span>
              </button>
            </div>
            <p className="stats-line">
              {faNum(notes.length)} یادداشت • {faNum(totalAttachments)} پیوست
            </p>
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
            <div className="note-grid">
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
          یادداشت‌ها روی همین مرورگر ذخیره می‌شوند • برای خروجی PDF، داخل هر یادداشت دکمه‌ی PDF را بزن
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
              <span className="saved-badge"><CheckIcon size={14} /> ذخیره شد</span>
              <button
                className={`icon-btn ${editingNote.pinned ? 'icon-btn-active' : ''}`}
                onClick={() => updateNote(editingNote.id, { pinned: !editingNote.pinned })}
                aria-label="سنجاق کردن"
                title="سنجاق کردن"
              >
                <PinIcon size={19} filled={editingNote.pinned} />
              </button>
            </div>
          </header>

          <div className="editor-scroll">
            {/* رنگ دفترچه */}
            <div className="color-row">
              <span className="color-label">رنگ دفترچه</span>
              <div className="color-dots">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    className={`color-dot ${editingNote.color === c.id ? 'color-dot-active' : ''}`}
                    style={{ background: c.deep }}
                    title={c.name}
                    aria-label={`رنگ ${c.name}`}
                    onClick={() => updateNote(editingNote.id, { color: c.id })}
                  />
                ))}
              </div>
              <span className="color-name">{editingColor.name}</span>
            </div>

            {/* اول عنوان، بعد متن */}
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

            <div className="meta-row">
              <span>آخرین ویرایش: {formatDate(editingNote.updatedAt, true)}</span>
              <span>{faNum(wordCount(editingNote.body))} واژه</span>
              <span>{faNum(editingNote.body.length)} نویسه</span>
            </div>

            <textarea
              ref={bodyRef}
              className="body-textarea"
              value={editingNote.body}
              onChange={(e) => updateNote(editingNote.id, { body: e.target.value })}
              placeholder={'اینجا بنویس…\n\nهر چه در ذهنت است، خط‌به‌خط.'}
              aria-label="متن یادداشت"
            />

            {/* پیوست‌ها */}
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

              <button
                className={`dropzone ${dragging ? 'dropzone-active' : ''}`}
                onClick={() => fileInputRef.current?.click()}
              >
                <span className="dropzone-icon"><PaperclipIcon size={22} /></span>
                <span className="dropzone-text">
                  <strong>پیوست اضافه کن</strong>
                  <small>عکس، PDF یا هر فایل — بکش و اینجا رها کن، یا لمس کن (حداکثر {formatSize(MAX_ATTACHMENT_BYTES)})</small>
                </span>
                <ImageIcon size={20} className="dropzone-ghost" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }}
              />
            </div>
          </div>

          {/* نوار ابزار پایین */}
          <footer className="editor-toolbar">
            <button className="tool-btn" onClick={() => fileInputRef.current?.click()}>
              <PaperclipIcon size={19} /><span>پیوست</span>
            </button>
            <button className="tool-btn tool-btn-primary" onClick={() => exportPdf(editingNote)}>
              <PdfIcon size={19} /><span>خروجی PDF</span>
            </button>
            <button className="tool-btn" onClick={() => { downloadNoteAsText(editingNote); showToast('فایل متن یادداشت دانلود شد.'); }}>
              <FileTextIcon size={19} /><span>خروجی متن</span>
            </button>
            <button className="tool-btn" onClick={() => void shareNote(editingNote)}>
              <ShareIcon size={19} /><span>اشتراک</span>
            </button>
            <button
              className={`tool-btn tool-btn-danger ${confirmDelete ? 'tool-btn-confirm' : ''}`}
              onClick={deleteEditingNote}
            >
              <TrashIcon size={19} /><span>{confirmDelete ? 'حذف کن؟' : 'حذف'}</span>
            </button>
          </footer>
        </section>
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
