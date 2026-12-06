import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { BriefcaseBusiness, CreditCard, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { labels, sectionTitles } from "../utils/applicationForm";
import { demoMode, lookupCustomer } from "../services/applications";
import { categories, displayCategory, type CustomerSource, type SavedCustomer } from "../types/application";

function FieldGroup({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="dashboard-panel min-w-0">
      <h2 className="flex items-center gap-3 border-b border-slate-100 pb-4 text-lg font-semibold">
        <span className="rounded-lg bg-brand-soft p-2 text-brand"><Icon size={18} aria-hidden="true" /></span>
        {title}
      </h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

type Name = keyof typeof labels;
function InputField({ name, required = true, ...props }: InputHTMLAttributes<HTMLInputElement> & { name: Name }) {
  return (
    <label className="grid content-start gap-1.5 text-sm font-medium">
      {labels[name]}{!required && " (optional)"}
      <input className="input" name={name} required={required} {...props} />
    </label>
  );
}

interface SelectProps {
  name: Name;
  options: readonly string[] | "yes-no";
  defaultValue?: string;
  onChange?: (value: string) => void;
}
function SelectField({ name, options, defaultValue = "", onChange }: SelectProps) {
  return (
    <label className="grid content-start gap-1.5 text-sm font-medium">
      {labels[name]}
      <select className="select" name={name} defaultValue={defaultValue} required onChange={event => onChange?.(event.target.value)}>
        <option value="" disabled>Select an option</option>
        {options === "yes-no" ? (
          <>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </>
        ) : options.map(option => <option key={option} value={option}>{displayCategory(option)}</option>)}
      </select>
    </label>
  );
}

export function CustomerFields() {
  const [ownsCar, setOwnsCar] = useState(false);
  const [today] = useState(() => new Date().toLocaleDateString("en-CA"));

  return (
    <>
      <FieldGroup title={sectionTitles.personal_information} icon={UserRound}>
        <InputField name="date_of_birth" type="date" max={today} />
        <SelectField name="family_status" options={categories.family_status} />
        <InputField name="number_of_children" type="number" min="0" />
        <InputField name="household_size" type="number" min="1" />
      </FieldGroup>
      <FieldGroup title={sectionTitles.education_and_employment} icon={BriefcaseBusiness}>
        <SelectField name="education_level" options={categories.education_level} />
        <SelectField name="income_type" options={categories.income_type} />
        <SelectField name="occupation" options={categories.occupation} />
        <InputField name="employment_start_date" required={false} type="date" max={today} />
      </FieldGroup>
      <FieldGroup title={sectionTitles.financial_profile} icon={Wallet}>
        <InputField name="total_income" type="number" min="0.01" step="0.01" />
        <SelectField name="housing_situation" options={categories.housing_situation} />
        <SelectField name="owns_property" options="yes-no" />
        <SelectField name="owns_car" options="yes-no" onChange={value => setOwnsCar(value === "true")} />
        {ownsCar && <InputField name="car_age_years" type="number" min="0" required={false} />}
      </FieldGroup>
    </>
  );
}

export function LoanFields({ loan }: { loan?: SavedCustomer["loan"] }) {
  return (
    <FieldGroup title={sectionTitles.loan_request} icon={CreditCard}>
      {!demoMode && <p className="text-sm text-muted sm:col-span-2">Amounts are in dataset units.</p>}
      <InputField name="requested_credit_amount" type="number" min="0.01" step="0.01" defaultValue={loan?.requested_credit_amount.toFixed(2)} />
      <SelectField name="contract_type" options={categories.contract_type} defaultValue={loan?.contract_type} />
      <InputField name="goods_price" type="number" min="0.01" step="0.01" required={false} defaultValue={loan?.goods_price?.toFixed(2)} />
      <InputField name="quoted_annuity" type="number" min="0.01" step="0.01" required={false} defaultValue={loan?.quoted_annuity?.toFixed(2)} />
    </FieldGroup>
  );
}

interface CustomerLookupProps {
  customer?: SavedCustomer;
  onSelect: (customer?: SavedCustomer) => void;
}

export function CustomerLookup({ customer, onSelect }: CustomerLookupProps) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<CustomerSource>("registered");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function clearLookup() {
    active.current?.abort();
    setBusy(false);
    setError("");
    onSelect(undefined);
  }

  async function lookup() {
    if (!query.trim() || busy) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setBusy(true);
    onSelect(undefined);
    try {
      const match = await lookupCustomer(query, source, controller.signal);
      if (!controller.signal.aborted) onSelect(match);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Customer lookup failed.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <section className="application-form dashboard-panel space-y-3">
      {!demoMode && <label className="grid gap-2 text-sm font-medium">
        ID source
        <select className="select" value={source} onChange={event => {
          setSource(event.target.value === "dataset" ? "dataset" : "registered");
          clearLookup();
        }}>
          <option value="registered">Registered customer</option>
          <option value="dataset">Training dataset</option>
        </select>
      </label>}
      <label className="grid gap-2 text-sm font-medium">
        {source === "dataset" ? "Dataset applicant ID" : "Customer ID"}
        <input className="input" value={query} inputMode={demoMode ? "text" : "numeric"} placeholder={demoMode ? "CL-1001" : undefined} onChange={event => {
          setQuery(event.target.value);
          clearLookup();
        }} onKeyDown={event => {
          if (event.key === "Enter") {
            event.preventDefault();
            lookup();
          }
        }} />
      </label>
      {demoMode && <p className="text-sm text-neutral-600">Demo IDs: CL-1001 and CL-1002</p>}
      <button type="button" className="application-secondary" disabled={busy || !query.trim()} onClick={lookup}>{busy ? "Searching…" : "Find customer"}</button>
      {error && <p role="alert">{error}</p>}
      {customer && (
        <div role="status" className="rounded-xl bg-canvas p-4 text-sm">
          <strong>{customer.name ?? `${source === "dataset" ? "Dataset applicant" : "Customer"} #${customer.customer_id}`}</strong>
          {customer.name && ` · ${customer.customer_id}`}
        </div>
      )}
    </section>
  );
}
