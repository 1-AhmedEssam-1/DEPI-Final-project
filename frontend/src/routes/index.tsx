import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Files, Plus, ShieldAlert, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import { useState } from "react";
import { MetricCards } from "../components/MetricCards";
import { ApplicationActivity } from "../components/ApplicationActivity";
import { RequestError } from "../components/RouteFeedback";
import {
  overviewApplicationsQuery, overviewDemoMode, overviewSummaryQuery, riskFilters, type RiskFilter, type RiskStatus,
} from "../services/overview";

const riskBands = {
  lower_risk: { label: "Low risk", background: "bg-positive" },
  needs_attention: { label: "Medium risk", background: "bg-pending" },
  risk: { label: "High risk", background: "bg-red-100" },
} satisfies Record<RiskStatus, { label: string; background: string }>;
const unavailableRiskBand = { label: "Risk unavailable", background: "bg-neutral-100" };

const metrics = [
  { field: "totalApplications", label: "Total applications", icon: Files, background: "bg-canvas" },
  { field: "lowerRiskApplications", icon: ShieldCheck, ...riskBands.lower_risk },
  { field: "needsAttentionApplications", icon: TriangleAlert, ...riskBands.needs_attention },
  { field: "riskApplications", icon: ShieldAlert, ...riskBands.risk },
  { field: "lowerRiskRequestedAmount", label: "Low-risk requested amount", detail: "Dataset units", icon: Wallet, background: "bg-positive" },
] as const;
const numberFormat = new Intl.NumberFormat("en-GB");

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Overview · CreditLens" }] }),
  component: OverviewPage,
});

function OverviewPage() {
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const summary = useQuery(overviewSummaryQuery);
  const recent = useQuery(overviewApplicationsQuery(riskFilter));
  const overview = summary.data;
  return (
    <section aria-labelledby="overview-title" className="mx-auto max-w-7xl text-ink">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="overview-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Overview
        </h1>
        <Link
          to="/applications/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          <Plus size={18} aria-hidden="true" />
          New application
        </Link>
      </header>

      {overview && <MetricCards columns="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" metrics={metrics.map(metric => ({
        ...metric, value: numberFormat.format(overview[metric.field]),
      }))} />}
      {summary.isPending && <p role="status" className="dashboard-panel mt-5 text-sm text-muted">Loading totals…</p>}
      {summary.error && <div className="dashboard-panel mt-5">
        <RequestError error={summary.error} onRetry={() => void summary.refetch()} />
      </div>}
      {overviewDemoMode && <p className="mt-3 text-xs text-muted">Showing sample data.</p>}
      <ApplicationActivity />

      <section aria-labelledby="recent-title" className="dashboard-panel mt-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-title" className="text-xl font-semibold">Recent applications</h2>
          <div role="group" aria-label="Filter by risk level" className="flex flex-wrap rounded-xl bg-neutral-100 p-1">
            {riskFilters.map((filter) => (
              <button
                key={filter}
                type="button"
                aria-pressed={riskFilter === filter}
                onClick={() => setRiskFilter(filter)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 aria-pressed:bg-white aria-pressed:text-neutral-900 aria-pressed:shadow-sm focus-visible:outline-brand"
              >
                {filter === "all" ? "All" : riskBands[filter].label}
              </button>
            ))}
          </div>
        </div>
        {recent.error && <RequestError error={recent.error} onRetry={() => void recent.refetch()} />}
        <div className="overflow-x-auto">
          <table aria-labelledby="recent-title" className="w-full whitespace-nowrap text-left text-sm">
            <thead className="border-b border-neutral-200 text-neutral-600">
              <tr>
                <th scope="col" className="py-3 pr-4 font-medium">Application ID</th>
                <th scope="col" className="pr-4 font-medium">Submitted</th>
                <th scope="col" className="pr-6 text-right font-medium">Requested amount</th>
                <th scope="col" className="font-medium">Risk level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {recent.isPending && <tr>
                <td colSpan={4} className="py-4 text-muted"><span role="status">Loading applications…</span></td>
              </tr>}
              {recent.data?.length === 0 && <tr>
                <td colSpan={4} className="py-4 text-muted">No applications match this filter.</td>
              </tr>}
              {recent.data?.map(({ id, submitted, amount, riskStatus }) => {
                const riskBand = riskStatus ? riskBands[riskStatus] : unavailableRiskBand;
                return <tr key={id}>
                  <th scope="row" className="py-4 pr-4 font-medium">{id}</th>
                  <td className="pr-4">{submitted}</td>
                  <td className="pr-6 text-right tabular-nums">{amount === null ? "—" : numberFormat.format(amount)}</td>
                  <td>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${riskBand.background}`}>
                      {riskBand.label}
                    </span>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
