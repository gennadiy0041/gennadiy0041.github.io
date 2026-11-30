/**
 * Selection and formatting rules for the generated documents:
 *
 *   /resume/, /en/resume/      (ResumeDoc.astro) ── postbuild ──▶ /cv/gennadiy-kozlov-<lang>.pdf
 *   /og-card/<lang>-<key>/     (og/OgCard.astro) ── postbuild ──▶ /og/<lang>-<key>.png
 *
 * Everything is a pure function of the content collections (read through src/lib/data.ts), so the
 * PDF and the cards are rebuilt from the same data on every build. The caps keep the résumé within
 * two A4 pages with real-size content (50 achievements, 15 projects); whatever does not fit is
 * counted and linked to the site ("ещё N — на сайте").
 */
// @ts-expect-error -- `qrcode` ships without type declarations; `QrCodeApi` below types the one call we make.
import QRCode from 'qrcode';
import { groupOf, projectHref, type Achievement, type Profile, type Project, type getStats } from './data';
import { dateKey, fmtAchDate, fmtDate, loc, type Lang } from '../i18n';

type ProfileData = Profile['data'];
export type Contact = ProfileData['contacts'][number];
type Stats = Awaited<ReturnType<typeof getStats>>;

/**
 * Lengths of the printed lists. scripts/postbuild.mjs prints the CV with the full lists first and turns
 * to the shorter ones only when even the compact typography runs past two pages. Every list of unbounded
 * length is capped, so only very long texts can push the CV past two pages — postbuild then fails the
 * build. Education and skills are short and say the most per line: they keep their length, and
 * achievements and projects are dropped instead.
 */
export const LIST_LENGTHS = ['full', 'medium', 'short'] as const;
export type ListLength = (typeof LIST_LENGTHS)[number];

/** How many entries of a list each length prints. */
export const RESUME_LIMITS = {
  projects: { full: 6, medium: 4, short: 4 },
  wins: { full: 8, medium: 7, short: 6 },
  science: { full: 5, medium: 4, short: 3 },
  startup: { full: 5, medium: 3, short: 3 },
  learning: { full: 4, medium: 4, short: 2 },
  mobility: { full: 4, medium: 2, short: 2 },
  other: { full: 4, medium: 4, short: 2 },
  education: { full: 3, medium: 3, short: 3 },
  experience: { full: 4, medium: 4, short: 3 },
  /** skill groups */
  skills: { full: 6, medium: 6, short: 6 },
} as const satisfies Record<string, Record<ListLength, number>>;

/** Technologies printed per project. */
const STACK_LIMIT = 5;

/* ------------------------------------------------------------------ strings */

interface ResumeStrings {
  /** lower-case document noun, used in "<name> — резюме" */
  doc: string;
  kicker: string;
  location: string;
  projects: string;
  achievements: string;
  education: string;
  experience: string;
  skills: string;
  languages: string;
  updated: string;
  online: string;
  qr: string;
  more: (n: number) => string;
}

export const RESUME_T: Record<Lang, ResumeStrings> = {
  ru: {
    doc: 'резюме',
    kicker: 'Резюме',
    location: 'Город',
    projects: 'Проекты',
    achievements: 'Достижения',
    education: 'Образование',
    experience: 'Опыт',
    skills: 'Навыки',
    languages: 'Языки',
    updated: 'Обновлено',
    online: 'Все проекты, достижения и подтверждающие документы — на сайте.',
    qr: 'QR-код со ссылкой на сайт',
    more: (n) => `ещё ${n} — на сайте`,
  },
  en: {
    doc: 'CV',
    kicker: 'Curriculum vitae',
    location: 'Based in',
    projects: 'Projects',
    achievements: 'Achievements',
    education: 'Education',
    experience: 'Experience',
    skills: 'Skills',
    languages: 'Languages',
    updated: 'Updated',
    online: 'Every project, achievement and supporting document is on the site.',
    qr: 'QR code linking to the site',
    more: (n) => `${n} more on the site`,
  },
};

/** "Геннадий Козлов — резюме" — the <title>, which also becomes the PDF's Title metadata. */
export function resumeTitle(profile: ProfileData, lang: Lang): string {
  return `${loc(profile.name, lang)} — ${RESUME_T[lang].doc}`;
}

/* ------------------------------------------------------------------ numbers */

type PluralForms = { ru: readonly [one: string, few: string, many: string]; en: readonly [one: string, other: string] };

const PLURAL: Record<Lang, Intl.PluralRules> = { ru: new Intl.PluralRules('ru'), en: new Intl.PluralRules('en') };

export function plural(n: number, lang: Lang, forms: PluralForms): string {
  const category = PLURAL[lang].select(n);
  if (lang === 'ru') return forms.ru[category === 'one' ? 0 : category === 'few' ? 1 : 2];
  return forms.en[category === 'one' ? 0 : 1];
}

/**
 * Candidate headline numbers, most telling first; zeros are skipped. The labels say exactly what
 * getStats() counts: `podium` is "a prize, a place or a final" (content.config.ts), `science` every
 * conference and publication entry, whatever the result.
 */
const STAT_FORMS: ({ key: keyof Stats } & PluralForms)[] = [
  { key: 'achievements', ru: ['достижение', 'достижения', 'достижений'], en: ['achievement', 'achievements'] },
  { key: 'podium', ru: ['призовое место или финал', 'призовых места и финала', 'призовых мест и финалов'], en: ['podium or final', 'podiums & finals'] },
  { key: 'projects', ru: ['проект', 'проекта', 'проектов'], en: ['project', 'projects'] },
  { key: 'intl', ru: ['международное событие', 'международных события', 'международных событий'], en: ['international event', 'international events'] },
  { key: 'science', ru: ['конференция или публикация', 'конференции и публикации', 'конференций и публикаций'], en: ['conference or paper', 'conferences & papers'] },
  { key: 'startup', ru: ['хакатон или питч', 'хакатона и питча', 'хакатонов и питчей'], en: ['hackathon or pitch', 'hackathons & pitches'] },
  { key: 'docs', ru: ['подтверждающий документ', 'подтверждающих документа', 'подтверждающих документов'], en: ['supporting document', 'supporting documents'] },
];

export interface KeyNumber {
  key: keyof Stats;
  value: number;
  label: string;
}

/** The 3–4 numbers of the stats strip, computed by getStats() — nothing typed by hand. */
export function pickStats(stats: Stats, lang: Lang, max = 4): KeyNumber[] {
  return STAT_FORMS.filter((s) => stats[s.key] > 0)
    .slice(0, max)
    .map((s) => ({ key: s.key, value: stats[s.key], label: plural(stats[s.key], lang, s) }));
}

/* ------------------------------------------------------------------ caps */

export interface Capped<T> {
  /** entries of the full list, in print order; `kept` says which of them each length prints */
  items: T[];
  kept: Record<ListLength, ReadonlySet<T>>;
  total: number;
}

/** Keeps the head of a list ranked most important first. */
function cap<T>(ranked: readonly T[], limit: Record<ListLength, number>): Capped<T> {
  const head = (length: ListLength): ReadonlySet<T> => new Set(ranked.slice(0, limit[length]));
  return {
    items: ranked.slice(0, limit.full),
    kept: { full: head('full'), medium: head('medium'), short: head('short') },
    total: ranked.length,
  };
}

/** data-in of a printed element: the list lengths that show it, or `undefined` when all of them do. */
const dataIn = (lengths: readonly ListLength[]) => (lengths.length < LIST_LENGTHS.length ? lengths.join(' ') : undefined);

/** data-in of an entry of a capped list. */
export function printedIn<T>(list: Capped<T>, item: T): string | undefined {
  return dataIn(LIST_LENGTHS.filter((length) => list.kept[length].has(item)));
}

export interface RestNote {
  text: string;
  /** data-in: the list lengths that leave out this many entries */
  in?: string;
}

/** "ещё N — на сайте" under a capped list, one note per distinct N. */
export function restNotes<T>(list: Capped<T>, lang: Lang): RestNote[] {
  const lengthsByRest = Map.groupBy(LIST_LENGTHS, (length) => list.total - list.kept[length].size);
  lengthsByRest.delete(0);
  return [...lengthsByRest].map(([rest, lengths]) => ({ text: RESUME_T[lang].more(rest), in: dataIn(lengths) }));
}

/** Education, experience and skill groups, in the profile's own order (most important first). */
export function capProfileList<T>(list: readonly T[], key: 'education' | 'experience' | 'skills'): Capped<T> {
  return cap(list, RESUME_LIMITS[key]);
}

/* ------------------------------------------------------------------ texts */

const NBSP = ' ';

/**
 * Line-breaking glue for print (no-break spaces; the words stay as they are): a dash never starts a line,
 * initials stay with the surname and a number with its short unit ("5 км"), and in Russian a one- or
 * two-letter word ("и", "по", "им.") never ends a line.
 */
export function typeset(text: string, lang: Lang): string {
  const glued = text
    .replace(/ (?=[—–] )/g, NBSP)
    .replace(/(?<!\p{L})(\p{Lu}\.) (?=\p{Lu})/gu, `$1${NBSP}`)
    .replace(/(?<=\d) (?=\p{Ll}{1,2}(?!\p{L}))/gu, NBSP);
  return lang === 'ru' ? glued.replace(/(?<![\p{L}\p{N}-])(\p{Script=Cyrillic}{1,2}\.?) (?=\S)/gu, `$1${NBSP}`) : glued;
}

const words = (s: string): string[] => s.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * True when `whole` says every word of `part` in the same order, with other words in between or not: the title
 * "III место, направление IT — AQMOLA POWER 2024" already states the result "III место, IT".
 */
function mentions(whole: string, part: string): boolean {
  const wanted = words(part);
  let found = 0;
  for (const word of words(whole)) if (word === wanted[found]) found++;
  return wanted.length > 0 && found === wanted.length;
}

/**
 * `text` without the parts (split by `separator`) that `known` already says; a closing "(…)" does not make
 * a part new. "National Founder Cup · Шымкент" beside a title that names the cup → "Шымкент".
 */
function unsaid(text: string, separator: string, known: string): string {
  return text
    .split(separator)
    .filter((part) => !mentions(known, part.replace(/\s*\([^()]*\)$/, '')))
    .join(separator);
}

/* ------------------------------------------------------------------ projects */

/** Featured projects first, then the site's bento order (getProjects() already sorts by `order`; sort is stable). */
export function selectProjects(all: Project[]): Capped<Project> {
  return cap(
    [...all].sort((a, b) => Number(b.data.featured) - Number(a.data.featured)),
    RESUME_LIMITS.projects,
  );
}

export interface ProjectLine {
  id: string;
  name: string;
  tagline: string;
  /** period ("сентябрь–ноябрь 2026") or the short date ("05.2026") */
  when: string;
  /** what the result does not name already ("Шымкент" after "Финал National Founder Cup 2026") */
  event: string;
  /** result, or the status when there is no result yet */
  result: string;
  stack: string[];
  /** absolute URL of the project page on the site */
  href: string;
}

/**
 * Longest period printed in the date column. A longer one is a note rather than a date range
 * ("7–9 ноября 2026 — к онлайн-отбору; финал — 14 ноября"): the column prints the month instead.
 */
const PERIOD_MAX = 32;

export function projectLine(p: Project, lang: Lang, site: URL): ProjectLine {
  const d = p.data;
  const period = loc(d.period, lang);
  const result = loc(d.result, lang) || loc(d.status, lang);
  return {
    id: p.id,
    name: d.name,
    tagline: typeset(loc(d.tagline, lang), lang),
    when: period && period.length <= PERIOD_MAX ? period : fmtDate(d.date, lang, 'short'),
    event: typeset(unsaid(loc(d.event, lang), ', ', result), lang),
    result: typeset(result, lang),
    stack: d.stack.slice(0, STACK_LIMIT),
    href: new URL(projectHref(p, lang), site).href,
  };
}

/* ------------------------------------------------------------------ achievements */

/** Résumé groups, in print order. Podium entries (a prize, a place or a final) of any category are lifted into "wins". */
export const RESUME_GROUPS = ['wins', 'science', 'startup', 'learning', 'mobility', 'other'] as const;
export type ResumeGroupKey = (typeof RESUME_GROUPS)[number];

const GROUP_LABEL: Record<ResumeGroupKey, Record<Lang, string>> = {
  wins: { ru: 'Победы, призовые места и финалы', en: 'Wins, podiums & finals' },
  science: { ru: 'Конференции и публикации', en: 'Conferences & publications' },
  startup: { ru: 'Стартапы и хакатоны', en: 'Startups & hackathons' },
  learning: { ru: 'Курсы и сертификаты', en: 'Courses & certificates' },
  mobility: { ru: 'Гранты и мобильность', en: 'Grants & mobility' },
  other: { ru: 'Конкурсы и другое', en: 'Contests & more' },
};

/** Used to decide which entries survive the cap (never shown). */
const LEVEL_WEIGHT: Record<string, number> = {
  international: 7,
  national: 6,
  regional: 5,
  city: 4,
  university: 3,
  online: 3,
  unknown: 2,
  school: 1,
};

export function resumeGroupOf(a: Achievement): ResumeGroupKey {
  if (a.data.podium) return 'wins';
  const g = groupOf(a);
  return g === 'science' || g === 'startup' || g === 'learning' || g === 'mobility' ? g : 'other';
}

const newestFirst = (a: Achievement, b: Achievement) => dateKey(b.data.date).localeCompare(dateKey(a.data.date));

/** Featured first, then the level of the event, then the newest. */
const mostImportantFirst = (a: Achievement, b: Achievement) =>
  Number(b.data.featured) - Number(a.data.featured) ||
  (LEVEL_WEIGHT[b.data.level] ?? 0) - (LEVEL_WEIGHT[a.data.level] ?? 0) ||
  newestFirst(a, b);

export interface ResumeGroup extends Capped<Achievement> {
  key: ResumeGroupKey;
  label: string;
}

/** Non-empty groups in print order; each keeps its most important entries, listed newest first. */
export function groupAchievements(list: Achievement[], lang: Lang): ResumeGroup[] {
  return RESUME_GROUPS.map((key) => {
    const picked = cap(
      list.filter((a) => resumeGroupOf(a) === key).sort(mostImportantFirst),
      RESUME_LIMITS[key],
    );
    return { ...picked, items: [...picked.items].sort(newestFirst), key, label: GROUP_LABEL[key][lang] };
  }).filter((g) => g.total > 0);
}

export interface AchievementLine {
  id: string;
  /** "05.2026", "2024", or "≈ 2024" when the document prints no date and the year is inferred */
  date: string;
  title: string;
  /** where or from whom, as far as the title does not name it already */
  context: string;
  /** empty when the title already states it */
  result: string;
}

export function achievementLine(a: Achievement, lang: Lang): AchievementLine {
  const title = loc(a.data.title, lang);
  const result = loc(a.data.result, lang);
  // The venue or the issuer, whichever says it more briefly. The title already says what the event was, and
  // its official name (often 100+ characters) would repeat that at length: it is only a stand-in for both.
  const places = [a.data.venue, a.data.issuer].map((v) => loc(v, lang)).filter(Boolean);
  const [context = ''] = (places.length > 0 ? places : [loc(a.data.event, lang)])
    .map((place) => unsaid(place, ' · ', title))
    .filter(Boolean)
    .sort((x, y) => x.length - y.length);
  return {
    id: a.id,
    date: fmtAchDate(a.data.date, a.data.dateApprox, lang, 'short'),
    title: typeset(title, lang),
    context: typeset(context, lang),
    result: mentions(title, result) ? '' : typeset(result, lang),
  };
}

/* ------------------------------------------------------------------ profile */

/*
 * The site never shows a phone number or an address, so a contact is printed only when nothing about
 * it can be one: its kind does not name a phone, a number-based messenger or an address (any language,
 * any spelling: "Phone", "WhatsApp", "тел.", "Адрес"…), its URL neither dials nor messages a number
 * (tel:, sms:, wa.me, t.me/+<number>, …?phone=…), and neither its label nor its URL contains a
 * phone-shaped run of digits.
 */
const PRIVATE_KIND =
  /phone|mobile|whats\s*app|viber|signal|address|(?<!\p{L})(?:tel|sms|fax|тел)(?!\p{L})|телеф|мобил|сотов|ватсап|вотсап|вайбер|адрес|факс/iu;
const PRIVATE_URL =
  /^(?:tel|sms|smsto|mms|callto|whatsapp|viber|facetime(?:-audio)?|sgnl):|\/\/(?:[\w-]+\.)*(?:wa\.me|whatsapp\.com|viber\.click)(?:[/:?#]|$)|\/\/(?:www\.)?(?:t|telegram)\.me\/\+\d|signal\.me\/#p\/|[?&](?:phone|tel)=/i;

/**
 * True when `text` holds something shaped like a phone number: "+" and 7+ digits, 7+ digits grouped by
 * spaces, dots, dashes or brackets ("8 (701) 234-56-78", "234-56-78"), or 10+ digits in a row. Plain
 * runs of up to 9 digits pass — profile ids such as vk.com/id580123456 look like that.
 */
function hasPhoneNumber(text: string): boolean {
  for (const [run] of text.matchAll(/\+?[\s(]*\d(?:[\s().-]*\d)*/g)) {
    const digits = run.replace(/\D/g, '').length;
    const grouped = /\d[\s().-]+\d/.test(run);
    if (digits >= 10 || (digits >= 7 && (grouped || run.startsWith('+')))) return true;
  }
  return false;
}

function safeDecode(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

/** Why a contact must stay off the page (said in Russian for the build log), or `undefined` when it may be printed. */
export function privateContactReason(c: Contact): string | undefined {
  const url = safeDecode(c.url);
  if (PRIVATE_KIND.test(c.kind)) return `тип «${c.kind}» — это телефон, мессенджер по номеру или адрес`;
  if (PRIVATE_URL.test(url)) return 'ссылка звонит или пишет на номер телефона';
  if (hasPhoneNumber(c.label) || hasPhoneNumber(url)) return 'в подписи или ссылке есть номер телефона';
  return undefined;
}

/** Contacts already reported, so that every page printing the contact sheet warns only once per build. */
const reported = new Set<string>();

/** Public contacts, primary first. Left-out contacts are reported in the build log (never printed). */
export function publicContacts(profile: ProfileData): Contact[] {
  return profile.contacts
    .filter((c) => {
      const reason = privateContactReason(c);
      if (reason && !reported.has(c.url + c.label)) {
        reported.add(c.url + c.label);
        console.warn(`[резюме] контакт №${profile.contacts.indexOf(c) + 1} (${c.kind}) не печатается: ${reason}.`);
      }
      return !reason;
    })
    .sort((a, b) => Number(b.primary) - Number(a.primary));
}

/** Platform names by kind; the kind is free text in the profile, so common aliases are listed too. */
const KIND_NAME: Record<string, string> = {
  email: 'Email',
  'e-mail': 'Email',
  mail: 'Email',
  почта: 'Email',
  telegram: 'Telegram',
  tg: 'Telegram',
  телеграм: 'Telegram',
  github: 'GitHub',
  gitlab: 'GitLab',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  youtube: 'YouTube',
  x: 'X',
  twitter: 'X',
  vk: 'VK',
  вконтакте: 'VK',
  habr: 'Habr',
  kaggle: 'Kaggle',
  medium: 'Medium',
  website: 'Web',
  site: 'Web',
  web: 'Web',
  сайт: 'Web',
};

/**
 * Platform name printed as the contact's label ("Telegram"). Unknown kinds are capitalised as written,
 * except that the English CV prints a Cyrillic kind ("портфолио") as the neutral "Web".
 */
export function contactKind(c: Contact, lang: Lang): string {
  const kind = c.kind.trim();
  const known = KIND_NAME[kind.toLocaleLowerCase()];
  if (known) return known;
  if (lang === 'en' && /\p{Script=Cyrillic}/u.test(kind)) return 'Web';
  return kind.charAt(0).toLocaleUpperCase() + kind.slice(1);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The contact's label without a leading platform name that the sheet already prints beside it
 * ("Telegram · @handle" → "@handle").
 */
export function contactLabel(c: Contact, lang: Lang): string {
  const label = c.label.trim();
  for (const name of new Set([contactKind(c, lang), c.kind.trim()])) {
    const prefix = new RegExp(`^${escapeRegExp(name)}\\s*[·:|•—–-]\\s*(?=\\S)`, 'iu');
    if (name && prefix.test(label)) return label.replace(prefix, '');
  }
  return label;
}

/** "Обновлено" date (YYYY-MM-DD): the build date, as in the site footer — the CV is rebuilt with every content change. */
export function updatedOn(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * `period` is a single string in the schema ("2023 — н.в.", "2024 — ...", "— 2024"): print an open end
 * ("н. в." / "present") and an open start ("до 2024" / "until 2024") in the reader's language.
 */
const PRESENT_RE = /(?:по\s+)?(?:настоящее\s+время|н\.\s?в\.?)|\b(?:present|now|today)\b|(?<=[—–-]\s*)(?:\.{3}|…)\s*$/giu;
const PRESENT: Record<Lang, string> = { ru: 'н. в.', en: 'present' };
const UNTIL_RE = /^(?:\.{3}|…)?\s*[—–-]\s*(?=\d)/u;
const UNTIL: Record<Lang, string> = { ru: 'до ', en: 'until ' };

export function localizePeriod(period: string, lang: Lang): string {
  return period.trim().replace(UNTIL_RE, UNTIL[lang]).replace(PRESENT_RE, PRESENT[lang]);
}

/** "https://gennadiy0041.github.io/en/" -> "gennadiy0041.github.io/en" */
export function displayUrl(href: string): string {
  return href.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

/* ------------------------------------------------------------------ social cards */

/**
 * Home-card subtitle: the hero's typed phrases exactly as the hero prints them, after its "›" prompt
 * ("› строю AI-продукты / довожу стартапы до финала") — lower case, so the English ones do not read
 * as orders to the viewer — or the intro sentence when the profile has no phrases.
 */
export type HomeSubtitle = { phrases: string[] } | { intro: string };

export function homeSubtitle(profile: ProfileData, lang: Lang): HomeSubtitle | undefined {
  const phrases = profile.typed[lang].map((s) => s.trim()).filter(Boolean);
  if (phrases.length > 0) return { phrases };
  const intro = typeset(loc(profile.intro, lang), lang);
  return intro ? { intro } : undefined;
}

/* ------------------------------------------------------------------ QR */

interface QrCodeApi {
  toString(
    text: string,
    options: {
      type: 'svg';
      margin: number;
      errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H';
      color: { dark: string; light: string };
    },
  ): Promise<string>;
}

/**
 * Inline SVG QR code: ink modules on a transparent background, no quiet zone (the layout keeps
 * white space around it), sized by CSS. Hidden from assistive tech — the URL is printed beside it.
 */
export async function qrSvg(url: string, ink = '#0b0c0e'): Promise<string> {
  const svg = await (QRCode as QrCodeApi).toString(url, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'Q',
    color: { dark: ink, light: '#0000' },
  });
  return svg.trim().replace('<svg ', '<svg aria-hidden="true" focusable="false" ');
}
