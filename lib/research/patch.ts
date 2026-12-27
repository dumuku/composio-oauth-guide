import { z } from "zod";

// The one correction of a guide. The model sees only the parts that failed and
// returns only the changed values. The complete guide is then checked again.

export const patchSchema = z.strictObject({
  changes: z
    .array(z.strictObject({ path: z.string().min(1), value: z.unknown() }))
    .min(1)
    .max(40),
});

type Json = Record<string, unknown>;

/** "guide.steps.3.location: Required" is about ["steps", "3", "location"]. */
function readPath(text: string): string[] {
  return text.replace(/^guide\./, "").split(/[.[\]]+/).filter(Boolean);
}

/**
 * The parts of the guide that the problems are about, by their path. Null if a
 * problem names no part. Then only a complete new answer can help.
 */
export function findFailedParts(
  answer: string,
  problems: string[],
): Record<string, unknown> | null {
  let guide: Json;
  try {
    guide = JSON.parse(answer).guide;
  } catch {
    return null;
  }
  if (!guide || typeof guide !== "object") return null;
  const parts: Record<string, unknown> = {};
  for (const problem of problems) {
    const path = readPath(problem.slice(0, Math.max(0, problem.indexOf(":"))));
    if (path.length === 0 || !Object.hasOwn(guide, path[0])) return null;
    const [field, item] = path;
    const value = guide[field];
    if (item !== undefined && value !== null && typeof value === "object" && Object.hasOwn(value, item)) {
      parts[`${field}.${item}`] = (value as Json)[item];
    } else {
      parts[field] = value;
    }
  }
  return Object.keys(parts).length > 0 ? parts : null;
}

/** Returns null if the changes do not fit the guide. */
export function applyPatch(answer: string, patch: string): string | null {
  try {
    const value: unknown = JSON.parse(patch);
    const { changes } = patchSchema.parse(Array.isArray(value) ? { changes: value } : value);
    const { guide, ...rest } = JSON.parse(answer);
    for (const { path, value } of changes) {
      const keys = readPath(path);
      const last = keys.pop();
      if (last === undefined || !Object.hasOwn(guide, keys[0] ?? last)) return null;
      // Own fields only. "__proto__" would lead out of the guide.
      const parent = keys.reduce(
        (node, key) => (node && Object.hasOwn(node, key) ? node[key] : null),
        guide,
      );
      if (parent === null || typeof parent !== "object") return null;
      if (Array.isArray(parent) ? !(/^\d+$/.test(last) && Number(last) <= parent.length) : !Object.hasOwn(parent, last)) {
        return null;
      }
      parent[last] = value;
    }
    return JSON.stringify({ ...rest, guide });
  } catch {
    return null;
  }
}
