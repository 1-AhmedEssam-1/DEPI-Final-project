import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CustomerFields, CustomerLookup, LoanFields } from "../components/ApplicationFields";
import { ApplicationReview } from "../components/ApplicationReview";
import { assessApplication, demoMode, resultKey, saveApplication, submissionIntent } from "../services/applications";
import { queryClient } from "../services/http";
import type { Submission, SavedCustomer } from "../types/application";
import { buildApplication } from "../utils/applicationForm";

export const Route = createFileRoute("/applications/new")({ head: () => ({ meta: [{ title: "New application · ScoreCast" }] }), component: NewApplicationPage });

function NewApplicationPage() {
  const navigate = useNavigate();
  const [customerType, setCustomerType] = useState<"New customer" | "Existing customer">("New customer");
  const [customer, setCustomer] = useState<SavedCustomer>();
  const [review, setReview] = useState<Submission>();
  const [savedId, setSavedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      const payload = buildApplication(fields, existing ? customer?.customer_id : undefined);
      setReview(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Please check the application fields.");
    }
  }

  async function submitApplication() {
    if (!review || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const intent = await submissionIntent(review);
      const applicationId = savedId ?? await saveApplication(review, intent.key);
      setSavedId(applicationId);
      const result = await assessApplication(applicationId, review.loan_request, intent.key + "-assess");
      queryClient.setQueryData(resultKey(applicationId), result);
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      await navigate({
        to: "/applications/$applicationId/result",
        params: { applicationId },
      });
      intent.complete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Submission failed. Please try again.");
    } finally {
      sending.current = false;
      setBusy(false);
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
              onClick={() => { setCustomerType(type); setError(""); }}>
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
        <LoanFields />
        </motion.div>
        <button className="application-primary">Review application</button>
      </form>
      {review && (
        <ApplicationReview application={review} customerName={existing ? customer?.name : undefined}
          busy={busy} saved={savedId !== undefined} onEdit={() => { setReview(undefined); setError(""); }}
          onSubmit={submitApplication} />
      )}
      {error && <p ref={alert} tabIndex={-1} role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    </section>
  );
}
