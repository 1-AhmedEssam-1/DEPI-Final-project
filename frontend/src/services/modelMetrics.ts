import { z } from "zod";
import { apiRoot, demoMode, request } from "./http";

// Illustrative results for the same 1,000 applications at a threshold of 0.50.
export const sampleModelMetrics = [
  { name: "Logistic Regression", rocAuc: 0.724, trueNegative: 853, falsePositive: 67, falseNegative: 49, truePositive: 31 },
  { name: "LightGBM", rocAuc: 0.781, trueNegative: 865, falsePositive: 55, falseNegative: 42, truePositive: 38 },
  { name: "XGBoost", rocAuc: 0.776, trueNegative: 870, falsePositive: 50, falseNegative: 45, truePositive: 35 },
  { name: "CatBoost", rocAuc: 0.779, trueNegative: 860, falsePositive: 60, falseNegative: 40, truePositive: 40 },
];

export const sampleThreshold = 0.50;

const count = z.number().int().nonnegative();
const modelSchema = z.object({
  name: z.string(), rocAuc: z.number().min(0).max(1), threshold: z.number().min(0).max(1),
  trueNegative: count, falsePositive: count, falseNegative: count, truePositive: count,
});

export async function loadModels(signal: AbortSignal) {
  if (!demoMode) return request(apiRoot + "/model/metrics", z.array(modelSchema).min(1), { signal });
  return sampleModelMetrics.map(model => ({ ...model, threshold: sampleThreshold }));
}
