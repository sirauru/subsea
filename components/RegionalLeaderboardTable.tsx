"use client";

import { Fragment, useMemo, useState } from "react";
import {
    Button,
    Column,
    Heading,
    Icon,
    IconButton,
    Input,
    Row,
    SegmentedControl,
    Skeleton,
    Tag,
    Text,
} from "@once-ui-system/core";
import { Sparkline } from "@once-ui-system/core/data";
import type { LeaderboardFilterKey, LeaderboardRow } from "@/types/telemetry";
import {
    formatMonthlyCostPhpUsd,
    getLatencyTone,
    resolveSeriesColor,
} from "@/lib/telemetry";
import { useAudioFeedback } from "./AudioFeedbackProvider";

interface RegionalLeaderboardTableProps {
    rows: LeaderboardRow[];
    loading?: boolean;
    onProbeEndpoint: (url: string) => void;
}

type SortKey = "name" | "p50" | "p95" | "costSpeedScore" | "uptimePct";

interface SortState {
    key: SortKey;
    direction: "asc" | "desc";
}

const SKELETON_WIDTHS = ["80%", "60%", "90%", "50%", "70%"] as const;

const TONE_TEXT = {
    success: "success-strong",
    warning: "warning-strong",
    danger: "danger-strong",
} as const;

export function RegionalLeaderboardTable({
    rows,
    loading = false,
    onProbeEndpoint,
}: RegionalLeaderboardTableProps) {
    const { playCue } = useAudioFeedback();
    const [filter, setFilter] = useState<LeaderboardFilterKey>("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [sort, setSort] = useState<SortState | null>({ key: "p50", direction: "asc" });
    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

    const filteredRows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return rows.filter((row) => {
            if (filter === "fast" && row.p50 >= 50) return false;
            if (filter === "sea" && row.regionGroup !== "sea") return false;
            if (filter === "global" && row.regionGroup !== "global") return false;
            if (q) {
                const hay =
                    `${row.name} ${row.provider} ${row.region} ${row.regionCode} ${row.subseaCable}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [rows, filter, searchQuery]);

    const sortedRows = useMemo(() => {
        if (!sort) return filteredRows;

        const copy = [...filteredRows];
        copy.sort((a, b) => {
            let cmp = 0;
            if (sort.key === "name") cmp = a.name.localeCompare(b.name);
            else if (sort.key === "p50") cmp = a.p50 - b.p50;
            else if (sort.key === "p95") cmp = a.p95 - b.p95;
            else if (sort.key === "costSpeedScore") cmp = a.costSpeedScore - b.costSpeedScore;
            else if (sort.key === "uptimePct") cmp = a.uptimePct - b.uptimePct;
            return sort.direction === "asc" ? cmp : -cmp;
        });
        return copy;
    }, [filteredRows, sort]);

    /*
     * DOCU: Cycles a column sort through ascending, descending and off
     * @param {SortKey} key - Column to sort by
     *
     */
    const cycleSort = (key: SortKey) => {
        playCue("select");
        setSort((prev) => {
            if (!prev || prev.key !== key) return { key, direction: "asc" };
            if (prev.direction === "asc") return { key, direction: "desc" };
            return null;
        });
    };

    const toggleRowTrace = (rowId: string) => {
        playCue("select");
        setExpandedRowId((prev) => (prev === rowId ? null : rowId));
    };

    const resetFilters = () => {
        playCue("tap");
        setFilter("all");
        setSearchQuery("");
    };

    const renderSortableTh = (
        key: SortKey,
        label: string,
        align: "left" | "right",
        extraClassName = "",
        width?: string
    ) => {
        const active = sort !== null && sort.key === key;
        const direction = active ? sort.direction : undefined;

        return (
            <th
                scope="col"
                style={width ? { width } : undefined}
                aria-sort={
                    active ? (direction === "asc" ? "ascending" : "descending") : undefined
                }
                className={`px-2 lg:px-3 py-2 border-b border-[var(--neutral-border-medium)] bg-[var(--surface-background)] whitespace-nowrap select-none transition-colors cursor-pointer hover:bg-[var(--neutral-alpha-weak)] ${
                    active ? "bg-[var(--neutral-alpha-weak)]" : ""
                } ${align === "right" ? "text-right" : "text-left"} ${extraClassName}`}
            >
                <button
                    type="button"
                    disabled={loading}
                    onClick={() => cycleSort(key)}
                    className="block w-full bg-transparent border-0 p-0 m-0 text-inherit cursor-pointer focus:outline-none"
                >
                    <Row
                        gap="8"
                        vertical="center"
                        horizontal={align === "right" ? "end" : "start"}
                    >
                        <Text
                            textVariant="label-strong-s"
                            onBackground={active ? "neutral-strong" : "neutral-medium"}
                        >
                            {label}
                        </Text>
                        <Icon
                            name={direction === "desc" ? "chevronDown" : "chevronUp"}
                            size="xs"
                            onBackground={active ? "neutral-strong" : "neutral-weak"}
                            style={{ transform: active ? undefined : "rotate(90deg)" }}
                        />
                    </Row>
                </button>
            </th>
        );
    };

    /*
     * DOCU: Renders the route trace panel with the DNS, TLS and TTFB breakdown of one row
     * @param {LeaderboardRow} row - Row to trace
     * @param {boolean} compactMobile - Uses the tighter mobile padding
     * @returns {JSX.Element} - Trace panel
     *
     */
    const renderRouteTraceBreakdown = (row: LeaderboardRow, compactMobile = false) => {
        const totalTraceMs = Math.max(1, row.dnsMs + row.tlsMs + row.ttfbMs);

        const bars = [
            { title: `01. DNS Lookup: ${row.dnsMs.toFixed(1)}ms`, ms: row.dnsMs, min: 8, color: "#38bdf8" },
            { title: `02. TCP / TLS Handshake: ${row.tlsMs.toFixed(1)}ms`, ms: row.tlsMs, min: 10, color: "#10b981" },
            { title: `03. Edge TTFB Wait: ${row.ttfbMs.toFixed(1)}ms`, ms: row.ttfbMs, min: 10, color: "#6366f1" },
        ];

        return (
            <Column
                fillWidth
                padding={compactMobile ? "16" : "20"}
                gap={compactMobile ? "12" : "16"}
                style={{ borderLeft: "2px solid var(--brand-solid-strong)" }}
            >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 w-full">
                    <Column gap="2" style={{ minWidth: 0 }}>
                        <Row gap="8" vertical="center" wrap>
                            <Text textVariant="label-strong-s" onBackground="brand-strong">
                                Route Trace
                            </Text>
                            <Text textVariant="body-default-s" onBackground="neutral-strong">
                                {row.name}
                            </Text>
                            <Tag size="s" tone={row.tone} label={row.regionCode} />
                        </Row>
                        <Text
                            textVariant="code-default-xs"
                            className="tabular-mono break-words"
                            onBackground="neutral-weak"
                        >
                            {row.routePath} · Cable: {row.subseaCable} · Est.{" "}
                            {formatMonthlyCostPhpUsd(row.monthlyCostUsd)} ({row.costTierLabel})
                        </Text>
                    </Column>

                    <div className="flex items-center justify-end gap-2 w-full md:w-auto shrink-0">
                        <Button
                            size="s"
                            variant="primary"
                            tone="brand"
                            prefixIcon="probeBolt"
                            label="Probe Live Now"
                            onClick={(e) => {
                                e.stopPropagation();
                                playCue("tap");
                                onProbeEndpoint(row.endpoint);
                            }}
                        />
                        <IconButton
                            icon="close"
                            size="s"
                            variant="tertiary"
                            tooltip="Collapse trace"
                            aria-label="Collapse trace breakdown"
                            onClick={(e) => {
                                e.stopPropagation();
                                playCue("tap");
                                setExpandedRowId(null);
                            }}
                        />
                    </div>
                </div>

                <Column fillWidth gap="8">
                    <div className="grid grid-cols-3 gap-2.5 w-full">
                        {bars.map((bar) => (
                            <div
                                key={bar.title}
                                className="h-2.5 w-full rounded-full bg-white/[0.08] overflow-hidden"
                                title={bar.title}
                            >
                                <div
                                    className="h-full rounded-full"
                                    style={{
                                        width: `${Math.max(bar.min, Math.min(100, (bar.ms / totalTraceMs) * 100))}%`,
                                        background: bar.color,
                                    }}
                                />
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 w-full">
                        <Column background="surface" border radius="m" padding="12" gap="2">
                            <Text textVariant="label-default-xs" onBackground="neutral-weak">
                                01. DNS Lookup
                            </Text>
                            <Text
                                textVariant="code-strong-m"
                                className="tabular-mono"
                                onBackground="info-strong"
                            >
                                {row.dnsMs.toFixed(1)} ms
                            </Text>
                        </Column>

                        <Column background="surface" border radius="m" padding="12" gap="2">
                            <Text textVariant="label-default-xs" onBackground="neutral-weak">
                                02. TCP / TLS Handshake
                            </Text>
                            <Text
                                textVariant="code-strong-m"
                                className="tabular-mono"
                                onBackground="brand-strong"
                            >
                                {row.tlsMs.toFixed(1)} ms
                            </Text>
                        </Column>

                        <Column background="surface" border radius="m" padding="12" gap="2">
                            <Text textVariant="label-default-xs" onBackground="neutral-weak">
                                03. Edge TTFB Wait
                            </Text>
                            <Text
                                textVariant="code-strong-m"
                                className="tabular-mono"
                                onBackground={TONE_TEXT[row.tone]}
                            >
                                {row.ttfbMs.toFixed(1)} ms
                            </Text>
                        </Column>

                        <Column background="surface" border radius="m" padding="12" gap="2">
                            <Text textVariant="label-default-xs" onBackground="neutral-weak">
                                Min / p50 / p95
                            </Text>
                            <Text
                                textVariant="code-default-s"
                                className="tabular-mono"
                                onBackground="neutral-strong"
                            >
                                {row.min.toFixed(1)} / {row.p50.toFixed(1)} / {row.p95.toFixed(1)} ms
                            </Text>
                        </Column>
                    </div>
                </Column>
            </Column>
        );
    };

    return (
        <Column id="leaderboard" fillWidth gap="20" s={{ gap: "16" }}>
            <Row
                fillWidth
                horizontal="between"
                vertical="end"
                gap="16"
                m={{ direction: "column", horizontal: "start" }}
            >
                <Column gap="4">
                    <Text textVariant="label-default-xs" onBackground="brand-medium">
                        Regional Leaderboard
                    </Text>
                    <Heading as="h2" textVariant="display-strong-xs">
                        Cloud Edge & Subsea Route Benchmarks
                    </Heading>
                </Column>

                <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <div className="w-full sm:w-[13rem]">
                        <Input
                            id="leaderboard-search"
                            label="Filter endpoints"
                            placeholder="Filter endpoints..."
                            size="xxs"
                            value={searchQuery}
                            onValueChange={setSearchQuery}
                            prefix={<Icon name="search" size="xs" onBackground="neutral-weak" />}
                        />
                    </div>

                    <div className="w-full sm:w-auto">
                        <SegmentedControl
                            aria-label="Filter routes"
                            value={filter}
                            onValueChange={(val) => {
                                playCue("select");
                                if (
                                    val === "all" ||
                                    val === "fast" ||
                                    val === "sea" ||
                                    val === "global"
                                ) {
                                    setFilter(val);
                                }
                            }}
                            buttons={[
                                { value: "all", label: "All" },
                                { value: "fast", label: "<50ms" },
                                { value: "sea", label: "SEA" },
                                { value: "global", label: "Global" },
                            ]}
                        />
                    </div>
                </div>
            </Row>

            <div className="md:hidden w-full rounded-[var(--radius-l)] border border-[var(--neutral-border-medium)] bg-[var(--surface-background)] overflow-hidden">
                {loading ? (
                    <div className="divide-y divide-[var(--neutral-border-weak)]">
                        {Array.from({ length: 4 }, (_, idx) => (
                            <div key={`mob-skel-${idx}`} className="p-4 flex flex-col gap-2">
                                <Skeleton shape="line" size="s" width="60%" />
                                <Skeleton shape="line" size="s" width="40%" />
                            </div>
                        ))}
                    </div>
                ) : sortedRows.length === 0 ? (
                    <Column center padding="24" gap="12">
                        <Text textVariant="heading-strong-s">No matching endpoints</Text>
                        <Text textVariant="body-default-s" onBackground="neutral-weak" align="center">
                            Adjust your region filter or search query to inspect monitored routes.
                        </Text>
                        <Button
                            size="s"
                            variant="secondary"
                            label="Reset Filters"
                            onClick={resetFilters}
                        />
                    </Column>
                ) : (
                    <div className="divide-y divide-[var(--neutral-border-weak)]">
                        {sortedRows.map((row) => {
                            const isExpanded = expandedRowId === row.id;

                            return (
                                <div key={`mob-${row.id}`} className="w-full">
                                    <button
                                        type="button"
                                        onClick={() => toggleRowTrace(row.id)}
                                        aria-expanded={isExpanded}
                                        className={`w-full text-left px-4 py-3.5 flex flex-col gap-2 transition-colors cursor-pointer ${
                                            isExpanded
                                                ? "bg-[var(--neutral-alpha-weak)]"
                                                : "hover:bg-[var(--neutral-alpha-weak)]"
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-3 w-full">
                                            <div className="min-w-0">
                                                <div className="text-sm font-semibold text-zinc-100 truncate">
                                                    {row.name}
                                                </div>
                                                <div className="text-xs text-zinc-400">
                                                    {row.provider} · {row.regionCode}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <Text
                                                    textVariant="code-strong-s"
                                                    className="tabular-mono"
                                                    onBackground={TONE_TEXT[getLatencyTone(row.p50)]}
                                                >
                                                    {row.p50.toFixed(1)} ms
                                                </Text>
                                                <Icon
                                                    name={isExpanded ? "chevronDown" : "chevronRight"}
                                                    size="xs"
                                                    onBackground="neutral-weak"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 w-full">
                                            <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-zinc-400">
                                                <span>p95 {row.p95.toFixed(1)}ms</span>
                                                <span>{formatMonthlyCostPhpUsd(row.monthlyCostUsd)}</span>
                                                <span>Score {row.costSpeedScore}</span>
                                            </div>
                                            <span className="text-[11px] font-mono tabular-nums text-zinc-300">
                                                {row.uptimePct.toFixed(2)}%
                                            </span>
                                        </div>
                                    </button>

                                    {isExpanded && (
                                        <div className="bg-[var(--neutral-alpha-weak)] border-t border-[var(--neutral-border-weak)]">
                                            {renderRouteTraceBreakdown(row, true)}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="hidden md:flex w-full rounded-[var(--radius-l)] border border-[var(--neutral-border-medium)] bg-[var(--surface-background)] overflow-hidden">
                <table
                    className="w-full border-separate border-spacing-0 table-auto"
                    aria-label="Southeast Asian and Global cloud edge latency leaderboard"
                    aria-busy={loading || undefined}
                >
                    <thead>
                        <tr>
                            {renderSortableTh("name", "Edge Target", "left", "", "24%")}
                            {renderSortableTh("p50", "p50 RTT", "right")}
                            {renderSortableTh("p95", "p95 Tail", "right")}
                            {renderSortableTh(
                                "costSpeedScore",
                                "Cost / Score",
                                "right",
                                "hidden md:table-cell"
                            )}
                            <th
                                scope="col"
                                className="px-2 lg:px-3 py-2 border-b border-[var(--neutral-border-medium)] bg-[var(--surface-background)] whitespace-nowrap select-none text-center hidden lg:table-cell"
                            >
                                <Row gap="8" vertical="center" horizontal="center">
                                    <Text textVariant="label-strong-s" onBackground="neutral-medium">
                                        Trend
                                    </Text>
                                </Row>
                            </th>
                            {renderSortableTh("uptimePct", "Uptime", "right")}
                            <th
                                scope="col"
                                className="px-2 lg:px-3 py-2 border-b border-[var(--neutral-border-medium)] bg-[var(--surface-background)] whitespace-nowrap select-none text-right"
                            >
                                <Row gap="8" vertical="center" horizontal="end">
                                    <Text textVariant="label-strong-s" onBackground="neutral-medium">
                                        Trace
                                    </Text>
                                </Row>
                            </th>
                        </tr>
                    </thead>

                    <tbody>
                        {loading ? (
                            Array.from({ length: 5 }, (_, rowNumber) => (
                                <tr key={`skeleton-${rowNumber}`} aria-hidden="true">
                                    {[0, 1, 2, 3, 4, 5, 6].map((colIdx) => {
                                        const responsiveCls =
                                            colIdx === 4
                                                ? "hidden lg:table-cell"
                                                : colIdx === 3
                                                  ? "hidden md:table-cell"
                                                  : "";
                                        return (
                                            <td
                                                key={colIdx}
                                                className={`px-2 lg:px-3 py-2 align-middle ${
                                                    rowNumber < 4
                                                        ? "border-b border-[var(--neutral-border-weak)]"
                                                        : ""
                                                } ${responsiveCls}`}
                                            >
                                                <Skeleton
                                                    shape="line"
                                                    size="s"
                                                    width={
                                                        SKELETON_WIDTHS[
                                                            (rowNumber + colIdx) %
                                                                SKELETON_WIDTHS.length
                                                        ]
                                                    }
                                                    maxWidth="100%"
                                                />
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))
                        ) : sortedRows.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="p-0">
                                    <Column center padding="32" gap="12">
                                        <Text textVariant="heading-strong-s">
                                            No matching endpoints
                                        </Text>
                                        <Text
                                            textVariant="body-default-s"
                                            onBackground="neutral-weak"
                                        >
                                            Adjust your region filter or search query to inspect
                                            monitored routes.
                                        </Text>
                                        <Button
                                            size="s"
                                            variant="secondary"
                                            label="Reset Filters"
                                            onClick={resetFilters}
                                        />
                                    </Column>
                                </td>
                            </tr>
                        ) : (
                            sortedRows.map((row, rowIndex) => {
                                const isExpanded = expandedRowId === row.id;
                                const isLastRow = rowIndex === sortedRows.length - 1;
                                const tone = getLatencyTone(row.p50);
                                const rowBorderClass =
                                    !isLastRow || isExpanded
                                        ? "border-b border-[var(--neutral-border-weak)]"
                                        : "";

                                return (
                                    <Fragment key={row.id}>
                                        <tr
                                            onClick={() => toggleRowTrace(row.id)}
                                            aria-expanded={isExpanded}
                                            className={`cursor-pointer transition-colors ${
                                                isExpanded
                                                    ? "bg-[var(--neutral-alpha-weak)]"
                                                    : "hover:bg-[var(--neutral-alpha-medium)]"
                                            }`}
                                        >
                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-normal lg:whitespace-nowrap text-left ${rowBorderClass}`}
                                            >
                                                <Column gap="2">
                                                    <Text
                                                        textVariant="label-strong-s"
                                                        onBackground="neutral-strong"
                                                    >
                                                        {row.name}
                                                    </Text>
                                                    <Text
                                                        textVariant="body-default-xs"
                                                        onBackground="neutral-weak"
                                                    >
                                                        {row.provider} · {row.regionCode}
                                                    </Text>
                                                </Column>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-right ${rowBorderClass}`}
                                            >
                                                <Text
                                                    textVariant="code-default-s"
                                                    className="tabular-mono"
                                                    onBackground={TONE_TEXT[tone]}
                                                >
                                                    {row.p50.toFixed(1)} ms
                                                </Text>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-right ${rowBorderClass}`}
                                            >
                                                <Text
                                                    textVariant="code-default-s"
                                                    className="tabular-mono"
                                                    onBackground="neutral-strong"
                                                >
                                                    {row.p95.toFixed(1)} ms
                                                </Text>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-right hidden md:table-cell ${rowBorderClass}`}
                                            >
                                                <Column gap="2" horizontal="end">
                                                    <Text
                                                        textVariant="code-default-s"
                                                        className="tabular-mono"
                                                        onBackground="neutral-strong"
                                                    >
                                                        {formatMonthlyCostPhpUsd(row.monthlyCostUsd)}
                                                    </Text>
                                                    <Text
                                                        textVariant="code-default-xs"
                                                        className="tabular-mono"
                                                        onBackground="brand-medium"
                                                    >
                                                        {row.costSpeedScore}/99 score
                                                    </Text>
                                                </Column>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-center hidden lg:table-cell ${rowBorderClass}`}
                                            >
                                                <Row center>
                                                    <Sparkline
                                                        data={row.trend}
                                                        variant="area"
                                                        color={resolveSeriesColor(row.color)}
                                                        width={92}
                                                        height={24}
                                                        curve="monotone"
                                                        showLast
                                                        aria-label={`${row.name} latency trend`}
                                                    />
                                                </Row>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-right ${rowBorderClass}`}
                                            >
                                                <Text
                                                    textVariant="code-default-s"
                                                    className="tabular-mono"
                                                    onBackground="neutral-strong"
                                                >
                                                    {row.uptimePct.toFixed(2)}%
                                                </Text>
                                            </td>

                                            <td
                                                className={`px-2 lg:px-3 py-2 align-middle whitespace-nowrap text-right ${rowBorderClass}`}
                                            >
                                                <Row gap="4" horizontal="end" vertical="center">
                                                    <Button
                                                        size="s"
                                                        variant={isExpanded ? "secondary" : "tertiary"}
                                                        label={isExpanded ? "Tracing" : "Trace"}
                                                        suffixIcon={
                                                            isExpanded ? "chevronDown" : "chevronRight"
                                                        }
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            toggleRowTrace(row.id);
                                                        }}
                                                    />
                                                </Row>
                                            </td>
                                        </tr>

                                        {isExpanded && (
                                            <tr className="bg-[var(--neutral-alpha-weak)]">
                                                <td
                                                    colSpan={7}
                                                    className={`p-0 align-top whitespace-normal ${
                                                        !isLastRow
                                                            ? "border-b border-[var(--neutral-border-weak)]"
                                                            : ""
                                                    }`}
                                                >
                                                    {renderRouteTraceBreakdown(row, false)}
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </Column>
    );
}