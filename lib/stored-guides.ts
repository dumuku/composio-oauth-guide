import { cache } from "react";
import { getGuide } from "./guides";
import { reviewCached } from "./reliability";
import type { Guide } from "./schema";
import { isSimulation } from "./simulation-mode";
import type { Store } from "./store/store";
import { createSupabaseStore } from "./store/supabase";

// Opens guides, curated or generated. It cannot start any research.

export async function getStore(): Promise<Store | null> {
  if (process.env.NODE_ENV !== "production" && isSimulation) {
    return (await import("@/dev/simulation")).getSimulation().store;
  }
  return readStore(process.env);
}

export function readStore(env: Record<string, string | undefined>): Store | null {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SECRET_KEY?.trim();
  return url && key ? createSupabaseStore(url, key) : null;
}

/** Says what is wrong with the settings, without repeating any of them. */
export function findStoreProblem(
  env: Record<string, string | undefined>,
): string | null {
  const url = env.SUPABASE_URL?.trim() ?? "";
  const key = env.SUPABASE_SECRET_KEY?.trim() ?? "";
  if (!url || !key) return "Set SUPABASE_URL and SUPABASE_SECRET_KEY.";
  const address = URL.canParse(url) ? new URL(url) : null;
  if (address?.protocol !== "https:" || address.pathname !== "/") {
    return "Set SUPABASE_URL to https://YOUR-PROJECT-REF.supabase.co, without a path.";
  }
  return key.startsWith("sb_publishable_")
    ? "SUPABASE_SECRET_KEY holds the publishable key. Use the secret key."
    : null;
}

/** Curated guides come from files. Only other addresses ask the database. */
export const findGuide = cache(async (id: string): Promise<Guide | null> => {
  const curated = getGuide(id);
  if (curated) return curated;
  try {
    const saved = await (await getStore())?.getGuide(id);
    return saved ? reviewCached(saved) : null;
  } catch {
    // An unavailable database must not look like a broken site.
    return null;
  }
});
