<div align="center">

# SUBSEA | Website Latency Test

Test any website's DNS, TCP, TLS, and TTFB from a Singapore server, your own browser, and nodes in 7 countries. Track 15 cloud and edge targets over a rolling 30 days.

![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088ff?style=flat-square&logo=githubactions&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

[![Live](https://img.shields.io/badge/Live-subsea--net.vercel.app-22d3ee?style=for-the-badge&logo=vercel&logoColor=white)](https://subsea-net.vercel.app)

</div>

---

![SUBSEA hero](public/og-image.webp)

## What it is

A latency benchmarking dashboard for websites, cloud regions, and edge networks. Type any public URL to see where the time goes: DNS lookup, TCP connect, TLS handshake, and time to first byte. Results come from real requests, with no simulated numbers.

Each result names where it was measured from, so server, browser, and distributed results are never mixed up. A scheduled job also tracks 15 cloud and edge targets and keeps a rolling 30-day history.

## Measurement layers

| Layer | Measured from | Measured to | Stored |
| --- | --- | --- | --- |
| Benchmark Your URL, server | Vercel function in Singapore (`sin1`) | Any public URL | No |
| Benchmark Your URL, browser | The visitor's own browser and ISP | The same URL | Last 6 runs, in the browser only |
| Global Probe | Globalping community nodes in the US, Germany, UK, Singapore, Japan, Australia, and the Philippines | One chosen URL | No |
| Leaderboard and chart | GitHub Actions runner in the US, every 6 hours | 15 fixed cloud and edge targets | Yes, `data/benchmarks.json`, 30 days |

> [!IMPORTANT]
> The leaderboard has a US viewpoint, so Asia-Pacific targets look slower there than they do from Asia. The page states this. Use Benchmark Your URL or Global Probe for other locations.

## Metrics

| Metric | What it measures |
| --- | --- |
| DNS | Time to resolve the hostname |
| TCP | Time to open a connection to the resolved IP |
| TLS | Time for the secure handshake on top of TCP |
| TTFB | Time from sending a GET request until response headers arrive |
| Cold | The first request, which pays for connection setup |
| Warm p50 | Median of the warm requests, the headline number |
| Warm p95 | Slow end of the warm requests |

Speed labels used across the app:

| Label | Range |
| --- | --- |
| Fast | Under 50 ms |
| Moderate | 50 to 150 ms |
| High | Over 150 ms |

The latency budget gauge and the chart budget line use 100 ms.

## Features

- Staged live trace while a probe runs: DNS, cold TLS, warm burst, stats
- Warm sample count of 1, 3, or 5 per probe
- Min, mean, p50, and p95 cards, with the server result next to the browser result
- Latency budget gauge against a 100 ms target
- CDN and edge response headers shown when a site exposes them, such as `cf-ray` and `x-vercel-id`
- Quick targets and the last 6 runs, saved in the browser
- Global Probe table with ISP, ASN, DNS, TCP, TLS, TTFB, total time, and CDN edge location per node
- Time-series chart with 24H, 7D, and 30D windows and four target scopes
- Leaderboard with search, region filters, sortable columns, sparklines, and an expandable route trace
- KPI tiles for the fastest target, APAC average, US and Europe average, and probe success rate
- Live Sweep button that re-probes all 15 targets for the current visit
- Optional audio cues with a mute toggle, saved in the browser
- Mobile layouts for the leaderboard and probe tables
- Reduced motion respected for scrolling and number animation

## Targets

15 targets are probed by the scheduled job.

> [!NOTE]
> AWS rows use S3 regional endpoints, so they show network distance to that region, not the latency of other AWS services.

| Group | Targets |
| --- | --- |
| Edge platforms | Cloudflare, Vercel, Netlify, Google Firebase, Supabase |
| North America | AWS US-East (Virginia), AWS US-West (N. California) |
| Europe | AWS Frankfurt, AWS London |
| Asia-Pacific | AWS Singapore, Hong Kong, Tokyo, Seoul, Mumbai, Sydney |

Each run takes 3 warm samples per target. Runs older than 30 days are removed on the next run.

## Routes

| Route | What it does |
| --- | --- |
| `/` | Dashboard with the probe form, chart, leaderboard, and Global Probe |
| `GET /api/benchmarks` | Returns the stored benchmark dataset |
| `POST /api/benchmarks/sweep` | Probes all 15 targets in parallel, appends the run, and returns the updated dataset. The file write only works where the filesystem is writable |
| `POST /api/probe` | Body `{ url, samples }`. Returns phase timings, samples, stats, and edge headers |
| `POST /api/global-probe` | Body `{ url, countries? }`. Returns per-node results through Globalping |
| `GET /api/origin` | Returns the origin label of the serving region |
| `/sitemap.xml` | Sitemap |
| `/robots.txt` | Crawler rules, with the API blocked |
| `/icon.svg` | Tab icon |

API errors use `400` for bad input or a blocked target, and `502` for an upstream failure.

## Security

The probe endpoints send requests to URLs typed by visitors, so every target is checked before any request leaves the server.

| Guard | Details |
| --- | --- |
| Protocols | Only `http` and `https` |
| Credentials | URLs with embedded usernames or passwords are rejected |
| Ports | Only 80, 443, 8080, and 8443 |
| Hostnames | `localhost`, `.local`, `.internal`, `.arpa`, and cloud metadata hosts are blocked |
| IP ranges | Private, loopback, link-local, carrier-grade NAT, documentation, multicast, and reserved ranges are blocked for IPv4 and IPv6, including IPv4-mapped IPv6 |
| DNS check | The hostname is resolved once on the server and every returned address must be public. Requests then connect to that validated address, so the hostname is never resolved a second time |
| Redirects | Not followed |
| Response body | Read for at most 256 KB so the connection can be reused, then dropped. The body is never returned or stored |
| Response headers | Only an allowlist of CDN and edge headers is returned, each cut to 120 characters |
| Input size | URL length, sample count, and country list are clamped |

## SEO

| Item | Details |
| --- | --- |
| Page meta | Title, description, keywords, and a canonical URL on the homepage |
| Social | Open Graph and Twitter card tags with a 1200 x 630 hero screenshot, `public/og-image.webp` |
| Structured data | JSON-LD `WebSite` and `WebApplication` on the homepage |
| Crawlers | `robots.txt` allows the site, blocks `/api/`, and links the sitemap. `sitemap.xml` lists the homepage |
| Search Console | Optional verification tag, set with `GOOGLE_SITE_VERIFICATION` |
| Icon and theme | `app/icon.svg` split-disc mark, dark theme color for mobile browsers |

Canonical, Open Graph, sitemap, and robots URLs are built from `SITE_URL`, with a built-in fallback when it is not set.

## Limits

| Limit | Value |
| --- | --- |
| Target URL length | 1 to 2048 characters |
| Warm samples per probe | 1 to 5, default 3 |
| Allowed ports | 80, 443, 8080, 8443 |
| DNS lookup timeout | 3 seconds |
| TCP and TLS timeout | 3.5 seconds each |
| HTTP request timeout | 8 seconds per request |
| Global Probe countries | Up to 8 per request, 7 by default |
| Server time | 60 seconds for Live Sweep, 30 seconds for Global Probe |
| History retention | 30 days |

There is no per-visitor rate limit on the probe routes.

## Architecture

```mermaid
flowchart LR
    subgraph Scheduled
        A[GitHub Actions, every 6h] --> B[scripts/run-benchmarks.ts]
        B --> C[data/benchmarks.json]
        C --> D[Commit or amend, then push]
        D --> E[Vercel redeploy]
    end

    E --> F[GET /api/benchmarks]
    F --> G[Chart, leaderboard, KPI tiles]

    subgraph On demand
        H[Browser] --> I[POST /api/probe]
        H --> J[Browser probe]
        H --> K[POST /api/global-probe]
        K --> L[Globalping nodes]
    end

    I --> M[Server probe result]
    J --> N[Browser probe result]
    L --> O[Per-node results]
```

**Scheduled data.** A cron job runs `scripts/run-benchmarks.ts` every 6 hours. It probes the 15 targets one at a time, so probes do not compete for bandwidth, then appends the run to `data/benchmarks.json`, drops runs older than 30 days, and commits the file. When the latest commit is already a bot telemetry commit, the job amends it and force-pushes with a lease, so history keeps one bot commit. The push triggers a Vercel deploy, and `GET /api/benchmarks` serves the new file.

**Server probe.** `POST /api/probe` validates the URL, checks that the hostname resolves to public addresses, times DNS, TCP, and TLS, then sends 1 cold and 1 to 5 warm requests to that same validated address and computes min, mean, p50, p95, and max.

**Browser probe.** The browser runs its own cold and warm requests with `fetch` in `no-cors` mode and reads `PerformanceResourceTiming`, so the number reflects the visitor's own device and ISP.

**Global probe.** `POST /api/global-probe` creates a Globalping HTTP measurement for the chosen countries, polls until it finishes, and maps each node to DNS, TCP, TLS, TTFB, total time, ISP, and CDN edge location.

## Design decisions

| Decision | Why | Trade-off |
| --- | --- | --- |
| Flat JSON file in the repo instead of a database | No external service and no cost, and the 30-day history ships with each deploy | The file cannot be written at runtime on Vercel, and the data is not queryable |
| Bot amends its previous commit and force-pushes | One bot commit in history instead of about 120 a month, so clones stay small | Old versions of the data file are not kept in git, and a local `git pull` needs a rebase |
| GitHub Actions as the scheduler | Free, and it can commit results back to the repo | Runs from a US datacenter, so the viewpoint is fixed |
| Globalping for distributed probes | Real community nodes in several countries without running any infrastructure | Nodes are mostly datacenters, and availability varies |
| Browser timing next to server timing | Shows the visitor's real connection, which no server can see | Cross-origin pages hide detailed timings, so only total duration is used |
| Requests pinned to the validated IP | The hostname is never resolved a second time, so a hostile DNS server cannot swap in a private address after the check | Uses Node's `http` and `https` modules instead of `fetch`, so requests are HTTP/1.1 only |
| Server function pinned to Singapore (`sin1`) | Gives the live server probe an Asia-Pacific viewpoint | One fixed server location |
| p50 as the headline number | A median is not pulled around by a single slow request | With few samples, p95 is close to the slowest sample |
| Cold and warm requests kept separate | The first request pays for connection setup, later ones show steady latency | Cold numbers vary more between runs |
| One origin label stored per run | Keeps every result tied to where it was measured | Mixed origins in one history would need a filter |
| Probes run one at a time in the scheduled job, in parallel in Live Sweep | Scheduled runs avoid self-interference, Live Sweep stays fast | The two sets of numbers are not directly comparable |

## Known limits

- **US viewpoint.** The leaderboard, chart, and KPI tiles are measured from a GitHub runner in the US. Asia-Pacific targets look slower there than from Asia. The page labels this.
- **Small samples.** Each target gets 3 warm requests per run, so p50 and p95 are indicative, not exact tail latency.
- **Success rate is not uptime.** It is the share of probe runs that returned an HTTP status below 500, sampled every 6 hours.
- **S3 endpoints.** AWS rows measure the S3 regional endpoint, which shows network distance to a region, not other AWS services.
- **Live Sweep is not saved on Vercel.** The filesystem is read-only at runtime, so a sweep is shown to the current visitor only. Saving works when running locally.
- **Connection phases are separate.** DNS, TCP, and TLS are timed on their own socket, and the HTTP samples use a separate pooled connection. The phases and the TTFB samples are not from the same connection.
- **Browser probe limits.** Requests use `no-cors`, so status codes are not readable, and detailed timing fields are hidden for cross-origin pages. Ad blockers, CSP, or network policy can block the request.
- **Globalping.** One sample per node, so a one-off spike, such as a single slow TCP connect, can appear in a row. Nodes can be offline at any time, and the public API has usage limits.
- **Error mapping.** The probe routes decide between `400` and `502` by matching words in the error message.
- **HTTP/1.1 only.** The server probe uses Node's `http` and `https` modules, so sites that prefer HTTP/2 are measured over HTTP/1.1.
- **Large responses.** A response body over 256 KB is dropped and the connection closes, so the next sample reconnects and its warm number can read slightly high.
- **Rewritten history.** The scheduled job amends its own previous commit and force-pushes with a lease, so old versions of the data file are not kept in git. Branch rules that block force pushes make the job fail.

## Privacy

There are no accounts, no database, and no profiles. URLs typed into the probe forms are sent to the server and, for Global Probe, to Globalping to run the measurement. The app does not store them. Hosting and Globalping may keep request logs under their own policies. The last 6 probe runs and the audio mute setting are saved in the visitor's own browser. Private or internal URLs are rejected.

## Built with

| Area | Tools |
| --- | --- |
| Framework | Next.js (App Router), React |
| Language | TypeScript |
| UI | Once UI, Tailwind CSS, Lucide icons |
| Charts | Recharts, Once UI data components |
| Motion and sound | Motion, Cuelume audio cues |
| Probing | Node `dns`, `net`, `tls`, `http`, and `https` for the server probe, Resource Timing for the browser probe |
| Distributed probes | Globalping public API |
| Scheduling | GitHub Actions |
| Hosting | Vercel, function region `sin1` |

## Getting started

Requirements: Node.js 20 or newer and npm.

```bash
git clone https://github.com/sirauru/subsea.git
cd subsea
npm install
```

Create `.env.local` if any variable below is needed. The app runs without one:

```bash
SITE_URL=http://localhost:3000
```

Start the dev server:

```bash
npm run dev
```

Open http://localhost:3000.

## Environment variables

> [!TIP]
> No API keys are needed. Globalping is used without a key.

| Name | Mark | Description |
| --- | --- | --- |
| `SITE_URL` | Recommended | Public site URL with `https://`. Used for canonical, Open Graph, sitemap, robots, and structured data. A built-in fallback is used when it is not set |
| `GOOGLE_SITE_VERIFICATION` | Optional | Token for Google Search Console |
| `CLOUD_REGION` | Optional | Overrides the region shown in the origin label. Vercel, Fly, and AWS region variables are read automatically |

On Vercel, add the same variables under Project Settings, Environment Variables, then redeploy.

## Scheduled benchmark

The workflow in `.github/workflows/benchmark.yml` runs every 6 hours and can be started by hand from the Actions tab with Run workflow.

1. Push the workflow and `data/benchmarks.json` to the default branch.
2. Under Settings, Actions, General, set Workflow permissions to read and write.
3. Connect the repository to Vercel so each bot commit triggers a deploy.

> [!WARNING]
> Without read and write workflow permissions, the commit step fails and the data never updates. Branch rules that block force pushes cause the same failure. GitHub can also pause scheduled workflows after 60 days without repository activity, so check the Actions tab now and then.

The job probes all targets, updates `data/benchmarks.json`, and commits it as `github-actions[bot]`. If the latest commit on the branch is already a bot telemetry commit, the job amends it and force-pushes with a lease. If anything else is on top, it adds a new bot commit. Runs started in GitHub Actions are labeled `GITHUB RUNNER · US`.

> [!NOTE]
> The bot rewrites its own commit, so a local `git pull` can fail. Use `git fetch`, then `git rebase origin/main`. Do not commit `data/benchmarks.json` by hand.

To run it locally:

```bash
npm run benchmark
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Create a production build |
| `npm run start` | Run the production build |
| `npm run lint` | Type check with `tsc --noEmit` |
| `npm run benchmark` | Probe all targets and update `data/benchmarks.json` |

<details>
<summary><strong>Project structure</strong></summary>

```
.github/
  workflows/
    benchmark.yml           Scheduled benchmark every 6 hours
app/
  api/
    benchmarks/             Dataset endpoint
      sweep/                Live Sweep endpoint
    global-probe/           Globalping endpoint
    origin/                 Origin label endpoint
    probe/                  Live server probe endpoint
  icon.svg                  Tab icon
  layout.tsx                Metadata, fonts, and viewport
  page.tsx                  Home page and JSON-LD
  robots.ts                 Crawler rules
  sitemap.ts                Sitemap
  globals.css               Theme and global styles
components/
  AudioFeedbackProvider.tsx Audio cues and mute state
  Dashboard.tsx             Page layout, KPI tiles, and methodology
  GlobalRegionMatrix.tsx    Global Probe table and browser timing
  HeroSection.tsx           Hero text and topology map
  JsonLd.tsx                Structured data script
  LatencyBudgetGauge.tsx    100 ms budget gauge
  ProbeCommandBar.tsx       URL form, live trace, and result view
  RegionalLeaderboardTable.tsx  Leaderboard and route trace
  TelemetryLineChart.tsx    Time-series chart
  Providers.tsx             Theme, icon, and audio providers
data/
  benchmarks.json           Targets and 30-day run history
lib/
  benchmarkSweep.ts         Target probing and run retention
  browserProbe.ts           Browser round-trip timing
  onceUiConfig.ts           Theme settings
  probeEngine.ts            URL checks, server probe, and Globalping client
  siteConfig.ts             Site URL, title, description, and image
  telemetry.ts              Leaderboard, KPI, and timeframe logic
public/
  og-image.webp             Share image
scripts/
  run-benchmarks.ts         Scheduled benchmark script
types/
  telemetry.ts              Shared TypeScript types
vercel.json                 Function region (sin1)
```

</details>