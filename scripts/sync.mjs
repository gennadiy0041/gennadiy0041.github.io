#!/usr/bin/env node
// @ts-check
/**
 * `npm run sync` — the achievements inbox behind "обнови ачивки". Full procedure: docs/SYNC.md.
 *
 * Finds files in the achievements folder whose SHA-256 is not in content/.sync/manifest.json,
 * renders every page, OCRs it, detects private data and prepares a draft in
 * .private/inbox/<sha12>/. Also edits the manifest (--link / --hide / --forget) and shows the
 * state of every source (--status). The achievements folder is only ever read.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CONTENT_DIR, PRIVATE, ROOT, findSourceDir, inboxDirFor, manifestPathFor, requirePrivateDirForTests, usePrivateDir } from './lib/config.mjs';
import {
  DETECT_VERSION,
  KINDS,
  KIND_LABEL,
  detectPage,
  detectPlain,
  detectQr,
  docHints,
  hintPages,
  maskReadings,
  maskText,
  mergeCandidates,
  sharedValueSpans,
  spanBox,
} from './lib/detect.mjs';
import { buildDraft } from './lib/draft.mjs';
import { entryIds } from './lib/entries.mjs';
import { isTurn } from './lib/geometry.mjs';
import { OCR_CONCURRENCY, ocrAvailable, ocrPage } from './lib/ocr.mjs';
import { paintBoxes, radiusFor, writeReview, writeWebp } from './lib/paint.mjs';
import { countPages, eachPage, officeText } from './lib/render.mjs';
import { hashFile, indexSources, loadSourcesMap, rememberPages, saveSourcesMap, sourceFromRecord } from './lib/sources.mjs';
import {
  REASONS,
  REASON_LABEL,
  addNote,
  applyDecision,
  describeItems,
  formatPages,
  ledgerNotes,
  loadLedger,
  loadManifest,
  manifestIssues,
  newRecord,
  pagesLabel,
  parsePages,
  saveLedger,
  saveManifest,
} from './lib/store.mjs';
import { UserError, color, createLimiter, displayPath, parseCli, plural, readJson, runMain, short, today, writeJson } from './lib/util.mjs';

/**
 * Bump when page rendering or OCR changes: cached page-*.png / text-*.json / ocr-*.json are then
 * redone. v2: text direction of the PDF text layer, OCR of small pages from a 2× copy, OCR of
 * sideways pages from a turned copy. v3: pages with few real words are read turned as well.
 */
const RENDER_VERSION = 3;
const REVIEW_DPI = 150;
const REVIEW_MAX_SIDE = 2400;
/** redacted-<n>.webp previews use the same size/quality as published images. */
const PREVIEW_MAX = 1800;
const PREVIEW_QUALITY = 82;
/** Files in flight at once (page rendering is in-process; OCR runs in OCR_CONCURRENCY PowerShell processes). */
const FILE_CONCURRENCY = 2;
/** Pages whose PDF text layer has at least this many characters use it (not OCR) for the draft text… */
const TEXT_LAYER_MIN_CHARS = 40;
/** …and the OCR text is added as well when it is this much longer (wording printed as a picture). */
const OCR_EXTRA_TEXT = 1.3;

const HELP_HINT = 'npm run sync -- --help';
const HELP = `npm run sync — новые файлы из папки ачивок → .private/inbox/<sha12>/
(превью страниц, OCR, поиск личных данных, review- и redacted-картинки, черновик draft.md)

  npm run sync                             обработать новые файлы и добавить их в манифест (pending)
  npm run sync -- --scan-only [--all]      то же без записи в манифест; --all — и уже известные файлы
  npm run sync -- --only <sha12|путь>      только этот файл (можно повторять); --force — заново рендер и OCR
  npm run sync -- --status [--json]        все источники: статус в манифесте, путь на этом ПК, противоречия
  npm run sync -- --link <sha12|путь> --entry <id> [--pages 1-2] [--note "…"]
  npm run sync -- --hide <sha12|путь> --reason <код> [--pages 3] [--note "…"]
  npm run sync -- --forget <sha12|путь>    убрать файл из манифеста (следующий sync снова сочтёт его новым)
  npm run sync -- --boxes <sha12|путь> [--page N] [--grep "текст"]
                                           строки страницы (личное замаскировано) с координатами 0..1;
                                           с --grep — готовые пункты redact для найденного текста

Коды --reason: ${REASONS.join(', ')}
--note пишется только в приватный .private/ledger.json (--forget заметки не удаляет).
Для тестов (только вместе с --private-dir <вместо .private>): --manifest <файл>  --content-dir <папка>  --source <папка ачивок>
Папка ачивок: $ACHIEVEMENTS_DIR или первая C:/Dad/*chievements. Порядок работы: docs/SYNC.md`;

/** Options each command accepts (anything else is an error, so typos do not silently do nothing). */
const ALLOWED = /** @type {Record<string, string[]>} */ ({
  sync: ['scan-only', 'all', 'force', 'only'],
  status: ['json'],
  link: ['entry', 'pages', 'note'],
  hide: ['reason', 'pages', 'note'],
  forget: [],
  boxes: ['page', 'grep'],
});
const COMMON = ['help', 'manifest', 'content-dir', 'source', 'private-dir'];

/**
 * @typedef {object} Meta  .private/inbox/<sha12>/meta.json
 * @property {number} version RENDER_VERSION
 * @property {string} sha256
 * @property {string} ext
 * @property {string} kind
 * @property {number} pages page count recorded in the manifest
 * @property {{ w: number, h: number }[]} sizes rendered page images (empty for DOCX)
 * @property {number[]} textLayer pages that have a PDF text layer (text-<n>.json)
 * @property {string} rendered ISO time
 */
/** @typedef {import('./lib/render.mjs').TextPage} TextPage */
/** @typedef {import('./lib/geometry.mjs').Turn} Turn */
/**
 * @typedef {object} Processed
 * @property {import('./lib/sources.mjs').Source} src
 * @property {string} dir
 * @property {number} pages
 * @property {import('./lib/detect.mjs').Candidate[]} candidates
 * @property {import('./lib/detect.mjs').Finding[]} findings
 * @property {import('./lib/detect.mjs').DocHint[]} hints
 * @property {Map<number, Turn>} rotations pages that read upright only after a clockwise turn
 * @property {Map<number, string>} ocrErrors pages OCR could not read in this run → why (recorded as
 *   `ocrMissing` in candidates.json; media does not publish them)
 * @property {boolean} reused page images and OCR came from an earlier run
 * @property {number} seconds
 */
/** @typedef {{ src: import('./lib/sources.mjs').Source, error: string }} Failed */

/** @param {string} dir @param {string} kind @param {number} n @param {string} ext */
const inboxFile = (dir, kind, n, ext) => path.join(dir, `${kind}-${n}.${ext}`);
/** Everything sync writes into an inbox folder (ocr-<n>-t<turn>.* are leftovers of an interrupted OCR). */
const INBOX_OUTPUT = /^(?:(?:page|ocr|text|review|redacted)-\d+\.(?:png|json|webp)|ocr-\d+-t\d+\.(?:png|json)|candidates\.json|draft\.md|meta\.json)$/;
const rel = (/** @type {string} */ p) => displayPath(ROOT, p);
/** @param {string} dir */
const readMeta = (dir) => readJson(path.join(dir, 'meta.json'), /** @type {Meta | null} */ (null));
/** Non-space characters of an OCR / text-layer page. @param {TextPage | null} tp */
const textChars = (tp) => (tp ? tp.lines.reduce((s, l) => s + l.text.replace(/\s/g, '').length, 0) : 0);

runMain(async () => {
  const o = parseCli(
    process.argv.slice(2),
    {
      help: { type: 'boolean', short: 'h' },
      'scan-only': { type: 'boolean' },
      all: { type: 'boolean' },
      force: { type: 'boolean' },
      only: { type: 'string', multiple: true },
      status: { type: 'boolean' },
      json: { type: 'boolean' },
      link: { type: 'string' },
      entry: { type: 'string' },
      hide: { type: 'string' },
      reason: { type: 'string' },
      pages: { type: 'string' },
      note: { type: 'string' },
      forget: { type: 'string' },
      boxes: { type: 'string' },
      page: { type: 'string' },
      grep: { type: 'string' },
      manifest: { type: 'string' },
      'content-dir': { type: 'string' },
      source: { type: 'string' },
      'private-dir': { type: 'string' },
    },
    HELP_HINT,
  );
  if (o.help) {
    console.log(HELP);
    return 0;
  }
  const given = Object.keys(o).filter((k) => o[/** @type {keyof typeof o} */ (k)] !== undefined);
  const commands = ['status', 'link', 'hide', 'forget', 'boxes'].filter((k) => given.includes(k));
  if (commands.length > 1) throw new UserError(`Команды ${commands.map((c) => `--${c}`).join(' и ')} нельзя смешивать.`);
  const command = commands[0] ?? 'sync';
  const stray = given.filter((k) => !COMMON.includes(k) && k !== command && !ALLOWED[command].includes(k));
  if (stray.length) throw new UserError(`--${stray[0]} не подходит к ${command === 'sync' ? 'обработке' : `--${command}`}. Справка: ${HELP_HINT}`);
  requirePrivateDirForTests(o, ['manifest', 'content-dir', 'source']);

  if (o['private-dir']) usePrivateDir(o['private-dir']);
  const contentDir = path.resolve(o['content-dir'] ?? CONTENT_DIR);
  /** @type {Ctx} */
  const ctx = { contentDir, manifestFile: path.resolve(o.manifest ?? manifestPathFor(contentDir)), sourceOpt: o.source };
  switch (command) {
    case 'status':
      return cmdStatus(ctx, Boolean(o.json));
    case 'link':
      if (!o.entry) throw new UserError('Для --link нужен --entry <id>.');
      return cmdDecide(ctx, /** @type {string} */ (o.link), { status: 'entry', entry: o.entry, pages: o.pages, note: o.note });
    case 'hide':
      if (!o.reason) throw new UserError(`Для --hide нужен --reason: ${REASONS.join(', ')}.`);
      return cmdDecide(ctx, /** @type {string} */ (o.hide), { status: 'hidden', reason: o.reason, pages: o.pages, note: o.note });
    case 'forget':
      return cmdForget(ctx, /** @type {string} */ (o.forget));
    case 'boxes':
      return cmdBoxes(ctx, /** @type {string} */ (o.boxes), o.page, o.grep);
    default:
      return cmdSync(ctx, { scanOnly: Boolean(o['scan-only']), all: Boolean(o.all), force: Boolean(o.force), only: o.only ?? [] });
  }
});

/** @typedef {{ contentDir: string, manifestFile: string, sourceOpt?: string }} Ctx */

// ── sync ──────────────────────────────────────────────────────────────────────────────────

/**
 * @param {Ctx} ctx
 * @param {{ scanOnly: boolean, all: boolean, force: boolean, only: string[] }} opts
 */
async function cmdSync(ctx, opts) {
  const started = Date.now();
  const sourceDir = findSourceDir(ctx.sourceOpt);
  console.log(`${color.bold('Папка ачивок:')} ${sourceDir}`);
  const scan = indexSources(sourceDir);
  saveSourcesMap(scan.bySha);
  const manifest = loadManifest(ctx.manifestFile);
  const sources = [...scan.bySha.values()];
  const fresh = sources.filter((s) => !manifest.files[s.sha256]);
  const known = sources.length - fresh.length;

  let queue = opts.all ? sources : fresh;
  if (opts.only.length) {
    const wanted = new Set(opts.only.map((a) => resolveSha(ctx, a, manifest)));
    queue = sources.filter((s) => wanted.has(s.sha256));
    if (queue.length < wanted.size) throw new UserError('Части файлов из --only нет в папке ачивок.');
  }

  const copies = scan.fileCount - sources.length;
  console.log(
    `Файлов: ${scan.fileCount}${copies ? ` (копий одного и того же: ${copies})` : ''} · новых: ${fresh.length} · уже на учёте: ${known} · не поддерживаются: ${scan.unsupported.length}`,
  );
  if (!ocrAvailable()) console.log(color.yellow('! OCR есть только в Windows — здесь проверяются лишь текстовый слой PDF и QR-коды.'));
  if (!queue.length) {
    console.log(color.green('Новых файлов нет — всё уже на учёте.'));
    printUnsupported(scan.unsupported);
    return 0;
  }
  console.log(`Обрабатываю ${queue.length} ${plural(queue.length, 'файл', 'файла', 'файлов')}${opts.scanOnly ? ' (манифест не трогаю)' : ''}…`);

  /**
   * Pages OCR could not read that may still be published (a hidden page needs no OCR).
   * @param {Processed} r
   */
  const unread = (r) => {
    const rec = manifest.files[r.src.sha256];
    const hidden = new Set(rec ? rec.items.filter((it) => it.status === 'hidden').flatMap((it) => [...parsePages(it.pages, rec.pages)]) : []);
    return [...r.ocrErrors.keys()].filter((p) => !hidden.has(p));
  };
  const ocrLimit = createLimiter(OCR_CONCURRENCY);
  const fileLimit = createLimiter(FILE_CONCURRENCY);
  let done = 0;
  const width = String(queue.length).length;
  /** @type {(Processed | Failed)[]} */
  const results = await Promise.all(
    queue.map((src) =>
      fileLimit(async () => {
        /** @type {Processed | Failed} */
        let r;
        try {
          r = await processSource(src, { force: opts.force, ocrLimit });
        } catch (e) {
          r = { src, error: e instanceof UserError ? e.message : String(/** @type {Error} */ (e)?.stack ?? e) };
          removeIfEmpty(inboxDirFor(src.sha256));
        }
        done++;
        const head = color.dim(`[${String(done).padStart(width)}/${queue.length}]`);
        if ('error' in r) console.log(`${head} ${color.red('✗')} ${short(src.sha256)} ${src.rel} — ${r.error.split('\n')[0]}`);
        else {
          const blocked = unread(r).length > 0;
          const ocrNote = r.ocrErrors.size ? `без OCR: стр. ${[...r.ocrErrors.keys()].join(', ')}` : '';
          const what = [kindsLine(r), ocrNote && (blocked ? color.red(ocrNote) : color.dim(ocrNote))].filter(Boolean).join(' · ') || 'чисто';
          const cached = r.reused ? (r.ocrErrors.size ? ' (превью из кэша)' : ' (OCR из кэша)') : '';
          console.log(`${head} ${blocked ? color.red('✗') : color.green('✓')} ${short(src.sha256)} · ${r.pages} стр. · ${what} ${color.dim(`· ${r.seconds.toFixed(1)} с${cached}`)}`);
        }
        return r;
      }),
    ),
  );

  const ok = /** @type {Processed[]} */ (results.filter((r) => !('error' in r)));
  const failed = /** @type {Failed[]} */ (results.filter((r) => 'error' in r));
  rememberPages(new Map(ok.map((r) => [r.src.sha256, r.pages])));
  let added = 0;
  let held = 0;
  if (!opts.scanOnly) {
    for (const r of ok) {
      if (manifest.files[r.src.sha256]) continue;
      // a file with an unread page is not scanned yet: it stays new, so the next sync retries its OCR
      if (r.ocrErrors.size) held++;
      else {
        manifest.files[r.src.sha256] = newRecord(r.src.ext, r.pages);
        added++;
      }
    }
    if (added) saveManifest(ctx.manifestFile, manifest);
  }

  console.log('');
  console.log(color.bold('Итог'));
  for (const r of [...ok].sort((a, b) => a.src.rel.localeCompare(b.src.rel))) {
    const isNew = fresh.includes(r.src);
    console.log(
      `  ${rel(r.dir)}  ${r.src.ext.padEnd(4)} ${String(r.pages).padStart(3)} стр.  ${(kindsLine(r) || '—').padEnd(34)} ${color.dim(r.src.rel)}${isNew ? '' : color.dim(' (известный)')}`,
    );
    for (const h of r.hints) {
      const where = hintPages(h, r.pages);
      console.log(color.cyan(`      → ${where ? `${where}: ` : ''}${h.text} (если скрываем: --reason ${h.reason})`));
    }
    for (const line of rotationLines(r.rotations, r.pages)) console.log(color.cyan(`      ↻ ${line}`));
  }
  // a file that cannot be opened stays "new" until it is hidden; once every page is hidden its error is only a note
  const hiddenAll = (/** @type {string} */ sha) => Boolean(manifest.files[sha]?.items.length && manifest.files[sha].items.every((it) => it.status === 'hidden'));
  const blocking = failed.filter((f) => !hiddenAll(f.src.sha256));
  for (const f of failed) {
    const line = `  ✗ ${short(f.src.sha256)} ${f.src.rel}: ${f.error.split('\n')[0]}`;
    if (!blocking.includes(f)) {
      console.log(color.dim(`${line} (скрыт в манифесте — не мешает)`));
      continue;
    }
    console.log(color.red(line));
    console.log(color.dim(`      если файл не нужен (есть читаемая копия и т.п.): npm run sync -- --hide ${short(f.src.sha256)} --reason <код> --note "…"`));
  }
  // pages OCR could not read: the same, page by page
  const noOcr = ok.filter((r) => r.ocrErrors.size);
  const noOcrBlocking = noOcr.filter((r) => unread(r).length);
  for (const r of noOcr) {
    const line = `  ✗ ${short(r.src.sha256)} ${r.src.rel}: OCR не выполнен — ${ocrErrorLine(r.ocrErrors)}`;
    if (!noOcrBlocking.includes(r)) {
      console.log(color.dim(`${line} (эти страницы скрыты в манифесте — не мешает)`));
      continue;
    }
    const retry = manifest.files[r.src.sha256] ? '' : 'в манифест не записан, следующий npm run sync повторит OCR; ';
    console.log(color.red(line));
    console.log(color.dim(`      кандидаты неполные, media такие страницы не рисует; ${retry}повторить сейчас: npm run sync -- --only ${short(r.src.sha256)}`));
  }
  printUnsupported(scan.unsupported);

  const errors = blocking.length + noOcrBlocking.length;
  const quiet = failed.length - blocking.length + noOcr.length - noOcrBlocking.length;
  const pages = ok.reduce((s, r) => s + r.pages, 0);
  const totals = KINDS.map((k) => [k, ok.reduce((s, r) => s + r.candidates.filter((c) => c.kind === k).length, 0)]).filter(([, n]) => n);
  const secs = Math.round((Date.now() - started) / 1000);
  console.log('');
  console.log(
    `Обработано: ${ok.length} ${plural(ok.length, 'файл', 'файла', 'файлов')}, ${pages} стр., ошибок: ${errors}${quiet ? ` (+${quiet} в скрытом — не в счёт)` : ''} · ${Math.floor(secs / 60)} мин ${secs % 60} с`,
  );
  console.log(`Кандидаты на закраску: ${totals.length ? totals.map(([k, n]) => `${KIND_LABEL[/** @type {import('./lib/detect.mjs').Kind} */ (k)]} ${n}`).join(' · ') : 'нет'}`);
  if (opts.scanOnly) console.log(color.dim('Манифест не менялся (--scan-only).'));
  else {
    if (added) console.log(`В манифест добавлено как pending: ${added}.`);
    if (held) console.log(color.yellow(`Не записано в манифест, пока OCR не прочитает все страницы: ${held} — следующий npm run sync повторит.`));
  }
  console.log('');
  console.log(color.bold('Дальше:'));
  console.log('  1. Для каждой папки инбокса посмотри page-*.png и review-*.png (Read) и реши: публикуем или скрываем.');
  console.log('  2. Скрыть: npm run sync -- --hide <sha12> --reason <код> [--pages …] [--note "…"]');
  console.log('  3. Публикуем: content/achievements/<id>.md по полям draft.md, без его комментариев (факты только из документа, RU+EN);');
  console.log('     redact → npm run media -- --id <id> → посмотри content/achievements/media/<id>.webp → npm run sync -- --link <sha12> --entry <id>');
  console.log('  4. npm run media -- --check → npm run build → git add <файлы поимённо> → commit & push → Actions и живой сайт. Подробно: docs/SYNC.md');
  return errors ? 1 : 0;
}

/**
 * "стр. 1, 3: OCR не уложился в 60 с; стр. 2: …" — pages grouped by the same error.
 * @param {Map<number, string>} errors
 */
function ocrErrorLine(errors) {
  /** @type {Map<string, number[]>} */
  const byError = new Map();
  for (const [page, error] of errors) byError.set(error, [...(byError.get(error) ?? []), page]);
  return [...byError].map(([error, pages]) => `стр. ${pages.join(', ')}: ${error}`).join('; ');
}

/**
 * "стр. 2, 4 повёрнуты на 90° (в записи: rotate: 90)" per turn, for the summary.
 * @param {Map<number, Turn>} rotations
 * @param {number} pages
 */
function rotationLines(rotations, pages) {
  /** @type {Map<Turn, number[]>} */
  const byTurn = new Map();
  for (const [page, turn] of rotations) byTurn.set(turn, [...(byTurn.get(turn) ?? []), page]);
  return [...byTurn].map(([turn, list]) => {
    const what = pages > 1 ? `стр. ${list.join(', ')} ${list.length > 1 ? 'повёрнуты' : 'повёрнута'}` : 'картинка повёрнута';
    return `${what} на ${turn}° (в записи: rotate: ${turn})`;
  });
}

/** "ИИН×1 QR×2" for a processed file (boxes + text-only findings). */
function kindsLine(/** @type {Processed} */ r) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const c of [...r.candidates, ...r.findings]) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
  return KINDS.filter((k) => counts.has(k))
    .map((k) => `${KIND_LABEL[k]}×${counts.get(k)}`)
    .join(' ');
}

/** @param {{ rel: string, ext: string }[]} list */
function printUnsupported(list) {
  if (!list.length) return;
  console.log(color.yellow(`Не поддерживаются (${list.length}) — сконвертируй в PDF/JPG, если это ачивки:`));
  for (const u of list) console.log(color.yellow(`  · ${u.rel}`));
}

/** Drops the inbox folder of a file that failed before anything was written into it. @param {string} dir */
function removeIfEmpty(dir) {
  try {
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
  } catch {
    // no folder: nothing to tidy
  }
}

/**
 * Decodes a page preview to RGB pixels.
 * @param {string} png
 * @returns {Promise<import('./lib/render.mjs').Raster>}
 */
async function readRaster(png) {
  const { data, info } = await sharp(png).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * Renders, OCRs and scans one source into .private/inbox/<sha12>/. Page images and OCR from an
 * earlier run are reused unless `force`; detection, review images and the draft are always redone.
 * @param {import('./lib/sources.mjs').Source} src
 * @param {{ force: boolean, ocrLimit: ReturnType<typeof createLimiter> }} opts
 * @returns {Promise<Processed>}
 */
async function processSource(src, opts) {
  const t0 = Date.now();
  const dir = inboxDirFor(src.sha256);
  fs.mkdirSync(dir, { recursive: true });
  const old = readMeta(dir);
  const reused = Boolean(
    !opts.force &&
      old &&
      old.version === RENDER_VERSION &&
      old.sha256 === src.sha256 &&
      old.sizes.every((_, i) => fs.existsSync(inboxFile(dir, 'page', i + 1, 'png'))),
  );
  const office = src.kind === 'docx' || src.kind === 'pptx' ? await officeText(src) : null;

  /** @type {Meta} */
  let meta;
  if (reused && old) meta = old;
  else {
    for (const name of fs.readdirSync(dir)) if (INBOX_OUTPUT.test(name)) fs.rmSync(path.join(dir, name), { force: true });
    /** @type {{ w: number, h: number }[]} */
    const sizes = [];
    /** @type {number[]} */
    const textLayer = [];
    const n = await eachPage(src, { dpi: REVIEW_DPI, maxSide: REVIEW_MAX_SIDE, withText: true }, async (p) => {
      await sharp(p.data, { raw: { width: p.width, height: p.height, channels: 3 } }).png().toFile(inboxFile(dir, 'page', p.page, 'png'));
      sizes.push({ w: p.width, h: p.height });
      if (p.text?.lines.length) {
        writeJson(inboxFile(dir, 'text', p.page, 'json'), { width: p.width, height: p.height, source: 'textlayer', rotation: p.text.rotation, lines: p.text.lines });
        textLayer.push(p.page);
      }
    });
    meta = { version: RENDER_VERSION, sha256: src.sha256, ext: src.ext, kind: src.kind, pages: src.kind === 'pdf' ? n : 1, sizes, textLayer, rendered: new Date().toISOString() };
    writeJson(path.join(dir, 'meta.json'), meta);
  }

  /** @type {Map<number, string>} */
  const ocrErrors = new Map();
  if (ocrAvailable()) {
    // pages read in an earlier run keep their ocr-<n>.json; a page that failed then has none and is retried
    const reads = await Promise.all(
      meta.sizes.map(async (_, i) => {
        const out = inboxFile(dir, 'ocr', i + 1, 'json');
        if (fs.existsSync(out)) return null;
        const layer = readJson(inboxFile(dir, 'text', i + 1, 'json'), /** @type {TextPage | null} */ (null));
        // a page whose PDF text layer has the text needs no reading from turned copies
        const r = await ocrPage(inboxFile(dir, 'page', i + 1, 'png'), out, { limit: opts.ocrLimit, turns: textChars(layer) < TEXT_LAYER_MIN_CHARS });
        return r.ok ? null : /** @type {const} */ ([i + 1, r.error]);
      }),
    );
    for (const failed of reads) if (failed) ocrErrors.set(...failed);
  }
  const ocrMissing = [...ocrErrors.keys()];

  /** @type {import('./lib/detect.mjs').Candidate[]} */
  const found = [];
  /** masked text per page for the draft: the text layer when it has real text, OCR when it saw more */
  /** @type {{ page: number, from: string, lines: string[] }[]} */
  const texts = [];
  /** every masked text we have (OCR and text layer), for the document-type hints */
  /** @type {{ page: number, lines: string[] }[]} */
  const allTexts = [];
  /** @type {Map<number, Turn>} */
  const rotations = new Map();
  for (let n = 1; n <= meta.sizes.length; n++) {
    const ocr = readJson(inboxFile(dir, 'ocr', n, 'json'), /** @type {TextPage | null} */ (null));
    const layer = readJson(inboxFile(dir, 'text', n, 'json'), /** @type {TextPage | null} */ (null));
    const fromOcr = ocr ? detectPage(ocr, n, 'ocr') : null;
    const fromLayer = layer ? detectPage(layer, n, 'textlayer') : null;
    found.push(...(fromOcr?.candidates ?? []), ...(fromLayer?.candidates ?? []), ...(await detectQr(await readRaster(inboxFile(dir, 'page', n, 'png')), n)));
    // each reading's text also masks the values the other one found
    const [ocrLines, layerLines] = maskReadings([fromOcr, fromLayer]);
    const layerChars = textChars(layer);
    const useLayer = Boolean(fromLayer) && layerChars >= TEXT_LAYER_MIN_CHARS;
    if (useLayer) texts.push({ page: n, from: 'textlayer', lines: layerLines });
    // certificates often have only the filled-in fields as text and the wording baked into a picture
    if (!useLayer || textChars(ocr) > layerChars * OCR_EXTRA_TEXT) texts.push({ page: n, from: 'ocr', lines: ocrLines });
    if (fromOcr) allTexts.push({ page: n, lines: ocrLines });
    if (fromLayer) allTexts.push({ page: n, lines: layerLines });
    const turn = (useLayer ? layer : ocr)?.rotation;
    if (isTurn(turn) && turn) rotations.set(n, turn);
  }
  const candidates = mergeCandidates(found);
  const plain = office ? detectPlain(office.paragraphs) : null;
  if (plain) {
    texts.push({ page: 0, from: src.kind, lines: plain.masked });
    allTexts.push({ page: 0, lines: plain.masked });
  }
  const findings = plain?.findings ?? [];
  const hints = docHints(allTexts);
  writeJson(path.join(dir, 'candidates.json'), {
    version: DETECT_VERSION,
    sha256: src.sha256,
    pages: meta.pages,
    generated: new Date().toISOString(),
    rotations: Object.fromEntries(rotations),
    // pages without OCR: their candidates miss whatever OCR would have found, so media does not publish them
    ocrMissing,
    candidates,
    findings,
    hints,
  });

  for (let n = 1; n <= meta.sizes.length; n++) {
    const png = inboxFile(dir, 'page', n, 'png');
    const marks = candidates.map((c, i) => ({ n: i + 1, kind: c.kind, box: c, page: c.page })).filter((m) => m.page === n);
    await writeReview(png, marks, inboxFile(dir, 'review', n, 'png'));
    const raster = await readRaster(png);
    const painted = await paintBoxes(raster, candidates.filter((c) => c.page === n), radiusFor(raster, PREVIEW_MAX));
    // the preview is turned upright like the published image would be
    await writeWebp({ ...raster, data: painted }, { out: inboxFile(dir, 'redacted', n, 'webp'), max: PREVIEW_MAX, quality: PREVIEW_QUALITY, rotate: rotations.get(n) });
  }
  fs.writeFileSync(
    path.join(dir, 'draft.md'),
    buildDraft({ sha256: src.sha256, ext: src.ext, pages: meta.pages, candidates, findings, texts, pictures: office?.pictures ?? 0, hints, rotations, ocrMissing }),
  );
  return { src, dir, pages: meta.pages, candidates, findings, hints, rotations, ocrErrors, reused, seconds: (Date.now() - t0) / 1000 };
}

// ── status ────────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {object} StatusRow
 * @property {string} sha256
 * @property {string} sha12
 * @property {string} ext
 * @property {number} pages
 * @property {'manifest' | 'new' | 'missing'} state
 * @property {import('./lib/store.mjs').Item[]} items
 * @property {string} summary
 * @property {string | null} rel path inside the achievements folder (null: not on this PC)
 * @property {string[]} also other copies
 * @property {string | null} inbox
 * @property {string | null} note the latest private note (see noteLine)
 */

/** Longest note shown in the --status table (the whole text is in .private/ledger.json and in --json). */
const NOTE_MAX = 90;

/**
 * The note --status shows for a source: the latest `--note`, else the first page-keyed note of
 * the first import (with how many more there are).
 * @param {import('./lib/store.mjs').LedgerRecord | undefined} rec
 */
function noteLine(rec) {
  const notes = ledgerNotes(rec);
  if (!notes.length) return null;
  const own = notes.filter((n) => n.date);
  const text = own.length ? (own.at(-1)?.text ?? '') : `${notes[0].text}${notes.length > 1 ? ` (+${notes.length - 1})` : ''}`;
  return text.length > NOTE_MAX ? `${text.slice(0, NOTE_MAX - 1)}…` : text;
}

/**
 * @param {Ctx} ctx
 * @param {boolean} asJson
 */
async function cmdStatus(ctx, asJson) {
  const sourceDir = findSourceDir(ctx.sourceOpt);
  const scan = indexSources(sourceDir);
  saveSourcesMap(scan.bySha);
  const manifest = loadManifest(ctx.manifestFile);
  const ledger = loadLedger();
  const entries = new Set(entryIds(path.join(ctx.contentDir, 'achievements')));

  /** @type {StatusRow[]} */
  const rows = [];
  /** @type {Map<string, number>} */
  const counted = new Map();
  for (const s of [...scan.bySha.values()].sort((a, b) => a.rel.localeCompare(b.rel))) {
    const rec = manifest.files[s.sha256];
    const meta = readMeta(inboxDirFor(s.sha256));
    let pages = rec?.pages ?? meta?.pages ?? s.pages;
    if (pages === undefined) {
      pages = await countPages(s).catch(() => 0);
      if (pages) counted.set(s.sha256, pages);
    }
    rows.push({
      sha256: s.sha256,
      sha12: short(s.sha256),
      ext: s.ext,
      pages,
      state: rec ? 'manifest' : 'new',
      items: rec?.items ?? [],
      summary: rec ? describeItems(rec) : 'новый — нет в манифесте',
      rel: s.rel,
      also: s.also.map((a) => a.rel),
      inbox: meta ? rel(inboxDirFor(s.sha256)) : null,
      note: noteLine(ledger[s.sha256]),
    });
  }
  for (const [sha, rec] of Object.entries(manifest.files)) {
    if (scan.bySha.has(sha)) continue;
    rows.push({
      sha256: sha,
      sha12: short(sha),
      ext: rec.ext,
      pages: rec.pages,
      state: 'missing',
      items: rec.items,
      summary: `${describeItems(rec)} · файла нет в папке`,
      rel: null,
      also: [],
      inbox: null,
      note: noteLine(ledger[sha]),
    });
  }
  rememberPages(counted);
  const brokenLinks = rows.flatMap((r) => r.items.filter((it) => it.status === 'entry' && it.entry && !entries.has(it.entry)).map((it) => `${r.sha12} → ${it.entry}`));
  const issues = manifestIssues(manifest);

  if (asJson) {
    const notes = Object.fromEntries(rows.map((r) => [r.sha256, ledgerNotes(ledger[r.sha256])]).filter(([, n]) => n.length));
    console.log(JSON.stringify({ sourceDir, manifest: ctx.manifestFile, sources: rows, brokenLinks, issues, notes }, null, 2));
    return 0;
  }
  console.log(`${color.bold('Папка ачивок:')} ${sourceDir}`);
  console.log(color.dim(`${'sha12'.padEnd(12)}  ${'тип'.padEnd(4)} ${'стр'.padStart(3)}  статус`));
  for (const r of rows) {
    const where = r.rel ? color.dim(`  ${r.rel}${r.also.length ? ` (+${r.also.length} ${plural(r.also.length, 'копия', 'копии', 'копий')})` : ''}`) : '';
    const state = r.state === 'new' ? color.yellow(r.summary) : r.state === 'missing' ? color.red(r.summary) : r.items.some((it) => it.status === 'pending') ? color.cyan(r.summary) : r.summary;
    console.log(`${r.sha12}  ${r.ext.padEnd(4)} ${String(r.pages).padStart(3)}  ${state}${where}${r.note ? color.dim(`  « ${r.note} »`) : ''}`);
  }
  const count = (/** @type {(r: StatusRow) => boolean} */ f) => rows.filter(f).length;
  console.log('');
  console.log(
    `Всего: ${rows.length} · на сайте: ${count((r) => r.items.some((it) => it.status === 'entry'))} · ждут решения: ${count((r) => r.items.some((it) => it.status === 'pending'))} · скрыты: ${count((r) => r.items.length > 0 && r.items.every((it) => it.status === 'hidden'))} · новых: ${count((r) => r.state === 'new')} · нет в папке: ${count((r) => r.state === 'missing')}`,
  );
  for (const b of brokenLinks) console.log(color.red(`! в манифесте ссылка на несуществующую запись: ${b}`));
  for (const issue of issues) {
    console.log(color.red(`! ${short(issue.sha256)} ${issue.text} — так не бывает, реши ${issue.fix.length > 1 ? 'одной из команд' : 'командой'}:`));
    for (const f of issue.fix) console.log(color.dim(`    ${f}`));
  }
  return 0;
}

// ── manifest edits ────────────────────────────────────────────────────────────────────────

/**
 * --link / --hide: assigns pages of a source to an entry or hides them with a reason.
 * @param {Ctx} ctx
 * @param {string} target sha12 prefix or a path
 * @param {{ status: 'entry' | 'hidden', entry?: string, reason?: string, pages?: string, note?: string }} d
 */
async function cmdDecide(ctx, target, d) {
  const manifest = loadManifest(ctx.manifestFile);
  const sha = resolveSha(ctx, target, manifest);
  if (d.status === 'entry') {
    const id = /** @type {string} */ (d.entry);
    // exact, case-sensitive match: Windows would accept "TEST-A.md" for test-a.md, the site would not
    if (!entryIds(path.join(ctx.contentDir, 'achievements')).includes(id)) {
      throw new UserError(`Нет записи ${rel(path.join(ctx.contentDir, 'achievements', `${id}.md`))} (id — точно как имя файла, с учётом регистра) — сначала создай её, потом --link.`);
    }
  } else if (!REASONS.includes(/** @type {import('./lib/store.mjs').Reason} */ (d.reason))) {
    throw new UserError(`Неизвестная причина «${d.reason}». Можно: ${REASONS.join(', ')}.`);
  }
  // read the ledger before anything is written: a broken ledger must not leave a half-applied decision
  const ledger = d.note ? loadLedger() : null;

  let rec = manifest.files[sha];
  if (!rec) {
    const { ext, pages } = await describeSource(sha);
    rec = manifest.files[sha] = newRecord(ext, pages);
    console.log(color.dim(`${short(sha)} ещё не было в манифесте — добавил (${ext}, ${pages} стр.).`));
  }
  const pages = parsePages(d.pages ?? 'all', rec.pages);
  const warnings = applyDecision(rec, {
    status: d.status,
    pages,
    ...(d.entry ? { entry: d.entry } : {}),
    ...(d.reason ? { reason: /** @type {import('./lib/store.mjs').Reason} */ (d.reason) } : {}),
  });
  if (ledger && d.note) {
    addNote(ledger, sha, {
      date: today(),
      pages: formatPages(pages, rec.pages),
      status: d.status,
      ...(d.entry ? { entry: d.entry } : {}),
      ...(d.reason ? { reason: d.reason } : {}),
      text: d.note,
    });
  }
  saveManifest(ctx.manifestFile, manifest);
  if (ledger) saveLedger(ledger);

  const what = d.status === 'entry' ? `→ ${d.entry}` : `скрыто (${REASON_LABEL[/** @type {import('./lib/store.mjs').Reason} */ (d.reason)]})`;
  console.log(`${color.green('✓')} ${short(sha)}: ${pagesLabel(pages, rec.pages)} ${what}`);
  for (const w of warnings) console.log(color.yellow(`  ! ${w}`));
  console.log(color.dim(`  сейчас: ${describeItems(rec)}${d.note ? ` · заметка в ${rel(PRIVATE.ledger)}` : ''}`));
  return 0;
}

/**
 * --forget: drops a source from the manifest; the next sync sees it as new. Its private notes
 * stay in the ledger (history of decisions).
 * @param {Ctx} ctx
 * @param {string} target
 */
function cmdForget(ctx, target) {
  const manifest = loadManifest(ctx.manifestFile);
  const sha = resolveSha(ctx, target, manifest);
  if (!manifest.files[sha]) throw new UserError(`${short(sha)} нет в манифесте — забывать нечего.`);
  const was = describeItems(manifest.files[sha]);
  delete manifest.files[sha];
  saveManifest(ctx.manifestFile, manifest);
  const kept = ledgerNotes(loadLedger()[sha]).length;
  console.log(`${color.green('✓')} ${short(sha)} убран из манифеста (было: ${was}). Следующий npm run sync обработает его как новый.`);
  if (kept) console.log(color.dim(`  заметки (${kept}) остались в ${rel(PRIVATE.ledger)}.`));
  return 0;
}

/**
 * Ext and page count of a source that is not in the manifest yet (inbox meta, else the file).
 * A file that cannot be opened (PDF with a password, broken file) counts as one page, so it can
 * still be hidden — otherwise it would stay "new" and fail every `npm run sync`.
 * @param {string} sha
 */
async function describeSource(sha) {
  const meta = readMeta(inboxDirFor(sha));
  if (meta) return { ext: meta.ext, pages: meta.pages };
  const r = loadSourcesMap()[sha];
  if (!r) throw new UserError(`${short(sha)} не найден ни в инбоксе, ни в папке ачивок. Сначала npm run sync.`);
  const src = sourceFromRecord(sha, r);
  return { ext: src.ext, pages: src.pages ?? (await countPages(src).catch(() => 1)) };
}

/**
 * Turns a CLI target into a full SHA-256: a hex prefix (≥ 6 chars) of a known source, manifest
 * record or inbox folder — or a path to a file (absolute, from cwd, or inside the achievements folder).
 * @param {Ctx} ctx
 * @param {string} arg
 * @param {import('./lib/store.mjs').Manifest} manifest
 */
function resolveSha(ctx, arg, manifest) {
  const a = arg.trim();
  if (/^[0-9a-f]{6,64}$/i.test(a)) {
    const key = a.toLowerCase();
    const pool = new Set([...Object.keys(manifest.files), ...Object.keys(loadSourcesMap()), ...inboxShas()]);
    let hits = [...pool].filter((s) => s.startsWith(key));
    if (!hits.length) {
      // the private map may be stale (files added since the last run)
      const scan = indexSources(findSourceDir(ctx.sourceOpt));
      saveSourcesMap(scan.bySha);
      hits = [...scan.bySha.keys()].filter((s) => s.startsWith(key));
    }
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new UserError(`«${a}» подходит к ${hits.length} файлам — добавь символов хэша.`);
  }
  /** @type {string[]} */
  const paths = [path.resolve(a)];
  try {
    paths.push(path.join(findSourceDir(ctx.sourceOpt), a));
  } catch {
    // no achievements folder on this PC: only the cwd-relative path is tried
  }
  const file = paths.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!file) throw new UserError(`Не нашёл «${a}»: это не известный хэш и не путь к файлу.`);
  return hashFile(file);
}

/** Full hashes of inbox folders (from their meta.json). */
function inboxShas() {
  /** @type {string[]} */
  let names = [];
  try {
    names = fs.readdirSync(PRIVATE.inbox);
  } catch {
    return [];
  }
  return names.map((n) => readMeta(path.join(PRIVATE.inbox, n))?.sha256).filter((s) => typeof s === 'string');
}

// ── boxes ─────────────────────────────────────────────────────────────────────────────────

/**
 * Prints rows of a page (text layer and OCR) with page-relative boxes; with --grep prints
 * ready-to-paste `redact:` items for the matched text. Row text is always shown masked (as in
 * draft.md: what either reading of the page found) and never on a paste-ready line: those lines
 * end up in the public entry, and YAML comments are public too. --grep matches the raw text, so a
 * value seen on page-N.png can be searched, and the searched text is masked in the output as well
 * — it is usually the very value to hide, and the detector may not know it.
 * @param {Ctx} ctx
 * @param {string} target
 * @param {string | undefined} pageOpt
 * @param {string | undefined} grep
 */
function cmdBoxes(ctx, target, pageOpt, grep) {
  const sha = resolveSha(ctx, target, loadManifest(ctx.manifestFile));
  const dir = inboxDirFor(sha);
  const meta = readMeta(dir);
  if (!meta) throw new UserError(`В инбоксе нет ${short(sha)}. Сначала: npm run sync -- --scan-only --only ${short(sha)}`);
  const total = meta.sizes.length;
  const pages = pageOpt ? [Number(pageOpt)] : meta.sizes.map((_, i) => i + 1);
  if (pages.some((p) => !Number.isInteger(p) || p < 1 || p > total)) throw new UserError(`Страницы ${pageOpt} нет (всего ${total}).`);
  if (grep !== undefined && !grep.trim()) throw new UserError('--grep: нужен текст для поиска.');
  const needle = grep?.toLowerCase();
  const fmt = (/** @type {{ x: number, y: number, w: number, h: number }} */ b) => `x: ${b.x}, y: ${b.y}, w: ${b.w}, h: ${b.h}`;
  let hits = 0;
  for (const n of pages) {
    if (ocrAvailable() && !fs.existsSync(inboxFile(dir, 'ocr', n, 'json'))) {
      console.log(color.yellow(`стр. ${n}: OCR не выполнен — строк из OCR нет. Повтори: npm run sync -- --only ${short(sha)}`));
    }
    const readings = /** @type {const} */ ([
      ['текстовый слой', 'text'],
      ['OCR', 'ocr'],
    ]).flatMap(([label, kind]) => {
      const tp = readJson(inboxFile(dir, kind, n, 'json'), /** @type {TextPage | null} */ (null));
      // rows of a sideways page are read upright; boxes are always on the unturned page (as redact wants)
      return tp ? [{ label, rotation: tp.rotation, ...detectPage(tp, n, kind === 'text' ? 'textlayer' : 'ocr') }] : [];
    });
    // a value one reading found is masked in the other reading's rows as well
    const shared = sharedValueSpans(readings);
    readings.forEach(({ label, rotation, rows, spans, toPage }, k) => {
      console.log(color.bold(`стр. ${n} · ${label}${rotation ? ` · текст повёрнут, в записи rotate: ${rotation}` : ''}`));
      rows.forEach((row, r) => {
        const known = [...spans[r], ...shared[k][r]];
        if (!needle) {
          console.log(`  { ${fmt(toPage(row.box))} }  ${maskText(row, known)}`);
          return;
        }
        /** @type {import('./lib/detect.mjs').Span[]} */
        const found = [];
        const lower = row.text.toLowerCase();
        for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, i + needle.length)) {
          const box = spanBox(row, i, i + needle.length);
          if (!box) continue;
          found.push({ start: i, end: i + needle.length, kind: 'doc-number', masked: 'искомое', confidence: 1 });
          console.log(`  - { page: ${n}, ${fmt(toPage(box))}, kind: private }`);
        }
        if (!found.length) return;
        hits += found.length;
        console.log(color.dim(`      ↑ в строке: ${maskText(row, [...known, ...found])}`));
      });
    });
  }
  if (needle && hits) console.log(color.dim('В запись копируй только строки «- { … }» (строки «↑ в строке» — для тебя, в redact их нет).'));
  if (needle && !hits) console.log(color.yellow('Не найдено. Без --grep видно все строки с координатами (личное в них замаскировано).'));
  return 0;
}
