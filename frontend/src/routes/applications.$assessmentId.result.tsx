import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { demoMode, loadResult, resultKey } from "../services/applications";
import { queryClient } from "../services/http";
import { displayCategory } from "../types/application";

export const Route = createFileRoute("/applications/$assessmentId/result")({
  head: () => ({ meta: [{ title: "Assessment result · CreditLens" }] }),
  loader: ({ params }) => queryClient.fetchQuery({
    queryKey: resultKey(params.assessmentId),
    queryFn: ({ signal }) => loadResult(params.assessmentId, signal),
  }),
  component: AssessmentResult,
});

function AssessmentResult() {
  const result = Route.useLoaderData();
  const money = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
  return (
    <section className="mx-auto max-w-7xl text-slate-900">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand">
        <ArrowLeft size={16} aria-hidden="true" /> Back to overview
      </Link>
      <header className="my-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Assessment result</h1>
        <Link to="/applications/new" className="application-primary inline-flex items-center gap-2">
          <Plus size={16} aria-hidden="true" /> New application
        </Link>
      </header>
      {demoMode && <p className="mb-4 text-sm text-slate-600">Demo assessment · All results are illustrative.</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="dashboard-panel">
          <h2 className="text-xl font-semibold">Model risk score</h2>
          <div className="mx-auto my-6 grid size-40 place-items-center rounded-full"
            style={{ background: `conic-gradient(var(--color-brand) ${result.riskScore * 100}%, var(--color-brand-soft) 0)` }}>
            <strong className="grid size-32 place-content-center rounded-full bg-white font-heading text-4xl">{result.riskScore.toFixed(3)}</strong>
          </div>
          <dl className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex justify-between"><dt>Decision threshold</dt><dd>{result.threshold?.toFixed(3) ?? "Unavailable"}</dd></div>
            <div className="flex justify-between"><dt>Risk band</dt><dd>{result.riskBand ?? "Unavailable"}</dd></div>
          </dl>
          {result.note && <p className="mt-4 text-sm text-muted">{result.note}</p>}
        </section>
        <section className="dashboard-panel">
          <h2 className="text-xl font-semibold">Application details</h2>
          <dl className="mt-4 space-y-3">
            {result.loan && <>
              <div><dt>Requested amount</dt><dd className="text-3xl font-semibold">{money.format(result.loan.requested_credit_amount)}</dd>
                <dd className="text-sm text-muted">{result.loan.currency === "DATASET_UNITS" ? "Dataset units" : result.loan.currency}</dd></div>
              <div><dt>Contract type</dt><dd>{displayCategory(result.loan.contract_type)}</dd></div>
            </>}
            <div><dt>Application ID</dt><dd className="break-all font-mono text-sm">{result.applicationId}</dd></div>
            <div><dt>Assessment ID</dt><dd className="break-all font-mono text-sm">{result.assessmentId}</dd></div>
            {result.customerId && <div><dt>Customer ID</dt><dd>{result.customerId}</dd></div>}
            {result.modelVersion && <div><dt>Model version</dt><dd className="break-all font-mono text-sm">{result.modelVersion}</dd></div>}
          </dl>
        </section>
      </div>
    </section>
  );
}
