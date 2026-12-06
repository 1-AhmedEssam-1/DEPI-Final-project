import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { dashboardApiRoot, request } from "./http";

export const modelPerformanceDemoMode = !dashboardApiRoot;

const count = z.number().int().nonnegative();
const rate = z.number().min(0).max(1);
const modelRunSchema = z.object({
  run_id: z.string().min(1),
  name: z.string().min(1),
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
  const runs = new Map(experiments.map(run => [run.run_id, run]));
  runs.set(selected_model.run_id, selected_model);
  return { selectedModelId: selected_model.run_id, models: [...runs.values()] };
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
