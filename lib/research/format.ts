import { z } from "zod";

// Writes a format for a prompt as short type definitions. The same format as a
// JSON schema is five times as long. Nothing is lost: every answer still goes
// through the complete Zod schema.

type Schema = Record<string, unknown>;

export function describeTypes(format: z.ZodType): string {
  const { $defs = {}, ...main } = z.toJSONSchema(format, { reused: "ref" }) as Schema & {
    $defs?: Record<string, Schema>;
  };
  const names = nameShared(main, $defs);

  const write = (schema: Schema): string => {
    if (typeof schema.$ref === "string") {
      const key = schema.$ref.split("/").pop() ?? "";
      return names.get(key) ?? write($defs[key]);
    }
    if (schema.const !== undefined) return JSON.stringify(schema.const);
    if (Array.isArray(schema.enum)) return schema.enum.map((v) => JSON.stringify(v)).join("|");
    const choices = (schema.anyOf ?? schema.oneOf) as Schema[] | undefined;
    if (choices) return choices.map(write).join("|");
    if (schema.type === "array") {
      const item = write((schema.items ?? {}) as Schema);
      const { minItems: min, maxItems: max } = schema;
      const size = min || max ? ` /* ${min ?? 0} to ${max ?? "any"} items */` : "";
      return `${/\|/.test(item) && !item.startsWith("{") ? `(${item})` : item}[]${size}`;
    }
    if (schema.type === "object") {
      const required = new Set((schema.required ?? []) as string[]);
      return `{${Object.entries((schema.properties ?? {}) as Record<string, Schema>)
        // Quoted, because a model copies the names as it sees them.
        .map(([key, value]) => `"${key}"${required.has(key) ? "" : "?"}:${write(value)}`)
        .join(",")}}`;
    }
    if (schema.type === "string") {
      if (schema.format === "uri") return "https_url";
      return String(schema.pattern ?? "").startsWith("^[a-z0-9]+(-") ? "id" : "string";
    }
    return schema.type ? String(schema.type) : "any JSON value";
  };

  return [
    ...[...names].map(([key, name]) => `type ${name} = ${write($defs[key])}`),
    `type Answer = ${write(main)}`,
  ].join("\n");
}

/** Names that say more than the first field that happens to use the object. */
const NAMES: Record<string, string> = {
  "text,evidence": "Claim",
  "min,max,label,basis,refs": "Time",
};

/** Other shared objects are named after the first field that uses them. */
function nameShared(main: Schema, defs: Record<string, Schema>): Map<string, string> {
  const names = new Map<string, string>();
  const visit = (value: unknown, field: string) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item, field));
    if (value === null || typeof value !== "object") return;
    const { $ref, properties, ...rest } = value as Schema;
    if (typeof $ref === "string") {
      const key = $ref.split("/").pop() ?? "";
      const isComplex = JSON.stringify(defs[key]).length > 90;
      if (names.has(key) || !isComplex) return;
      const fields = Object.keys((defs[key].properties ?? {}) as Schema).join();
      const base = NAMES[fields] ?? field.charAt(0).toUpperCase() + field.slice(1);
      let name = base;
      for (let n = 2; [...names.values()].includes(name); n += 1) name = `${base}${n}`;
      names.set(key, name);
      return visit(defs[key], field);
    }
    for (const [key, child] of Object.entries((properties ?? {}) as Schema)) visit(child, key);
    for (const child of Object.values(rest)) visit(child, field);
  };
  visit(main, "answer");
  return names;
}
