import type {
    BenchmarkRunRecord,
    BenchmarkRunSample,
    BenchmarksDataset,
    LeaderboardRow,
    TimeframeKey,
} from "@/types/telemetry";

export const USD_TO_PHP = 58;

export const SERIES_COLOR_HEX: Record<string, string> = {
    cyan: "#06b6d4",
    emerald: "#10b981",
    teal: "#14b8a6",
    sky: "#0ea5e9",
    blue: "#3b82f6",
    indigo: "#6366f1",
    violet: "#8b5cf6",
    purple: "#a855f7",
    amber: "#f59e0b",
    orange: "#f97316",
    lime: "#84cc16",
    rose: "#f43f5e",
    pink: "#ec4899",
    red: "#ef4444",
    slate: "#94a3b8",
};

export function getLatencyTone(ms: number): "success" | "warning" | "danger" {
    if (ms < 50) return "success";
    if (ms <= 150) return "warning";
    return "danger";
}

export function getLatencyStatusLabel(ms: number): string {
    if (ms < 50) return "Fast <50ms";
    if (ms <= 150) return "Moderate 50–150ms";
    return "High >150ms";
}

export function resolveSeriesColor(color: string): string {
    return SERIES_COLOR_HEX[color] ?? (color.startsWith("#") ? color : "#06b6d4");
}

export function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

/*
 * DOCU: Scores a target from 1 to 99 using p50 latency (65%) and monthly cost efficiency (35%)
 * @param {number} p50Ms - Median latency in milliseconds
 * @param {number} monthlyCostUsd - Monthly cost in USD
 * @returns {number} - Cost vs speed score
 *
 */
export function computeCostSpeedScore(p50Ms: number, monthlyCostUsd: number): number {
    const safeMs = Math.max(1, p50Ms);
    const speedScore = 100 * Math.exp(-safeMs / 78);
    const costScore = 100 / (1 + Math.max(0, monthlyCostUsd) / 36);
    return Math.max(1, Math.min(99, Math.round(speedScore * 0.65 + costScore * 0.35)));
}

export function formatMonthlyCostPhpUsd(monthlyCostUsd: number): string {
    const php = Math.round(monthlyCostUsd * USD_TO_PHP).toLocaleString("en-US");
    return `₱${php}/mo ($${monthlyCostUsd})`;
}

/*
 * DOCU: Returns the runs inside the timeframe window, ending at the latest run. The 30D window merges runs into one averaged run per day
 * @param {BenchmarksDataset} dataset - Full benchmark dataset
 * @param {TimeframeKey} timeframe - 24H, 7D or 30D
 * @returns {BenchmarkRunRecord[]} - Runs inside the window
 *
 */
export function filterRunsByTimeframe(
    dataset: BenchmarksDataset,
    timeframe: TimeframeKey
): BenchmarkRunRecord[] {
    const runs = dataset.runs;
    if (runs.length === 0) return [];

    const latestTs = Date.parse(runs[runs.length - 1].timestamp);
    const windowMs =
        timeframe === "24H"
            ? 24 * 3600 * 1000
            : timeframe === "7D"
              ? 7 * 24 * 3600 * 1000
              : 30 * 24 * 3600 * 1000;

    const filtered = runs.filter((r) => Date.parse(r.timestamp) >= latestTs - windowMs);

    if (timeframe === "30D" && filtered.length > 35) {
        const byDay = new Map<string, BenchmarkRunRecord[]>();
        for (const run of filtered) {
            const dayKey = run.timestamp.slice(0, 10);
            const bucket = byDay.get(dayKey);
            if (bucket) bucket.push(run);
            else byDay.set(dayKey, [run]);
        }

        return Array.from(byDay.entries()).map(([day, bucket]) => {
            const mergedResults: BenchmarkRunRecord["results"] = {};

            for (const target of dataset.targets) {
                const samples = bucket
                    .map((b) => b.results[target.id])
                    .filter((s): s is BenchmarkRunSample => Boolean(s));
                if (samples.length === 0) continue;

                const avgOf = (fn: (s: BenchmarkRunSample) => number) =>
                    round1(samples.reduce((acc, s) => acc + fn(s), 0) / samples.length);

                mergedResults[target.id] = {
                    id: target.id,
                    p50: avgOf((s) => s.p50),
                    p95: avgOf((s) => s.p95),
                    avg: avgOf((s) => s.avg),
                    min: avgOf((s) => s.min),
                    dnsMs: avgOf((s) => s.dnsMs),
                    tlsMs: avgOf((s) => s.tlsMs),
                    ttfbMs: avgOf((s) => s.ttfbMs),
                    ok: samples.every((s) => s.ok),
                };
            }

            return {
                timestamp: `${day}T12:00:00.000Z`,
                probeOrigin: bucket[0].probeOrigin,
                results: mergedResults,
            };
        });
    }

    return filtered;
}

/*
 * DOCU: Builds leaderboard rows from the latest sample of each target, sorted by p50 ascending
 * @param {BenchmarksDataset} dataset - Full benchmark dataset
 * @param {TimeframeKey} timeframe - 24H, 7D or 30D
 * @returns {LeaderboardRow[]} - Sorted leaderboard rows
 *
 */
export function buildLeaderboardRows(
    dataset: BenchmarksDataset,
    timeframe: TimeframeKey
): LeaderboardRow[] {
    const runs = filterRunsByTimeframe(dataset, timeframe);
    const effectiveRuns = runs.length > 0 ? runs : dataset.runs;

    return dataset.targets
        .map((target) => {
            const samples = effectiveRuns
                .map((r) => r.results[target.id])
                .filter((s): s is BenchmarkRunSample => Boolean(s));

            const latest = samples[samples.length - 1];
            const p50 = latest?.p50 ?? 0;
            const p95 = latest?.p95 ?? 0;
            const avg = latest?.avg ?? 0;
            const min = latest?.min ?? 0;
            const dnsMs = latest?.dnsMs ?? target.dnsBaselineMs;
            const tlsMs = latest?.tlsMs ?? target.tlsBaselineMs;
            const ttfbMs = latest?.ttfbMs ?? round1(Math.max(1, p50 - dnsMs - tlsMs));

            const okCount = samples.filter((s) => s.ok).length;
            const uptimePct =
                samples.length > 0 ? Math.round((okCount / samples.length) * 10000) / 100 : 100;

            const trend = samples.slice(-16).map((s) => s.p50);

            return {
                id: target.id,
                name: target.name,
                shortName: target.shortName,
                provider: target.provider,
                region: target.region,
                regionCode: target.regionCode,
                regionGroup: target.regionGroup,
                endpoint: target.endpoint,
                routePath: target.routePath,
                subseaCable: target.subseaCable,
                monthlyCostUsd: target.monthlyCostUsd,
                costTierLabel: target.costTierLabel,
                costSpeedScore: computeCostSpeedScore(p50, target.monthlyCostUsd),
                color: target.color,
                p50,
                p95,
                avg,
                min,
                dnsMs,
                tlsMs,
                ttfbMs,
                uptimePct,
                trend,
                statusLabel: getLatencyStatusLabel(p50),
                tone: getLatencyTone(p50),
            };
        })
        .sort((a, b) => a.p50 - b.p50);
}

/*
 * DOCU: Computes the KPI tile values from the leaderboard rows
 * @param {LeaderboardRow[]} leaderboard - Rows from buildLeaderboardRows
 * @returns {object} - Fastest SEA row, Singapore mean and trend, SEA and global means, global delta and mean uptime
 *
 */
export function computeKpiMetrics(leaderboard: LeaderboardRow[]) {
    const seaRows = leaderboard.filter((r) => r.regionGroup === "sea");
    const fastestSea = seaRows[0] ?? leaderboard[0];

    const singaporeRows = leaderboard.filter(
        (r) =>
            r.regionCode.toLowerCase().includes("sin") ||
            r.regionCode.toLowerCase().includes("sgp") ||
            r.regionCode.toLowerCase().includes("ap-southeast-1") ||
            r.regionCode.toLowerCase().includes("asia-southeast1")
    );

    const avgMnlSin =
        singaporeRows.length > 0
            ? round1(singaporeRows.reduce((sum, r) => sum + r.p50, 0) / singaporeRows.length)
            : 0;

    const sinTrend =
        singaporeRows[0]?.trend.map((_, idx) =>
            round1(
                singaporeRows.reduce((sum, r) => sum + (r.trend[idx] ?? r.p50), 0) /
                    singaporeRows.length
            )
        ) ?? [];

    const seaAvg =
        seaRows.length > 0
            ? round1(seaRows.reduce((sum, r) => sum + r.p50, 0) / seaRows.length)
            : 0;

    const globalRows = leaderboard.filter((r) => r.regionGroup === "global");
    const globalAvg =
        globalRows.length > 0
            ? round1(globalRows.reduce((sum, r) => sum + r.p50, 0) / globalRows.length)
            : 0;
    const globalDelta = round1(Math.max(0, globalAvg - seaAvg));

    const uptimeAvg =
        leaderboard.length > 0
            ? Math.round(
                  (leaderboard.reduce((sum, r) => sum + r.uptimePct, 0) / leaderboard.length) *
                      100
              ) / 100
            : 100;

    return {
        fastestSea,
        avgMnlSin,
        sinTrend,
        globalDelta,
        globalAvg,
        seaAvg,
        uptimeAvg,
    };
}