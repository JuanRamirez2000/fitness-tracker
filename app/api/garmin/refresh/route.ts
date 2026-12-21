import { NextResponse } from "next/server";
import { getRole } from "@/lib/auth/session";
import { GarminError } from "@/lib/garmin/client";
import { importGarmin } from "@/lib/garmin/import";

export const maxDuration = 60;

/** Window sizes the buttons ask for: Refresh (today and yesterday) and "Sync 7 days". */
const ALLOWED_DAYS = [2, 7];

/**
 * The "Refresh" and "Sync 7 days" buttons (components/dashboard/garmin-refresh-button.tsx):
 * import the last `days` days (2 by default, or 7) from the Garmin Personal API, in this request,
 * and the page reloads with the fresh rows. The nightly cron (app/api/garmin/cron/route.ts)
 * covers the days before.
 */
export async function POST(request?: Request) {
  if ((await getRole()) !== "owner") {
    return NextResponse.json({ ok: false, error: "Only the owner can refresh." }, { status: 403 });
  }
  const body = (await request?.json().catch(() => null)) as { days?: unknown } | null;
  const days = ALLOWED_DAYS.includes(body?.days as number) ? (body!.days as number) : 2;
  try {
    // Two days by default, so the button also rescues a workout that synced after last night's run.
    const result = await importGarmin({ window: { kind: "days", days } });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    console.error("Garmin refresh failed:", err);
    const message = err instanceof GarminError ? err.message : "Couldn’t refresh from Garmin.";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
