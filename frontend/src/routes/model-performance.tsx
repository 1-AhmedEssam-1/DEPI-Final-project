import { createFileRoute } from "@tanstack/react-router";
import { Activity, ScanLine, Target } from "lucide-react";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MetricCards } from "../components/MetricCards";
import { demoMode, queryClient } from "../services/http";
import { loadModels } from "../services/modelMetrics";

export const Route = createFileRoute("/model-performance")({
  head: () => ({ meta: [{ title: "Model performance · ScoreCast" }] }),
  loader: () => queryClient.fetchQuery({ queryKey: ["models"], queryFn: ({ signal }) => loadModels(signal) }),
  component: ModelPerformancePage,
});

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });

function ModelPerformancePage() {
  const models = Route.useLoaderData();
  const [modelName, setModelName] = useState(models[0].name);
  const reduceMotion = useReducedMotion();
  const reveal = {
    initial: reduceMotion ? false as const : { opacity: 0.6, y: 5 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduceMotion ? 0 : 0.24 },
  };
  const model = models.find(item => item.name === modelName) ?? models[0];
  const { trueNegative, falsePositive, falseNegative, truePositive } = model;
  const flagged = truePositive + falsePositive;
  const actualPositive = truePositive + falseNegative;
  const total = flagged + trueNegative + falseNegative;
  const metrics = [
    { label: "ROC-AUC", value: model.rocAuc.toFixed(3), icon: Activity, background: "bg-canvas" },
    { label: "Precision", value: flagged ? percent.format(truePositive / flagged) : "—", icon: Target, background: "bg-positive" },
    { label: "Recall", value: actualPositive ? percent.format(truePositive / actualPositive) : "—", icon: ScanLine, background: "bg-pending" },
  ];
  const rows = [
    { actual: "No payment difficulty", negative: trueNegative, positive: falsePositive },
    { actual: "Payment difficulty", negative: falseNegative, positive: truePositive },
  ];

  return (
    <section aria-labelledby="performance-title" className="mx-auto max-w-7xl text-ink">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 id="performance-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Model performance</h1>
          <p className="mt-2 text-sm text-neutral-600">{demoMode ? "Sample validation data" : "Validation data"} · {total.toLocaleString("en-GB")} applications</p>
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Model
          <select className="select w-52" value={modelName} onChange={event => setModelName(event.target.value)}>
            {models.map(item => <option key={item.name}>{item.name}</option>)}
          </select>
        </label>
      </header>
      <motion.div key={modelName} {...reveal}>
        <MetricCards metrics={metrics} />
      </motion.div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="dashboard-panel" aria-labelledby="comparison-title">
        <h2 id="comparison-title" className="text-xl font-semibold">ROC-AUC by model</h2>
        <p className="mt-1 text-sm text-slate-600">Select a model to inspect its results.</p>
        <div className="mt-5 grid gap-2">
          {models.map(item => (
            <button key={item.name} onClick={() => setModelName(item.name)} aria-pressed={modelName === item.name}
              className="group rounded-lg p-2 text-left hover:bg-slate-50 aria-pressed:bg-brand-soft">
              <span className="mb-2 flex justify-between gap-3 text-sm font-medium">
                {item.name}<span className="tabular-nums">{item.rocAuc.toFixed(3)}</span>
              </span>
              <span className="block h-2 rounded-full bg-slate-100">
                <span className="block h-full rounded-full bg-blue-300 group-aria-pressed:bg-brand" style={{ width: `${item.rocAuc * 100}%` }} />
              </span>
            </button>
          ))}
        </div>
      </section>
      <motion.section key={modelName} {...reveal} aria-labelledby="matrix-title" className="dashboard-panel">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="matrix-title" className="text-xl font-semibold">Confusion matrix</h2>
          <p className="text-sm text-neutral-600">Decision threshold · {model.threshold.toFixed(2)}</p>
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
                  <td key={column} className="border-2 border-white p-3 text-center text-lg font-semibold tabular-nums"
                    style={{ backgroundColor: `rgb(37 99 235 / ${0.06 + 0.4 * count / total})` }}>
                    {count}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-neutral-600">
          {model.name} flagged {truePositive} of the {actualPositive} applications with payment difficulty and missed {falseNegative}.
        </p>
      </motion.section>
      </div>
    </section>
  );
}
