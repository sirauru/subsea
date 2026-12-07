import { NextResponse } from "next/server";
import { executeGlobalpingProbe, isValidationError } from "@/lib/probeEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * DOCU: Runs a multi-country HTTP probe through Globalping for the URL in the JSON body
 * @param {Request} request - POST request with body { url: string, countries?: string[] }
 * @returns {Promise<NextResponse>} - 200 with per node results, 400 on bad input or blocked target, 502 on upstream failure
 *
 */
export async function POST(request: Request) {
    let body: { url?: unknown; countries?: unknown } | null = null;

    try {
        body = (await request.json()) as { url?: unknown; countries?: unknown };
    } catch {
        return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }

    if (!body || typeof body.url !== "string") {
        return NextResponse.json(
            { error: "Request body must include a valid target url string." },
            { status: 400 }
        );
    }

    const countries = Array.isArray(body.countries)
        ? body.countries.filter((c): c is string => typeof c === "string")
        : undefined;

    try {
        const result = await executeGlobalpingProbe(body.url, countries);

        return NextResponse.json(result, {
            headers: { "Cache-Control": "no-store" },
        });
    } catch (err) {
        const message = err instanceof Error ? err.message : "Global probe failed.";

        return NextResponse.json(
            { error: message },
            { status: isValidationError(message) ? 400 : 502 }
        );
    }
}