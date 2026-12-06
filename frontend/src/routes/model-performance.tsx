import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Activity, ScanLine, Target } from "lucide-react";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MetricCards } from "../components/MetricCards";
import { Pending, RequestError } from "../components/RouteFeedback";
import { modelPerformanceDemoMode, modelPerformanceQuery } from "../services/modelMetrics";

export const Route = createFileRoute("/model-performance")({
  head: () => ({ meta: [{ title: "Model performance · CreditLens" }] }),
  component: ModelPerformancePage,
});

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
const countFormat = new Intl.NumberFormat("en-GB");

function shortModelName(title: string) {
  const [family, components] = title.split(" | ", 2);
  const name = family.split(":", 1)[0].trim().replace(/^LGBM\b/, "LightGBM");
  if (name.startsWith("Blend") && components?.includes(" + ")) {
    return `${name} · ${components.split(" + ").length} models`;
  }
  return name || title;
}

function ModelPerformancePage() {
  const performance = useQuery(modelPerformanceQuery);
  const [runId, setRunId] = useState<string>();
  const reduceMotion = useReducedMotion();

  if (!performance.data) {
    return performance.error ? <section className="dashboard-panel" aria-labelledby="performance-title">
      <h1 id="performance-title" className="text-xl font-semibold">Model performance</h1>
      <RequestError error={performance.error} onRetry={() => void performance.refetch()} />
    </section> : <Pending />;
  }

  const { models: runs, selectedModelId } = performance.data;
  const models = runs.map(item => ({ ...item, shortName: shortModelName(item.name) }));
  const model = models.find(item => item.run_id === runId)
    ?? models.find(item => item.run_id === selectedModelId) ?? models[0];
  const nameCounts = new Map<string, number>();
  for (const item of models) nameCounts.set(item.shortName, (nameCounts.get(item.shortName) ?? 0) + 1);
  const modelLabel = (item: typeof model) => nameCounts.get(item.shortName) === 1
    ? item.shortName : `${item.shortName} · ${item.run_id.slice(-6)}`;

  const reveal = {
    initial: reduceMotion ? false as const : { opacity: 0.6, y: 5 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : 0.24 },
  };
  const { roc_auc, precision, recall, true_negatives, false_positives, false_negatives, true_positives } = model.metrics;
  const confusionCounts = [true_negatives, false_positives, false_negatives, true_positives];
  const matrixTotal = confusionCounts.every(count => count != null)
    ? confusionCounts.reduce((total, count) => total + count, 0) : undefined;
  const total = model.validation_rows ?? matrixTotal;
  const metrics = [
    { label: "ROC-AUC", value: roc_auc?.toFixed(3) ?? "—", icon: Activity, background: "bg-canvas" },
    { label: "Precision", value: precision == null ? "—" : percent.format(precision), icon: Target, background: "bg-positive" },
    { label: "Recall", value: recall == null ? "—" : percent.format(recall), icon: ScanLine, background: "bg-pending" },
  ];
  const rows = [
    { actual: "No payment difficulty", negative: true_negatives, positive: false_positives },
    { actual: "Payment difficulty", negative: false_negatives, positive: true_positives },
  ];

  return (
    <section aria-labelledby="performance-title" className="mx-auto max-w-7xl text-ink">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 id="performance-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Model performance</h1>
          <p className="mt-2 text-sm text-neutral-600">
            {modelPerformanceDemoMode ? "Sample validation data" : "Validation data"}
            {total != null && ` · ${countFormat.format(total)} applications`}
          </p>
        </div>
        <label className="grid w-full min-w-0 gap-1 text-sm font-medium sm:w-72">
          Experiment
          <select className="select w-full" title={model.name} value={model.run_id} onChange={event => setRunId(event.target.value)}>
            {models.map(item => <option key={item.run_id} value={item.run_id}>
              {modelLabel(item)}{!modelPerformanceDemoMode && item.run_id === selectedModelId ? " · Deployed" : ""}
            </option>)}
          </select>
        </label>
      </header>
      {performance.error && <RequestError error={performance.error} onRetry={() => void performance.refetch()} />}
      <motion.div key={model.run_id} {...reveal}>
        <MetricCards metrics={metrics} />
      </motion.div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="dashboard-panel" aria-labelledby="comparison-title">
        <h2 id="comparison-title" className="text-xl font-semibold">ROC-AUC by model</h2>
        <p className="mt-1 text-sm text-slate-600">Select a model to inspect its results.</p>
        <div className="mt-5 grid gap-2">
          {models.map(item => (
            <button key={item.run_id} type="button" title={item.name} onClick={() => setRunId(item.run_id)} aria-pressed={model.run_id === item.run_id}
              className="group rounded-lg p-2 text-left hover:bg-slate-50 aria-pressed:bg-brand-soft">
              <span className="mb-2 flex justify-between gap-3 text-sm font-medium">
                <span className="wrap-anywhere">{modelLabel(item)}</span>
                <span className="shrink-0 tabular-nums">{item.metrics.roc_auc?.toFixed(3) ?? "—"}</span>
              </span>
              {item.metrics.roc_auc != null && <span className="block h-2 rounded-full bg-slate-100">
                <span className="block h-full rounded-full bg-blue-300 group-aria-pressed:bg-brand" style={{ width: `${item.metrics.roc_auc * 100}%` }} />
              </span>}
            </button>
          ))}
        </div>
      </section>
      <motion.section key={model.run_id} {...reveal} aria-labelledby="matrix-title" className="dashboard-panel">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="matrix-title" className="text-xl font-semibold">Confusion matrix</h2>
          <p className="text-sm text-neutral-600">Decision threshold · {model.threshold?.toFixed(4) ?? "—"}</p>
        </div>
        <table aria-labelledby="matrix-title" className="w-full table-fixed text-left text-sm">
          <thead className="border-b border-neutral-200 text-neutral-600">
            <tr>
              <th scope="col" className="w-2/5 py-3 pr-2 font-medium">Actual outcome</th>
              <th scope="col" className="px-2 text-right font-medium">Predicted no difficulty</th>
              <th scope="col" className="pl-2 text-right font-medium">Predicted difficulty</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map(row => (
              <tr key={row.actual}>
                <th scope="row" className="py-4 pr-2 font-medium">{row.actual}</th>
                {[row.negative, row.positive].map((count, column) => (
                  <td key={column} className="border-2 border-white px-1 py-3 text-center text-base font-semibold tabular-nums sm:px-3 sm:text-lg"
                    style={count != null && matrixTotal ? { backgroundColor: `rgb(37 99 235 / ${0.06 + 0.4 * count / matrixTotal})` } : undefined}>
                    {count == null ? "—" : countFormat.format(count)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {true_positives != null && false_negatives != null && <p className="mt-4 text-sm text-neutral-600">
          This experiment flagged {countFormat.format(true_positives)} of the {countFormat.format(true_positives + false_negatives)}
          {" "}applications with payment difficulty and missed {countFormat.format(false_negatives)}.
        </p>}
      </motion.section>
      </div>
    </section>
  );
}
