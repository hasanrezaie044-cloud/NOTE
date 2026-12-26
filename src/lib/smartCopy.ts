/**
 * Smart-copy detection for the editor.
 *
 * Line-based segmentation finds "credential-like" items in a note body:
 * a label line followed by its value (with or without blank lines between,
 * and several label/value pairs in a row), a `LABEL: value` line, or long
 * token / base64-style runs. Each item reports the line index where its
 * *value* starts, so the editor can place a one-tap copy button next to
 * exactly that value — copying only the value, never the label. Normal
 * prose never matches, so ordinary notes stay clean.
 */

export interface SmartCopyItem {
  /** Index of the first value line within the normalized body lines. */
  anchorLine: number;
  /** Exact text the copy button should put on the clipboard. */
  copyText: string;
  /** Label shown in the confirmation toast (e.g. KEY_ALIAS), when known. */
  label: string | null;
  kind: 'label-value' | 'same-line' | 'token-block';
}

/** Normalize line endings and split into lines (index = line number). */
export function bodyLines(body: string): string[] {
  return body.replace(/\r\n?/g, '\n').split('\n');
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

/** Parse a "LABEL: value" line. Returns null when the label part is not label-like. */
function sameLineLabel(line: string): { label: string; value: string } | null {
  const m = line.trim().match(/^([^:：]{1,48})[:：]\s+(\S[\s\S]*)$/);
  if (!m || !isLabelText(m[1])) return null;
  return { label: cleanLabel(m[1]), value: m[2] };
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

/**
 * Detect copyable credential items in a note body.
 * At most one item per value run; plain prose produces none.
 */
export function detectSmartItems(body: string): SmartCopyItem[] {
  const lines = bodyLines(body);
  const n = lines.length;
  const isBlank = (i: number) => lines[i].trim() === '';
  const isLabelAt = (i: number) => isLabelLine(lines[i]);
  const sameLineAt = (i: number) => sameLineLabel(lines[i]);

  const items: SmartCopyItem[] = [];
  const consumed = new Set<number>();

  // Can a value run continue across a single blank line? Only for long
  // base64-style chunks on both sides (a key pasted as two paragraphs).
  const canMergeAcrossBlank = (prevIdx: number, nextIdx: number) =>
    isTokenLikeLine(lines[prevIdx], 32) &&
    isTokenLikeLine(lines[nextIdx], 32) &&
    !isLabelAt(nextIdx) &&
    !sameLineAt(nextIdx);

  for (let i = 0; i < n; i++) {
    if (consumed.has(i) || isBlank(i)) continue;
    const line = lines[i];
    const t = line.trim();

    // "LABEL: value" — value may continue on following non-label lines.
    const sl = sameLineAt(i);
    if (sl) {
      consumed.add(i);
      const valueLines = [sl.value.trimEnd()];
      let j = i + 1;
      while (j < n && !isBlank(j) && !isLabelAt(j) && !sameLineAt(j)) {
        valueLines.push(lines[j].trimEnd());
        consumed.add(j);
        j++;
      }
      const copyText = valueLines.join('\n').trim();
      if (copyText.length >= 4) {
        items.push({ anchorLine: i, copyText, label: sl.label, kind: 'same-line' });
      }
      continue;
    }

    // Label line — value is the following lines (skipping blank lines),
    // stopping at the next label. Handles several pairs in a row.
    if (isLabelAt(i)) {
      consumed.add(i);
      let j = i + 1;
      while (j < n && isBlank(j)) j++;
      if (j >= n || isLabelAt(j) || sameLineAt(j)) continue; // label without value
      const valueIdx: number[] = [];
      while (j < n) {
        if (isBlank(j)) {
          if (valueIdx.length > 0 && j + 1 < n && isBlank(j + 1) === false && canMergeAcrossBlank(valueIdx[valueIdx.length - 1], j + 1)) {
            j++;
            continue;
          }
          break;
        }
        if (isLabelAt(j) || sameLineAt(j)) break;
        valueIdx.push(j);
        consumed.add(j);
        j++;
      }
      if (valueIdx.length > 0) {
        const copyText = valueIdx.map((x) => lines[x].trimEnd()).join('\n').trim();
        if (copyText) {
          items.push({ anchorLine: valueIdx[0], copyText, label: cleanLabel(line), kind: 'label-value' });
        }
      }
      continue;
    }

    // Token-like line(s): a run of token lines, or one strong standalone token.
    if (isTokenLikeLine(line, 12)) {
      const runIdx: number[] = [i];
      consumed.add(i);
      let j = i + 1;
      while (j < n) {
        if (isBlank(j)) {
          if (j + 1 < n && !isBlank(j + 1) && canMergeAcrossBlank(runIdx[runIdx.length - 1], j + 1)) {
            runIdx.push(j + 1);
            consumed.add(j + 1);
            j += 2;
            continue;
          }
          break;
        }
        if (isLabelAt(j) || sameLineAt(j) || !isTokenLikeLine(lines[j], 12)) break;
        runIdx.push(j);
        consumed.add(j);
        j++;
      }
      if (runIdx.length >= 2) {
        const copyText = runIdx.map((x) => lines[x].trim()).join('\n');
        if (copyText.length >= 24) {
          items.push({ anchorLine: runIdx[0], copyText, label: null, kind: 'token-block' });
        }
      } else if (isTokenLikeLine(line, 16) && (t.length >= 28 || charClassCount(t) >= 2)) {
        items.push({ anchorLine: i, copyText: t, label: null, kind: 'token-block' });
      }
      continue;
    }

    // Ordinary prose line — no button, keep scanning.
  }

  return items;
}
