import { executeLiveProbe, type RequestHeaders } from "./probeEngine";
import type {
    BenchmarkRunRecord,
    BenchmarkRunSample,
    BenchmarkTargetMeta,
    BenchmarksDataset,
} from "@/types/telemetry";

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/*
 * DOCU: Probes one benchmark target with 3 warm samples and maps the result to a run sample
 * @param {BenchmarkTargetMeta} target - Target to probe
 * @param {RequestHeaders} reqHeaders - Incoming request headers for origin detection
 * @returns {Promise<BenchmarkRunSample>} - Measured sample, or a zeroed sample with ok false when the probe fails
 *
 */
export async function probeTarget(
    target: BenchmarkTargetMeta,
    reqHeaders?: RequestHeaders
): Promise<BenchmarkRunSample> {
    try {
        const probe = await executeLiveProbe(target.endpoint, 3, reqHeaders);

        return {
            id: target.id,
            p50: probe.stats.p50,
            p95: probe.stats.p95,
            avg: probe.stats.avg,
            min: probe.stats.min,
            dnsMs: probe.phases.dnsMs,
            tcpMs: probe.phases.tcpMs,
            tlsMs: probe.phases.tlsMs,
            ttfbMs: probe.phases.ttfbMs,
            ok: probe.httpStatus > 0 && probe.httpStatus < 500,
        };
    } catch {
        return {
            id: target.id,
            p50: 0,
            p95: 0,
            avg: 0,
            min: 0,
            dnsMs: 0,
            tcpMs: 0,
            tlsMs: 0,
            ttfbMs: 0,
            ok: false,
        };
    }
}

/*
 * DOCU: Adds a run to the dataset and drops runs older than 30 days
 * @param {BenchmarksDataset} dataset - Current dataset
 * @param {BenchmarkRunRecord} run - Run to add
 * @param {Date} now - Reference time for the retention window
 * @returns {BenchmarksDataset} - New dataset with the run appended, origin and updatedAt refreshed
 *
 */
export function appendRun(
    dataset: BenchmarksDataset,
    run: BenchmarkRunRecord,
    now: Date = new Date()
): BenchmarksDataset {
    const cutoff = now.getTime() - RETENTION_MS;
    const retained = dataset.runs.filter((existing) => {
        const ts = Date.parse(existing.timestamp);
        return !Number.isNaN(ts) && ts >= cutoff;
    });
    retained.push(run);

    return {
        ...dataset,
        origin: run.probeOrigin,
        updatedAt: now.toISOString(),
        runs: retained,
    };
}