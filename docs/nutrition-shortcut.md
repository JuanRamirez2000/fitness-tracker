# Nutrition: MacroFactor → Apple Health → Shortcut → tracker

MacroFactor writes each food entry to Apple Health. An iOS Shortcut adds up each day's entries
and POSTs the totals to `/api/nutrition/ingest`, which upserts them into `daily_nutrition`. The
Nutrition tab reads from that table.

```
MacroFactor ──writes──▶ Apple Health ──Find Health Samples──▶ Shortcut ──POST JSON──▶ /api/nutrition/ingest ──upsert──▶ Neon
```

- **Auth:** send `Authorization: Bearer <NUTRITION_INGEST_TOKEN>` with every request. There is no login session.
- **Idempotent:** a day is keyed by its date in your timezone (America/Los_Angeles). Sending a date again overwrites it and never adds a second row, so you can run the Shortcut as often as you like.
- **Statuses:**
  - *tracked*: logged and at least 65% of that day's calorie target
  - *partial*: logged but under 65% of the target
  - *missing*: nothing logged
- **Targets:** set them in **Settings → Nutrition targets**. Each change applies from that day on.

## 0. One-time setup

1. **MacroFactor:** turn on Settings → Integrations → Apple Health → write Nutrition. It needs Dietary Energy, Protein, Carbohydrates and Total Fat.
2. **Health:** open Health → Browse → Nutrition → Dietary Energy → ⋯ → Unit and set it to **Calories (kcal)**, not kJ. The server rejects anything over 10,000, which catches most kJ mix-ups, but the unit should still be kcal.
3. **The token:** generate one with `openssl rand -base64 36` and put it in three places:
   - Vercel, as `NUTRITION_INGEST_TOKEN` (Production);
   - `.env.local`, for local testing;
   - the Shortcut's header.

## 1. The Shortcut: "Send nutrition"

Each morning the Shortcut sends **yesterday's** totals, which by then are complete. The request body is a single day:

```json
{ "date": "2026-12-02", "calories": 2140, "protein_g": 172, "carbs_g": 215, "fat_g": 68, "source": "macrofactor" }
```

### Option A: describe it to Siri

In Shortcuts, tap **+**, choose to create it with Siri, and paste this description. Replace the two placeholders first.

> Make a shortcut called "Send nutrition". Get yesterday's date range: from the start of yesterday to the start of today. Find all Health samples of Dietary Energy with a start date in that range, get each sample's value, and sum them as Calories. Do the same for Protein, Carbohydrates and Total Fat, saved as Protein, Carbs and Fat. Format the start of yesterday as yyyy-MM-dd and call it Date. If Calories has any value, send a POST request to https://<your-app>.vercel.app/api/nutrition/ingest with a JSON body: date = Date (text), calories = Calories (number), protein_g = Protein (number), carbs_g = Carbs (number), fat_g = Fat (number), source = "macrofactor" (text). Add the headers Authorization: "Bearer <your NUTRITION_INGEST_TOKEN>" and Content-Type: "application/json". Then show the response.

When Siri has built it, open it and check it against Option B, especially these three things:
- The date range covers **yesterday**, not today or the last 24 hours. A rolling 24 hours would mix two days.
- Each type is **summed**. If you use only the first sample, you get a single meal.
- `date` is formatted **`yyyy-MM-dd`**, for example `2026-12-02`, not "Dec 2, 2026".

### Option B: build it by hand

Text in `[brackets]` is a variable: tap the field, then pick the variable from the bar above the keyboard.

1. **Adjust Date** → **Subtract** `1` **day** from `[Current Date]`.
2. **Adjust Date** → **Get Start of Day** of `[Adjusted Date]`. Rename the output to `Day start` (long-press the output → Rename).
3. **Adjust Date** → **Add** `1` **day** to `[Day start]`. Rename the output to `Day end`.
4. Get **Calories**, by adding these four actions in order:
   - **Find Health Samples** where **Type** is **Dietary Energy** and **Start Date** is between `[Day start]` and `[Day end]`. Leave Sort, Limit and Group By off.
   - **Get Details of Health Sample** → **Value**
   - **Calculate Statistics** → **Sum**
   - **Set Variable** `Calories`
5. Duplicate the step-4 actions three times and change the Type and the variable name in each copy:
   - **Protein** → `Protein`
   - **Carbohydrates** → `Carbs`
   - **Total Fat** → `Fat`
6. **Format Date** → `[Day start]`, Date Format **Custom**, format string `yyyy-MM-dd`. Rename the output to `Date`.
7. **If** `[Calories]` **has any value**. A day with no food logged has no samples, so nothing is sent and the tracker shows the day as missing.
   - **Get Contents of URL** → `https://<your-app>.vercel.app/api/nutrition/ingest`. Under **Show More**, set:
     - **Method:** POST
     - **Headers:**
       - `Authorization` → `Bearer <token>`
       - `Content-Type` → `application/json`
     - **Request Body:** JSON, with these fields:

       | Key | Type | Value |
       | --- | --- | --- |
       | `date` | Text | `[Date]` |
       | `calories` | Number | `[Calories]` |
       | `protein_g` | Number | `[Protein]` |
       | `carbs_g` | Number | `[Carbs]` |
       | `fat_g` | Number | `[Fat]` |
       | `source` | Text | `macrofactor` |

   - **Show Result** → `[Contents of URL]`. This is for testing; remove it before you turn on the automation.
   - **End If**

**Test it:** tap ▶. The first run asks permission to read Health data and to connect to your site; allow both. You should see:

```json
{ "ok": true, "upserted": 1, "dates": ["2026-12-02"], "ignoredKeys": [] }
```

If you get `"ok": false`, the `issues` list names each bad field, for example `date` or `calories`. A 401 means the token or the `Bearer ` prefix is wrong; check for a missing space or a trailing newline.

## 2. Run it every morning (personal automation)

1. In Shortcuts, go to **Automation** → **+** → **Time of Day**.
2. Set it to **5:00 AM**, **Daily**, and choose **Run Immediately**. Turn **Notify When Run** off if you don't want a banner.
3. **Next** → pick **Send nutrition**.

By 5 am yesterday is finished. The Nutrition tab never counts today against you, so its stats always run through yesterday.

Food you log for a day after that morning's run won't reach the tracker by itself. If you fill in a day late, run the Shortcut by hand that same day: it re-sends yesterday and overwrites it, and sending a day twice never doubles it.

## 3. Optional one-time backfill

The tracker starts with the first day the Shortcut sends. To load earlier history, build a second Shortcut named **Send nutrition (backfill)**:

1. Put steps 1–6 from Option B inside **Repeat** `30` times. In step 1, subtract `[Repeat Index]` days instead of 1.
2. Inside the If, replace Get Contents of URL with a **Dictionary** holding the same six keys, followed by **Add to Variable** `Days`.
3. After **End Repeat**, add:
   - **Dictionary** (empty)
   - **Set Dictionary Value** → key `days` = `[Days]`
   - **Get Contents of URL**, with the same URL and headers, and Request Body set to **File** → `[Updated Dictionary]`.

Run it once by hand. It sends every day that has food logged in a single request. The limit is 400 days per request, and running it again overwrites the same dates instead of duplicating them.

## 4. Test the endpoint locally with curl

Start the app (`npm run db:local`, `npm run db:migrate`, `npm run dev`). Then export the token from `.env.local`:

```bash
export NUTRITION_INGEST_TOKEN="$(grep -E '^NUTRITION_INGEST_TOKEN=' .env.local | cut -d= -f2-)"
```

Send one day:

```bash
curl -sS -X POST http://localhost:3000/api/nutrition/ingest -H "Authorization: Bearer $NUTRITION_INGEST_TOKEN" -H "Content-Type: application/json" -d '{"date":"2026-12-01","calories":2140,"protein_g":172,"carbs_g":215,"fat_g":68}'
```

Send a backfill batch, which is the shape the Shortcut sends:

```bash
curl -sS -X POST http://localhost:3000/api/nutrition/ingest \
  -H "Authorization: Bearer $NUTRITION_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"days":[{"date":"2026-11-29","calories":2210,"protein_g":165,"carbs_g":240,"fat_g":70},{"date":"2026-11-30","calories":980,"protein_g":80,"carbs_g":90,"fat_g":35,"source":"macrofactor"}]}'
```

Send a bad request, which should get a 400 that lists each issue:

```bash
curl -sS -X POST http://localhost:3000/api/nutrition/ingest -H "Authorization: Bearer $NUTRITION_INGEST_TOKEN" -H "Content-Type: application/json" -d '{"date":"2026-13-01","calories":-5}'
```

Send a wrong token, which should get a 401:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/nutrition/ingest -H "Authorization: Bearer nope" -d '{}'
```

## Payload reference

| Field | Required | Notes |
| --- | --- | --- |
| `date` | yes | `YYYY-MM-DD`, the day in America/Los_Angeles; not after today |
| `calories` | yes | kcal, 0–10,000 |
| `protein_g`, `carbs_g`, `fat_g` | no | grams, 0–1,000; omitted or `null` is stored as null |
| `source` | no | defaults to `apple_health` |

- **Accepted shapes:**
  - one day object;
  - `{ "days": [ … ] }`, which is what the Shortcut sends;
  - a bare JSON array.
- **Batch rules:** 1–400 days per request, and each date at most once.
- **Number formats:** numbers may arrive as text, such as `"2150.5"` or `"2,150.5"`.
- **Unknown keys:** keys the table doesn't have yet, such as `fiber_g`, are ignored and listed in `ignoredKeys`. To start storing one, add a nullable column in a new migration (see `db/migrations/020-nutrition.sql`) and add it to `NUTRITION_DAY_KEYS` in `lib/data/nutrition.ts`.
