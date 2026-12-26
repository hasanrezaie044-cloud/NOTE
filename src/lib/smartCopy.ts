/**
 * Smart-copy detection for the editor.
 *
 * Finds "credential-like" blocks in a note body — a label line followed by
 * its value, a `LABEL: value` line, or long token / base64-style blocks —
 * so the editor can offer a small one-tap copy button next to exactly that
 * block (copying only the value, never the label). Normal prose never
 * matches, so ordinary notes stay clean.
 */

export interface BodyBlock {
  /** Block text (its lines joined with '\n'). */
  text: string;
  /** Index of the block's first line within the whole body. */
  startLine: number;
  /** Index of the block's last line within the whole body. */
  endLine: number;
}

export interface SmartCopyBlock {
  /** Index into splitBodyBlocks(body). */
  blockIndex: number;
  /** Exact text the copy button should put on the clipboard. */
  copyText: string;
  /** Label shown in the confirmation toast (e.g. KEY_ALIAS), when known. */
  label: string | null;
  kind: 'label-value' | 'labeled-value' | 'same-line' | 'token-block';
}

/** Split a note body into blocks of consecutive non-empty lines. */
export function splitBodyBlocks(body: string): BodyBlock[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const blocks: BodyBlock[] = [];
  let start = -1;
  let buf: string[] = [];
  const flush = (endLine: number) => {
    if (start >= 0) {
      blocks.push({ text: buf.join('\n'), startLine: start, endLine });
      start = -1;
      buf = [];
    }
  };
  lines.forEach((line, i) => {
    if (line.trim() === '') {
      flush(i - 1);
    } else {
      if (start < 0) start = i;
      buf.push(line);
    }
  });
  flush(lines.length - 1);
  return blocks;
}

function cleanLabel(raw: string): string {
  return raw.trim().replace(/[:：]\s*$/, '').trim();
}

const LABEL_KEYWORDS =
  /(رمز|پسورد|کلید|توکن|یوزر|نام کاربری|secret|password|passwd|pwd|token|api[\s_-]?key|access[\s_-]?key|private|username|credential)/i;

/** True when the text itself looks like a credential label (colon already stripped). */
function isLabelText(raw: string): boolean {
  const t = cleanLabel(raw);
  if (!t || t.length > 48) return false;
  // KEY_ALIAS / KEYSTORE_BASE64 style, or well-known single-word names.
  if (/^[A-Za-z][A-Za-z0-9_-]*$/.test(t)) {
    return (
      /[_-]/.test(t) ||
      /^(key|api|token|secret|password|passwd|pwd|user|username|host|port|pin|code|seed)$/i.test(t)
    );
  }
  // ALL-CAPS phrase like "API KEY" / "SECRET" (but not plain words like NOTE/TODO).
  if (
    /^[A-Z][A-Z0-9_ -]*$/.test(t) &&
    t.length <= 40 &&
    (t.includes('_') || t.includes('-') || /\s/.test(t) || t.length >= 6)
  ) {
    return true;
  }
  // Keyword phrases in Persian or English, e.g. «رمز عبور» or "db password".
  // Real labels never contain digits/symbols — this keeps values like
  // "Hasan123$passWord!" from being mistaken for the label "password".
  if (
    LABEL_KEYWORDS.test(t) &&
    !/[0-9$!@#%&*+=]/.test(t) &&
    t.length <= 36 &&
    t.split(/\s+/).length <= 4
  ) {
    return true;
  }
  return false;
}

/** True when a whole line is a label (optionally ending with ':'), e.g. "KEY_ALIAS" or "رمز:". */
function isLabelLine(raw: string): boolean {
  const t = cleanLabel(raw);
  if (!t) return false;
  if (isLabelText(t)) return true;
  // Short latin label ending with a colon, e.g. "PIN:" / "Note:".
  if (/[:：]\s*$/.test(raw.trim()) && /^[A-Za-z][A-Za-z0-9_-]*$/.test(t) && t.length >= 2) {
    return true;
  }
  return false;
}

const TOKEN_CHARS = /^[A-Za-z0-9+/=_.\-!@#$%^&*~]+$/;

function charClassCount(t: string): number {
  let n = 0;
  if (/[a-z]/.test(t)) n++;
  if (/[A-Z]/.test(t)) n++;
  if (/[0-9]/.test(t)) n++;
  if (/[^A-Za-z0-9]/.test(t)) n++;
  return n;
}

/** A single whitespace-free token that looks like a secret / base64 chunk. */
function isTokenLikeLine(line: string, minLen = 16): boolean {
  const t = line.trim();
  return t.length >= minLen && !/\s/.test(t) && TOKEN_CHARS.test(t);
}

function joinTrimmed(lines: string[]): string {
  return lines
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();
}

/**
 * Detect copyable credential blocks in a note body.
 * Returns at most one entry per block; plain prose produces none.
 */
export function detectSmartBlocks(body: string): SmartCopyBlock[] {
  const blocks = splitBodyBlocks(body);
  const out: SmartCopyBlock[] = [];

  blocks.forEach((block, bi) => {
    const lines = block.text.split('\n');
    const first = lines[0];

    // "LABEL: value" on the first line (value may continue on following lines).
    const m = first.trim().match(/^([^:：]{1,48})[:：]\s+(\S[\s\S]*)$/);
    if (m && isLabelText(m[1])) {
      const rest =
        lines.length > 1 ? '\n' + lines.slice(1).map((l) => l.trimEnd()).join('\n') : '';
      const value = (m[2].trimEnd() + rest).trim();
      if (value.length >= 4) {
        out.push({ blockIndex: bi, copyText: value, label: cleanLabel(m[1]), kind: 'same-line' });
        return;
      }
    }

    // Label line first, value on the following lines of the same block.
    if (lines.length >= 2 && isLabelLine(first)) {
      const value = joinTrimmed(lines.slice(1));
      if (value) {
        out.push({ blockIndex: bi, copyText: value, label: cleanLabel(first), kind: 'label-value' });
        return;
      }
    }

    if (lines.length === 1) {
      const t = first.trim();
      // Value block right after a standalone label block (blank line between).
      const prev = blocks[bi - 1];
      if (prev && prev.text.split('\n').length === 1 && isLabelLine(prev.text)) {
        out.push({ blockIndex: bi, copyText: t, label: cleanLabel(prev.text), kind: 'labeled-value' });
        return;
      }
      // A standalone label line itself never gets a button (its value block does).
      if (isLabelLine(t)) return;
      // Standalone long token / password.
      if (isTokenLikeLine(t, 16) && (t.length >= 28 || charClassCount(t) >= 2)) {
        out.push({ blockIndex: bi, copyText: t, label: null, kind: 'token-block' });
      }
      return;
    }

    // Multi-line unlabeled token block (e.g. a pasted base64 key).
    const tokenLines = lines.filter((l) => isTokenLikeLine(l, 12));
    if (tokenLines.length >= 2 && tokenLines.length >= Math.ceil(lines.length * 0.8)) {
      out.push({
        blockIndex: bi,
        copyText: lines.map((l) => l.trim()).join('\n'),
        label: null,
        kind: 'token-block',
      });
    }
  });

  return out;
}
