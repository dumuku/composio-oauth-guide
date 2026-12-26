// Matches what a developer typed against the library. A match must be exact.
// Anything merely related is offered as a choice, so similar products are
// never merged and paid research never starts for an app we may already have.

export type AppEntry = {
  id: string;
  name: string;
  aliases: string[];
  domains: string[];
};

/** What to look up or research. Websites are reduced to their domain. */
export type AppQuery = { kind: "name" | "domain"; value: string };

export type MatchResult =
  | { status: "invalid" }
  | { status: "match"; id: string }
  | { status: "choose"; ids: string[]; query: AppQuery }
  | { status: "miss"; query: AppQuery };

const MAX_LENGTH = 200;
const WEBSITE = /^(https?:\/\/)?[^\s/?#]+\.[^\s/?#.]+([/?#].*)?$/i;
const PUBLIC_DOMAIN = /^([a-z0-9-]+\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/;
/** Endings of private networks. No public app has an address there. */
const PRIVATE_ENDING =
  /\.(?:local|localhost|localdomain|internal|intranet|private|lan|home|corp|arpa|onion|test|invalid)$/;

/** False for IP addresses, single names and hosts in private networks. */
export function isPublicDomain(host: string): boolean {
  return PUBLIC_DOMAIN.test(host) && !PRIVATE_ENDING.test(host);
}

function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();
}

/**
 * Keeps only the domain of a website, which drops any path, query, fragment,
 * port or embedded credentials.
 */
export function readQuery(input: string): AppQuery | null {
  const trimmed = input.normalize("NFKC").trim();
  if (trimmed === "" || trimmed.length > MAX_LENGTH) return null;

  const isWebsite = WEBSITE.test(trimmed);
  if (!isWebsite && trimmed.includes("://")) return null;
  if (isWebsite) {
    const hasScheme = /^https?:\/\//i.test(trimmed);
    const address = hasScheme ? trimmed : `https://${trimmed}`;
    if (!URL.canParse(address)) return null;
    const host = new URL(address).hostname.replace(/^www\.|\.$/g, "");
    return isPublicDomain(host) ? { kind: "domain", value: host } : null;
  }

  const name = normalizeName(trimmed);
  return name === "" ? null : { kind: "name", value: name };
}

export function findApp(input: string, library: AppEntry[]): MatchResult {
  const query = readQuery(input);
  if (query === null) return { status: "invalid" };

  // Check names for websites too: some products are called "something.com".
  const exact = library.filter(
    (app) =>
      app.domains.includes(query.value) ||
      [app.name, ...app.aliases].some(
        (name) => normalizeName(name) === normalizeName(query.value),
      ),
  );
  if (exact.length === 1) return { status: "match", id: exact[0].id };

  const candidates =
    exact.length > 1
      ? exact
      : library.filter(
          (app) =>
            query.kind === "domain" &&
            app.domains.some(
              (domain) =>
                query.value.endsWith(`.${domain}`) ||
                domain.endsWith(`.${query.value}`),
            ),
        );
  return candidates.length > 0
    ? { status: "choose", ids: candidates.map((app) => app.id), query }
    : { status: "miss", query };
}

/**
 * Lists apps to offer while someone is still typing, best match first. These
 * are only suggestions: a partial match never opens or researches anything.
 */
export function suggestApps(input: string, library: AppEntry[]): string[] {
  const text = input.normalize("NFKC").trim().slice(0, MAX_LENGTH);
  const name = normalizeName(text);
  const host = text
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
  if (name === "" || host === "") return [];

  const rank = ({ name: appName, aliases, domains }: AppEntry) => {
    const names = [appName, ...aliases].map(normalizeName);
    if (names.some((item) => item.startsWith(name))) return 0;
    if (domains.some((domain) => domain.startsWith(host))) return 1;
    if (names.some((item) => item.includes(` ${name}`))) return 2;
    // One or two letters appear somewhere in almost every name.
    return name.length > 2 && names.some((item) => item.includes(name)) ? 3 : 4;
  };
  return library
    .map((app) => ({ app, rank: rank(app) }))
    .filter((item) => item.rank < 4)
    .sort((a, b) => a.rank - b.rank || (a.app.name < b.app.name ? -1 : 1))
    .map((item) => item.app.id);
}
