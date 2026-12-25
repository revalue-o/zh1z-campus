// Chat & nickname moderation with NFKC + Traditional-to-Simplified normalization.
// Runtime hot-reload uses non-blocking fs.promises + mtimeMs caching for <1 vCPU servers.
import fs from 'node:fs';
import fsp from 'node:fs/promises';

export const DEFAULT_WORDS = ['示例禁词', 'testphrase'];

const TRAD_MAP = {
  '習': '习',
  '評': '评',
  '總': '总',
  '書': '书',
  '記': '记'
};

const ALNUM_RE = /[\p{L}\p{N}]/u;

export function chatKey(text) {
  const norm = String(text).normalize('NFKC').toLowerCase();
  let out = '';
  for (const ch of norm) {
    if (ALNUM_RE.test(ch)) {
      out += TRAD_MAP[ch] || ch;
    }
  }
  return out;
}

export function buildWordSet(lines) {
  const set = new Set();
  for (const line of lines) {
    const clean = line.split('#')[0];
    const key = chatKey(clean);
    if (key) set.add(key);
  }
  return set;
}

export function stripControlChars(str) {
  let out = '';
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) continue;
    out += ch;
  }
  return out.trim().slice(0, 80);
}

export class WordFilter {
  constructor(wordsPath = 'local/words.txt') {
    this.wordsPath = wordsPath;
    this.defaultSet = buildWordSet(DEFAULT_WORDS);
    this.activeWords = [...this.defaultSet];
    this.signature = this.activeWords.slice().sort().join('\n');
    this._lastMtimeMs = -1;
    this._reloading = false;
  }

  _applyBuffer(rawBuf) {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = decoder.decode(rawBuf);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const parsed = buildWordSet(text.split(/\r?\n/));
    if (parsed.size > 0) {
      this.activeWords = [...parsed];
      this.signature = this.activeWords.slice().sort().join('\n');
    }
  }

  _resetToDefault() {
    this.activeWords = [...this.defaultSet];
    this.signature = this.activeWords.slice().sort().join('\n');
    this._lastMtimeMs = -1;
  }

  // Synchronous reload retained for deterministic unit tests & initial cold boot only
  reload() {
    const prevSig = this.signature;
    try {
      const rawBuf = fs.readFileSync(this.wordsPath);
      this._applyBuffer(rawBuf);
    } catch (err) {
      if (err && err.code === 'ENOENT') this._resetToDefault();
    }
    return this.signature !== prevSig;
  }

  // Non-blocking event-driven reload for runtime event loop (<1 vCPU friendly)
  async reloadAsync() {
    if (this._reloading) return false;
    this._reloading = true;
    const prevSig = this.signature;
    try {
      const st = await fsp.stat(this.wordsPath);
      if (st.mtimeMs === this._lastMtimeMs) return false;
      const rawBuf = await fsp.readFile(this.wordsPath);
      this._applyBuffer(rawBuf);
      this._lastMtimeMs = st.mtimeMs;
    } catch (err) {
      if (err && err.code === 'ENOENT') this._resetToDefault();
    } finally {
      this._reloading = false;
    }
    return this.signature !== prevSig;
  }

  isBlocked(text) {
    const key = chatKey(text);
    if (!key) return false;
    for (let i = 0; i < this.activeWords.length; i++) {
      if (key.includes(this.activeWords[i])) return true;
    }
    return false;
  }
}
