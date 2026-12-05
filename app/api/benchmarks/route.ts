import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const filePath = path.join(process.cwd(), "data", "benchmarks.json");
        const raw = await fs.readFile(filePath, "utf-8");

        return new Response(raw, {
            status: 200,
            headers: {
                "Content-Type": "application/json",
                "Cache-Control": "no-store",
            },
        });
    } catch (err) {
        return NextResponse.json(
            {
                error: "Unable to load regional benchmark dataset.",
                detail: err instanceof Error ? err.message : "Unknown error",
            },
            { status: 500 }
        );
    }
}