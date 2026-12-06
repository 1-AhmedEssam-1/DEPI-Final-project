import { createFileRoute, Link } from "@tanstack/react-router";
import { ClipboardCheck, Clock, Files, Plus } from "lucide-react";
import { useState } from "react";
import { MetricCards } from "../components/MetricCards";
import { ApplicationActivity } from "../components/ApplicationActivity";

import { demoMode, queryClient } from "../services/http";
import { loadOverview } from "../services/overview";

const statusFilters = ["All", "Awaiting", "Assessed"] as const;

const metrics = [
  { field: "totalApplications", label: "Total applications", icon: Files, background: "bg-canvas" },
  { field: "assessedApplications", label: "Assessed applications", icon: ClipboardCheck, background: "bg-positive" },
  { field: "awaitingAssessment", label: "Awaiting assessment", icon: Clock, background: "bg-pending" },
] as const;

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Overview · ScoreCast" }] }),
  loader: () => queryClient.fetchQuery({ queryKey: ["overview"], queryFn: ({ signal }) => loadOverview(signal) }),
  component: OverviewPage,
});

function OverviewPage() {
  const [statusFilter, setStatusFilter] = useState<(typeof statusFilters)[number]>("All");
  const overview = Route.useLoaderData();
  const visibleApplications = overview.recentApplications.filter(
    (application) => statusFilter === "All" || application.status === statusFilter,
  );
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

      <MetricCards metrics={metrics.map(metric => ({ ...metric, value: overview[metric.field] }))} />
      {demoMode && <p className="mt-3 text-xs text-muted">Showing sample data.</p>}
      {overview.activity.length > 0 && <ApplicationActivity activity={overview.activity} />}

      <section aria-labelledby="recent-title" className="dashboard-panel mt-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-title" className="text-xl font-semibold">Recent applications</h2>
          <div role="group" aria-label="Filter by assessment status" className="flex rounded-xl bg-neutral-100 p-1">
            {statusFilters.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 aria-pressed:bg-white aria-pressed:text-neutral-900 aria-pressed:shadow-sm focus-visible:outline-brand"
              >
                {status}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table aria-labelledby="recent-title" className="w-full whitespace-nowrap text-left text-sm">
            <thead className="border-b border-neutral-200 text-neutral-600">
              <tr>
                <th scope="col" className="py-3 pr-4 font-medium">Application ID</th>
                <th scope="col" className="pr-4 font-medium">Submitted</th>
                <th scope="col" className="pr-6 text-right font-medium">Requested amount</th>
                <th scope="col" className="font-medium">Assessment status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {visibleApplications.map(({ id, submitted, amount, status }) => (
                <tr key={id}>
                  <th scope="row" className="py-4 pr-4 font-medium">{id}</th>
                  <td className="pr-4">{submitted}</td>
                  <td className="pr-6 text-right tabular-nums">{amount.toLocaleString("en-GB")}</td>
                  <td>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${status === "Assessed" ? "bg-positive" : "bg-pending"}`}>
                      {status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
