// @ts-check
/**
 * Bookkeeping files.
 *
 * - Public manifest `content/.sync/manifest.json` (committed): which source (by SHA-256) feeds which
 *   achievement, or why it is hidden. It must never contain file names, paths or document text.
 * - Private ledger `.private/ledger.json`: free-form human notes per source (why hidden, what it is).
 */
import fs from 'node:fs';
import { PRIVATE } from './config.mjs';
import { UserError, readJson, short, today, writeJson } from './util.mjs';

/** Why a source (or some of its pages) is not on the site. */
export const REASONS = /** @type {const} */ ([
  'not-mine',
  'personal-doc',
  'grades',
  'duplicate',
  'not-achievement',
  'low-value',
  'photo',
  'ask',
  'test',
]);

/** @type {Record<Reason, string>} */
export const REASON_LABEL = {
  'not-mine': 'чужой документ',
  'personal-doc': 'личный документ',
  grades: 'оценки',
  duplicate: 'дубликат',
  'not-achievement': 'не достижение',
  'low-value': 'малоценное',
  photo: 'просто фото',
  ask: 'спросить Геннадия',
  test: 'тест',
};

/** @typedef {typeof REASONS[number]} Reason */
/** @typedef {'entry' | 'hidden' | 'pending'} Status */
/** @typedef {{ pages: string, status: Status, entry?: string, reason?: Reason }} Item */
/** @typedef {{ ext: string, pages: number, firstSeen: string, items: Item[] }} FileRecord */
/** @typedef {{ version: 1, files: Record<string, FileRecord> }} Manifest */

const SHA_RE = /^[0-9a-f]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = new Set(['entry', 'hidden', 'pending']);

/**
 * @param {string} file
 * @returns {Manifest}
 */
export function loadManifest(file) {
  const m = readJson(file, /** @type {Manifest} */ ({ version: 1, files: {} }));
  const bad = (/** @type {string} */ why) => new UserError(`Манифест ${file} повреждён: ${why}`);
  if (m.version !== 1 || typeof m.files !== 'object' || !m.files) throw bad('нужны "version": 1 и "files"');
  for (const [sha, rec] of Object.entries(m.files)) {
    if (!SHA_RE.test(sha)) throw bad(`ключ ${sha.slice(0, 16)}… — не SHA-256`);
    if (typeof rec.ext !== 'string' || !Number.isInteger(rec.pages) || !DATE_RE.test(rec.firstSeen) || !Array.isArray(rec.items)) {
      throw bad(`запись ${sha.slice(0, 12)} — нужны ext, pages, firstSeen, items`);
    }
    for (const it of rec.items) {
      if (!STATUSES.has(it.status)) throw bad(`запись ${sha.slice(0, 12)} — неизвестный статус ${it.status}`);
      if (it.status === 'entry' && !it.entry) throw bad(`запись ${sha.slice(0, 12)} — у entry нет id`);
      if (it.reason && !REASONS.includes(it.reason)) throw bad(`запись ${sha.slice(0, 12)} — неизвестная причина ${it.reason}`);
      parsePages(it.pages, rec.pages); // throws on garbage
    }
  }
  return m;
}

/**
 * Saves the manifest with a stable layout (files sorted by hash) and only whitelisted fields,
 * so nothing private can leak into the public repo by accident.
 * @param {string} file
 * @param {Manifest} m
 */
export function saveManifest(file, m) {
  /** @type {Manifest} */
  const out = { version: 1, files: {} };
  for (const sha of Object.keys(m.files).sort()) {
    const r = m.files[sha];
    out.files[sha] = {
      ext: r.ext,
      pages: r.pages,
      firstSeen: r.firstSeen,
      items: r.items.map((it) => ({
        pages: it.pages,
        status: it.status,
        ...(it.entry ? { entry: it.entry } : {}),
        ...(it.reason ? { reason: it.reason } : {}),
      })),
    };
  }
  writeJson(file, out);
}

/**
 * @param {string} ext
 * @param {number} pages
 * @returns {FileRecord}
 */
export function newRecord(ext, pages) {
  return { ext, pages, firstSeen: today(), items: [{ pages: 'all', status: 'pending' }] };
}

/**
 * Parses a page list: "all" (or empty) | "3" | "1-2" | "1,3,5-7".
 * @param {string | undefined} spec
 * @param {number} total pages in the file
 * @returns {Set<number>}
 */
export function parsePages(spec, total) {
  const s = String(spec ?? '').trim().toLowerCase();
  const all = new Set(Array.from({ length: Math.max(total, 1) }, (_, i) => i + 1));
  if (!s || s === 'all') return all;
  /** @type {Set<number>} */
  const out = new Set();
  for (const part of s.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!m) throw new UserError(`Непонятные страницы «${spec}». Пример: 1-2 или 1,3,5-7 или all.`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a) throw new UserError(`Неверный диапазон страниц «${part.trim()}».`);
    if (total && b > total) throw new UserError(`Страницы «${part.trim()}» вне файла: в нём ${total} стр.`);
    for (let p = a; p <= b; p++) out.add(p);
  }
  return out;
}

/**
 * Compresses a page set: all pages → "all", else "1-2,5".
 * @param {Set<number>} set
 * @param {number} total
 */
export function formatPages(set, total) {
  if (set.size >= Math.max(total, 1) && [...set].every((p) => p <= Math.max(total, 1))) return 'all';
  const list = [...set].sort((a, b) => a - b);
  /** @type {string[]} */
  const parts = [];
  for (let i = 0; i < list.length; i++) {
    const start = list[i];
    while (i + 1 < list.length && list[i + 1] === list[i] + 1) i++;
    parts.push(start === list[i] ? String(start) : `${start}-${list[i]}`);
  }
  return parts.join(',');
}

/** First page of a page list (media renders this one). */
export function firstPage(/** @type {string | undefined} */ spec) {
  const m = /\d+/.exec(String(spec ?? ''));
  return m ? Number(m[0]) : 1;
}

/**
 * Applies a decision to some pages of a file and keeps the invariant
 * "pending = pages that are neither linked nor hidden".
 *
 * - entry: a page may feed several entries (two diplomas on one scan), so other entries keep it;
 *   it stops being pending or hidden.
 * - hidden: the pages leave every other item, entries included (reported as a warning).
 *
 * @param {FileRecord} rec
 * @param {{ status: 'entry' | 'hidden', pages: Set<number>, entry?: string, reason?: Reason }} d
 * @returns {string[]} warnings for the user
 */
export function applyDecision(rec, d) {
  const total = Math.max(rec.pages, 1);
  /** @type {string[]} */
  const warnings = [];
  const items = rec.items
    .filter((it) => it.status !== 'pending')
    .map((it) => ({ ...it, set: parsePages(it.pages, total) }));

  for (const it of items) {
    const sameTarget = it.status === d.status && (d.status === 'entry' ? it.entry === d.entry : it.reason === d.reason);
    if (sameTarget) continue;
    if (d.status === 'entry' && it.status === 'entry') continue;
    const overlap = [...d.pages].filter((p) => it.set.has(p));
    if (!overlap.length) continue;
    for (const p of overlap) it.set.delete(p);
    const where = pagesLabel(new Set(overlap), total);
    if (it.status === 'entry') warnings.push(`${where}: снята привязка к ${it.entry}`);
    else if (d.status === 'hidden') warnings.push(`${where}: причина ${it.reason ?? '—'} → ${d.reason}`);
    else warnings.push(`${where}: снято скрытие (${it.reason ?? '—'})`);
  }

  const target = items.find((it) => it.status === d.status && (d.status === 'entry' ? it.entry === d.entry : it.reason === d.reason));
  if (target) for (const p of d.pages) target.set.add(p);
  else items.push({ pages: '', status: d.status, ...(d.entry ? { entry: d.entry } : {}), ...(d.reason ? { reason: d.reason } : {}), set: new Set(d.pages) });

  const covered = new Set(items.flatMap((it) => [...it.set]));
  const pending = new Set([...parsePages('all', total)].filter((p) => !covered.has(p)));
  const kept = items.filter((it) => it.set.size);
  if (pending.size) kept.push({ pages: '', status: 'pending', set: pending });
  kept.sort((a, b) => Math.min(...a.set) - Math.min(...b.set) || a.status.localeCompare(b.status));
  rec.items = kept.map(({ set, ...it }) => ({ ...it, pages: formatPages(set, total) }));
  return warnings;
}

/** "все страницы" or "стр. 1-2,5" for messages. @param {Set<number>} set @param {number} total */
export function pagesLabel(set, total) {
  const spec = formatPages(set, total);
  return spec === 'all' ? 'все страницы' : `стр. ${spec}`;
}

/** One-line human description of a file's items, e.g. "1-2 → hackathon-x · 3 скрыто (дубликат)". */
export function describeItems(/** @type {FileRecord} */ rec) {
  return rec.items
    .map((it) => {
      const pages = it.pages === 'all' ? '' : `стр. ${it.pages} `;
      if (it.status === 'entry') return `${pages}→ ${it.entry}`;
      if (it.status === 'hidden') return `${pages}скрыто (${it.reason ? REASON_LABEL[it.reason] ?? it.reason : '—'})`;
      return `${pages}ждёт решения`;
    })
    .join(' · ');
}

/**
 * Pages whose items contradict each other: linked to an entry and hidden at once, pending while
 * also decided, or in no item at all. `--link` / `--hide` never produce these (hand edits and
 * bulk imports can); each issue comes with the commands that settle it.
 * @param {Manifest} m
 * @returns {{ sha256: string, text: string, fix: string[] }[]}
 */
export function manifestIssues(m) {
  /** @type {{ sha256: string, text: string, fix: string[] }[]} */
  const out = [];
  for (const [sha, rec] of Object.entries(m.files)) {
    const total = Math.max(rec.pages, 1);
    /** @type {Map<number, Item[]>} */
    const byPage = new Map([...parsePages('all', total)].map((p) => [p, []]));
    for (const it of rec.items) for (const p of parsePages(it.pages, total)) byPage.get(p)?.push(it);
    /** pages grouped by what is wrong with them (same text → one message, same fixes) */
    /** @type {Map<string, { pages: Set<number>, fix: string[] }>} */
    const groups = new Map();
    for (const [page, items] of byPage) {
      const entries = [...new Set(items.filter((it) => it.status === 'entry').map((it) => /** @type {string} */ (it.entry)))];
      const hidden = items.filter((it) => it.status === 'hidden');
      const reasons = [...new Set(hidden.map((it) => it.reason ?? '—'))];
      const pending = items.some((it) => it.status === 'pending');
      /** @type {string | null} */
      let text = null;
      if (!items.length) text = 'ни в одном пункте';
      else if (entries.length && hidden.length) text = `и привязка к ${entries.join(', ')}, и скрытие (${reasons.join(', ')})`;
      else if (pending && (entries.length || hidden.length)) text = `и «ждёт решения», и ${entries.length ? `привязка к ${entries.join(', ')}` : `скрытие (${reasons.join(', ')})`}`;
      if (!text) continue;
      const g = groups.get(text) ?? { pages: new Set(), fix: [] };
      if (!g.fix.length) {
        g.fix = [
          ...entries.map((id) => `--link ${short(sha)} --entry ${id}`),
          ...[...new Set(hidden.map((it) => it.reason ?? '<код>'))].map((r) => `--hide ${short(sha)} --reason ${r}`),
        ];
        if (!g.fix.length) g.fix = [`--link ${short(sha)} --entry <id>`, `--hide ${short(sha)} --reason <код>`];
      }
      g.pages.add(page);
      groups.set(text, g);
    }
    for (const [text, g] of groups) {
      const spec = formatPages(g.pages, total);
      out.push({ sha256: sha, text: `${pagesLabel(g.pages, total)}: ${text}`, fix: g.fix.map((f) => `npm run sync -- ${f}${spec === 'all' ? '' : ` --pages ${spec}`}`) });
    }
  }
  return out;
}

/**
 * A private note of `.private/ledger.json`, as `--note` writes it (date, status) — or as read from
 * a page-keyed note of the first import (status there is its own word: public / hidden / ask).
 * @typedef {{ date?: string, pages: string, status?: string, entry?: string, reason?: string, text: string }} Note
 */
/**
 * One ledger record. Two shapes exist and both are kept exactly as written:
 * - `notes`: the notes `--note` appends;
 * - page-keyed notes of the first import, `{ "<pages>": { what, decision, reason, entry } }`
 *   (written by .private/tools/gen-achievements.mjs and read by gen-review.mjs by page key).
 * A record may hold both; nothing here rewrites or drops the page-keyed part.
 * @typedef {{ notes?: Note[], [pages: string]: unknown }} LedgerRecord
 */
/** @typedef {Record<string, LedgerRecord>} Ledger */

/** @param {unknown} v @returns {v is Record<string, any>} */
const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** @returns {Ledger} */
export function loadLedger() {
  const ledger = readJson(PRIVATE.ledger, /** @type {Ledger} */ ({}));
  if (!isRecord(ledger)) throw new UserError(`${PRIVATE.ledger}: нужен объект «sha256 → заметки».`);
  return ledger;
}

/**
 * Every note of a source, oldest first: the page-keyed notes of the first import, then `--note`
 * notes. Entries of an unknown shape are skipped, never an error.
 * @param {LedgerRecord | undefined} rec
 * @returns {Note[]}
 */
export function ledgerNotes(rec) {
  if (!isRecord(rec)) return [];
  /** @type {Note[]} */
  const notes = [];
  for (const [pages, v] of Object.entries(rec)) {
    if (pages === 'notes' || !isRecord(v) || typeof v.what !== 'string') continue;
    notes.push({
      pages,
      ...(typeof v.decision === 'string' ? { status: v.decision } : {}),
      ...(typeof v.entry === 'string' ? { entry: v.entry } : {}),
      ...(typeof v.reason === 'string' && v.reason ? { reason: v.reason } : {}),
      text: [v.what, v.reason].filter((s) => typeof s === 'string' && s).join(' — '),
    });
  }
  if (Array.isArray(rec.notes)) notes.push(...rec.notes.filter((n) => isRecord(n) && typeof n.text === 'string'));
  return notes;
}

/**
 * Appends a `--note` note; the page-keyed part of the record is left as it is.
 * @param {Ledger} ledger
 * @param {string} sha
 * @param {Note} note
 */
export function addNote(ledger, sha, note) {
  const rec = ledger[sha] ?? (ledger[sha] = {});
  if (!isRecord(rec) || (rec.notes !== undefined && !Array.isArray(rec.notes))) {
    throw new UserError(`${PRIVATE.ledger}: запись ${short(sha)} не в ожидаемом виде — заметку не добавил, поправь файл вручную.`);
  }
  (rec.notes ??= []).push(note);
}

/**
 * Writes the ledger back in the layout the file already has (the first import wrote it with a
 * one-space indent and no final newline), so adding a note changes only the lines of that note.
 * @param {Ledger} ledger
 */
export function saveLedger(ledger) {
  /** @type {string | null} */
  let old = null;
  try {
    old = fs.readFileSync(PRIVATE.ledger, 'utf8');
  } catch {
    // no ledger yet: the default layout
  }
  const indent = old === null ? undefined : /^﻿?\{\r?\n([ \t]+)"/.exec(old)?.[1];
  writeJson(PRIVATE.ledger, ledger, old === null ? {} : { ...(indent ? { indent } : {}), finalNewline: old.endsWith('\n') });
}
