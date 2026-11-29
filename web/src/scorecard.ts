export type Metrics = Record<"CA" | "PLAND" | "PD" | "AREA_MN_Me" | "SHAPE_AM" | "COHESION" | "AI", number>;
type MetricKey = Exclude<keyof Metrics, "CA">;

type MetricDefinition = {
  key: MetricKey;
  label: string;
  unit: string;
  mean: number;
  sd: number;
  direction: 1 | -1;
  recommendation: string;
  research: string;
};

// Rounded means and standard deviations from the 4,080-tract dataset.
export const METRICS: MetricDefinition[] = [
  { key: "PLAND", label: "Greenspace share", unit: "%", mean: 31.6, sd: 13, direction: 1, recommendation: "Increase total green cover where possible.", research: "Greenspace percentage and morphology were associated with NCD prevalence, mediated by air pollution and physical activity (Wang & Tassinary, 2024)." },
  { key: "AREA_MN_Me", label: "Mean patch size", unit: "m²", mean: 290, sd: 290, direction: 1, recommendation: "Consolidate small lawn strips and leftover verges into fewer, larger parks and planted blocks.", research: "Larger greenspace patches were linked to longer survival and lower cardiovascular and respiratory mortality (He et al., 2021; Shen & Lung, 2016)." },
  { key: "PD", label: "Fragmentation", unit: "/100 ha", mean: 2073, sd: 1904, direction: -1, recommendation: "Avoid many small, isolated patches. Merge them or connect them so they function as one system.", research: "Less fragmented greenspace was associated with lower cardiovascular and respiratory mortality, partly through cleaner, cooler air (Shen & Lung, 2016, 2017)." },
  { key: "COHESION", label: "Connectedness", unit: "", mean: 97.9, sd: 1.8, direction: 1, recommendation: "Link patches with greenways, planted medians and continuous street-tree canopy so residents can walk from one green area to the next.", research: "Tracts with more connected greenspace had lower all-cause and heart-disease mortality (Wang & Tassinary, 2019)." },
  { key: "AI", label: "Aggregation", unit: "%", mean: 89.6, sd: 4.9, direction: 1, recommendation: "Cluster new planting next to existing green areas rather than spreading it thinly across the site.", research: "More aggregated greenspace was associated with lower mortality and fewer ambulatory care visits (Wang & Tassinary, 2019; Yeh et al., 2020)." },
  { key: "SHAPE_AM", label: "Shape complexity", unit: "", mean: 9.3, sd: 12.5, direction: 1, recommendation: "Give parks irregular, organic edges that reach into blocks, increasing the frontage residents live and walk along.", research: "Complex, irregular greenspace shapes were linked to lower mortality, frailty and healthcare use (Wang & Tassinary, 2019; He et al., 2022; Yeh et al., 2020)." },
];

export function score(metric: MetricDefinition, value: number): number {
  const z = metric.direction * (value - metric.mean) / metric.sd;
  const x = z / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x);
  return Math.max(0, Math.min(100, Math.round(50 * (1 + (x >= 0 ? erf : -erf)))));
}

export function scorecard(before: Metrics, after?: Metrics) {
  return METRICS.map((metric) => ({
    ...metric,
    before: before[metric.key],
    current: (after ?? before)[metric.key],
    beforeScore: score(metric, before[metric.key]),
    currentScore: score(metric, (after ?? before)[metric.key]),
  })).sort((a, b) => a.currentScore - b.currentScore);
}
