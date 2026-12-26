import github from "@/guides/github.json";
import gmail from "@/guides/gmail.json";
import shopify from "@/guides/shopify.json";
import slack from "@/guides/slack.json";
import { finalizeGuide } from "./assessment";
import type { AppEntry } from "./match";
import type { Guide } from "./schema";

/**
 * The curated guides. They are files in this repository, so they work without
 * a database, a model or a search service. The files hold facts only: ratings
 * are computed here, and an invalid guide stops the build.
 *
 * Adding a guide to this list also adds it to the homepage and the search.
 */
export const curatedGuides: Guide[] = [slack, github, gmail, shopify].map(finalizeGuide);

export function getGuide(id: string): Guide | null {
  return curatedGuides.find((guide) => guide.app.id === id) ?? null;
}

/** What the search needs to know about an app. Small enough for the browser. */
export type LibraryApp = AppEntry & {
  category: string | null;
  logo: string | null;
};

export const libraryApps: LibraryApp[] = curatedGuides.map(({ app }) => ({
  id: app.id,
  name: app.name,
  aliases: app.aliases,
  domains: app.domains,
  category: app.category ?? null,
  logo: app.logo ?? null,
}));
