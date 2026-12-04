import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NutritionDayInput } from "./nutrition";

/*
 * The upsert against a real Postgres: PGlite in this process, served on a local port so
 * lib/db.ts's postgres.js client talks to it exactly as it talks to Neon. Proves the
 * `on conflict` really overwrites instead of duplicating, which a mocked query can't.
 */

const PORT = 54_000 + Math.floor(Math.random() * 1_000);
const USER = "00000000-0000-4000-8000-000000000001";

let pg: PGlite;
let server: PGLiteSocketServer;
let queries: typeof import("./queries");

const day = (date: string, calories: number, extra: Partial<NutritionDayInput> = {}): NutritionDayInput => ({
  date,
  calories,
  protein_g: 150,
  carbs_g: 200,
  fat_g: 70,
  source: "apple_health",
  ...extra,
});

async function rows() {
  const { rows } = await pg.query<{ local_date: string; calories: string; protein_g: string | null; source: string; received_at: Date; updated_at: Date }>(
    "select local_date::text, calories::text, protein_g::text, source, received_at, updated_at from daily_nutrition order by local_date",
  );
  return rows;
}

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec(readFileSync("db/schema.sql", "utf8"));
  // The migration must be safe to re-run over a schema that already has its tables.
  await pg.exec(readFileSync("db/migrations/020-nutrition.sql", "utf8"));
  await pg.query("insert into profiles (id, display_name) values ($1, 'Test')", [USER]);
  server = new PGLiteSocketServer({ db: pg, port: PORT, host: "127.0.0.1" });
  await server.start();
  process.env.DATABASE_URL = `postgres://postgres:postgres@localhost:${PORT}/postgres?sslmode=disable`;
  queries = await import("./queries");
}, 30_000);

afterAll(async () => {
  const { db } = await import("@/lib/db");
  await db().end();
  await server.stop();
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("delete from daily_nutrition");
});

describe("upsertNutritionDays", () => {
  it("overwrites a re-sent date instead of adding a second row, keeping received_at", async () => {
    await queries.upsertNutritionDays(USER, [day("2026-11-30", 1400, { protein_g: 90 })]);
    const [first] = await rows();
    await new Promise((r) => setTimeout(r, 10));

    await queries.upsertNutritionDays(USER, [day("2026-11-30", 2150.5, { protein_g: null, source: "macrofactor" })]);
    const after = await rows();

    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ local_date: "2026-11-30", calories: "2150.5", protein_g: null, source: "macrofactor" });
    expect(after[0].received_at).toEqual(first.received_at);
    expect(after[0].updated_at.getTime()).toBeGreaterThan(first.updated_at.getTime());
  });

  it("keeps one row per day across a 30-day backfill and an overlapping nightly resend", async () => {
    const backfill = Array.from({ length: 30 }, (_, i) => day(`2026-11-${String(i + 1).padStart(2, "0")}`, 2000 + i));
    await queries.upsertNutritionDays(USER, backfill);
    await queries.upsertNutritionDays(USER, backfill); // the backfill run twice by mistake
    await queries.upsertNutritionDays(USER, [day("2026-11-30", 2500), day("2026-12-01", 1900)]);

    const stored = await rows();
    expect(stored).toHaveLength(31);
    expect(stored.find((r) => r.local_date === "2026-11-29")?.calories).toBe("2028.0");
    expect(stored.find((r) => r.local_date === "2026-11-30")?.calories).toBe("2500.0");
  });

  it("reads back what it wrote, as numbers and local dates", async () => {
    await queries.upsertNutritionDays(USER, [day("2026-12-01", 1980.4)]);
    const [read] = await queries.fetchNutrition(USER);
    expect(read).toMatchObject({ local_date: "2026-12-01", calories: 1980.4, protein_g: 150, carbs_g: 200, fat_g: 70 });
  });
});

describe("saveNutritionTarget", () => {
  it("replaces a target set earlier the same day and keeps older ones", async () => {
    await queries.saveNutritionTarget(USER, "2026-11-01", { calories: 2300, protein_g: 170, carbs_g: null, fat_g: null });
    await queries.saveNutritionTarget(USER, "2026-12-01", { calories: 2200, protein_g: 170, carbs_g: 220, fat_g: 70 });
    await queries.saveNutritionTarget(USER, "2026-12-01", { calories: 2100, protein_g: 175, carbs_g: 200, fat_g: 65 });
    expect(await queries.fetchNutritionTargets(USER)).toEqual([
      { effective_from: "2026-11-01", calories: 2300, protein_g: 170, carbs_g: null, fat_g: null },
      { effective_from: "2026-12-01", calories: 2100, protein_g: 175, carbs_g: 200, fat_g: 65 },
    ]);
  });
});
