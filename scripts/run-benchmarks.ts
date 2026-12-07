import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appendRun, probeTarget } from "../lib/benchmarkSweep.ts";
import { detectProbeOrigin } from "../lib/probeEngine.ts";
import type {
    BenchmarkRunRecord,
    BenchmarkRunSample,
    BenchmarksDataset,
} from "../types/telemetry.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, "..", "data", "benchmarks.json");

/*
 * DOCU: Probes every target one at a time, appends the run to data/benchmarks.json and prunes runs older than 30 days. Targets run in sequence so probes do not compete for bandwidth
 * @throws {Error} - Dataset cannot be read or written, or every target fails
 *
 */
async function main() {
    const raw = await fs.readFile(DATA_PATH, "utf-8");
    const dataset = JSON.parse(raw) as BenchmarksDataset;

    const now = new Date();
    const results: Record<string, BenchmarkRunSample> = {};

    for (const target of dataset.targets) {
        const sample = await probeTarget(target);
        results[target.id] = sample;

        if (sample.ok) {
            console.log(
                `[ok] ${target.name}: p50=${sample.p50}ms dns=${sample.dnsMs} tcp=${sample.tcpMs} tls=${sample.tlsMs}`
            );
        } else {
            console.warn(`[warn] ${target.name}: probe failed`);
        }
    }

    const okCount = Object.values(results).filter((sample) => sample.ok).length;
    if (okCount === 0) {
        throw new Error("Every target failed. Dataset left unchanged.");
    }

    const origin = process.env.GITHUB_ACTIONS ? "GITHUB RUNNER · US" : detectProbeOrigin();

    const run: BenchmarkRunRecord = {
        timestamp: now.toISOString(),
        probeOrigin: origin,
        results,
    };

    const updated = appendRun(dataset, run, now);

    await fs.writeFile(DATA_PATH, `${JSON.stringify(updated, null, 2)}\n`, "utf-8");
    console.log(
        `Updated ${DATA_PATH} (${updated.runs.length} runs retained, ${okCount}/${dataset.targets.length} targets ok).`
    );
}

main().catch((err) => {
    console.error("Benchmark run failed:", err);
    process.exit(1);
});