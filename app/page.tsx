"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HeroSection } from "@/components/HeroSection";
import { ProbeCommandBar } from "@/components/ProbeCommandBar";
import { RegionalLeaderboardTable } from "@/components/RegionalLeaderboardTable";
import { TelemetryLineChart } from "@/components/TelemetryLineChart";
import { buildLeaderboardRows } from "@/lib/telemetry";
import type { BenchmarksDataset, TimeframeKey } from "@/types/telemetry";

export default function Page() {
    const [dataset, setDataset] = useState<BenchmarksDataset | null>(null);
    const [loading, setLoading] = useState(true);
    const [timeframe, setTimeframe] = useState<TimeframeKey>("7D");
    const [externalProbe, setExternalProbe] = useState<{ url: string; nonce: number } | null>(
        null
    );

    const loadTelemetry = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch("/api/benchmarks", { cache: "no-store" });
            if (!res.ok) {
                throw new Error(`Telemetry dataset returned HTTP ${res.status}`);
            }
            setDataset((await res.json()) as BenchmarksDataset);
        } catch {
            setDataset(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadTelemetry();
    }, [loadTelemetry]);

    const leaderboard = useMemo(() => {
        if (!dataset) return [];
        return buildLeaderboardRows(dataset, timeframe);
    }, [dataset, timeframe]);

    const handleScrollToProbe = useCallback(() => {
        const el = document.getElementById("probe");
        if (!el) return;

        el.scrollIntoView({ behavior: "smooth", block: "start" });
        window.setTimeout(() => {
            const input = document.getElementById("probe-url-input") as HTMLInputElement | null;
            input?.focus({ preventScroll: true });
        }, 420);
    }, []);

    const handleProbeEndpoint = useCallback((url: string) => {
        setExternalProbe({ url, nonce: Date.now() });
        document.getElementById("probe")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, []);

    return (
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
            <div className="flex flex-col gap-6 md:gap-10">
                <HeroSection
                    leaderboard={leaderboard}
                    loading={loading}
                    onStartProbe={handleScrollToProbe}
                />
                <ProbeCommandBar externalTrigger={externalProbe} />
                <TelemetryLineChart
                    dataset={dataset}
                    timeframe={timeframe}
                    onTimeframeChange={setTimeframe}
                    loading={loading}
                />
                <RegionalLeaderboardTable
                    rows={leaderboard}
                    loading={loading}
                    onProbeEndpoint={handleProbeEndpoint}
                />
            </div>
        </main>
    );
}