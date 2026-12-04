import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchOwnerProfile = vi.fn();
const upsertNutritionDays = vi.fn();
vi.mock("@/lib/data/queries", () => ({
  fetchOwnerProfile: () => fetchOwnerProfile(),
  upsertNutritionDays: (...a: unknown[]) => upsertNutritionDays(...a),
}));

const { POST } = await import("./route");

const TOKEN = "t0ken-for-tests";

function call(body: unknown, { token = TOKEN, raw }: { token?: string | null; raw?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return POST(
    new NextRequest("https://tracker.test/api/nutrition/ingest", {
      method: "POST",
      headers,
      body: raw ?? JSON.stringify(body),
    }),
  );
}

const day = (date: string, calories = 2100) => ({ date, calories, protein_g: 160, carbs_g: 210, fat_g: 70 });

describe("POST /api/nutrition/ingest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    // Noon on Dec 2 in Los Angeles (already 8 pm in UTC).
    vi.setSystemTime(new Date("2026-12-02T20:00:00Z"));
    vi.stubEnv("NUTRITION_INGEST_TOKEN", TOKEN);
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchOwnerProfile.mockResolvedValue({ id: "u1", timezone: "America/Los_Angeles" });
    upsertNutritionDays.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe("auth", () => {
    it("refuses a request with no token, without writing", async () => {
      const res = await call(day("2026-12-01"), { token: null });
      expect(res.status).toBe(401);
      expect(upsertNutritionDays).not.toHaveBeenCalled();
    });

    it("refuses a wrong token", async () => {
      expect((await call(day("2026-12-01"), { token: "nope" })).status).toBe(401);
      expect(upsertNutritionDays).not.toHaveBeenCalled();
    });

    it("refuses everyone when NUTRITION_INGEST_TOKEN isn't set", async () => {
      vi.stubEnv("NUTRITION_INGEST_TOKEN", "");
      expect((await call(day("2026-12-01"), { token: "" })).status).toBe(401);
      expect(upsertNutritionDays).not.toHaveBeenCalled();
    });
  });

  describe("validation", () => {
    async function issues(body: unknown) {
      const res = await call(body);
      expect(res.status).toBe(400);
      expect(upsertNutritionDays).not.toHaveBeenCalled();
      return (await res.json()).issues as { path: string; message: string }[];
    }

    it("rejects a body that isn't JSON", async () => {
      const res = await call(null, { raw: "{date: oops" });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ ok: false, error: "Body is not valid JSON." });
    });

    it("rejects a missing or impossible date", async () => {
      expect(await issues({ calories: 2000 })).toEqual([expect.objectContaining({ path: "date" })]);
      expect(await issues(day("2026-02-30"))).toEqual([expect.objectContaining({ path: "date" })]);
    });

    it("rejects a day after today in Los Angeles, though it's already that day in UTC", async () => {
      vi.setSystemTime(new Date("2026-12-03T05:00:00Z")); // 9 pm Dec 2 in LA
      expect(await issues(day("2026-12-03"))).toEqual([{ path: "date", message: expect.stringContaining("future") }]);
    });

    it("rejects negative, huge and non-numeric values, naming each field", async () => {
      const found = await issues({ days: [{ date: "2026-12-01", calories: -5, protein_g: 5000, carbs_g: "lots", fat_g: 60 }] });
      expect(found.map((i) => i.path).sort()).toEqual(["days.0.calories", "days.0.carbs_g", "days.0.protein_g"]);
    });

    it("rejects the same date twice in one batch", async () => {
      expect(await issues([day("2026-11-30"), day("2026-11-30")])).toEqual([
        { path: "1.date", message: expect.stringContaining("index 0") },
      ]);
    });

    it("rejects an empty batch, a non-array days, and too many days", async () => {
      expect(await issues({ days: [] })).toEqual([{ path: "days", message: "No days sent" }]);
      expect(await issues({ days: "2026-12-01" })).toEqual([{ path: "days", message: expect.any(String) }]);
      const many = Array.from({ length: 401 }, (_, i) => day(`2025-${String((i % 12) + 1).padStart(2, "0")}-01`));
      expect(await issues(many)).toEqual([{ path: "", message: expect.stringContaining("At most 400") }]);
    });

    it("rejects a body that is neither a day, a batch nor an array", async () => {
      expect(await issues("2100 kcal")).toEqual([{ path: "", message: expect.any(String) }]);
    });
  });

  describe("upsert", () => {
    it("stores one day, macros optional, defaulting the source", async () => {
      const res = await call({ date: "2026-12-02", calories: 1850.26 });
      expect(await res.json()).toEqual({ ok: true, upserted: 1, dates: ["2026-12-02"], ignoredKeys: [] });
      expect(upsertNutritionDays).toHaveBeenCalledWith("u1", [
        { date: "2026-12-02", calories: 1850.3, protein_g: null, carbs_g: null, fat_g: null, source: "apple_health" },
      ]);
    });

    it("stores a Shortcut backfill sent as {days: [...]}, with numbers sent as text", async () => {
      const days = Array.from({ length: 30 }, (_, i) => ({ ...day(`2026-11-${String(i + 1).padStart(2, "0")}`), calories: `2,0${String(i).padStart(2, "0")}` }));
      const res = await call({ days, source: "macrofactor" });
      const json = await res.json();
      expect(json).toMatchObject({ ok: true, upserted: 30, ignoredKeys: ["source"] });
      expect(json.dates[0]).toBe("2026-11-01");
      const [, written] = upsertNutritionDays.mock.calls[0];
      expect(written).toHaveLength(30);
      expect(written[29]).toMatchObject({ date: "2026-11-30", calories: 2029 });
    });

    it("stores a bare array and reports keys it doesn't store yet", async () => {
      const res = await call([{ ...day("2026-11-29"), fiber_g: 31 }, day("2026-11-28")]);
      expect(await res.json()).toMatchObject({ ok: true, upserted: 2, dates: ["2026-11-28", "2026-11-29"], ignoredKeys: ["fiber_g"] });
      expect(upsertNutritionDays.mock.calls[0][1][0]).not.toHaveProperty("fiber_g");
    });

    it("answers 500 when the database write fails", async () => {
      upsertNutritionDays.mockRejectedValue(new Error("connection reset"));
      const res = await call(day("2026-12-01"));
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ ok: false });
    });
  });
});
