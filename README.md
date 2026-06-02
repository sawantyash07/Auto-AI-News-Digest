# Daily AI News Digest

This project collects AI-related stories published within a configurable time window, ranks them for relevance, builds a newspaper-style PDF digest, and emails the digest to a configured Gmail recipient. It also includes Windows Task Scheduler scripts so the workflow can run automatically every day.

If you want the email to arrive even when your laptop is turned off, use the GitHub Actions workflow in `.github/workflows/daily-ai-news-digest.yml`. It runs daily at **8:00 AM Asia/Calcutta** (`30 2 * * *` UTC) and uses your GitHub Secrets instead of the local `.env` file.

## What the project does

On each run, the app:

1. Loads configuration from `.env`.
2. Pulls AI-related stories from public RSS feeds and Hacker News.
3. Filters stories to the last `NEWS_LOOKBACK_HOURS`.
4. Scores and deduplicates stories.
5. Deep-reads the top candidates to improve summaries, tags, and images.
6. Generates:
   - a PDF digest
   - a structured JSON export
   - a plain-text email body
7. Sends the PDF as an email attachment using SMTP.
8. Writes run metadata to `logs/latest-run.json`.

## Sources used

The collector currently reads from:

- Google News AI search RSS
- TechCrunch AI feed
- VentureBeat AI feed
- The Verge AI feed
- Reddit `/r/artificial`
- Reddit `/r/MachineLearning`
- Hacker News recent AI-related stories via Algolia API

## How stories are selected

Stories are ranked using a heuristic score based on:

- keyword matches in title and body
- source weighting
- source type adjustments for news vs community sources
- recency bonuses
- article depth

The workflow:

- looks back `NEWS_LOOKBACK_HOURS` hours, default `24`
- keeps stories with score `>= MIN_SCORE`, default `2`
- limits the final digest to `MAX_STORIES`, default `20`
- enriches only the top 10 stories with article extraction and image download
- limits community stories so they do not dominate the final digest

## Output files

Generated files are written to:

- `output/ai-news-digest-YYYY-MM-DD.pdf`
- `output/ai-news-digest-YYYY-MM-DD.json`
- `output/images/` for downloaded story images

Logs are written to:

- `logs/latest-run.json` for the latest application-level run summary
- `logs/scheduled.log` for output from Windows scheduled runs

Important detail:

- `logs/latest-run.json` is written after PDF/JSON generation but before the email is sent.
- That means `latest-run.json` confirms content generation, but it does not by itself prove email delivery succeeded.
- For a fully successful run, also confirm the process exited cleanly and, when relevant, that the console or scheduler log includes `Digest sent to ...`.

## Project structure

```text
.
|-- logs/
|-- output/
|-- scripts/
|   |-- run-daily.cmd
|   |-- run-daily.ps1
|   `-- setup-task.ps1
|-- src/
|   |-- config.js
|   |-- email.js
|   |-- index.js
|   |-- report.js
|   |-- sources.js
|   `-- utils.js
|-- .env
|-- .env.example
|-- package.json
`-- README.md
```

## Requirements

- Windows, if you want to use the included Task Scheduler automation
- Node.js 18 or newer
  - the code relies on the global `fetch` API available in modern Node versions
- A Gmail account with an App Password for SMTP

## Installation

```bash
npm install
```

## Environment configuration

Create a local `.env` file. You can start from `.env.example`, but review it carefully before use.

Variables used by the app:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `EMAIL_TO` | Yes for email delivery | `ysawant292@gmail.com` | Recipient address |
| `EMAIL_FROM` | Recommended | `SMTP_USER` or `ysawant292@gmail.com` | Sender address |
| `SMTP_HOST` | Yes for email delivery | `smtp.gmail.com` | SMTP server |
| `SMTP_PORT` | Yes for email delivery | `465` | SMTP port |
| `SMTP_SECURE` | Yes for email delivery | `true` | Use TLS/SSL |
| `SMTP_USER` | Yes for email delivery | none | SMTP username |
| `SMTP_PASS` | Yes for email delivery | none | SMTP password or Gmail App Password |
| `NEWS_LOOKBACK_HOURS` | No | `24` | Story time window |
| `MAX_STORIES` | No | `20` | Maximum stories in digest |
| `MIN_SCORE` | No | `2` | Minimum story score |
| `TIMEZONE` | No | `Asia/Calcutta` | Digest display timezone |
| `TWITTER_BEARER_TOKEN` | No | empty | Reserved, not currently used by the collector |
| `LINKEDIN_COOKIE` | No | empty | Reserved, not currently used by the collector |

Minimal example:

```env
EMAIL_TO=you@example.com
EMAIL_FROM=you@example.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=you@gmail.com
SMTP_PASS=your_google_app_password
NEWS_LOOKBACK_HOURS=24
MAX_STORIES=20
MIN_SCORE=2
TIMEZONE=Asia/Calcutta
```

## Gmail setup

This project uses SMTP through Nodemailer. For Gmail, use an App Password rather than your normal account password.

Typical setup:

1. Enable 2-Step Verification on the Gmail account.
2. Generate a Google App Password.
3. Put that value in `SMTP_PASS`.

## GitHub Actions setup

To run the digest without your laptop being on, add these repository secrets:

- `GMAIL_USER`
- `GMAIL_APP_PASSWORD`
- `DIGEST_RECIPIENT`

The workflow maps those secrets into the app's existing SMTP variables:

- `EMAIL_TO` from `DIGEST_RECIPIENT`
- `EMAIL_FROM` from `GMAIL_USER`
- `SMTP_USER` from `GMAIL_USER`
- `SMTP_PASS` from `GMAIL_APP_PASSWORD`

## Available commands

### Dry run

Generates the digest files without sending email.

```bash
npm run dry-run
```

Use this when:

- validating feed collection
- checking PDF generation
- testing configuration without sending mail

### Full daily run

Generates the digest and sends the email.

```bash
npm run daily
```

Expected success output includes:

```text
[timestamp] Starting daily AI news digest run...
Digest sent to <recipient>
```

### Install the Windows scheduled task

```bash
npm run setup-task
```

This creates a scheduled task named `DailyAINewsDigest`.

## Windows scheduling details

The included scheduler setup creates:

- Task name: `DailyAINewsDigest`
- Trigger: daily at `8:00 AM`
- Action: run `scripts/run-daily.ps1`

Scheduler flow:

- `scripts/setup-task.ps1` registers the task
- `scripts/run-daily.ps1` resolves the local `node` binary and runs `src/index.js`
- output from scheduled runs is appended to `logs/scheduled.log`
- `scripts/run-daily.cmd` is a simple wrapper for running the PowerShell script manually

To check whether the task exists:

```powershell
Get-ScheduledTask -TaskName DailyAINewsDigest
```

To inspect last and next run times:

```powershell
Get-ScheduledTaskInfo -TaskName DailyAINewsDigest
```

## Verifying a successful run

After a run, verify all of the following:

1. The command exits with code `0`.
2. `logs/latest-run.json` has fresh timestamps.
3. The PDF and JSON files referenced by `latest-run.json` exist.
4. The console output or scheduler log shows `Digest sent to ...` for non-dry runs.

Example verification files:

- [logs/latest-run.json](C:/Users/ysawa/OneDrive/Documents/New%20project/logs/latest-run.json)
- [logs/scheduled.log](C:/Users/ysawa/OneDrive/Documents/New%20project/logs/scheduled.log)

## Troubleshooting

### No qualifying AI stories were found

Possible causes:

- upstream feeds were unavailable
- the time window was too narrow
- `MIN_SCORE` was too high

What to try:

- increase `NEWS_LOOKBACK_HOURS`
- lower `MIN_SCORE`
- rerun later when feeds have new items

### Email config missing

The app explicitly fails if either of these is missing:

- `SMTP_USER`
- `SMTP_PASS`

### PDF/JSON created but no email sent

This can happen because the app writes `latest-run.json` before sending email. Check:

- process exit code
- console output
- `logs/scheduled.log`

### Scheduled task exists but automatic run fails

If Task Scheduler shows a non-zero `LastTaskResult`, inspect:

```powershell
Get-Content logs\scheduled.log -Tail 100
Get-ScheduledTaskInfo -TaskName DailyAINewsDigest
```

Things to check:

- whether `node` is available to the scheduled user
- whether Gmail credentials are still valid
- whether network access was available at run time
- whether a feed request hung or failed upstream

### Image not shown in the PDF

That is non-fatal. Images are best-effort only. The report continues even if an image cannot be downloaded or embedded.

## Implementation notes

- `src/index.js` is the main entrypoint.
- `src/sources.js` handles feed collection, story scoring, article extraction, deduplication, and image download.
- `src/report.js` builds both the PDF and the plain-text email summary.
- `src/email.js` sends the SMTP email with the PDF attached.
- `src/config.js` loads environment variables and ensures required directories exist.

## Current behavior confirmed in this workspace

At the time of writing:

- manual runs via `npm run daily` succeed
- the scheduled task exists and is configured daily
- the most recent scheduled run returned a non-zero result code

That means the automation is configured to run daily, but scheduled execution should be monitored until the scheduled path is consistently succeeding.

## Security note

Do not commit real credentials to source control. `.env` should stay local, and `.env.example` should contain placeholders only.
