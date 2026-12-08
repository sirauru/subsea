"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Globe, Laptop } from "lucide-react";
import { Button, Column, Feedback, Heading, Row, Skeleton, Tag, Text } from "@once-ui-system/core";
import type { BrowserProbeResult, GlobalProbeResponse, ProbeResponse } from "@/types/telemetry";
import { runBrowserProbe } from "@/lib/browserProbe";
import { getLatencyTone } from "@/lib/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";

interface GlobalRegionMatrixProps {
    liveProbe: ProbeResponse | null;
    liveBrowserProbe: BrowserProbeResult | null;
}

interface TargetPreset {
    id: string;
    label: string;
    url: string;
}

const DEFAULT_COUNTRIES = ["US", "DE", "GB", "SG", "JP", "AU", "PH"];

const BASE_PRESETS: TargetPreset[] = [
    { id: "cf", label: "cloudflare.com", url: "https://cloudflare.com" },
    { id: "vercel", label: "vercel.com", url: "https://vercel.com" },
    { id: "supabase", label: "supabase.com", url: "https://supabase.com" },
    { id: "aws", label: "aws.amazon.com", url: "https://aws.amazon.com" },
];

const TONE_TEXT = {
    success: "success-strong",
    warning: "warning-strong",
    danger: "danger-strong",
} as const;

const TABLE_HEADERS = [
    { label: "Probe Location", align: "text-left" },
    { label: "ISP / Network", align: "text-left" },
    { label: "DNS / TCP / TLS", align: "text-right" },
    { label: "TTFB", align: "text-right" },
    { label: "Total RTT", align: "text-right" },
] as const;

export function GlobalRegionMatrix({ liveProbe, liveBrowserProbe }: GlobalRegionMatrixProps) {
    const { playCue } = useAudioFeedback();

    const presets = useMemo<TargetPreset[]>(() => {
        if (!liveProbe) return BASE_PRESETS;
        return [
            {
                id: "live-probe",
                label: `Live: ${liveProbe.hostname}`,
                url: liveProbe.normalizedUrl,
            },
            ...BASE_PRESETS,
        ];
    }, [liveProbe]);

    const [selectedId, setSelectedId] = useState<string>("cf");
    const [globalData, setGlobalData] = useState<GlobalProbeResponse | null>(null);
    const [browserData, setBrowserData] = useState<BrowserProbeResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const reqIdRef = useRef(0);
    const initializedRef = useRef(false);

    const selectedIndex = Math.max(
        0,
        presets.findIndex((p) => p.id === selectedId)
    );
    const activePreset = presets[selectedIndex] ?? presets[0];

    /*
     * DOCU: Runs the Globalping probe and the browser probe in parallel for one target and stores both results. A newer request replaces an older one
     * @param {string} targetUrl - URL to probe
     * @param {BrowserProbeResult | null} reuseBrowser - Browser result to reuse when it was measured for the same URL
     *
     */
    const executeGlobalCheck = useCallback(
        async (targetUrl: string, reuseBrowser?: BrowserProbeResult | null) => {
            const reqId = ++reqIdRef.current;
            setLoading(true);
            setErrorMsg(null);

            try {
                const globalPromise = fetch("/api/global-probe", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: targetUrl, countries: DEFAULT_COUNTRIES }),
                }).then(async (res) => {
                    const payload = (await res.json()) as GlobalProbeResponse & {
                        error?: string;
                    };
                    if (!res.ok) {
                        throw new Error(payload.error || `Global probe returned HTTP ${res.status}`);
                    }
                    return payload;
                });

                const browserPromise =
                    reuseBrowser && reuseBrowser.url === targetUrl
                        ? Promise.resolve(reuseBrowser)
                        : runBrowserProbe(targetUrl, 2);

                const [globalPayload, browserPayload] = await Promise.all([
                    globalPromise,
                    browserPromise,
                ]);

                if (reqIdRef.current !== reqId) return;
                setGlobalData(globalPayload);
                setBrowserData(browserPayload);
            } catch (err) {
                if (reqIdRef.current !== reqId) return;
                setErrorMsg(
                    err instanceof Error
                        ? err.message
                        : "Unable to complete distributed global probe."
                );
            } finally {
                if (reqIdRef.current === reqId) {
                    setLoading(false);
                }
            }
        },
        []
    );

    useEffect(() => {
        if (initializedRef.current) return;
        initializedRef.current = true;
        void executeGlobalCheck(BASE_PRESETS[0].url);
    }, [executeGlobalCheck]);

    useEffect(() => {
        if (!liveProbe) return;
        setSelectedId("live-probe");
        void executeGlobalCheck(liveProbe.normalizedUrl, liveBrowserProbe);
    }, [liveProbe, liveBrowserProbe, executeGlobalCheck]);

    const handleSelectPreset = (preset: TargetPreset) => {
        playCue("select");
        setSelectedId(preset.id);
        const reuse = preset.id === "live-probe" ? liveBrowserProbe : undefined;
        void executeGlobalCheck(preset.url, reuse);
    };

    const cyclePreset = (delta: number) => {
        const nextIdx = (selectedIndex + delta + presets.length) % presets.length;
        handleSelectPreset(presets[nextIdx]);
    };

    const sortedProbes = useMemo(() => {
        if (!globalData?.probes) return [];
        return [...globalData.probes].sort((a, b) => {
            if (a.status !== b.status) return a.status === "finished" ? -1 : 1;
            return a.totalMs - b.totalMs;
        });
    }, [globalData]);

    const activeBrowser =
        selectedId === "live-probe" && liveBrowserProbe ? liveBrowserProbe : browserData;

    return (
        <Column id="global-probes" fillWidth gap="20" s={{ gap: "16" }}>
            <Row
                fillWidth
                horizontal="between"
                vertical="end"
                gap="16"
                m={{ direction: "column", horizontal: "start" }}
            >
                <Column gap="4">
                    <Text textVariant="label-default-xs" onBackground="brand-medium">
                        Distributed Real Network Telemetry
                    </Text>
                    <Heading as="h2" textVariant="display-strong-xs">
                        Global Multi-Region Probe &amp; Your Connection
                    </Heading>
                    <Text textVariant="body-default-s" onBackground="neutral-weak">
                        Real measurements executed across 7 countries via Globalping alongside
                        your browser&apos;s own PerformanceResourceTiming round-trip time.
                    </Text>
                </Column>

                <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                    <div className="flex md:hidden items-center justify-between gap-2 w-full rounded-[var(--radius-m)] border border-[var(--neutral-border-medium)] bg-[var(--surface-background)] px-2 py-1.5">
                        <button
                            type="button"
                            onClick={() => cyclePreset(-1)}
                            aria-label="Previous probe target"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-[var(--radius-s)] text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="text-xs font-mono font-medium text-zinc-100 truncate px-2">
                            {activePreset.label}
                        </span>
                        <button
                            type="button"
                            onClick={() => cyclePreset(1)}
                            aria-label="Next probe target"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-[var(--radius-s)] text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>

                    <div className="hidden md:inline-flex items-center gap-1 p-1 rounded-[var(--radius-m)] border border-[var(--neutral-border-medium)] bg-[var(--surface-background)]">
                        {presets.map((preset) => {
                            const active = preset.id === activePreset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => handleSelectPreset(preset)}
                                    className={`px-3 py-1.5 rounded-[var(--radius-s)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                        active
                                            ? "bg-[var(--brand-solid-strong)] text-[var(--brand-on-solid-strong)]"
                                            : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
                                    }`}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                    </div>

                    <Button
                        size="s"
                        variant="secondary"
                        prefixIcon="refresh"
                        loading={loading}
                        disabled={loading}
                        label={loading ? "Probing Cities..." : "Run Global Check"}
                        onClick={() => {
                            playCue("tap");
                            void executeGlobalCheck(activePreset.url);
                        }}
                    />
                </div>
            </Row>

            <div className="w-full rounded-[var(--radius-l)] border border-cyan-500/30 bg-[var(--surface-background)] p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="h-9 w-9 rounded-[var(--radius-m)] bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center shrink-0 text-cyan-300">
                            <Laptop className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <Text textVariant="label-strong-s" onBackground="neutral-strong">
                                    Your Browser (Local Device / ISP)
                                </Text>
                                <Tag size="s" tone="brand" label="Browser Timing API" />
                            </div>
                            <Text
                                textVariant="code-default-xs"
                                className="tabular-mono truncate block"
                                onBackground="neutral-weak"
                            >
                                Target: {activePreset.url} · fetch(no-cors) +
                                PerformanceResourceTiming
                            </Text>
                        </div>
                    </div>

                    {loading && !activeBrowser ? (
                        <Skeleton shape="line" size="s" width="120px" />
                    ) : activeBrowser?.ok ? (
                        <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                            <div className="flex flex-col sm:items-end">
                                <span className="text-[11px] font-mono uppercase text-zinc-400">
                                    Cold Load
                                </span>
                                <span className="text-sm font-mono tabular-nums text-zinc-200">
                                    {activeBrowser.coldMs.toFixed(1)} ms
                                </span>
                            </div>
                            <div className="flex flex-col sm:items-end">
                                <span className="text-[11px] font-mono uppercase text-zinc-400">
                                    Warm p50 RTT
                                </span>
                                <Text
                                    textVariant="heading-strong-s"
                                    className="tabular-mono"
                                    onBackground={TONE_TEXT[getLatencyTone(activeBrowser.stats.p50)]}
                                >
                                    {activeBrowser.stats.p50.toFixed(1)} ms
                                </Text>
                            </div>
                        </div>
                    ) : (
                        <Text textVariant="body-default-xs" onBackground="warning-strong">
                            {activeBrowser?.error ??
                                "Direct browser fetch blocked by network or target policy."}
                        </Text>
                    )}
                </div>
            </div>

            {errorMsg && (
                <Feedback
                    tone="warning"
                    showIcon
                    title="Distributed global probe unavailable"
                    description={errorMsg}
                >
                    <Button
                        size="s"
                        variant="secondary"
                        label="Retry"
                        prefixIcon="refresh"
                        onClick={() => {
                            playCue("tap");
                            void executeGlobalCheck(activePreset.url);
                        }}
                    />
                </Feedback>
            )}

            <div className="w-full rounded-[var(--radius-l)] border border-[var(--neutral-border-medium)] bg-[var(--surface-background)] overflow-hidden">
                {loading ? (
                    <div className="p-4 flex flex-col gap-3">
                        {Array.from({ length: 7 }, (_, idx) => (
                            <div
                                key={`gp-skel-${idx}`}
                                className="flex items-center justify-between gap-4 py-2 border-b last:border-b-0 border-[var(--neutral-border-weak)]"
                            >
                                <Skeleton shape="line" size="s" width="38%" />
                                <Skeleton shape="line" size="s" width="24%" />
                                <Skeleton shape="line" size="s" width="16%" />
                            </div>
                        ))}
                    </div>
                ) : sortedProbes.length === 0 ? (
                    <Column center padding="24" gap="8">
                        <Globe className="h-5 w-5 text-zinc-500" />
                        <Text textVariant="body-default-s" onBackground="neutral-weak">
                            Run a global check to view real DNS, TCP, TLS, and HTTP TTFB across 7
                            countries.
                        </Text>
                    </Column>
                ) : (
                    <>
                        <div className="md:hidden divide-y divide-[var(--neutral-border-weak)]">
                            {sortedProbes.map((probe) => (
                                <div key={probe.id} className="p-4 flex flex-col gap-2">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold text-zinc-100 truncate">
                                                {probe.city}, {probe.country}
                                            </div>
                                            <div className="text-xs text-zinc-400 truncate">
                                                {probe.network} · AS{probe.asn}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end shrink-0">
                                            {probe.status === "finished" ? (
                                                <Text
                                                    textVariant="code-strong-s"
                                                    className="tabular-mono"
                                                    onBackground={
                                                        TONE_TEXT[getLatencyTone(probe.totalMs)]
                                                    }
                                                >
                                                    {probe.totalMs.toFixed(1)} ms
                                                </Text>
                                            ) : (
                                                <Tag size="s" tone="danger" label="Failed" />
                                            )}
                                            {probe.edgePop && (
                                                <span className="text-[10px] font-mono text-zinc-400">
                                                    PoP {probe.edgePop}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {probe.status === "finished" && (
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-zinc-400">
                                            <span>DNS {probe.dnsMs}ms</span>
                                            <span>TCP {probe.tcpMs}ms</span>
                                            <span>TLS {probe.tlsMs}ms</span>
                                            <span>TTFB {probe.ttfbMs}ms</span>
                                            {probe.statusCode && <span>HTTP {probe.statusCode}</span>}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        <table
                            className="hidden md:table w-full border-separate border-spacing-0"
                            aria-label="Global distributed probe measurements"
                        >
                            <thead>
                                <tr>
                                    {TABLE_HEADERS.map((header) => (
                                        <th
                                            key={header.label}
                                            className={`px-3 py-2.5 ${header.align} border-b border-[var(--neutral-border-medium)]`}
                                        >
                                            <Text
                                                textVariant="label-strong-s"
                                                onBackground="neutral-medium"
                                            >
                                                {header.label}
                                            </Text>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {sortedProbes.map((probe, idx) => {
                                    const borderCls =
                                        idx !== sortedProbes.length - 1
                                            ? "border-b border-[var(--neutral-border-weak)]"
                                            : "";
                                    const finished = probe.status === "finished";

                                    return (
                                        <tr
                                            key={probe.id}
                                            className="hover:bg-[var(--neutral-alpha-weak)] transition-colors"
                                        >
                                            <td className={`px-3 py-2.5 ${borderCls}`}>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-medium text-zinc-100">
                                                        {probe.city}, {probe.country}
                                                    </span>
                                                    {probe.edgePop && (
                                                        <Tag
                                                            size="s"
                                                            tone="neutral"
                                                            label={probe.edgePop}
                                                        />
                                                    )}
                                                </div>
                                            </td>
                                            <td className={`px-3 py-2.5 ${borderCls}`}>
                                                <Text
                                                    textVariant="body-default-xs"
                                                    onBackground="neutral-weak"
                                                >
                                                    {probe.network} · AS{probe.asn}
                                                </Text>
                                            </td>
                                            <td className={`px-3 py-2.5 text-right ${borderCls}`}>
                                                <Text
                                                    textVariant="code-default-xs"
                                                    className="tabular-mono"
                                                    onBackground="neutral-weak"
                                                >
                                                    {finished
                                                        ? `${probe.dnsMs} / ${probe.tcpMs} / ${probe.tlsMs} ms`
                                                        : "—"}
                                                </Text>
                                            </td>
                                            <td className={`px-3 py-2.5 text-right ${borderCls}`}>
                                                <Text
                                                    textVariant="code-default-s"
                                                    className="tabular-mono"
                                                    onBackground="neutral-strong"
                                                >
                                                    {finished ? `${probe.ttfbMs.toFixed(0)} ms` : "—"}
                                                </Text>
                                            </td>
                                            <td className={`px-3 py-2.5 text-right ${borderCls}`}>
                                                {finished ? (
                                                    <Text
                                                        textVariant="code-strong-s"
                                                        className="tabular-mono"
                                                        onBackground={
                                                            TONE_TEXT[getLatencyTone(probe.totalMs)]
                                                        }
                                                    >
                                                        {probe.totalMs.toFixed(0)} ms
                                                    </Text>
                                                ) : (
                                                    <Tag size="s" tone="danger" label="Failed" />
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </>
                )}
            </div>
        </Column>
    );
}