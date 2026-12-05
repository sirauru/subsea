import { NextResponse } from "next/server";
import { detectProbeOrigin } from "@/lib/probeEngine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    const headers = Object.fromEntries(request.headers.entries());

    return NextResponse.json({
        probeOrigin: detectProbeOrigin(headers),
        timestamp: new Date().toISOString(),
    });
}