import { z } from "zod";
import type { Category, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ValidationError } from "../../lib/errors";

/** Shape of each entry in categories.questions (see schema.prisma). */
const questionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["text", "number", "select", "boolean"]),
  options: z.array(z.string()).optional(),
  required: z.boolean().optional(),
});
export type CategoryQuestion = z.infer<typeof questionSchema>;

export interface CategoryDto {
  id: string;
  name: string;
  icon: string | null;
  questions: CategoryQuestion[];
  /** Country codes it's offered in; empty = everywhere. */
  countries: string[];
}

function toDto(category: Category): CategoryDto {
  // A malformed questions value (edited by hand in Supabase) shouldn't break
  // the whole list — drop the bad entries.
  const raw = Array.isArray(category.questions) ? category.questions : [];
  const questions = raw.flatMap((q) => {
    const parsed = questionSchema.safeParse(q);
    return parsed.success ? [parsed.data] : [];
  });
  return { id: category.id, name: category.name, icon: category.icon, questions, countries: category.countries };
}

// Categories change rarely; a short in-memory cache saves a query on every
// job post / profile save. Edits in Supabase show up within a minute.
let cache: { at: number; byId: Map<string, CategoryDto>; list: CategoryDto[] } | null = null;
const CACHE_MS = 60_000;

async function load() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const rows = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  const list = rows.map(toDto);
  cache = { at: Date.now(), list, byId: new Map(list.map((c) => [c.id, c])) };
  return cache;
}

/** Every active category, or only those offered in [country]. */
export async function listCategories(country?: string) {
  const { list } = await load();
  if (!country) return list;
  return list.filter((c) => c.countries.length === 0 || c.countries.includes(country.toUpperCase()));
}

/** An active category, or a 400 naming the bad id. */
export async function getActiveCategory(id: string) {
  const category = (await load()).byId.get(id);
  if (!category) throw new ValidationError(`Unknown category: ${id}`);
  return category;
}

/**
 * Checks a worker's answers against the category's questions: required ones
 * present, types right, select values among the options. Unknown keys are
 * dropped so stale app versions can't store junk.
 */
export function validateAnswers(
  category: CategoryDto,
  answers: Record<string, unknown> | undefined,
): Prisma.InputJsonObject {
  const input = answers ?? {};
  const clean: Record<string, string | number | boolean> = {};

  for (const q of category.questions) {
    const value = input[q.key];
    const missing = value === undefined || value === null || value === "";
    if (missing) {
      if (q.required) throw new ValidationError(`${category.name}: "${q.label}" is required`);
      continue;
    }
    const ok =
      (q.type === "text" && typeof value === "string" && value.trim().length <= 500) ||
      (q.type === "number" && typeof value === "number" && Number.isFinite(value)) ||
      (q.type === "boolean" && typeof value === "boolean") ||
      (q.type === "select" && typeof value === "string" && (q.options ?? []).includes(value));
    if (!ok) throw new ValidationError(`${category.name}: invalid answer for "${q.label}"`);
    clean[q.key] = typeof value === "string" ? value.trim() : (value as number | boolean);
  }
  return clean;
}
