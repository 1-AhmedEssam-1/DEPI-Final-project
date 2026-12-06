import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CustomerFields, CustomerLookup, LoanFields } from "../components/ApplicationFields";
import { ApplicationReview } from "../components/ApplicationReview";
import { demoMode, resultKey, submitAssessment } from "../services/applications";
import { queryClient } from "../services/http";
import { preparedAssessmentSchema, type PreparedAssessment, type Submission, type SavedCustomer } from "../types/application";
import { buildApplication } from "../utils/applicationForm";

export const Route = createFileRoute("/applications/new")({ head: () => ({ meta: [{ title: "New application · CreditLens" }] }), component: NewApplicationPage });

function NewApplicationPage() {
  const navigate = useNavigate();
  const [customerType, setCustomerType] = useState<"New customer" | "Existing customer">("New customer");
  const [customer, setCustomer] = useState<SavedCustomer>();
  const [review, setReview] = useState<Submission>();
  const [savedAssessmentId, setSavedAssessmentId] = useState<string>();
  const [prepared, setPrepared] = useState<PreparedAssessment>();
  const [readingFeatures, setReadingFeatures] = useState(false);
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: submitAssessment, retry: false });
  const existing = customerType === "Existing customer";
  const reduceMotion = useReducedMotion();
  const sending = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (!review) return;
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: "start" });
  }, [review]);

  useLayoutEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);

  function reviewApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (existing && !customer) {
      setError("Find a customer before continuing.");
      return;
    }
    try {
      const fields = new FormData(event.currentTarget);
      const payload = buildApplication(fields, existing ? customer : undefined);
      setReview(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Please check the application fields.");
    }
  }

  async function attachFeatures(input: HTMLInputElement) {
    const file = input.files?.[0];
    setError("");
    setPrepared(undefined);
    setReadingFeatures(Boolean(file));
    if (!file) return;
    const isCurrent = () => input.isConnected && input.files?.[0] === file;
    try {
      if (file.size > 1024 * 1024) throw new Error("Choose a JSON file smaller than 1 MB.");
      const parsed = preparedAssessmentSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw new Error("Choose a JSON file with a prepared_features object and an optional assessment_date.");
      if (isCurrent()) setPrepared(parsed.data);
    } catch (cause) {
      if (isCurrent()) setError(cause instanceof SyntaxError ? "The feature file is not valid JSON." : cause instanceof Error ? cause.message : "Could not read the feature file.");
    } finally {
      if (isCurrent()) setReadingFeatures(false);
    }
  }

  async function submitApplication() {
    if (!review || readingFeatures || sending.current) return;
    if (!existing && !demoMode && !prepared) {
      setError("Upload the remaining model features JSON before submitting.");
      return;
    }
    sending.current = true;
    setError("");
    try {
      let assessmentId = savedAssessmentId;
      if (!assessmentId) {
        const result = await mutation.mutateAsync({ application: review, prepared });
        assessmentId = result.assessmentId;
        setSavedAssessmentId(assessmentId);
        queryClient.setQueryData(resultKey(assessmentId), result);
        void queryClient.invalidateQueries({ queryKey: ["overview"] });
      }
      await navigate({
        to: "/applications/$assessmentId/result",
        params: { assessmentId },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Submission failed. Please try again.");
    } finally {
      sending.current = false;
    }
  }

  return (
    <section className="mx-auto max-w-7xl text-slate-900">
      <h1 ref={title} tabIndex={-1} className="scroll-mt-5 text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl md:scroll-mt-8">
        {review ? "Review application" : "New application"}
      </h1>
      {demoMode && <p className="mt-2 text-sm text-neutral-600">Demo application · Use fictional customer details.</p>}
      <form hidden={!!review} onSubmit={reviewApplication} className="application-form mt-7 space-y-5">
        <div role="group" aria-label="Customer type" className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          {(["New customer", "Existing customer"] as const).map(type => (
            <button key={type} type="button" aria-pressed={customerType === type}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 aria-pressed:bg-brand aria-pressed:text-white"
              onClick={() => { setCustomerType(type); setPrepared(undefined); setReadingFeatures(false); setError(""); }}>
              {type}
            </button>
          ))}
        </div>
        <motion.div className="grid items-start gap-5 xl:grid-cols-2"
          initial={false}
          animate={reduceMotion ? "still" : customerType}
          variants={{
            "New customer": { opacity: [0.6, 1], x: [-6, 0] },
            "Existing customer": { opacity: [0.6, 1], x: [6, 0] },
            still: { opacity: 1, x: 0 },
          }}
          transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}>
        <fieldset disabled={!existing} hidden={!existing} className="min-w-0">
          <CustomerLookup customer={customer} onSelect={selected => { setCustomer(selected); setError(""); }} />
        </fieldset>
        <fieldset disabled={existing} hidden={existing} className="min-w-0 xl:[&:not([hidden])]:contents">
          <div className="grid gap-5 xl:contents">
          <CustomerFields />
          </div>
        </fieldset>
        <LoanFields key={existing && customer ? `${customer.customer_source}:${customer.customer_id}` : "draft"}
          loan={existing ? customer?.loan : undefined} />
        </motion.div>
        <button className="application-primary">Review application</button>
      </form>
      {review && (
        <ApplicationReview application={review} customer={existing ? customer : undefined}
          busy={mutation.isPending} preparing={readingFeatures} saved={savedAssessmentId !== undefined}
          onEdit={() => { setReview(undefined); setPrepared(undefined); setReadingFeatures(false); setError(""); }}
          onSubmit={submitApplication}>
          {!demoMode && !savedAssessmentId && (!existing || customer?.customer_source === "registered") && <section className="dashboard-panel text-sm">
            <h2 className="text-lg font-semibold">Upload remaining model features</h2>
            <p className="mt-2 text-muted">Choose a JSON file containing a <code>prepared_features</code> object with the features not supplied by this form. The backend combines both and checks for missing or conflicting values.</p>
            <input type="file" accept=".json,application/json" aria-label="Verified model features JSON"
              className="mt-3 block max-w-full" disabled={mutation.isPending} onChange={event => void attachFeatures(event.currentTarget)} />
            {prepared && <p role="status" className="mt-2 text-muted">
              {Object.keys(prepared.prepared_features).length} uploaded features attached
              {prepared.assessment_date && ` · Assessment date ${prepared.assessment_date}`}
            </p>}
          </section>}
        </ApplicationReview>
      )}
      {error && <p ref={alert} tabIndex={-1} role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    </section>
  );
}
