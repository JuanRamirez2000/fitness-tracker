import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth/token";
import { parseNutritionPayload } from "@/lib/data/nutrition";
import { fetchOwnerProfile, upsertNutritionDays } from "@/lib/data/queries";
import { todayIn } from "@/lib/dates/timezone";

/**
 * Daily nutrition in, from the iOS Shortcut that sends yesterday each morning
 * (docs/nutrition-shortcut.md): MacroFactor's day totals as Apple Health has them. Takes one day,
 * `{days: [...]}`, or a bare array (a backfill), each keyed by its local date in
 * profiles.timezone, and upserts them: re-sending a date overwrites it.
 *
 * No session: the caller sends `Authorization: Bearer $NUTRITION_INGEST_TOKEN`. Without that env
 * var this route refuses every caller.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.NUTRITION_INGEST_TOKEN;
  const header = request.headers.get("authorization") ?? "";
  if (!secret || !(await safeEqual(header, `Bearer ${secret}`))) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return NextResponse.json({ ok: false, error: "Body is not valid JSON." }, { status: 400 });
  }

  try {
    const profile = await fetchOwnerProfile();
    if (!profile) return NextResponse.json({ ok: false, error: "No profile yet." }, { status: 409 });

    const parsed = parseNutritionPayload(body, todayIn(profile.timezone));
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, error: "Invalid payload.", issues: parsed.issues }, { status: 400 });
    }

    await upsertNutritionDays(profile.id, parsed.days);
    return NextResponse.json({
      ok: true,
      upserted: parsed.days.length,
      dates: parsed.days.map((d) => d.date).sort(),
      ignoredKeys: parsed.ignoredKeys,
    });
  } catch (err) {
    console.error("Nutrition ingest failed:", err);
    return NextResponse.json({ ok: false, error: "Couldn’t save the nutrition days." }, { status: 500 });
  }
}
