import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { dashboardApiRoot, request } from "./http";

export const modelPerformanceDemoMode = !dashboardApiRoot;

const count = z.number().int().nonnegative();
const rate = z.number().min(0).max(1);
const modelRunSchema = z.object({
  run_id: z.string().min(1),
  name: z.string().min(1),
  family: z.string().optional(),
  threshold: rate.nullish(),
  validation_rows: count.nullish(),
  metrics: z.object({
    roc_auc: rate.nullish(),
    precision: rate.nullish(),
    recall: rate.nullish(),
    true_negatives: count.nullish(),
    false_positives: count.nullish(),
    false_negatives: count.nullish(),
    true_positives: count.nullish(),
  }),
});

const performanceSchema = z.object({
  selected_model: modelRunSchema,
  experiments: z.array(modelRunSchema),
}).transform(({ selected_model, experiments }) => {
  const families = [
    { pattern: /logistic|^lr\b/i, name: "Logistic Regression" },
    { pattern: /random.?forest|^rf\b/i, name: "Random Forest" },
    { pattern: /lightgbm|lgbm/i, name: "LightGBM" },
    { pattern: /xgboost|^xgb\b/i, name: "XGBoost" },
    { pattern: /catboost/i, name: "CatBoost" },
  ];
  const best = new Map<string, z.infer<typeof modelRunSchema>>();

  // Keep one run per model type; older blends stay in the experiment history.
  for (const run of experiments) {
    if (/blend|\+/i.test(`${run.family ?? ""} ${run.name}`)) continue;
    if (run.metrics.roc_auc == null) continue;
    const family = families.find(item => item.pattern.test(run.family ?? run.name));
    if (!family) continue;
    const previous = best.get(family.name);
    if (!previous || run.metrics.roc_auc > (previous.metrics.roc_auc ?? -1)) {
      best.set(family.name, { ...run, name: family.name });
    }
  }

  const models = [...best.values()].sort((a, b) => (b.metrics.roc_auc ?? 0) - (a.metrics.roc_auc ?? 0));
  return { selectedModelId: selected_model.run_id, models: [selected_model, ...models.filter(run => run.run_id !== selected_model.run_id)] };
});
export type ModelPerformance = z.infer<typeof performanceSchema>;

// Illustrative results for the same 1,000 applications at a threshold of 0.50.
const sampleModelMetrics = [
  { run_id: "sample-logistic", name: "Logistic Regression", roc_auc: 0.724, true_negatives: 853, false_positives: 67, false_negatives: 49, true_positives: 31 },
  { run_id: "sample-lightgbm", name: "LightGBM", roc_auc: 0.781, true_negatives: 865, false_positives: 55, false_negatives: 42, true_positives: 38 },
  { run_id: "sample-xgboost", name: "XGBoost", roc_auc: 0.776, true_negatives: 870, false_positives: 50, false_negatives: 45, true_positives: 35 },
  { run_id: "sample-catboost", name: "CatBoost", roc_auc: 0.779, true_negatives: 860, false_positives: 60, false_negatives: 40, true_positives: 40 },
];

const samplePerformance: ModelPerformance = {
  selectedModelId: sampleModelMetrics[0].run_id,
  models: sampleModelMetrics.map(({ run_id, name, ...metrics }) => ({
    run_id, name, threshold: 0.5,
    metrics: {
      ...metrics,
      precision: metrics.true_positives / (metrics.true_positives + metrics.false_positives),
      recall: metrics.true_positives / (metrics.true_positives + metrics.false_negatives),
    },
  })),
};

export const modelPerformanceQuery = queryOptions({
  queryKey: ["models", "performance"],
  queryFn: async ({ signal }) => dashboardApiRoot
    ? request(`${dashboardApiRoot}/model/metrics`, performanceSchema, { signal })
    : samplePerformance,
});
