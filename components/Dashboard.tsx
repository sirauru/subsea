"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Button,
    Column,
    Feedback,
    Grid,
    Heading,
    IconButton,
    Line,
    Logo,
    Row,
    StatTile,
    Text,
} from "@once-ui-system/core";
import { Sparkline } from "@once-ui-system/core/data";
import { buildLeaderboardRows, computeKpiMetrics, formatMeasuredFrom } from "@/lib/telemetry";
import type {
    BenchmarksDataset,
    BrowserProbeResult,
    ProbeResponse,
    TimeframeKey,
} from "@/types/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";
import { GithubIcon } from "./GithubIcon";
import { GlobalRegionMatrix } from "./GlobalRegionMatrix";
import { HeroSection } from "./HeroSection";
import { ProbeCommandBar } from "./ProbeCommandBar";
import { RegionalLeaderboardTable } from "./RegionalLeaderboardTable";
import { TelemetryLineChart } from "./TelemetryLineChart";

const NAV_LINKS = [
    { href: "#probe", label: "Live Probe" },
    { href: "#telemetry", label: "History" },
    { href: "#leaderboard", label: "Leaderboard" },
    { href: "#global-probes", label: "Global Probes" },
] as const;

const METHODOLOGY_CARDS = [
    {
        title: "Server Phases + Browser Timing",
        body: "Every probe captures live server DNS lookup, TCP connect, TLS handshake, and HTTP TTFB in parallel with your browser's own PerformanceResourceTiming round-trip time.",
    },
    {
        title: "Distributed Globalping Network",
        body: "Multi-region probes run on real community infrastructure across 7 countries via Globalping, exposing actual ISP ASNs, CDN PoP headers, and zero simulated offsets.",
    },
    {
        title: "On-Demand Sweep & Flat JSON",
        body: "All 15 cloud & edge targets are probed every 6 hours by a GitHub Actions runner and kept as a rolling 30-day history in a flat JSON file.",
    },
] as const;

const METHODOLOGY_NOTES = [
    "Viewpoint: scheduled data is measured from a GitHub Actions runner in the US, so APAC targets look slower than they do from Asia. Use Benchmark Your URL or Global Probes for other locations.",
    "Sample size: each target gets 3 warm requests per run, so p50 and p95 come from few points. Read them as indicative, not as exact tail latency.",
    "Targets: AWS rows probe S3 regional endpoints. They show network distance to that region, not the latency of other AWS services.",
    "Success rate: share of probe runs that returned an HTTP status below 500.",
] as const;

export function Dashboard() {
    const { muted, toggleMuted, playCue } = useAudioFeedback();
    const [dataset, setDataset] = useState<BenchmarksDataset | null>(null);
    const [serverOrigin, setServerOrigin] = useState("HOST SERVER");
    const [loading, setLoading] = useState(true);
    const [sweeping, setSweeping] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [timeframe, setTimeframe] = useState<TimeframeKey>("7D");
    const [liveProbe, setLiveProbe] = useState<ProbeResponse | null>(null);
    const [liveBrowserProbe, setLiveBrowserProbe] = useState<BrowserProbeResult | null>(null);
    const [externalProbe, setExternalProbe] = useState<{ url: string; nonce: number } | null>(
        null
    );

    const loadTelemetry = useCallback(async () => {
        setLoading(true);
        setLoadError(null);

        try {
            const [benchRes, originRes] = await Promise.all([
                fetch("/api/benchmarks", { cache: "no-store" }),
                fetch("/api/origin", { cache: "no-store" }).catch(() => null),
            ]);

            if (!benchRes.ok) {
                throw new Error(`Telemetry dataset returned HTTP ${benchRes.status}`);
            }

            const benchJson = (await benchRes.json()) as BenchmarksDataset;
            setDataset(benchJson);

            if (originRes?.ok) {
                const originJson = (await originRes.json()) as { probeOrigin?: string };
                setServerOrigin(originJson.probeOrigin || benchJson.origin || "HOST SERVER");
            } else if (benchJson.origin) {
                setServerOrigin(benchJson.origin);
            }
        } catch (err) {
            setLoadError(
                err instanceof Error ? err.message : "Failed to load telemetry benchmarks."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadTelemetry();
    }, [loadTelemetry]);

    const handleLiveSweep = useCallback(async () => {
        setSweeping(true);
        setLoadError(null);

        try {
            const res = await fetch("/api/benchmarks/sweep", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            if (!res.ok) {
                throw new Error(`Live benchmark sweep failed with HTTP ${res.status}`);
            }

            const updated = (await res.json()) as BenchmarksDataset;
            setDataset(updated);
            if (updated.origin) {
                setServerOrigin(updated.origin);
            }
            playCue("success", "strong");
        } catch (err) {
            playCue("error");
            setLoadError(
                err instanceof Error ? err.message : "Failed to run live benchmark sweep."
            );
        } finally {
            setSweeping(false);
        }
    }, [playCue]);

    const leaderboard = useMemo(() => {
        if (!dataset) return [];
        return buildLeaderboardRows(dataset, timeframe);
    }, [dataset, timeframe]);

    const kpis = useMemo(() => computeKpiMetrics(leaderboard), [leaderboard]);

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

    const updatedLabel = useMemo(() => {
        if (!dataset?.updatedAt) return "Synced every 6h";

        const dt = new Date(dataset.updatedAt);
        if (Number.isNaN(dt.getTime())) return "Synced every 6h";

        return `Updated ${dt.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZoneName: "short",
        })}`;
    }, [dataset?.updatedAt]);

    const fastest = kpis.fastestNode;
    const fastestUnderBudget = fastest ? fastest.p50 <= 100 : true;

    return (
        <Column as="div" fillWidth minHeight="100vh" background="page" horizontal="center">
            <Column
                as="header"
                fillWidth
                horizontal="center"
                borderBottom
                background="surface"
                style={{ position: "sticky", top: 0, zIndex: 20 }}
            >
                <Row
                    fillWidth
                    maxWidth="xl"
                    height="56"
                    paddingX="24"
                    s={{ paddingX: "16" }}
                    horizontal="between"
                    vertical="center"
                    gap="16"
                >
                    <Logo
                        text="SUBSEA"
                        monogram
                        href="#hero"
                        style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                    />

                    <Row
                        as="nav"
                        gap="24"
                        vertical="center"
                        s={{ hide: true }}
                        aria-label="Primary sections"
                    >
                        {NAV_LINKS.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                onClick={() => playCue("tap")}
                                className="text-sm font-medium text-neutral-weak hover:text-neutral-strong transition-colors whitespace-nowrap shrink-0"
                            >
                                {link.label}
                            </a>
                        ))}
                    </Row>

                    <Row gap="8" vertical="center" style={{ flexShrink: 0 }}>
                        <IconButton
                            icon={muted ? "volumeOff" : "volume"}
                            size="s"
                            variant="secondary"
                            tooltip={muted ? "Unmute tactile audio cues" : "Mute tactile audio cues"}
                            aria-label={muted ? "Unmute audio feedback" : "Mute audio feedback"}
                            aria-pressed={!muted}
                            onClick={toggleMuted}
                        />
                    </Row>
                </Row>
            </Column>

            <Column
                as="main"
                id="main"
                fillWidth
                maxWidth="xl"
                paddingX="24"
                paddingY="40"
                gap="40"
                s={{ paddingX: "16", paddingY: "24", gap: "24" }}
            >
                <HeroSection
                    leaderboard={leaderboard}
                    loading={loading}
                    serverOrigin={dataset?.origin ?? serverOrigin}
                    onStartProbe={handleScrollToProbe}
                />

                <ProbeCommandBar
                    externalTrigger={externalProbe}
                    onOriginDetected={(origin) => setServerOrigin(origin)}
                    onProbeResult={(probe, browserProbe) => {
                        setLiveProbe(probe);
                        setLiveBrowserProbe(browserProbe);
                    }}
                />

                {loadError && (
                    <Feedback
                        tone="danger"
                        showIcon
                        title="Unable to load regional telemetry"
                        description={loadError}
                    >
                        <Button
                            size="s"
                            variant="secondary"
                            label="Retry"
                            prefixIcon="refresh"
                            onClick={() => {
                                playCue("tap");
                                void loadTelemetry();
                            }}
                        />
                    </Feedback>
                )}

                <Column gap="12" fillWidth>
                    <Row fillWidth horizontal="between" vertical="center" wrap gap="8">
                        <Text textVariant="label-default-xs" onBackground="neutral-weak">
                            Global Baseline Snapshot · {timeframe} Window ·{" "}
                            {formatMeasuredFrom(dataset?.origin)}
                        </Text>
                        <Text
                            textVariant="code-default-xs"
                            className="tabular-mono"
                            onBackground="neutral-weak"
                        >
                            {updatedLabel}
                        </Text>
                    </Row>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
                        <StatTile
                            label="Fastest Target (from US runner)"
                            icon="probeBolt"
                            loading={loading}
                            value={
                                <span className="tabular-mono">
                                    {fastest ? `${fastest.p50.toFixed(1)} ms` : "—"}
                                </span>
                            }
                            hint={fastest ? fastest.name : "Global Anycast"}
                            delta={
                                fastest
                                    ? {
                                          label: fastestUnderBudget
                                              ? `${Math.round(100 - fastest.p50)}ms under budget`
                                              : `${Math.round(fastest.p50 - 100)}ms over budget`,
                                          direction: fastestUnderBudget ? "down" : "up",
                                          tone: fastestUnderBudget ? "success" : "warning",
                                      }
                                    : undefined
                            }
                            chart={
                                fastest ? (
                                    <Sparkline
                                        data={fastest.trend}
                                        variant="area"
                                        color="cyan"
                                        height={28}
                                        showLast
                                    />
                                ) : undefined
                            }
                        />

                        <StatTile
                            label="APAC Avg (from US runner)"
                            icon="edgeGlobe"
                            loading={loading}
                            value={
                                <span className="tabular-mono">
                                    {kpis.apacAvg ? `${kpis.apacAvg.toFixed(1)} ms` : "—"}
                                </span>
                            }
                            hint="Mean p50 across 6 APAC regions"
                            delta={{
                                label: kpis.apacAvg < 50 ? "Sub-50ms tier" : "Trans-regional tier",
                                tone: kpis.apacAvg < 50 ? "success" : "warning",
                            }}
                            chart={
                                kpis.apacTrend.length > 0 ? (
                                    <Sparkline
                                        data={kpis.apacTrend}
                                        variant="area"
                                        color="emerald"
                                        height={28}
                                        showLast
                                    />
                                ) : undefined
                            }
                        />

                        <StatTile
                            label="Americas & Europe Avg"
                            icon="arrowsRightLeft"
                            loading={loading}
                            value={
                                <span className="tabular-mono">
                                    {kpis.westAvg ? `${kpis.westAvg.toFixed(1)} ms` : "—"}
                                </span>
                            }
                            hint={`US/EU vs Anycast (${kpis.anycastAvg.toFixed(1)}ms)`}
                            delta={{
                                label:
                                    kpis.westAvg > kpis.anycastAvg
                                        ? `+${(kpis.westAvg - kpis.anycastAvg).toFixed(1)}ms vs Anycast`
                                        : "Regional baseline",
                                direction: "up",
                                tone: "neutral",
                            }}
                            chart={
                                kpis.westTrend.length > 0 ? (
                                    <Sparkline
                                        data={kpis.westTrend}
                                        variant="area"
                                        color="blue"
                                        height={28}
                                        showLast
                                    />
                                ) : undefined
                            }
                        />

                        <StatTile
                            label="Probe Success Rate"
                            icon="shieldCheck"
                            loading={loading}
                            value={
                                <span className="tabular-mono">
                                    {kpis.uptimeAvg ? `${kpis.uptimeAvg.toFixed(2)}%` : "—"}
                                </span>
                            }
                            hint={`${leaderboard.length || 15} probed edge & regional targets`}
                            delta={{
                                label: "Sampled every 6h",
                                tone: kpis.uptimeAvg >= 99 ? "success" : "warning",
                            }}
                        />
                    </div>
                </Column>

                <TelemetryLineChart
                    dataset={dataset}
                    timeframe={timeframe}
                    onTimeframeChange={setTimeframe}
                    loading={loading}
                    sweeping={sweeping}
                    onSweep={() => void handleLiveSweep()}
                />

                <RegionalLeaderboardTable
                    rows={leaderboard}
                    loading={loading}
                    onProbeEndpoint={handleProbeEndpoint}
                />

                <GlobalRegionMatrix liveProbe={liveProbe} liveBrowserProbe={liveBrowserProbe} />

                <Line />

                <Column id="methodology" fillWidth gap="16">
                    <Column gap="4">
                        <Text textVariant="label-default-xs" onBackground="brand-medium">
                            Telemetry Architecture
                        </Text>
                        <Heading as="h2" textVariant="heading-strong-m">
                            Measurement Methodology &amp; Guardrails
                        </Heading>
                    </Column>

                    <Grid columns="3" gap="16" m={{ columns: 1 }}>
                        {METHODOLOGY_CARDS.map((card) => (
                            <Column
                                key={card.title}
                                background="surface"
                                border
                                radius="l"
                                padding="20"
                                gap="8"
                            >
                                <Text textVariant="label-strong-s" onBackground="neutral-strong">
                                    {card.title}
                                </Text>
                                <Text textVariant="body-default-s" onBackground="neutral-weak">
                                    {card.body}
                                </Text>
                            </Column>
                        ))}
                    </Grid>

                    <ul className="flex flex-col gap-2 pl-4 list-disc marker:text-zinc-600">
                        {METHODOLOGY_NOTES.map((note) => (
                            <li key={note}>
                                <Text textVariant="body-default-xs" onBackground="neutral-weak">
                                    {note}
                                </Text>
                            </li>
                        ))}
                    </ul>
                </Column>

                <Row
                    as="footer"
                    fillWidth
                    horizontal="between"
                    vertical="center"
                    paddingTop="16"
                    borderTop
                    gap="16"
                >
                    <Text textVariant="body-default-xs" onBackground="neutral-weak">
                        © 2026 JCS
                    </Text>

                    <a
                        href="https://github.com/sirauru"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Visit sirauru on GitHub"
                        title="GitHub: sirauru"
                        onClick={() => playCue("tap")}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-[var(--radius-m)] border border-[var(--neutral-border-medium)] bg-[var(--neutral-alpha-weak)] hover:bg-[var(--neutral-alpha-medium)] text-zinc-200 transition-colors"
                    >
                        <GithubIcon className="h-4 w-4" />
                    </a>
                </Row>
            </Column>
        </Column>
    );
}