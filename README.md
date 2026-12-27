# 🥗 dietly-autopilot

Automatically pick your [Dietly](https://dietly.pl) **Wybór Menu** catering meals according
to your taste — so you don't have to open the app and re-pick every dish, every day.

It logs into your Dietly account, looks at the upcoming (still-editable) delivery days, and for
each day hands your meals + the available alternatives to an **LLM** (via
[OpenRouter](https://openrouter.ai), default `google/gemini-2.5-flash`) along with **your
guidelines in plain markdown**. The model decides, per slot, whether to keep the dish or switch
it — e.g. *never pick vege/soy "meat" or vegan cheese, avoid sweet-porridge breakfasts, prefer
egg dishes and chicken, max one shake per day*.

The decision is the model's; the code only fetches the menu, hands it over, and applies thin
guardrails (it can only choose an option that was actually offered, and never edits a locked day).

> **Unofficial.** This uses Dietly's private internal JSON API (reverse-engineered, see
> [`docs/dietly-api.md`](docs/dietly-api.md)). No affiliation with Dietly / MasterLife
> Solutions. For personal use. The API may change at any time.

## Your guidelines

Preferences live in [`GUIDELINES.md`](GUIDELINES.md) — plain English, edit freely; the whole
file is handed to the model. The bundled defaults aren't arbitrary: they were mined from **151
of my own historical "meal change" emails**, treating every past swap as a revealed preference
(see [`docs/preference-analysis.md`](docs/preference-analysis.md) for the numbers).

## Install

Requires **Node ≥ 22** (uses native TypeScript execution + `fetch`; zero runtime deps).

```bash
git clone https://github.com/jtomaszewski/dietly-autopilot.git
cd dietly-autopilot
npm install            # dev-only deps (typescript, @types/node)
cp .env.example .env   # Dietly email + password, and an OpenRouter API key
```

## Usage

```bash
# Preview — reads your upcoming menu, prints proposed swaps, writes NOTHING:
npm run dry-run                 # or: node src/cli.ts dry-run --days 14

# Full daily digest — every slot's pick AND all alternatives, so you can skim and
# decide whether to tweak GUIDELINES.md or pick something else yourself:
node src/cli.ts dry-run --days 14 --options

# Actually apply the swaps:
npm run apply                   # or: node src/cli.ts apply --days 14

# …and email yourself next week's menu (see "Running on a schedule"):
node src/cli.ts apply --email

# How often would the model pick what you picked when you overrode it in the web UI?
# Re-run after editing GUIDELINES.md to check you didn't make it worse.
node src/cli.ts replay

# Which orders are running right now (any catering) + their ids:
node src/cli.ts orders          # then scope a run with: --order 37709
```

All running orders are planned by default, whatever catering each belongs to — so switching
restaurant needs no config change. Use `--order ID` to work on just one.

With `--options` each slot lists its alternatives, marked `← kept` / `← new pick` /
`← current (replaced)`, plus the model's one-line reason per slot:

```
  2026-06-16  —  1 change(s)
    ✏️  Śniadanie: Sałatka z brzoskwinią, kurczakiem i wegańską fetą
        → Pasta kanapkowa z awokado i jajka …   [current has vegan feta (never-pick); switched to an egg dish]
         · [OPTIMAL] Pulled pork w sosie BBQ … (707 kcal)
         ✓ [NISKI IG] Pasta kanapkowa z awokado i jajka … (736 kcal)  ← new pick
         ✗ [SPORT] Sałatka z brzoskwinią, kurczakiem i wegańską fetą (717 kcal)  ← current (replaced)
         · [SLIM] Placuszki z białego sera … (784 kcal)
```

Example output:

```
=== Order #152698 — wybormenu (Wybór menu, 3000 kcal) ===

  2026-06-15  —  1 change(s)
    ✓  Śniadanie: Sałatka ze słodko-ostrym kurczakiem i dressingiem z awokado
    ✓  II Śniadanie: Parfait z musem truskawkowym i bezglutenową granolą
    ✏️  Obiad: Potrawka z kotletami sojowymi z białym ryżem
        → Spaghetti bolognese z indykiem i bazylią   [current is soy "meat"; swapped per guidelines]
    ✓  Podwieczorek: Koktajl z kiwi i imbirem
    ✓  Kolacja: Kurczak tandori z surówką śródziemnomorską
```

`dry-run` is always safe. `apply` is the only command that writes.

## Web UI

Prefer clicking to typing? There's a tiny local web app (no extra dependencies):

```bash
npm run serve        # → http://127.0.0.1:4505
```

Click **Load plan** and it shows each upcoming day; every slot lays out **all its alternatives as
cards** (variant + kcal), with the model's pick highlighted, the others one click away, and the
reason shown inline. **Override any pick**, then hit **Apply changes**. You can also view/edit
`GUIDELINES.md` right in the browser and reload to re-run the model. Light theme; binds to localhost
only; your Dietly password and OpenRouter key stay server-side.

The **order switcher** in the header picks which order (i.e. which catering) to plan for — *All
orders* covers every running one at once. Changed restaurant, or started a second order? Hit **↻**
and it appears; nothing to edit in `.env`, no server restart. Your choice is remembered across
reloads and also filters the History below.

Expand **History** to browse past days *after they've locked* — Dietly stops exposing a day's
alternatives once its edit window closes, so this is the only way to revisit what was on offer and
what you ended up with. See "Run history" below.

## Run history

Every `dry-run` and `apply` (CLI **and** web) appends a snapshot to `~/.dietly-autopilot/snapshots.jsonl`
(append-only JSONL, zero deps) recording, per day/slot: the current dish, **all** alternatives that
were offered, the model's pick + reason, and — for applies — what was committed. Right after an
`apply` succeeds it also re-fetches the resulting menu (no model call) and logs a `post-apply`
snapshot, so the log confirms the swaps actually stuck.

The log lives in your home dir (not the repo) on purpose: one shared history across every checkout
and git worktree. Point `DIETLY_LOG_PATH` at a repo-relative path if you'd rather keep it per-clone —
but note such a file is gitignored and won't be shared between worktrees.

The web UI's **History** section collapses this into one entry per order + delivery date. It shows the
current state (post-apply where applicable), and when you **overrode** the model in the UI it marks
both the model's suggestion (`🤖 model suggested`) and what you actually picked (`✓ chosen`) — the
override is recorded on the apply itself, so a later reload can't erase it. Use it to review past
decisions and tune `GUIDELINES.md`. Only days you run against while they're still editable get
captured — keep the scheduled `apply` (below) running so no day slips by unlogged. Path overridable
via `DIETLY_LOG_PATH`.

## Configuration

`.env` (see `.env.example`):

| var | default | meaning |
|-----|---------|---------|
| `DIETLY_EMAIL` / `DIETLY_PASSWORD` | — | your Dietly login (no MFA supported) |
| `OPENROUTER_API_KEY` | — | OpenRouter key — the model makes the decisions |
| `OPENROUTER_MODEL` | `google/gemini-2.5-flash` | any OpenRouter model with structured-output support |
| `DIETLY_COMPANY_ID` | `wybormenu` | fallback catering slug for account-wide calls; the per-order catering is auto-detected, so you don't need to change this when you switch restaurants |
| `DIETLY_HORIZON_DAYS` | `14` | how many days ahead to consider |
| `DIETLY_GUIDELINES_PATH` | `GUIDELINES.md` | path to your guidelines markdown |
| `DIETLY_SUMMARY_TO` | `DIETLY_EMAIL` | recipient of the `--email` menu summary |
| `RESEND_API_KEY` | — | Resend key used to send that email |
| `DIETLY_SUMMARY_FROM` | — | sender, on a Resend-verified domain, e.g. `Dietly <dietly@yourdomain>` |
| `DIETLY_LOG_PATH` | `~/.dietly-autopilot/snapshots.jsonl` | append-only run log (menu offered + picks), shown in the web UI **History**; shared across all checkouts/worktrees |

Your guidelines live in [`GUIDELINES.md`](GUIDELINES.md) — plain English. One LLM call is made
per editable day (all five slots together, so the per-day shake cap is reasoned about holistically),
at `temperature 0` with a strict JSON schema.

## Running on a schedule

Editing closes ~1.5 days before each delivery, and menus are published only ~6–10 days ahead, so
run at least weekly. On macOS, install the bundled launchd job — it runs `apply --email` every
Saturday at 08:00 (or once the Mac is awake and online, if it wasn't):

```bash
scripts/install-schedule.sh                       # Saturdays 08:00
WEEKDAY=5 HOUR=7 scripts/install-schedule.sh      # or Fridays 07:00 (0 = Sunday … 6 = Saturday)
launchctl kickstart gui/$(id -u)/com.dietly-autopilot.weekly   # run it right now
scripts/install-schedule.sh --uninstall
```

Output goes to `~/.dietly-autopilot/weekly.log`. The job runs whatever is checked out in this repo.

`--email` (any `apply` / `dry-run`) mails `DIETLY_SUMMARY_TO` (default: your Dietly email) the menu
for **every published upcoming day**: each slot's dish + kcal, with ✏️ on what the run switched and why,
plus how many later days Dietly hasn't published yet.
It starts once the machine has been online for 30 seconds, and starts over (3 attempts) if the network drops.
If the run fails, it emails the error instead. Mail goes through [Resend](https://resend.com): set
`RESEND_API_KEY` and `DIETLY_SUMMARY_FROM` (an address on a domain verified in Resend) in `.env`.

Elsewhere, any scheduler works, e.g. cron:

```cron
0 8 * * 6 cd /path/to/dietly-autopilot && /usr/bin/node src/cli.ts apply --email >> autopilot.log 2>&1
```

## How it works

1. `POST /api/auth/login` → cookie session.
2. List active orders → each order's upcoming deliveries (date + id).
3. Per day: read the 5 chosen meals; per slot, list switch options (`…/switch`).
4. Hand the day (current dishes + options) + your `GUIDELINES.md` to the model; it returns a
   keep/change decision per slot. Guardrails reject any option that wasn't offered.
5. `dry-run` reports; `apply` commits via `PUT …/switch?dietCaloriesMealId=…`.

See [`docs/dietly-api.md`](docs/dietly-api.md) for the full reverse-engineered API contract.

## Safety & privacy

- Credentials stay in `.env` (gitignored). Nothing leaves your machine except calls to Dietly
  and to OpenRouter (which receives the day's menu + your guidelines, not your credentials).
- Your mail export / personal data is gitignored and never committed.
- `dry-run` first. The model's picks are guardrailed but not infallible — review before `apply`.
- On any LLM/network error the day fails safe: meals are left unchanged.

## License

[MIT](LICENSE) © 2026 Jacek Tomaszewski
