"use client";

import { useMemo, useState } from "react";
import {
    Button,
    Column,
    Heading,
    Row,
    SegmentedControl,
    Skeleton,
    Text,
} from "@once-ui-system/core";
import {
    Area,
    AreaChart,
    CartesianGrid,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import type { BenchmarksDataset, TimeframeKey } from "@/types/telemetry";
import { filterRunsByTimeframe, formatMeasuredFrom, resolveSeriesColor } from "@/lib/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";

type SeriesScope = "core" | "providers" | "apac" | "all";

interface TelemetryLineChartProps {
    dataset: BenchmarksDataset | null;
    timeframe: TimeframeKey;
    onTimeframeChange: (tf: TimeframeKey) => void;
    loading?: boolean;
    sweeping?: boolean;
    onSweep?: () => void;
}

interface ChartDatum {
    timestamp: string;
    axisLabel: string;
    fullLabel: string;
    [targetId: string]: string | number;
}

interface CustomTooltipProps {
    active?: boolean;
    payload?: Array<{
        dataKey?: string;
        value?: number;
        color?: string;
        name?: string;
        payload?: ChartDatum;
    }>;
}

const SCOPE_TARGET_IDS: Record<Exclude<SeriesScope, "all">, string[]> = {
    core: ["cf-anycast", "vercel-edge", "aws-sin", "aws-tyo", "aws-iad", "aws-fra"],
    providers: [
        "cf-anycast",
        "vercel-edge",
        "netlify-edge",
        "firebase-edge",
        "supa-global",
        "aws-sin",
        "aws-iad",
    ],
    apac: ["aws-hkg", "aws-tyo", "aws-icn", "aws-sin", "aws-bom", "aws-syd"],
};

const TICK_STYLE = {
    fill: "#71717a",
    fontSize: 11,
    fontFamily: "var(--font-code)",
};

interface EdgeAwareTickProps {
    x?: number;
    y?: number;
    index?: number;
    visibleTicksCount?: number;
    payload?: { value: string };
}

/*
 * DOCU: Draws an x axis label that starts at the left edge for the first tick and ends at the right edge for the last tick, so edge labels stay inside the chart
 * @param {EdgeAwareTickProps} props - Tick position, index, visible tick count and label value from Recharts
 * @returns {JSX.Element} - SVG text label
 *
 */
function EdgeAwareTick({ x = 0, y = 0, index = 0, visibleTicksCount = 0, payload }: EdgeAwareTickProps) {
    const anchor =
        index === 0 ? "start" : index === visibleTicksCount - 1 ? "end" : "middle";

    return (
        <text x={x} y={y} dy={14} textAnchor={anchor} {...TICK_STYLE}>
            {payload?.value}
        </text>
    );
}

function formatAxisLabel(iso: string, timeframe: TimeframeKey): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;

    if (timeframe === "24H") {
        return date.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
        });
    }

    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        hour12: true,
    });
}

function formatFullTooltipTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;

    return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });
}

function TelemetryTooltip({ active, payload }: CustomTooltipProps) {
    if (!active || !payload || payload.length === 0) return null;

    const fullLabel = payload[0]?.payload?.fullLabel ?? "";
    const sorted = [...payload].sort((a, b) => (Number(a.value) || 0) - (Number(b.value) || 0));

    return (
        <div className="rounded-lg bg-[#0c0c0f]/95 backdrop-blur-md border border-white/15 px-3 py-2 shadow-2xl min-w-[185px] max-w-[calc(100vw-40px)]">
            <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-white/[0.08]">
                <span className="text-[11px] font-mono text-zinc-400">{fullLabel}</span>
                <span className="text-[10px] font-mono uppercase text-zinc-500">p50</span>
            </div>
            <div className="space-y-1.5">
                {sorted.map((entry) => (
                    <div
                        key={String(entry.dataKey)}
                        className="flex items-center justify-between gap-4 text-xs"
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: entry.color }}
                            />
                            <span className="text-zinc-300 truncate">{entry.name}</span>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-zinc-100">
                            {Number(entry.value).toFixed(1)}ms
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function TelemetryLineChart({
    dataset,
    timeframe,
    onTimeframeChange,
    loading = false,
    sweeping = false,
    onSweep,
}: TelemetryLineChartProps) {
    const { playCue } = useAudioFeedback();
    const [scope, setScope] = useState<SeriesScope>("core");

    const activeTargets = useMemo(() => {
        if (!dataset) return [];

        const filtered =
            scope === "all"
                ? dataset.targets
                : dataset.targets.filter((t) => SCOPE_TARGET_IDS[scope].includes(t.id));

        return filtered.map((target) => ({
            ...target,
            hexColor: resolveSeriesColor(target.color),
        }));
    }, [dataset, scope]);

    const chartData = useMemo<ChartDatum[]>(() => {
        if (!dataset) return [];

        return filterRunsByTimeframe(dataset, timeframe).map((run) => {
            const datum: ChartDatum = {
                timestamp: run.timestamp,
                axisLabel: formatAxisLabel(run.timestamp, timeframe),
                fullLabel: formatFullTooltipTime(run.timestamp),
            };
            for (const target of dataset.targets) {
                const sample = run.results[target.id];
                if (sample && sample.ok) {
                    datum[target.id] = sample.p50;
                }
            }
            return datum;
        });
    }, [dataset, timeframe]);

    const budgetMs = dataset?.budgetMs ?? 100;

    return (
        <Column
            id="telemetry"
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
                vertical="end"
                gap="16"
                m={{ direction: "column", horizontal: "start" }}
            >
                <Column gap="4">
                    <Text textVariant="label-default-xs" onBackground="brand-medium">
                        Global Routing Telemetry
                    </Text>
                    <Heading as="h2" textVariant="display-strong-xs">
                        Regional Latency Time-Series
                    </Heading>
                    <Text textVariant="body-default-s" onBackground="neutral-weak">
                        HTTP p50 sampled every 6 hours across Global Anycast providers, North America, Europe, and
                        APAC. {formatMeasuredFrom(dataset?.origin)}.
                    </Text>
                </Column>

                <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
                    <div className="shrink-0">
                        <SegmentedControl
                            aria-label="Route scope"
                            value={scope}
                            onValueChange={(val) => {
                                playCue("select");
                                if (
                                    val === "core" ||
                                    val === "providers" ||
                                    val === "apac" ||
                                    val === "all"
                                ) {
                                    setScope(val);
                                }
                            }}
                            buttons={[
                                { value: "core", label: "Core 6" },
                                { value: "providers", label: "Providers" },
                                { value: "apac", label: "APAC" },
                                { value: "all", label: "All 15" },
                            ]}
                        />
                    </div>

                    <div className="shrink-0">
                        <SegmentedControl
                            aria-label="Timeframe"
                            value={timeframe}
                            onValueChange={(val) => {
                                playCue("select");
                                if (val === "24H" || val === "7D" || val === "30D") {
                                    onTimeframeChange(val);
                                }
                            }}
                            buttons={[
                                { value: "24H", label: "24H" },
                                { value: "7D", label: "7D" },
                                { value: "30D", label: "30D" },
                            ]}
                        />
                    </div>

                    {onSweep && (
                        <Button
                            size="s"
                            variant="secondary"
                            prefixIcon="refresh"
                            loading={sweeping}
                            disabled={sweeping || loading}
                            label={sweeping ? "Sweeping..." : "Live Sweep"}
                            onClick={() => {
                                playCue("tap");
                                onSweep();
                            }}
                        />
                    )}
                </div>
            </Row>

            {loading || !dataset ? (
                <Skeleton shape="block" width="100%" height="18rem" />
            ) : (
                <Column fillWidth gap="12">
                    <Row fillWidth wrap gap="12" vertical="center">
                        {activeTargets.map((target) => (
                            <Row key={target.id} gap="8" vertical="center">
                                <span
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: target.hexColor }}
                                />
                                <Text textVariant="label-default-xs" onBackground="neutral-medium">
                                    {target.shortName}
                                </Text>
                            </Row>
                        ))}
                    </Row>

                    <div className="h-[240px] sm:h-[330px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                                data={chartData}
                                margin={{ top: 10, right: 8, left: -14, bottom: 0 }}
                            >
                                <defs>
                                    {activeTargets.map((target) => (
                                        <linearGradient
                                            key={target.id}
                                            id={`grad-${target.id}`}
                                            x1="0"
                                            y1="0"
                                            x2="0"
                                            y2="1"
                                        >
                                            <stop
                                                offset="0%"
                                                stopColor={target.hexColor}
                                                stopOpacity={0.22}
                                            />
                                            <stop
                                                offset="95%"
                                                stopColor={target.hexColor}
                                                stopOpacity={0.0}
                                            />
                                        </linearGradient>
                                    ))}
                                </defs>

                                <CartesianGrid
                                    stroke="rgba(255,255,255,0.06)"
                                    strokeDasharray="3 3"
                                    vertical={false}
                                />

                                <XAxis
                                    dataKey="axisLabel"
                                    stroke="#52525b"
                                    tick={<EdgeAwareTick />}
                                    tickLine={false}
                                    axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                                    minTickGap={36}
                                />

                                <YAxis
                                    stroke="#52525b"
                                    tick={TICK_STYLE}
                                    tickLine={false}
                                    axisLine={false}
                                    tickFormatter={(v) => `${v}ms`}
                                />

                                <Tooltip
                                    content={<TelemetryTooltip />}
                                    cursor={{ stroke: "rgba(255,255,255,0.16)", strokeWidth: 1 }}
                                />

                                <ReferenceLine
                                    y={budgetMs}
                                    stroke="rgba(245, 158, 11, 0.45)"
                                    strokeDasharray="4 4"
                                    label={{
                                        value: `${budgetMs}ms Budget`,
                                        position: "insideTopRight",
                                        fill: "#f59e0b",
                                        fontSize: 10,
                                        fontFamily: "var(--font-code)",
                                    }}
                                />

                                {activeTargets.map((target) => (
                                    <Area
                                        key={target.id}
                                        type="monotone"
                                        dataKey={target.id}
                                        name={target.shortName}
                                        stroke={target.hexColor}
                                        strokeWidth={1.75}
                                        fill={`url(#grad-${target.id})`}
                                        dot={
                                            chartData.length <= 4
                                                ? { r: 3.5, strokeWidth: 0, fill: target.hexColor }
                                                : false
                                        }
                                        activeDot={{
                                            r: 4,
                                            strokeWidth: 0,
                                            fill: target.hexColor,
                                        }}
                                        isAnimationActive={false}
                                    />
                                ))}
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </Column>
            )}
        </Column>
    );
}