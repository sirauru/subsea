"use client";

import { useEffect, useState } from "react";
import { Column, Row, Tag, Text } from "@once-ui-system/core";
import { LinearGauge } from "@once-ui-system/core/data";
import { getLatencyStatusLabel, getLatencyTone } from "@/lib/telemetry";

interface LatencyBudgetGaugeProps {
  p50Ms: number;
  budgetMs?: number;
  hostname?: string;
}

export function LatencyBudgetGauge({
  p50Ms,
  budgetMs = 100,
  hostname,
}: LatencyBudgetGaugeProps) {
  const tone = getLatencyTone(p50Ms);
  const statusLabel = getLatencyStatusLabel(p50Ms);
  const utilizationPct = Math.max(
    4,
    Math.min(100, Math.round((p50Ms / budgetMs) * 100)),
  );
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const durationMs = 950;
    const startTime = performance.now();
    setAnimatedPct(0);

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedPct(Math.round(eased * utilizationPct));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [utilizationPct, p50Ms, hostname]);

  const delta = Math.round((budgetMs - p50Ms) * 10) / 10;
  const withinBudget = p50Ms <= budgetMs;

  return (
    <Column
      fillWidth
      background="neutral-alpha-weak"
      border
      radius="m"
      padding="16"
      gap="12"
    >
      <Row
        fillWidth
        horizontal="between"
        vertical="center"
        gap="12"
        s={{ direction: "column", horizontal: "start" }}
      >
        <Column gap="2">
          <Text textVariant="label-strong-s" onBackground="neutral-strong">
            Edge Latency Budget Meter ({budgetMs}ms Target)
          </Text>
          <Text textVariant="body-default-xs" onBackground="neutral-weak">
            {hostname
              ? `Comparing ${hostname} server p50 TTFB against ${budgetMs}ms edge budget`
              : `Comparing tested server p50 TTFB against ${budgetMs}ms edge budget`}
          </Text>
        </Column>
        <Row gap="8" vertical="center">
          <Text
            textVariant="code-default-s"
            className="tabular-mono"
            onBackground={
              tone === "success"
                ? "success-strong"
                : tone === "warning"
                  ? "warning-strong"
                  : "danger-strong"
            }
          >
            {p50Ms.toFixed(1)} ms / {budgetMs} ms
          </Text>
          <Tag
            size="s"
            tone={tone}
            label={
              withinBudget
                ? `${delta.toFixed(1)}ms headroom`
                : `+${Math.abs(delta).toFixed(1)}ms over budget`
            }
          />
        </Row>
      </Row>

      <LinearGauge
        value={animatedPct}
        tone={tone}
        labels={["0ms", "25ms", "50ms", "75ms", "100ms+"]}
        line={{ count: 48, width: 3, length: 30 }}
        aria-label={`Latency budget utilization: ${utilizationPct}% (${statusLabel})`}
      />

      <Row fillWidth horizontal="between" vertical="center">
        <Text textVariant="body-default-xs" onBackground="neutral-weak">
          Classification: {statusLabel}
        </Text>
        <Text
          textVariant="code-default-xs"
          className="tabular-mono"
          onBackground="neutral-weak"
        >
          {utilizationPct}% of {budgetMs}ms target
        </Text>
      </Row>
    </Column>
  );
}
