"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
    Button,
    Column,
    Feedback,
    Heading,
    Icon,
    Input,
    Row,
    SegmentedControl,
    Tag,
    Text,
} from "@once-ui-system/core";
import { AnimatePresence, motion } from "motion/react";
import type { BrowserProbeResult, ProbeResponse, RecentUserProbe } from "@/types/telemetry";
import { runBrowserProbe } from "@/lib/browserProbe";
import { getLatencyStatusLabel, getLatencyTone } from "@/lib/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";
import { LatencyBudgetGauge } from "./LatencyBudgetGauge";

const RECENT_STORAGE_KEY = "subsea-edge-recent-probes";

const QUICK_TARGETS = [
    { label: "cloudflare.com", url: "https://cloudflare.com" },
    { label: "vercel.com", url: "https://vercel.com" },
    { label: "netlify.com", url: "https://www.netlify.com" },
    { label: "firebase.google.com", url: "https://firebase.google.com" },
    { label: "aws.amazon.com", url: "https://aws.amazon.com" },
    { label: "supabase.com", url: "https://supabase.com" },
];

const TRACE_STEPS = [
    {
        id: "validate",
        code: "01 DNS",
        label: "Resolving DNS & public route...",
        cmd: "dns.lookup",
        pct: 25,
    },
    {
        id: "cold",
        code: "02 COLD TLS",
        label: "Opening cold TCP / TLS handshake...",
        cmd: "tls.handshake",
        pct: 55,
    },
    {
        id: "warm",
        code: "03 WARM BURST",
        label: "Sampling warm HTTP TTFB...",
        cmd: "http.ttfb_burst",
        pct: 85,
    },
    {
        id: "compute",
        code: "04 STATS",
        label: "Computing p50 / p95 & budget...",
        cmd: "stats.percentile",
        pct: 96,
    },
] as const;

const MICRO_SIGNAL_BARS = [0, 1, 2, 3, 4, 5, 6, 7];

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}

type Tone = "success" | "warning" | "danger";

function toneText(tone: Tone) {
    if (tone === "success") return "success-strong" as const;
    if (tone === "warning") return "warning-strong" as const;
    return "danger-strong" as const;
}

function toneBorder(tone: Tone) {
    if (tone === "success") return "success-alpha-medium" as const;
    if (tone === "warning") return "warning-alpha-medium" as const;
    return "danger-alpha-medium" as const;
}

/*
 * DOCU: Counts a number up from 0 to the target value with an ease-out curve
 * @param {number} value - Target value
 * @param {number} duration - Animation time in milliseconds
 * @param {"success-strong" | "warning-strong" | "danger-strong"} onBackground - Optional text tone
 *
 */
function AnimatedMsValue({
    value,
    duration = 900,
    onBackground,
}: {
    value: number;
    duration?: number;
    onBackground?: "success-strong" | "warning-strong" | "danger-strong";
}) {
    const [display, setDisplay] = useState(0);

    useEffect(() => {
        const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (prefersReduced) {
            setDisplay(value);
            return;
        }

        let rafId = 0;
        const start = performance.now();
        setDisplay(0);

        const tick = (now: number) => {
            const progress = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(value * eased);
            if (progress < 1) {
                rafId = window.requestAnimationFrame(tick);
            } else {
                setDisplay(value);
            }
        };

        rafId = window.requestAnimationFrame(tick);
        return () => window.cancelAnimationFrame(rafId);
    }, [value, duration]);

    return (
        <Text textVariant="display-strong-xs" className="tabular-mono" onBackground={onBackground}>
            {display.toFixed(1)}
        </Text>
    );
}

/*
 * DOCU: Shows one response header as a truncated pill that expands on click and shows a tooltip on hover
 * @param {string} headerKey - Header name
 * @param {string} value - Header value
 * @param {() => void} onToggleCue - Runs on every click for the audio cue
 *
 */
function EdgeHeaderPill({
    headerKey,
    value,
    onToggleCue,
}: {
    headerKey: string;
    value: string;
    onToggleCue: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const fullText = `${headerKey}: ${value}`;
    const isLong = fullText.length > 26;

    return (
        <div className="relative group max-w-full min-w-0">
            <button
                type="button"
                title={
                    isLong
                        ? `${fullText} (click to ${expanded ? "collapse" : "expand"})`
                        : fullText
                }
                aria-expanded={expanded}
                onClick={() => {
                    onToggleCue();
                    setExpanded((prev) => !prev);
                }}
                className={`px-2 py-0.5 rounded-[var(--radius-s)] border border-white/[0.14] bg-white/[0.04] hover:bg-white/[0.09] hover:border-white/25 font-mono text-[11px] text-zinc-200 transition-colors cursor-pointer text-left ${
                    expanded
                        ? "max-w-full whitespace-normal break-all"
                        : "max-w-[min(100%,215px)] sm:max-w-[250px] truncate block"
                }`}
            >
                {fullText}
            </button>

            {isLong && !expanded && (
                <div
                    role="tooltip"
                    className="hidden md:group-hover:block pointer-events-none absolute bottom-full left-0 md:left-auto md:right-0 mb-1.5 z-30 w-max max-w-[min(85vw,340px)] px-2.5 py-1.5 rounded-[var(--radius-m)] border border-white/15 bg-[#0d121b] shadow-xl font-mono text-[11px] text-zinc-100 whitespace-normal break-all"
                >
                    {fullText}
                </div>
            )}
        </div>
    );
}

interface ProbeCommandBarProps {
    externalTrigger?: { url: string; nonce: number } | null;
    onOriginDetected?: (origin: string) => void;
    onProbeResult?: (probe: ProbeResponse, browserProbe: BrowserProbeResult | null) => void;
}

export function ProbeCommandBar({
    externalTrigger,
    onOriginDetected,
    onProbeResult,
}: ProbeCommandBarProps) {
    const { playCue } = useAudioFeedback();
    const [urlInput, setUrlInput] = useState("https://cloudflare.com");
    const [sampleCount, setSampleCount] = useState<"1" | "3" | "5">("3");
    const [isProbing, setIsProbing] = useState(false);
    const [stepIndex, setStepIndex] = useState(0);
    const [progressPct, setProgressPct] = useState(0);
    const [elapsedMs, setElapsedMs] = useState(0);
    const [liveProbeData, setLiveProbeData] = useState<ProbeResponse | null>(null);
    const [revealedSamples, setRevealedSamples] = useState(0);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [result, setResult] = useState<ProbeResponse | null>(null);
    const [browserResult, setBrowserResult] = useState<BrowserProbeResult | null>(null);
    const [recentProbes, setRecentProbes] = useState<RecentUserProbe[]>([]);

    const stepTimerRef = useRef<number[]>([]);
    const tickerIntervalRef = useRef<number | null>(null);
    const probeRunIdRef = useRef(0);
    const traceContainerRef = useRef<HTMLDivElement | null>(null);
    const stepNodeRefs = useRef<(HTMLDivElement | null)[]>([]);
    const resultContainerRef = useRef<HTMLDivElement | null>(null);
    const shouldScrollResultRef = useRef(false);
    const scrollFallbackTimerRef = useRef<number | null>(null);

    useEffect(() => {
        try {
            const raw = localStorage.getItem(RECENT_STORAGE_KEY);
            if (raw) setRecentProbes(JSON.parse(raw) as RecentUserProbe[]);
        } catch {}
    }, []);

    const clearProbeTimers = useCallback(() => {
        stepTimerRef.current.forEach((id) => window.clearTimeout(id));
        stepTimerRef.current = [];
        if (tickerIntervalRef.current !== null) {
            window.clearInterval(tickerIntervalRef.current);
            tickerIntervalRef.current = null;
        }
        if (scrollFallbackTimerRef.current !== null) {
            window.clearTimeout(scrollFallbackTimerRef.current);
            scrollFallbackTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => clearProbeTimers();
    }, [clearProbeTimers]);

    /*
     * DOCU: Smooth scrolls to an element below the sticky header
     * @param {HTMLElement | null} el - Element to scroll to
     * @param {number} topOffset - Space kept above the element in pixels
     * @param {boolean} onlyIfOutOfView - Skips the scroll when the element is already fully visible
     *
     */
    const smoothScrollToElement = useCallback(
        (el: HTMLElement | null, topOffset: number, onlyIfOutOfView = false) => {
            if (!el || typeof window === "undefined") return;
            const rect = el.getBoundingClientRect();

            if (onlyIfOutOfView) {
                if (rect.top >= topOffset && rect.bottom <= window.innerHeight - 28) {
                    return;
                }
                if (rect.bottom > window.innerHeight - 28 && rect.top >= topOffset) {
                    const nudgeTop = Math.min(
                        window.scrollY + rect.top - topOffset,
                        window.scrollY + rect.bottom + 28 - window.innerHeight
                    );
                    window.scrollTo({ top: Math.max(0, nudgeTop), behavior: "smooth" });
                    return;
                }
            }

            const targetTop = Math.max(0, window.scrollY + rect.top - topOffset);
            window.scrollTo({ top: targetTop, behavior: "smooth" });
        },
        []
    );

    const scrollToProbeResultEnd = useCallback(() => {
        if (!shouldScrollResultRef.current || typeof window === "undefined") return;
        if (traceContainerRef.current) return;

        shouldScrollResultRef.current = false;
        if (scrollFallbackTimerRef.current !== null) {
            window.clearTimeout(scrollFallbackTimerRef.current);
            scrollFallbackTimerRef.current = null;
        }

        window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
                const resultEl = resultContainerRef.current;
                if (!resultEl) return;

                const headerOffset = 76;
                const desiredBottomGap = 8;
                const resultRect = resultEl.getBoundingClientRect();
                const probeCardEl = resultEl.closest("#probe") as HTMLElement | null;
                const probeRect = probeCardEl ? probeCardEl.getBoundingClientRect() : resultRect;

                const bottomAlignTop = Math.max(
                    0,
                    window.scrollY + probeRect.bottom + desiredBottomGap - window.innerHeight
                );
                const keepResultTop = Math.max(
                    0,
                    window.scrollY + resultRect.top - headerOffset
                );

                if (probeRect.height + headerOffset <= window.innerHeight) {
                    const targetTop = Math.min(bottomAlignTop, keepResultTop);
                    if (
                        probeRect.bottom > window.innerHeight - desiredBottomGap ||
                        probeRect.top < headerOffset
                    ) {
                        window.scrollTo({ top: bottomAlignTop, behavior: "smooth" });
                    } else if (targetTop > window.scrollY) {
                        window.scrollTo({ top: targetTop, behavior: "smooth" });
                    }
                    return;
                }

                window.scrollTo({ top: bottomAlignTop, behavior: "smooth" });
            });
        });
    }, []);

    useEffect(() => {
        if (isProbing || !result || !shouldScrollResultRef.current) return;

        scrollFallbackTimerRef.current = window.setTimeout(() => {
            scrollToProbeResultEnd();
        }, 220);

        return () => {
            if (scrollFallbackTimerRef.current !== null) {
                window.clearTimeout(scrollFallbackTimerRef.current);
                scrollFallbackTimerRef.current = null;
            }
        };
    }, [isProbing, result, scrollToProbeResultEnd]);

    useEffect(() => {
        if (!isProbing || typeof window === "undefined") return;
        const isMobile = window.innerWidth < 768;

        const timer = window.setTimeout(() => {
            if (isMobile) {
                if (stepIndex === 0) {
                    smoothScrollToElement(traceContainerRef.current, 82, true);
                } else {
                    smoothScrollToElement(stepNodeRefs.current[stepIndex] ?? null, 92, true);
                }
            } else if (stepIndex === 0) {
                smoothScrollToElement(traceContainerRef.current, 88, true);
            }
        }, 110);

        return () => window.clearTimeout(timer);
    }, [isProbing, stepIndex, smoothScrollToElement]);

    const saveRecentProbe = useCallback((probe: ProbeResponse) => {
        setRecentProbes((prev) => {
            const entry: RecentUserProbe = {
                url: probe.normalizedUrl,
                hostname: probe.hostname,
                p50: probe.stats.p50,
                p95: probe.stats.p95,
                samplesCount: probe.samples.filter((s) => s.kind === "warm").length,
                testedAt: probe.timestamp,
            };
            const deduped = prev.filter((item) => item.url !== entry.url);
            const next = [entry, ...deduped].slice(0, 6);
            try {
                localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });
    }, []);

    const removeRecentProbe = useCallback(
        (url: string) => {
            playCue("tap");
            setRecentProbes((prev) => {
                const next = prev.filter((item) => item.url !== url);
                try {
                    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
                } catch {}
                return next;
            });
        },
        [playCue]
    );

    /*
     * DOCU: Runs a live probe through the probe API and drives the staged trace state
     * @param {string} targetUrl - URL or hostname to probe
     * @param {"1" | "3" | "5"} samplesOverride - Warm sample count, falls back to the selected count
     *
     */
    const runProbe = useCallback(
        async (targetUrl: string, samplesOverride?: "1" | "3" | "5") => {
            const trimmed = targetUrl.trim();
            if (!trimmed) {
                setErrorMsg("Enter a target URL or hostname to benchmark.");
                playCue("error");
                return;
            }

            const activeSamples = samplesOverride ?? sampleCount;
            const runId = ++probeRunIdRef.current;
            const startedAt = performance.now();
            const minSequenceMs = 2850;

            clearProbeTimers();
            setErrorMsg(null);
            setIsProbing(true);
            setStepIndex(0);
            setProgressPct(TRACE_STEPS[0].pct);
            setElapsedMs(0);
            setLiveProbeData(null);
            setBrowserResult(null);
            setRevealedSamples(0);
            playCue("loading");

            tickerIntervalRef.current = window.setInterval(() => {
                if (probeRunIdRef.current !== runId) return;
                setElapsedMs(performance.now() - startedAt);
            }, 100);

            stepTimerRef.current.push(
                window.setTimeout(() => {
                    if (probeRunIdRef.current !== runId) return;
                    setStepIndex(1);
                    setProgressPct(TRACE_STEPS[1].pct);
                    playCue("tap");
                }, 680),
                window.setTimeout(() => {
                    if (probeRunIdRef.current !== runId) return;
                    setStepIndex(2);
                    setProgressPct(TRACE_STEPS[2].pct);
                    playCue("tap");
                }, 1420),
                window.setTimeout(() => {
                    if (probeRunIdRef.current !== runId) return;
                    setStepIndex(3);
                    setProgressPct(TRACE_STEPS[3].pct);
                    playCue("tap");
                }, 2320)
            );

            const countNum = Number(activeSamples);
            for (let i = 1; i <= countNum; i++) {
                const delay = 1480 + Math.round(((i - 1) / Math.max(1, countNum)) * 700);
                stepTimerRef.current.push(
                    window.setTimeout(() => {
                        if (probeRunIdRef.current !== runId) return;
                        setRevealedSamples(i);
                    }, delay)
                );
            }

            try {
                const serverPromise = fetch("/api/probe", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: trimmed, samples: countNum }),
                }).then(async (response) => {
                    const data = (await response.json()) as ProbeResponse & { error?: string };
                    if (!response.ok) {
                        throw new Error(data.error || `Probe failed with HTTP ${response.status}`);
                    }
                    return data;
                });

                const browserPromise = runBrowserProbe(trimmed, countNum);

                const [payload, browserRes] = await Promise.all([serverPromise, browserPromise]);

                if (probeRunIdRef.current !== runId) return;
                setLiveProbeData(payload);

                const elapsed = performance.now() - startedAt;
                if (elapsed < minSequenceMs) {
                    await sleep(minSequenceMs - elapsed);
                }
                if (probeRunIdRef.current !== runId) return;

                clearProbeTimers();
                setStepIndex(3);
                setRevealedSamples(countNum);
                setProgressPct(100);
                await sleep(220);
                if (probeRunIdRef.current !== runId) return;

                shouldScrollResultRef.current = true;
                setResult(payload);
                setBrowserResult(browserRes);
                onProbeResult?.(payload, browserRes);
                setUrlInput(payload.normalizedUrl);
                saveRecentProbe(payload);
                if (payload.probeOrigin && onOriginDetected) {
                    onOriginDetected(payload.probeOrigin);
                }
                setIsProbing(false);
                playCue("success", "strong");
            } catch (err) {
                if (probeRunIdRef.current !== runId) return;
                const elapsed = performance.now() - startedAt;
                if (elapsed < 450) {
                    await sleep(450 - elapsed);
                }
                if (probeRunIdRef.current !== runId) return;
                clearProbeTimers();
                const message =
                    err instanceof Error ? err.message : "Failed to complete live probe.";
                setErrorMsg(message);
                setIsProbing(false);
                playCue("error");
            }
        },
        [clearProbeTimers, onOriginDetected, onProbeResult, playCue, sampleCount, saveRecentProbe]
    );

    useEffect(() => {
        if (externalTrigger && externalTrigger.url) {
            setUrlInput(externalTrigger.url);
            void runProbe(externalTrigger.url);
        }
    }, [externalTrigger?.nonce]);

    const p50Tone = result ? getLatencyTone(result.stats.p50) : "neutral";
    const p50Status = result ? getLatencyStatusLabel(result.stats.p50) : "";
    const headerEntries = result ? Object.entries(result.headers) : [];

    const statCards = result
        ? [
              {
                  label: "Minimum TTFB",
                  value: result.stats.min,
                  duration: 950,
                  delay: 0.05,
                  textTone: undefined,
                  borderTone: undefined,
              },
              {
                  label: "Mean Warm Avg",
                  value: result.stats.avg,
                  duration: 1050,
                  delay: 0.14,
                  textTone: undefined,
                  borderTone: undefined,
              },
              {
                  label: "Median (p50)",
                  value: result.stats.p50,
                  duration: 1150,
                  delay: 0.23,
                  textTone: getLatencyTone(result.stats.p50),
                  borderTone: getLatencyTone(result.stats.p50),
              },
              {
                  label: "Tail Latency (p95)",
                  value: result.stats.p95,
                  duration: 1250,
                  delay: 0.32,
                  textTone: getLatencyTone(result.stats.p95),
                  borderTone: undefined,
              },
          ]
        : [];

    const warmLiveSamples = liveProbeData
        ? liveProbeData.samples.filter((s) => s.kind === "warm")
        : [];

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        playCue("tap");
        void runProbe(urlInput);
    };

    const handleRerunPreset = (url: string) => {
        playCue("select");
        setUrlInput(url);
        void runProbe(url);
    };

    return (
        <Column
            id="probe"
            fillWidth
            background="surface"
            border
            radius="l"
            padding="24"
            gap="20"
            s={{ padding: "16", gap: "16" }}
        >
            <Row
                fillWidth
                horizontal="between"
                vertical="center"
                gap="16"
                s={{ direction: "column", horizontal: "start" }}
            >
                <Column gap="4">
                    <Row gap="8" vertical="center">
                        <Icon name="consoleTerm" size="s" onBackground="brand-medium" />
                        <Heading as="h2" textVariant="heading-strong-m">
                            Benchmark Your URL
                        </Heading>
                    </Row>
                    <Text textVariant="body-default-s" onBackground="neutral-weak">
                        Measure real DNS, TCP/TLS, and HTTP TTFB from the probe server alongside
                        live round-trip timing from your own browser.
                    </Text>
                </Column>

                <Row gap="8" vertical="center">
                    <Text textVariant="label-default-xs" onBackground="neutral-weak">
                        Warm Samples
                    </Text>
                    <SegmentedControl
                        aria-label="Sample count"
                        value={sampleCount}
                        onValueChange={(val) => {
                            playCue("select");
                            if (val === "1" || val === "3" || val === "5") {
                                setSampleCount(val);
                            }
                        }}
                        buttons={[
                            { value: "1", label: "1x" },
                            { value: "3", label: "3x" },
                            { value: "5", label: "5x" },
                        ]}
                    />
                </Row>
            </Row>

            <Column as="form" onSubmit={handleSubmit} fillWidth gap="12">
                <Row
                    fillWidth
                    gap="12"
                    vertical="center"
                    s={{ direction: "column", horizontal: "stretch" }}
                >
                    <Row flex={1} fillWidth>
                        <Input
                            id="probe-url-input"
                            label="Target URL or hostname"
                            placeholder="https://api.example.com"
                            size="s"
                            focusRing
                            value={urlInput}
                            onValueChange={(val) => setUrlInput(val)}
                            data-cuelume-type=""
                            prefix={<Icon name="edgeGlobe" size="s" onBackground="neutral-weak" />}
                            disabled={isProbing}
                            aria-label="Target URL to benchmark"
                        />
                    </Row>
                    <div className="w-full md:w-auto shrink-0">
                        <Button
                            type="submit"
                            variant="primary"
                            tone="brand"
                            size="l"
                            fillWidth
                            loading={isProbing}
                            disabled={isProbing}
                            prefixIcon="probeBolt"
                            label={isProbing ? "Probing..." : "Run Probe"}
                            data-cuelume-tap=""
                        />
                    </div>
                </Row>

                <Row fillWidth wrap gap="8" vertical="center">
                    <Text textVariant="label-default-xs" onBackground="neutral-weak">
                        Quick targets:
                    </Text>
                    {QUICK_TARGETS.map((target) => (
                        <Tag
                            key={target.url}
                            size="s"
                            variant="default"
                            label={target.label}
                            onClick={() => handleRerunPreset(target.url)}
                            style={{ cursor: "pointer" }}
                        />
                    ))}
                </Row>

                {recentProbes.length > 0 && (
                    <Row fillWidth wrap gap="8" vertical="center">
                        <Text textVariant="label-default-xs" onBackground="neutral-weak">
                            Recent runs:
                        </Text>
                        {recentProbes.map((item) => (
                            <Tag
                                key={item.url}
                                size="s"
                                tone={getLatencyTone(item.p50)}
                                label={`${item.hostname} · ${item.p50.toFixed(1)}ms`}
                                onClick={() => handleRerunPreset(item.url)}
                                onRemove={() => removeRecentProbe(item.url)}
                                removeButtonProps={{
                                    "aria-label": `Remove ${item.hostname} from recent runs`,
                                }}
                                style={{ cursor: "pointer" }}
                            />
                        ))}
                    </Row>
                )}
            </Column>

            <AnimatePresence mode="wait" onExitComplete={scrollToProbeResultEnd}>
                {isProbing && (
                    <motion.div
                        ref={traceContainerRef}
                        key="probing-console"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.14 }}
                        className="w-full"
                    >
                        <div className="w-full pt-4 border-t border-white/[0.08] flex flex-col gap-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                    <span className="relative flex h-2.5 w-2.5">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400" />
                                    </span>
                                    <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">
                                        Live Trace
                                    </span>
                                    <span className="text-xs text-zinc-400">
                                        {progressPct >= 100
                                            ? "Route locked — rendering telemetry"
                                            : TRACE_STEPS[stepIndex]?.label}
                                    </span>
                                </div>

                                <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                                    <span className="text-zinc-400">
                                        {urlInput.replace(/^https?:\/\//, "").split("/")[0] || "target"}
                                    </span>
                                    <span className="text-zinc-600">·</span>
                                    <span className="text-cyan-300">
                                        {(elapsedMs / 1000).toFixed(1)}s
                                    </span>
                                    <span className="text-zinc-200 font-medium">{progressPct}%</span>
                                </div>
                            </div>

                            <div className="relative py-1">
                                <div
                                    aria-hidden="true"
                                    className="hidden md:block absolute top-[17px] left-[14px] right-[calc(25%-26px)] h-[2px] bg-white/[0.08] rounded-full overflow-hidden"
                                >
                                    <motion.div
                                        className="h-full rounded-full"
                                        style={{
                                            background:
                                                "linear-gradient(90deg, rgba(6,182,212,0.45) 0%, #22d3ee 100%)",
                                            boxShadow: "0 0 10px rgba(34,211,238,0.65)",
                                        }}
                                        initial={{ width: "4%" }}
                                        animate={{
                                            width:
                                                progressPct >= 100
                                                    ? "100%"
                                                    : `${Math.min(100, (stepIndex / 3) * 100)}%`,
                                        }}
                                        transition={{ duration: 0.55, ease: "easeOut" }}
                                    />
                                    <motion.div
                                        className="absolute top-0 bottom-0 w-16 rounded-full"
                                        style={{
                                            background:
                                                "linear-gradient(90deg, transparent, rgba(165,243,252,0.95), transparent)",
                                        }}
                                        animate={{ left: ["-14%", "104%"] }}
                                        transition={{
                                            duration: 1.35,
                                            repeat: Infinity,
                                            ease: "linear",
                                        }}
                                    />
                                </div>

                                <div
                                    aria-hidden="true"
                                    className="md:hidden absolute left-[13px] top-4 bottom-4 w-[2px] bg-white/[0.08] rounded-full overflow-hidden"
                                >
                                    <motion.div
                                        className="w-full rounded-full"
                                        style={{
                                            background:
                                                "linear-gradient(180deg, rgba(6,182,212,0.45) 0%, #22d3ee 100%)",
                                            boxShadow: "0 0 10px rgba(34,211,238,0.65)",
                                        }}
                                        initial={{ height: "6%" }}
                                        animate={{
                                            height:
                                                progressPct >= 100
                                                    ? "100%"
                                                    : `${Math.min(100, (stepIndex / 3) * 100)}%`,
                                        }}
                                        transition={{ duration: 0.55, ease: "easeOut" }}
                                    />
                                </div>

                                <div className="relative flex flex-col gap-3 md:grid md:grid-cols-4 md:gap-4">
                                    {TRACE_STEPS.map((step, idx) => {
                                        const done = idx < stepIndex || progressPct >= 100;
                                        const active = idx === stepIndex && progressPct < 100;

                                        return (
                                            <div
                                                key={step.id}
                                                ref={(el) => {
                                                    stepNodeRefs.current[idx] = el;
                                                }}
                                                className="flex flex-col gap-1.5 min-w-0"
                                            >
                                                <div className="relative z-10 flex items-center gap-2 w-fit bg-[#0d121b] pr-2.5">
                                                    <div
                                                        className={`relative z-10 h-7 w-7 rounded-full flex items-center justify-center border text-[10px] font-mono tabular-nums transition-colors ${
                                                            done
                                                                ? "bg-[#0d121b] border-emerald-400/70 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.28)]"
                                                                : active
                                                                  ? "bg-[#0d121b] border-cyan-400 text-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.4)]"
                                                                  : "bg-[#0d121b] border-white/15 text-zinc-500"
                                                        }`}
                                                    >
                                                        {active && (
                                                            <span className="absolute inset-0 rounded-full border border-cyan-400/60 animate-ping" />
                                                        )}
                                                        {done ? (
                                                            <Icon
                                                                name="checkCircle"
                                                                size="xs"
                                                                onBackground="success-medium"
                                                            />
                                                        ) : (
                                                            <span>0{idx + 1}</span>
                                                        )}
                                                    </div>

                                                    <span
                                                        className={`text-[11px] font-mono tracking-wide uppercase transition-colors ${
                                                            done
                                                                ? "text-emerald-300"
                                                                : active
                                                                  ? "text-cyan-300 font-semibold"
                                                                  : "text-zinc-500"
                                                        }`}
                                                    >
                                                        {step.code.slice(3)}
                                                    </span>
                                                </div>

                                                <div className="pl-9 min-h-[20px] flex items-center">
                                                    {idx === 0 && (
                                                        <span
                                                            className={`text-xs font-mono tabular-nums truncate ${
                                                                done
                                                                    ? "text-zinc-200"
                                                                    : active
                                                                      ? "text-cyan-200/90"
                                                                      : "text-zinc-600"
                                                            }`}
                                                        >
                                                            {done && liveProbeData
                                                                ? liveProbeData.resolvedIp
                                                                : active
                                                                  ? "resolving..."
                                                                  : "standby"}
                                                        </span>
                                                    )}

                                                    {idx === 1 && (
                                                        <span
                                                            className={`text-xs font-mono tabular-nums ${
                                                                done
                                                                    ? "text-zinc-200"
                                                                    : active
                                                                      ? "text-cyan-200/90"
                                                                      : "text-zinc-600"
                                                            }`}
                                                        >
                                                            {done && liveProbeData
                                                                ? `${liveProbeData.coldMs.toFixed(1)} ms`
                                                                : active
                                                                  ? "handshaking..."
                                                                  : "standby"}
                                                        </span>
                                                    )}

                                                    {idx === 2 && (
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {active || done ? (
                                                                Array.from(
                                                                    { length: revealedSamples },
                                                                    (_, sIdx) => {
                                                                        const sample =
                                                                            warmLiveSamples[sIdx];
                                                                        return (
                                                                            <motion.span
                                                                                key={`node-sample-${sIdx}`}
                                                                                initial={{
                                                                                    opacity: 0,
                                                                                    y: 3,
                                                                                }}
                                                                                animate={{
                                                                                    opacity: 1,
                                                                                    y: 0,
                                                                                }}
                                                                                transition={{
                                                                                    duration: 0.16,
                                                                                }}
                                                                                className="text-[11px] font-mono tabular-nums text-cyan-300"
                                                                            >
                                                                                {sample
                                                                                    ? `#${sample.index}:${sample.ms.toFixed(0)}ms`
                                                                                    : `#${sIdx + 1}:..`}
                                                                            </motion.span>
                                                                        );
                                                                    }
                                                                )
                                                            ) : (
                                                                <span className="text-xs font-mono tabular-nums text-zinc-600">
                                                                    {sampleCount}x queued
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}

                                                    {idx === 3 && (
                                                        <span
                                                            className={`text-xs font-mono tabular-nums ${
                                                                done
                                                                    ? "text-emerald-300"
                                                                    : active
                                                                      ? "text-cyan-200/90"
                                                                      : "text-zinc-600"
                                                            }`}
                                                        >
                                                            {done
                                                                ? "p50 / p95 ready"
                                                                : active
                                                                  ? "computing..."
                                                                  : "standby"}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
                                <span className="text-[11px] font-mono tabular-nums text-zinc-500 truncate">
                                    <span className="text-cyan-400 mr-1.5">&gt;</span>
                                    probe(
                                    {urlInput.replace(/^https?:\/\//, "").split("/")[0] || "edge"}
                                    ) :: {TRACE_STEPS[stepIndex]?.cmd}
                                    {liveProbeData && stepIndex >= 1
                                        ? ` → ${liveProbeData.resolvedIp}`
                                        : ""}
                                    {liveProbeData && stepIndex >= 2
                                        ? ` → cold ${liveProbeData.coldMs.toFixed(1)}ms`
                                        : ""}
                                </span>

                                <div
                                    className="hidden sm:flex items-end gap-0.5 h-3 shrink-0"
                                    aria-hidden="true"
                                >
                                    {MICRO_SIGNAL_BARS.map((b) => (
                                        <motion.span
                                            key={b}
                                            className="w-[2px] rounded-full origin-bottom bg-cyan-400/80"
                                            style={{ height: "12px" }}
                                            animate={{
                                                scaleY: [0.25, 1, 0.35, 0.85, 0.25],
                                                opacity: [0.35, 1, 0.45, 0.9, 0.35],
                                            }}
                                            transition={{
                                                duration: 0.9,
                                                repeat: Infinity,
                                                ease: "easeInOut",
                                                delay: b * 0.09,
                                            }}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {errorMsg && !isProbing && (
                <Feedback
                    tone="danger"
                    showIcon
                    title="Probe Rejected or Timed Out"
                    description={errorMsg}
                    showCloseButton
                    onClose={() => setErrorMsg(null)}
                />
            )}

            {result && !isProbing && (
                <motion.div
                    ref={resultContainerRef}
                    key={`${result.timestamp}-${result.normalizedUrl}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                >
                    <Column fillWidth gap="16" paddingTop="8" borderTop>
                        <Row
                            fillWidth
                            horizontal="between"
                            vertical="center"
                            gap="12"
                            s={{ direction: "column", horizontal: "start" }}
                        >
                            <Row gap="8" vertical="center" wrap>
                                <Text textVariant="label-strong-s" onBackground="neutral-strong">
                                    {result.hostname}
                                </Text>
                                <Text
                                    textVariant="code-default-xs"
                                    className="tabular-mono"
                                    onBackground="neutral-weak"
                                >
                                    {result.resolvedIp}
                                </Text>
                                <Tag
                                    size="s"
                                    tone={result.httpStatus < 400 ? "success" : "warning"}
                                    label={`HTTP ${result.httpStatus}`}
                                />
                                <Tag size="s" tone={p50Tone} label={p50Status} />
                            </Row>

                            <Text
                                textVariant="code-default-xs"
                                className="tabular-mono"
                                onBackground="neutral-weak"
                            >
                                DNS {result.phases.dnsMs.toFixed(1)}ms · TCP{" "}
                                {result.phases.tcpMs.toFixed(1)}ms · TLS{" "}
                                {result.phases.tlsMs.toFixed(1)}ms · Cold {result.coldMs.toFixed(1)}
                                ms · Origin: {result.probeOrigin}
                            </Text>
                        </Row>

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 w-full">
                            {statCards.map((card) => (
                                <motion.div
                                    key={card.label}
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.35, delay: card.delay }}
                                >
                                    <Column
                                        fillWidth
                                        background="neutral-alpha-weak"
                                        border={card.borderTone ? toneBorder(card.borderTone) : true}
                                        radius="m"
                                        padding="16"
                                        gap="4"
                                    >
                                        <Text
                                            textVariant="label-default-xs"
                                            onBackground="neutral-weak"
                                        >
                                            {card.label}
                                        </Text>
                                        <Row
                                            vertical="end"
                                            gap="4"
                                            style={{ alignItems: "baseline" }}
                                        >
                                            <AnimatedMsValue
                                                value={card.value}
                                                duration={card.duration}
                                                onBackground={
                                                    card.textTone
                                                        ? toneText(card.textTone)
                                                        : undefined
                                                }
                                            />
                                            <Text
                                                textVariant="code-default-xs"
                                                onBackground="neutral-weak"
                                                className="tabular-mono"
                                            >
                                                ms
                                            </Text>
                                        </Row>
                                    </Column>
                                </motion.div>
                            ))}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 w-full">
                            <Column
                                fillWidth
                                background="neutral-alpha-weak"
                                border
                                radius="m"
                                padding="16"
                                gap="4"
                            >
                                <Row fillWidth horizontal="between" vertical="center" gap="8">
                                    <Text textVariant="label-default-xs" onBackground="neutral-weak">
                                        Measured from {result.probeOrigin}
                                    </Text>
                                    <Tag size="s" tone="neutral" label="Server Origin" />
                                </Row>
                                <Row vertical="end" gap="8" style={{ alignItems: "baseline" }}>
                                    <Text
                                        textVariant="heading-strong-m"
                                        className="tabular-mono"
                                        onBackground="neutral-strong"
                                    >
                                        {result.stats.p50.toFixed(1)} ms
                                    </Text>
                                    <Text
                                        textVariant="code-default-xs"
                                        className="tabular-mono"
                                        onBackground="neutral-weak"
                                    >
                                        DNS {result.phases.dnsMs.toFixed(1)} · TCP{" "}
                                        {result.phases.tcpMs.toFixed(1)} · TLS{" "}
                                        {result.phases.tlsMs.toFixed(1)} ms
                                    </Text>
                                </Row>
                            </Column>

                            <Column
                                fillWidth
                                background="neutral-alpha-weak"
                                border="brand-alpha-medium"
                                radius="m"
                                padding="16"
                                gap="4"
                            >
                                <Row fillWidth horizontal="between" vertical="center" gap="8">
                                    <Text textVariant="label-default-xs" onBackground="brand-strong">
                                        Measured from Your Browser (Your Device / ISP)
                                    </Text>
                                    <Tag size="s" tone="brand" label="Browser Timing" />
                                </Row>
                                {browserResult?.ok ? (
                                    <Row
                                        vertical="end"
                                        gap="8"
                                        style={{ alignItems: "baseline" }}
                                        wrap
                                    >
                                        <Text
                                            textVariant="heading-strong-m"
                                            className="tabular-mono"
                                            onBackground={toneText(
                                                getLatencyTone(browserResult.stats.p50)
                                            )}
                                        >
                                            {browserResult.stats.p50.toFixed(1)} ms
                                        </Text>
                                        <Text
                                            textVariant="code-default-xs"
                                            className="tabular-mono"
                                            onBackground="neutral-weak"
                                        >
                                            Cold {browserResult.coldMs.toFixed(1)} ms ·{" "}
                                            {browserResult.stats.p50 - result.stats.p50 >= 0
                                                ? "+"
                                                : ""}
                                            {(browserResult.stats.p50 - result.stats.p50).toFixed(1)}{" "}
                                            ms vs server
                                        </Text>
                                    </Row>
                                ) : (
                                    <Text textVariant="body-default-xs" onBackground="warning-strong">
                                        {browserResult?.error ??
                                            "Direct browser timing blocked by target network policy."}
                                    </Text>
                                )}
                            </Column>
                        </div>

                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.38, delay: 0.38 }}
                            className="w-full"
                        >
                            <LatencyBudgetGauge
                                p50Ms={result.stats.p50}
                                budgetMs={100}
                                hostname={result.hostname}
                            />
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.35, delay: 0.48 }}
                            className="w-full"
                        >
                            <Row fillWidth horizontal="between" vertical="center" gap="16" wrap>
                                <Row gap="8" vertical="center" wrap>
                                    <Text
                                        textVariant="label-default-xs"
                                        onBackground="neutral-weak"
                                    >
                                        Individual pings:
                                    </Text>
                                    {result.samples.map((s, idx) => (
                                        <motion.div
                                            key={`${s.kind}-${s.index}`}
                                            initial={{ opacity: 0, scale: 0.9 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            transition={{ duration: 0.25, delay: 0.5 + idx * 0.08 }}
                                        >
                                            <Tag
                                                size="s"
                                                tone={
                                                    s.kind === "cold"
                                                        ? "neutral"
                                                        : getLatencyTone(s.ms)
                                                }
                                                label={
                                                    s.kind === "cold"
                                                        ? `Cold ${s.ms.toFixed(1)}ms`
                                                        : `#${s.index} ${s.ms.toFixed(1)}ms`
                                                }
                                            />
                                        </motion.div>
                                    ))}
                                </Row>

                                <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
                                    <Text
                                        textVariant="label-default-xs"
                                        onBackground="neutral-weak"
                                    >
                                        Edge headers:
                                    </Text>
                                    {headerEntries.length > 0 ? (
                                        headerEntries.map(([key, val]) => (
                                            <EdgeHeaderPill
                                                key={key}
                                                headerKey={key}
                                                value={val}
                                                onToggleCue={() => playCue("tap")}
                                            />
                                        ))
                                    ) : (
                                        <Text
                                            textVariant="body-default-xs"
                                            onBackground="neutral-weak"
                                        >
                                            No CDN edge headers exposed
                                        </Text>
                                    )}
                                </div>
                            </Row>
                        </motion.div>
                    </Column>
                </motion.div>
            )}
        </Column>
    );
}