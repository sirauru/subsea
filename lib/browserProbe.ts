import type { BrowserProbeResult, BrowserProbeSample } from "@/types/telemetry";
import { round1 } from "@/lib/telemetry";

const SOURCE_LABEL = "Your Browser (Device / Local ISP)";

function percentile(sortedValues: number[], p: number): number {
    if (sortedValues.length === 0) return 0;
    if (sortedValues.length === 1) return sortedValues[0];

    const idx = (p / 100) * (sortedValues.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sortedValues[lo];

    const frac = idx - lo;
    return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * frac;
}

/*
 * DOCU: Sends one no-cors GET from the browser and reads its resource timing entry
 * @param {string} targetUrl - Full http or https URL
 * @returns {Promise<{ ms: number; resourceEntryDurationMs: number | null; ttfbMs: number | null }>} - Entry duration when the browser exposes it, otherwise wall clock time, plus the time to first byte when available
 * @throws {Error} - Network failure, blocked request or 8 second timeout
 *
 */
async function singleBrowserFetch(targetUrl: string): Promise<{
    ms: number;
    resourceEntryDurationMs: number | null;
    ttfbMs: number | null;
}> {
    const canReadEntries =
        typeof performance !== "undefined" && typeof performance.getEntriesByType === "function";
    const beforeEntries = canReadEntries ? performance.getEntriesByType("resource").length : 0;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    const start = performance.now();

    try {
        await fetch(targetUrl, {
            method: "GET",
            mode: "no-cors",
            cache: "no-store",
            credentials: "omit",
            signal: controller.signal,
        });
    } finally {
        window.clearTimeout(timeoutId);
    }

    const wallMs = round1(performance.now() - start);

    let resourceEntryDurationMs: number | null = null;
    let ttfbMs: number | null = null;

    if (canReadEntries) {
        const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const recent = entries.slice(beforeEntries);
        const matched = [...recent]
            .reverse()
            .find((entry) => entry.name.startsWith(targetUrl) || targetUrl.startsWith(entry.name));

        if (matched) {
            if (matched.duration > 0) {
                resourceEntryDurationMs = round1(matched.duration);
            }
            if (matched.responseStart > 0 && matched.requestStart > 0) {
                ttfbMs = round1(matched.responseStart - matched.requestStart);
            }
        }
    }

    return {
        ms: resourceEntryDurationMs ?? wallMs,
        resourceEntryDurationMs,
        ttfbMs,
    };
}

/*
 * DOCU: Measures round-trip latency from the visitor's browser and local ISP with 1 cold request and up to 5 warm requests
 * @param {string} rawUrl - URL or hostname, https is added when the scheme is missing
 * @param {number} warmCount - Warm request count, clamped from 1 to 5
 * @returns {Promise<BrowserProbeResult>} - Samples and stats, or ok false with an error message when the request is blocked or fails
 *
 */
export async function runBrowserProbe(rawUrl: string, warmCount = 3): Promise<BrowserProbeResult> {
    const testedAt = new Date().toISOString();
    const trimmed = rawUrl.trim();
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    try {
        const cold = await singleBrowserFetch(url);
        const samples: BrowserProbeSample[] = [
            {
                index: 0,
                kind: "cold",
                ms: cold.ms,
                resourceEntryDurationMs: cold.resourceEntryDurationMs,
            },
        ];

        let latestTtfb = cold.ttfbMs;
        const count = Math.max(1, Math.min(5, warmCount));

        for (let i = 1; i <= count; i++) {
            const warm = await singleBrowserFetch(url);
            samples.push({
                index: i,
                kind: "warm",
                ms: warm.ms,
                resourceEntryDurationMs: warm.resourceEntryDurationMs,
            });
            if (warm.ttfbMs !== null) {
                latestTtfb = warm.ttfbMs;
            }
        }

        const warmMs = samples
            .filter((s) => s.kind === "warm")
            .map((s) => s.ms)
            .sort((a, b) => a - b);

        const min = round1(warmMs[0] ?? cold.ms);
        const max = round1(warmMs[warmMs.length - 1] ?? cold.ms);
        const avg = round1(warmMs.reduce((acc, v) => acc + v, 0) / Math.max(1, warmMs.length));
        const p50 = round1(percentile(warmMs, 50));
        const p95 = round1(percentile(warmMs, 95));

        return {
            url,
            testedAt,
            ok: true,
            coldMs: cold.ms,
            samples,
            stats: { min, avg, p50, p95, max },
            ttfbMs: latestTtfb,
            sourceLabel: SOURCE_LABEL,
        };
    } catch (err) {
        return {
            url,
            testedAt,
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : "Browser probe blocked by network or CSP policy.",
            coldMs: 0,
            samples: [],
            stats: { min: 0, avg: 0, p50: 0, p95: 0, max: 0 },
            ttfbMs: null,
            sourceLabel: SOURCE_LABEL,
        };
    }
}