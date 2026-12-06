import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { demoMode, loadResult, resultKey } from "../services/applications";
import { queryClient } from "../services/http";
import { displayCategory } from "../types/application";

export const Route = createFileRoute("/applications/$applicationId/result")({
  head: () => ({ meta: [{ title: "Assessment result · ScoreCast" }] }),
  loader: ({ params }) => queryClient.fetchQuery({
    queryKey: resultKey(params.applicationId),
    queryFn: ({ signal }) => loadResult(params.applicationId, signal),
  }),
  component: AssessmentResult,
});

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 2 });

function AssessmentResult() {
  const { assessment, application_id, loan_request } = Route.useLoaderData();
  const risk = assessment.probability_of_payment_difficulty;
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
          <h2 className="text-xl font-semibold">Risk of payment difficulty</h2>
          <div className="mx-auto my-6 grid size-40 place-items-center rounded-full"
            style={{ background: `conic-gradient(var(--color-brand) ${risk * 100}%, var(--color-brand-soft) 0)` }}>
            <strong className="grid size-32 place-content-center rounded-full bg-white font-heading text-4xl">{percent.format(risk)}</strong>
          </div>
          <dl className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex justify-between"><dt>Decision threshold</dt><dd>{assessment.threshold == null ? "Unavailable" : percent.format(assessment.threshold)}</dd></div>
            <div className="flex justify-between"><dt>Risk band</dt><dd>{assessment.risk_band ?? "Unavailable"}</dd></div>
          </dl>
        </section>
        <section className="dashboard-panel">
          <h2 className="text-xl font-semibold">Loan summary</h2>
          <dl className="mt-4 space-y-3">
            <div><dt>Requested amount</dt><dd className="text-3xl font-semibold">{money.format(loan_request.requested_credit_amount)}</dd></div>
            <div><dt>Contract type</dt><dd>{displayCategory(loan_request.contract_type)}</dd></div>
            <div><dt>Application ID</dt><dd className="break-all font-mono text-sm">{application_id}</dd></div>
          </dl>
        </section>
        <section className="dashboard-panel lg:col-span-2">
          <h2 className="text-xl font-semibold">Recommendation</h2>
          <p className="mt-2">{assessment.recommendation ?? "No recommendation was supplied."}</p>
          <h3 className="mt-5 font-semibold">Top contributing factors</h3>
          {assessment.contributing_factors?.length ? (
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              {assessment.contributing_factors.map((factor, i) => <li key={i}>{factor}</li>)}
            </ol>
          ) : <p className="mt-2 text-slate-600">No contributing factors were supplied for this assessment.</p>}
        </section>
      </div>
    </section>
  );
}
