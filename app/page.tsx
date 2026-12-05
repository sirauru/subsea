"use client";

import { useCallback, useEffect, useState } from "react";
import { HeroSection } from "@/components/HeroSection";
import { ProbeCommandBar } from "@/components/ProbeCommandBar";
import { TelemetryLineChart } from "@/components/TelemetryLineChart";
import type { BenchmarksDataset, TimeframeKey } from "@/types/telemetry";

export default function Page() {
    const [dataset, setDataset] = useState<BenchmarksDataset | null>(null);
    const [loading, setLoading] = useState(true);
    const [timeframe, setTimeframe] = useState<TimeframeKey>("7D");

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

    return (
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
            <div className="flex flex-col gap-6 md:gap-10">
                <HeroSection leaderboard={[]} onStartProbe={() => {}} />
                <ProbeCommandBar />
                <TelemetryLineChart
                    dataset={dataset}
                    timeframe={timeframe}
                    onTimeframeChange={setTimeframe}
                    loading={loading}
                />
            </div>
        </main>
    );
}