import { NextResponse } from "next/server";
import { executeLiveProbe } from "@/lib/probeEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "sin1";

const VALIDATION_MARKERS = [
    "blocked",
    "permitted",
    "Invalid URL",
    "valid URL",
    "hostname",
    "restricted",
    "resolve",
];

/*
 * DOCU: Runs a live latency probe against the URL in the JSON body
 * @param {Request} request - POST request with body { url: string, samples?: number }
 * @returns {Promise<NextResponse>} - 200 with probe result, 400 on bad input or blocked target, 502 on upstream failure
 *
 */
export async function POST(request: Request) {
    let body: { url?: unknown; samples?: unknown } | null = null;

    try {
        body = (await request.json()) as { url?: unknown; samples?: unknown };
    } catch {
        return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }

    if (!body || typeof body.url !== "string") {
        return NextResponse.json(
            { error: "Request body must include a valid target url string." },
            { status: 400 }
        );
    }

    const rawSamples =
        typeof body.samples === "number"
            ? body.samples
            : typeof body.samples === "string"
              ? Number(body.samples)
              : 3;

    try {
        const headers = Object.fromEntries(request.headers.entries());
        const result = await executeLiveProbe(body.url, rawSamples, headers);

        return NextResponse.json(result, {
            headers: { "Cache-Control": "no-store" },
        });
    } catch (err) {
        const message = err instanceof Error ? err.message : "Probe request failed.";
        const isValidationError = VALIDATION_MARKERS.some((marker) => message.includes(marker));

        return NextResponse.json({ error: message }, { status: isValidationError ? 400 : 502 });
    }
}