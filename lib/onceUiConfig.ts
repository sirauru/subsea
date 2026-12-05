import type { OnceUIDataStyleConfig, OnceUIStyleConfig } from "@once-ui-system/core";

export const onceUiStyle: OnceUIStyleConfig = {
    theme: "dark",
    defaultTheme: "dark",
    neutral: "slate",
    brand: "cyan",
    accent: "blue",
    solid: "color",
    solidStyle: "flat",
    border: "conservative",
    surface: "filled",
    transition: "micro",
    density: "compact",
    scaling: "100",
    pageBackground: "#07090E",
    surfaceBackground: "#0D121B",
};

export const onceUiDataStyle: OnceUIDataStyleConfig = {
    variant: "gradient",
    mode: "categorical",
    height: 22,
    axis: { stroke: "var(--neutral-alpha-weak)" },
    tick: { fill: "var(--neutral-on-background-weak)", fontSize: 11, line: false },
};