// @ts-check
/**
 * Achievement entries: content/achievements/<id>.md (flat folder; files starting with "_" are
 * ignored, like the Astro glob loader does). Frontmatter is parsed with `yaml`; edits are made
 * as text insertions so comments and formatting of the file survive. fieldTexts / freeText read
 * any content file (projects too) for the leak checks of `npm run media`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Lexer, parse } from 'yaml';
import { UserError } from './util.mjs';

/** @typedef {{ page?: number, x: number, y: number, w: number, h: number, kind?: string }} RedactBox */
/** @typedef {{ x: number, y: number, w: number, h: number }} Crop */
/**
 * Fields `npm run media` reads (as written in the file: not validated yet).
 * @typedef {object} EntryData
 * @property {string} [image]
 * @property {{ sha256: string, pages?: string }[]} [source]
 * @property {RedactBox[]} [redact]
 * @property {RedactBox[]} [keep] candidates of `npm run sync` left visible on purpose (not painted)
 * @property {Crop} [crop]
 * @property {unknown} [rotate] clockwise turn of the published image: 0 | 90 | 180 | 270
 */
/** @typedef {{ id: string, file: string, data: EntryData }} Entry */

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
/** Frontmatter keys (at any depth) whose values are not text of the page: bookkeeping, boxes, image paths, the date. */
const NOT_SHOWN = new Set(['source', 'redact', 'keep', 'crop', 'date', 'image', 'photos', 'cover', 'src']);

/** @param {string} achievementsDir */
export function entryIds(achievementsDir) {
  let names = [];
  try {
    names = fs.readdirSync(achievementsDir);
  } catch {
    return [];
  }
  return names
    .filter((n) => n.endsWith('.md') && !n.startsWith('_'))
    .map((n) => n.slice(0, -3))
    .sort();
}

/**
 * @param {string} achievementsDir
 * @param {string} id
 * @returns {Entry}
 */
export function readEntry(achievementsDir, id) {
  const file = path.join(achievementsDir, `${id}.md`);
  const data = parseFrontmatter(`${id}.md`, fs.readFileSync(file, 'utf8'));
  if (!data) throw new UserError(`${id}.md: нет frontmatter между строками ---`);
  return { id, file, data: /** @type {EntryData} */ (data) };
}

/**
 * The frontmatter of a markdown file as an object (null: the file has none).
 * @param {string} name file name for messages
 * @param {string} text
 * @returns {Record<string, unknown> | null}
 */
function parseFrontmatter(name, text) {
  const m = FRONTMATTER.exec(text);
  if (!m) return null;
  let data;
  try {
    data = parse(m[1]) ?? {};
  } catch (e) {
    throw new UserError(`${name}: YAML не читается — ${/** @type {Error} */ (e).message.split('\n')[0]}`);
  }
  if (typeof data !== 'object' || Array.isArray(data)) throw new UserError(`${name}: frontmatter должен быть объектом`);
  return data;
}

/**
 * String values of a markdown file's frontmatter that the site shows (titles, descriptions,
 * links…), each with its place: "description.ru", "links#2.url" (list items counted from 1).
 * Sources, boxes, image paths (`src` of gallery items too) and the date are left out.
 * @param {string} file
 * @param {string} text
 * @returns {{ field: string, value: string }[]}
 */
export function fieldTexts(file, text) {
  /** @type {{ field: string, value: string }[]} */
  const out = [];
  /** @param {unknown} v @param {string} field */
  const walk = (v, field) => {
    if (typeof v === 'string') out.push({ field, value: v });
    else if (Array.isArray(v)) v.forEach((item, i) => walk(item, `${field}#${i + 1}`));
    else if (v && typeof v === 'object') {
      for (const [key, item] of Object.entries(v)) if (!NOT_SHOWN.has(key)) walk(item, field ? `${field}.${key}` : key);
    }
  };
  walk(parseFrontmatter(path.basename(file), text), '');
  return out;
}

/**
 * Text of a content file that is committed as it is but is not a field of the page: YAML comments
 * (the frontmatter of a .md, a whole .yaml) and the lines of the markdown body. Comments are found
 * with the YAML lexer, so a "#" inside a quoted value is not taken for one.
 * @param {string} file
 * @param {string} text
 * @returns {{ comments: string[], body: string[] }}
 */
export function freeText(file, text) {
  const yamlFile = /\.ya?ml$/i.test(file);
  const m = yamlFile ? null : FRONTMATTER.exec(text);
  const yaml = yamlFile ? text : (m?.[1] ?? '');
  const body = yamlFile ? '' : m ? text.slice(m.index + m[0].length) : text;
  return {
    comments: [...new Lexer().lex(yaml)].filter((t) => t.startsWith('#')).map((t) => t.slice(1).trim()),
    body: body.split(/\r?\n/).filter((l) => l.trim()),
  };
}

/**
 * Adds `image: <value>` as the last frontmatter line, keeping everything else byte-for-byte.
 * @param {string} file
 * @param {string} value
 */
export function addImageField(file, value) {
  const text = fs.readFileSync(file, 'utf8');
  const m = FRONTMATTER.exec(text);
  if (!m) throw new UserError(`${path.basename(file)}: нет frontmatter`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const opening = /^\uFEFF?---\r?\n/.exec(m[0])?.[0].length ?? 0;
  const insertAt = m.index + opening + m[1].length;
  fs.writeFileSync(file, `${text.slice(0, insertAt)}${eol}image: ${value}${text.slice(insertAt)}`);
}
