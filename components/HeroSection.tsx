"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Icon, Text } from "@once-ui-system/core";
import type { LeaderboardRow } from "@/types/telemetry";
import { computeKpiMetrics, getLatencyTone } from "@/lib/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";

interface HeroSectionProps {
    leaderboard: LeaderboardRow[];
    loading?: boolean;
    serverOrigin?: string;
    onStartProbe: () => void;
}

interface TopologyNode {
    id: string;
    label: string;
    code: string;
    x: number;
    y: number;
}

const TOPOLOGY_NODES: TopologyNode[] = [
    { id: "aws-lhr", label: "London", code: "LON", x: 105, y: 66 },
    { id: "aws-fra", label: "Frankfurt", code: "FRA", x: 210, y: 48 },
    { id: "aws-tyo", label: "Tokyo", code: "TYO", x: 378, y: 66 },
    { id: "aws-hkg", label: "Hong Kong", code: "HKG", x: 422, y: 146 },
    { id: "aws-syd", label: "Sydney", code: "SYD", x: 382, y: 256 },
    { id: "aws-sin", label: "Singapore", code: "SIN", x: 256, y: 266 },
    { id: "aws-iad", label: "US-East", code: "US-E", x: 120, y: 248 },
    { id: "aws-usw1", label: "US-West", code: "US-W", x: 58, y: 156 },
];

const CENTER_HUB = { x: 244, y: 156 };

export function HeroSection({
    leaderboard,
    loading = false,
    serverOrigin = "HOST SERVER",
    onStartProbe,
}: HeroSectionProps) {
    const { playCue } = useAudioFeedback();
    const [selectedNodeId, setSelectedNodeId] = useState<string>("aws-sin");

    const nodeMetrics = useMemo(() => {
        const byId = new Map(leaderboard.map((row) => [row.id, row]));
        return TOPOLOGY_NODES.map((node) => {
            const live = byId.get(node.id);
            const ms = live?.p50 ?? null;
            return {
                ...node,
                ms,
                tone: ms !== null ? getLatencyTone(ms) : ("warning" as const),
            };
        });
    }, [leaderboard]);

    const activeNode = useMemo(
        () => nodeMetrics.find((n) => n.id === selectedNodeId) ?? nodeMetrics[5],
        [nodeMetrics, selectedNodeId]
    );

    const kpis = useMemo(() => computeKpiMetrics(leaderboard), [leaderboard]);
    const hubBadge = serverOrigin.split("·")[0]?.trim() || "PROBE ORIGIN";

    return (
        <section
            id="hero"
            aria-label="SUBSEA Global Telemetry Overview"
            className="w-full pt-1 pb-5 md:pt-4 md:pb-8 lg:min-h-[calc(100svh-120px)] flex flex-col justify-center scroll-mt-24"
        >
            <div className="grid grid-cols-12 gap-x-2.5 gap-y-4 sm:gap-4 md:gap-x-6 md:gap-y-4 lg:gap-x-10 items-center w-full">
                <div className="col-span-6 lg:col-span-7 flex flex-col gap-1.5 sm:gap-2.5 md:gap-3 min-w-0">
                    <h1 className="font-bold tracking-tight text-zinc-100 text-balance text-[16px] leading-[1.15] sm:text-2xl md:text-[clamp(1.65rem,3.1vw,3.2rem)] md:leading-[1.09] md:tracking-[-0.025em]">
                        See Every Millisecond Across Global Cloud & Edge Routes
                    </h1>

                    <p className="text-[11px] leading-[1.4] sm:text-xs md:text-[15px] md:leading-[1.55] text-zinc-400 max-w-[56ch]">
                        <span className="md:hidden">
                            Benchmark real DNS, TLS & HTTP TTFB from this server, your browser, and
                            6 global cities.
                        </span>
                        <span className="hidden md:inline">
                            Benchmark real HTTP latency, DNS, TCP/TLS, and TTFB from your own
                            browser and distributed global probes—zero simulated metrics.
                        </span>
                    </p>
                </div>

                <div className="col-span-6 lg:col-span-5 md:row-span-2 w-full min-w-0">
                    <div className="relative w-full overflow-hidden">
                        <svg
                            viewBox="0 0 480 310"
                            className="w-full h-auto block select-none"
                            role="img"
                            aria-label="Interactive global cloud region latency topology map"
                        >
                            <defs>
                                <radialGradient id="hub-glow" cx="50%" cy="50%" r="50%">
                                    <stop offset="0%" stopColor="rgba(34,211,238,0.28)" />
                                    <stop offset="100%" stopColor="rgba(34,211,238,0)" />
                                </radialGradient>
                            </defs>

                            {[60, 120, 180, 240].map((yPos) => (
                                <line
                                    key={`h-${yPos}`}
                                    x1="0"
                                    y1={yPos}
                                    x2="480"
                                    y2={yPos}
                                    stroke="rgba(255,255,255,0.035)"
                                    strokeWidth="1"
                                />
                            ))}
                            {[96, 192, 288, 384].map((xPos) => (
                                <line
                                    key={`v-${xPos}`}
                                    x1={xPos}
                                    y1="0"
                                    x2={xPos}
                                    y2="310"
                                    stroke="rgba(255,255,255,0.035)"
                                    strokeWidth="1"
                                />
                            ))}

                            <circle cx={CENTER_HUB.x} cy={CENTER_HUB.y} r="44" fill="url(#hub-glow)" />

                            {nodeMetrics.map((node, idx) => {
                                const isActive = node.id === activeNode.id;
                                const midX = (CENTER_HUB.x + node.x) / 2;
                                const midY = (CENTER_HUB.y + node.y) / 2 + (idx % 2 === 0 ? -18 : 18);
                                const pathD = `M ${CENTER_HUB.x} ${CENTER_HUB.y} Q ${midX} ${midY} ${node.x} ${node.y}`;
                                const strokeColor =
                                    node.tone === "success"
                                        ? "#10b981"
                                        : node.tone === "warning"
                                          ? "#f59e0b"
                                          : "#f43f5e";

                                return (
                                    <g key={`arc-${node.id}`}>
                                        <path
                                            d={pathD}
                                            fill="none"
                                            stroke={isActive ? strokeColor : "rgba(148,163,184,0.22)"}
                                            strokeWidth={isActive ? 2.2 : 1.15}
                                            strokeDasharray={isActive ? "none" : "3 4"}
                                        />
                                        {isActive && (
                                            <motion.path
                                                d={pathD}
                                                fill="none"
                                                stroke="#67e8f9"
                                                strokeWidth={2.5}
                                                strokeDasharray="10 180"
                                                initial={{ strokeDashoffset: 190 }}
                                                animate={{ strokeDashoffset: 0 }}
                                                transition={{
                                                    duration: 1.8,
                                                    repeat: Infinity,
                                                    ease: "linear",
                                                }}
                                            />
                                        )}
                                    </g>
                                );
                            })}

                            {nodeMetrics.map((node) => {
                                const isActive = node.id === activeNode.id;
                                const dotColor =
                                    node.tone === "success"
                                        ? "#10b981"
                                        : node.tone === "warning"
                                          ? "#f59e0b"
                                          : "#f43f5e";

                                return (
                                    <g
                                        key={node.id}
                                        onClick={() => {
                                            playCue("select");
                                            setSelectedNodeId(node.id);
                                        }}
                                        className="cursor-pointer"
                                    >
                                        <circle
                                            cx={node.x}
                                            cy={node.y}
                                            r={isActive ? 12 : 8}
                                            fill="rgba(255,255,255,0.03)"
                                            stroke={isActive ? dotColor : "rgba(255,255,255,0.16)"}
                                            strokeWidth={isActive ? 1.5 : 1}
                                        />
                                        <circle
                                            cx={node.x}
                                            cy={node.y}
                                            r={isActive ? 4.5 : 3.2}
                                            fill={dotColor}
                                        />
                                        <text
                                            x={node.x}
                                            y={node.y - 13}
                                            textAnchor="middle"
                                            fill={isActive ? "#f4f4f5" : "#a1a1aa"}
                                            fontFamily="var(--font-code)"
                                            fontWeight={isActive ? "600" : "400"}
                                            className="text-[14px] md:text-[10px]"
                                        >
                                            {node.ms !== null
                                                ? `${node.code} ${Math.round(node.ms)}ms`
                                                : node.code}
                                        </text>
                                    </g>
                                );
                            })}

                            <g>
                                <circle
                                    cx={CENTER_HUB.x}
                                    cy={CENTER_HUB.y}
                                    r="11"
                                    fill="#0d121b"
                                    stroke="#22d3ee"
                                    strokeWidth="2"
                                />
                                <circle cx={CENTER_HUB.x} cy={CENTER_HUB.y} r="4" fill="#22d3ee" />
                                <text
                                    x={CENTER_HUB.x}
                                    y={CENTER_HUB.y + 23}
                                    textAnchor="middle"
                                    fill="#67e8f9"
                                    fontFamily="var(--font-code)"
                                    fontWeight="600"
                                    className="text-[14px] md:text-[10.5px]"
                                >
                                    {hubBadge}
                                </text>
                            </g>
                        </svg>
                    </div>
                </div>

                <div className="col-span-12 md:col-span-6 lg:col-span-7 flex flex-col gap-3 md:gap-4 min-w-0">
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 w-full">
                        <button
                            type="button"
                            onClick={() => {
                                playCue("tap");
                                onStartProbe();
                            }}
                            className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-11 px-3 sm:px-5 rounded-[var(--radius-m)] bg-[var(--brand-solid-strong)] hover:bg-[var(--brand-solid-medium)] text-[var(--brand-on-solid-strong)] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                        >
                            <Icon name="probeBolt" size="xs" />
                            <span>Benchmark URL</span>
                        </button>

                        <a
                            href="#leaderboard"
                            onClick={() => playCue("tap")}
                            className="inline-flex items-center justify-center h-10 sm:h-11 px-3 sm:px-5 text-xs sm:text-sm font-medium text-zinc-200 border border-white/15 rounded-[var(--radius-m)] hover:bg-white/[0.05] hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
                        >
                            Explore Routes
                        </a>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-3.5 border-t border-white/[0.08]">
                        <div className="flex flex-col gap-0.5 min-w-0">
                            <span className="text-base sm:text-xl lg:text-2xl font-semibold font-mono tabular-nums text-emerald-400">
                                {loading || !kpis.fastestNode
                                    ? "—"
                                    : `${kpis.fastestNode.p50.toFixed(1)} ms`}
                            </span>
                            <Text textVariant="body-default-xs" onBackground="neutral-weak">
                                {kpis.fastestNode ? `${kpis.fastestNode.shortName} · p50` : "Fastest Node"}
                            </Text>
                        </div>

                        <div className="flex flex-col gap-0.5 min-w-0">
                            <span className="text-base sm:text-xl lg:text-2xl font-semibold font-mono tabular-nums text-cyan-300">
                                {loading || !kpis.apacAvg ? "—" : `${kpis.apacAvg.toFixed(1)} ms`}
                            </span>
                            <Text textVariant="body-default-xs" onBackground="neutral-weak">
                                APAC · {kpis.westAvg ? `US/EU ${kpis.westAvg.toFixed(0)}ms` : "Regional Avg"}
                            </Text>
                        </div>

                        <div className="flex flex-col gap-0.5 min-w-0">
                            <span className="text-base sm:text-xl lg:text-2xl font-semibold font-mono tabular-nums text-zinc-100">
                                {leaderboard.length || 15} Regions
                            </span>
                            <Text textVariant="body-default-xs" onBackground="neutral-weak">
                                Live Server + Browser
                            </Text>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}