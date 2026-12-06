import { displayCategory, type ApplicationRequest, type Submission } from "../types/application";
import { labels, sectionTitles } from "../utils/applicationForm";

function displayValue(value: unknown): string {
  if (value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString("en-GB");
  return displayCategory(String(value));
}

interface Props {
  application: Submission;
  customerName?: string;
  busy: boolean;
  saved: boolean;
  onEdit: () => void;
  onSubmit: () => void;
}

export function ApplicationReview({ application, customerName, busy, saved, onEdit, onSubmit }: Props) {
  return (
    <div className="mt-7 space-y-5">
      {customerName && <p>Saved customer · {customerName} {"customer_id" in application && application.customer_id}</p>}
      <div className="grid gap-5 lg:grid-cols-2">
      {Object.entries(application).filter(([group]) => group !== "customer_id").map(([group, fields]) => (
        <section key={group} className="dashboard-panel">
          <h2 className="text-xl font-semibold">{sectionTitles[group as keyof ApplicationRequest]}</h2>
          <dl className="mt-3 divide-y divide-neutral-100">
            {Object.entries(fields).map(([field, value]) => (
              <div key={field} className="grid grid-cols-2 gap-4 py-2 text-sm">
                <dt className="text-neutral-600">{labels[field as keyof typeof labels]}</dt>
                <dd className="break-words text-right font-medium">{displayValue(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="application-secondary" disabled={busy || saved} onClick={onEdit}>Edit details</button>
        <button className="application-primary" disabled={busy} onClick={onSubmit}>
          {busy ? "Submitting…" : saved ? "Retry assessment" : "Submit and assess"}
        </button>
      </div>
    </div>
  );
}
