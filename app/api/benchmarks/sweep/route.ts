import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { appendRun, probeTarget } from "@/lib/benchmarkSweep";
import { detectProbeOrigin } from "@/lib/probeEngine";
import type { BenchmarkRunRecord, BenchmarksDataset } from "@/types/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * DOCU: Probes every benchmark target in parallel, appends the run to the dataset and returns the updated dataset. The file is rewritten when the filesystem is writable
 * @param {Request} request - POST request, body not used
 * @returns {Promise<NextResponse>} - 200 with the updated dataset, 500 when the dataset cannot be read or swept
 *
 */
export async function POST(request: Request) {
    try {
        const filePath = path.join(process.cwd(), "data", "benchmarks.json");
        const raw = await fs.readFile(filePath, "utf-8");
        const dataset = JSON.parse(raw) as BenchmarksDataset;

        const headers = Object.fromEntries(request.headers.entries());
        const now = new Date();

        const samples = await Promise.all(
            dataset.targets.map((target) => probeTarget(target, headers))
        );

        const results: BenchmarkRunRecord["results"] = {};
        for (const sample of samples) {
            results[sample.id] = sample;
        }

        const run: BenchmarkRunRecord = {
            timestamp: now.toISOString(),
            probeOrigin: detectProbeOrigin(headers),
            results,
        };

        const updated = appendRun(dataset, run, now);

        await fs
            .writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf-8")
            .catch(() => {});

        return NextResponse.json(updated, {
            headers: { "Cache-Control": "no-store" },
        });
    } catch (err) {
        return NextResponse.json(
            {
                error: "Unable to execute live benchmark sweep.",
                detail: err instanceof Error ? err.message : "Unknown error",
            },
            { status: 500 }
        );
    }
}