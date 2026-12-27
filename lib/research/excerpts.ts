// Turns the text of public pages into short excerpts for a prompt. Plain code
// does this, so it costs no request. It only leaves things out. It never
// rewrites a sentence, because claims are checked against the same text later.

type Text = { url: string; text: string };

/** Links to places where a developer does something. All others lose their address. */
const DESTINATION =
  /console|portal|dashboard|settings|\/apps?\b|app-management|my-?apps|integrations|developers?\//i;
const REFERENCE = /\/(?:docs?|reference|help|guides?|blog)\//i;

/** Far more than any documentation page. Nothing beyond it is read. */
const MAX_PAGE_CHARACTERS = 400_000;

/** Removes markup that carries no information, such as images and rulers. */
export function cleanPage(text: string): string {
  return (
    text
      .slice(0, MAX_PAGE_CHARACTERS)
      // Escaped names would not match: "notes\_all:read" means "notes_all:read".
      .replace(/\\([_*[\]()#+\-.!<>|`~])/g, "$1")
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&")
      // Short, closed groups only. Otherwise a page of brackets takes minutes.
      .replace(/!\[[^\[\]]{0,300}\]\([^()]{0,1000}\)/g, "")
      .replace(/\[\s{0,9}\]\([^()]{0,1000}\)/g, "")
      .replace(/\[([^\[\]]{0,300})\]\(([^()\s]{0,1000})[^()]{0,300}\)/g, (_, label: string, url: string) =>
        DESTINATION.test(url) && !REFERENCE.test(url)
          ? `[${label}](${url.replace(/[?#].*/, "")})`
          : label,
      )
      .replace(/[-=_*]{4,}/g, "---")
      .replace(/(\|\s*:?-+:?\s*)+\|?/g, "|")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

const PART_CHARACTERS = 900;

/** Paragraphs, each with its heading. Long ones are cut between sentences. */
function split(text: string): string[] {
  const parts: string[] = [];
  let heading = "";
  for (const piece of text.split(/\n{2,}|(?=\n#{1,6} )|(?= #{2,6} )/)) {
    let part = piece.trim();
    if (!part) continue;
    if (/^#{1,6} [^\n]{0,120}$/.test(part)) {
      heading = part;
      continue;
    }
    if (heading) part = `${heading}\n${part}`;
    heading = "";
    let current = "";
    for (const sentence of part.split(/(?<=\n)|(?<=[.!?|]) (?=[A-Z#|>*])/)) {
      // Some pages arrive as one line without a single full stop.
      for (const run of sentence.match(/[\s\S]{1,900}(?:\s|$)|[\s\S]{1,900}/g) ?? []) {
        if (current && current.length + run.length > PART_CHARACTERS) {
          parts.push(current.trim());
          current = "";
        }
        current += (current && !/\s$/.test(current) ? " " : "") + run;
      }
    }
    if (current.trim()) parts.push(current.trim());
  }
  return parts;
}

/** What a setup guide needs, by how rarely a page says it. */
const TOPICS: [RegExp, number][] = [
  [/\b(?:business days?|\d+[-– ]*(?:to )?\d* ?(?:days|weeks|hours))\b/i, 4],
  [
    /\b(?:register|create|creating|new) (?:an? |your |a new )?(?:\w+ )?(?:app|application|integration|connection|client)\b|app (?:management )?console|developer (?:console|portal|tools)/i,
    4,
  ],
  [/\b(?:submi\w+|review(?:ed|s)?|approval|approved?|verification|verified)\b/i, 3],
  [
    /\b(?:sandbox|production|development (?:mode|status)|unlisted|marketplace|publish\w*|distribut\w*|public (?:app|integration|connection))\b/i,
    3,
  ],
  [/redirect[ _]ur[il]s?|callback url/i, 3],
  // Who may use the API, and for what.
  [/\b(?:may not|must not|prohibit\w*|not (?:permitted|allowed))\b/i, 3],
  [
    /\b(?:admin(?:istrator)?s?|workspace owners?|organization owners?|(?:paid|pro|business|enterprise|free|starter) (?:and \w+ )?(?:plans?|tiers?|accounts?|subscriptions?)|subscriptions?)\b/i,
    3,
  ],
  [/\b(?:limit(?:ed|s)?|up to|at most|maximum)\b[^.]{0,40}\d/i, 2],
  [/\boauth\b/i, 1],
  // A name such as "notes:read" next to a word about access.
  [/\b[a-z][a-z_]+(?:[:.][a-z_]+)+\b(?=[\s\S]*(?:scope|permission|grant|read|write))/i, 3],
  [/\bscopes?\b/i, 2],
  [/\b(?:permission|consent|granted?|denied|invalid_scope|insufficient)\b/i, 1],
  [/refresh token|access token|token (?:expir|life)/i, 1],
];

function rate(part: string): number {
  const topics = TOPICS.reduce(
    (sum, [topic, weight]) => sum + (topic.test(part) ? weight : 0),
    0,
  );
  const code = (part.match(/[{}"`\\]|curl|https?:/g) ?? []).length / part.length;
  const length = Math.sqrt(Math.max(part.length, 250) / 400);
  return (topics * (code > 0.04 ? 0.4 : 1)) / length;
}

const WORDS_IN_A_ROW = 6;
/** Of a page this short, everything is worth its few characters. */
const SHORT_PAGE_CHARACTERS = 2_000;

const readNumbers = (text: string) => text.match(/\d+/g) ?? [];

/**
 * Chooses the parts of all pages together, so that one long page cannot push
 * out the others, and text that several pages repeat is sent only once. The
 * best part of each page always stays.
 */
export function chooseExcerpts(
  pages: Text[],
  { total, perPage }: { total: number; perPage: number },
): Map<string, string> {
  const seen = new Set<string>();
  const numbers = new Set<string>();
  const parts = pages.flatMap(({ url, text }) =>
    split(text).flatMap((part, index) => {
      const words = part.toLowerCase().replace(/[^\p{L}\p{N}:.]+/gu, " ").trim().split(" ");
      const runs = words
        .slice(0, Math.max(1, words.length - WORDS_IN_A_ROW + 1))
        .map((_, start) => words.slice(start, start + WORDS_IN_A_ROW).join(" "));
      const known = runs.filter((run) => seen.has(run)).length;
      // The same sentence with another number is a conflict, not a repetition.
      const hasNewNumber = readNumbers(part).some((number) => !numbers.has(number));
      const isRepeated = known === runs.length || (known / runs.length > 0.6 && !hasNewNumber);
      if (part.length < 15 || isRepeated) return [];
      for (const run of runs) seen.add(run);
      for (const number of readNumbers(part)) numbers.add(number);
      // The beginning says what the page is about.
      const score = rate(part) + (index === 0 ? 1.5 : 0);
      const isShort = text.length <= SHORT_PAGE_CHARACTERS;
      return [{ url, index, part, score: isShort ? Math.max(LOWEST_SCORE, score) : score }];
    }),
  );
  const ranked = parts.sort((a, b) => b.score - a.score || a.index - b.index);
  const best = new Set(pages.map(({ url }) => ranked.find((item) => item.url === url)));
  const used = new Map<string, number>();
  let length = 0;
  const kept = [...ranked.filter((item) => best.has(item)), ...ranked].filter((item, at, all) => {
    if (all.indexOf(item) !== at || (item.score < LOWEST_SCORE && !best.has(item))) return false;
    const added = item.part.length + GAP.length;
    const onPage = used.get(item.url) ?? 0;
    if (length + added > total || onPage + added > perPage) return false;
    length += added;
    used.set(item.url, onPage + added);
    return true;
  });
  return new Map(
    pages.map(({ url }) => {
      const own = kept.filter((item) => item.url === url).sort((a, b) => a.index - b.index);
      return [
        url,
        own
          .map(({ part, index }, at) =>
            at > 0 && index > own[at - 1].index + 1 ? `[...]\n${part}` : part,
          )
          .join("\n"),
      ];
    }),
  );
}

const LOWEST_SCORE = 0.8;
const GAP = "[...]\n\n";

const LOCALE =
  /^(?:ar|cs|da|de|el|en|es|fi|fr|he|hu|id|it|ja|ko|nb|nl|no|pl|pt|ro|ru|sv|th|tr|uk|vi|zh)(?:[-_][a-z]{2,4})?$/i;

/** The same address without a language, so translations count as one page. */
export function withoutLanguage(address: string): string {
  const [host, ...path] = address.split("/");
  return [host, ...path.filter((part) => !LOCALE.test(part))].join("/");
}

export function isTranslation(url: string): boolean {
  return new URL(url).pathname
    .split("/")
    .some((part) => LOCALE.test(part) && !/^en/i.test(part));
}
