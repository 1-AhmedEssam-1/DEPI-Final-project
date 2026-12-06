import { currency, dashboardApiRoot, request } from "./http";
import {
  assessmentResponseSchema, businessIdSchema, customerSchema, loanSchema, resultSchema, riskLabels,
  type ApplicationResult, type CustomerSource, type PreparedAssessment, type SavedCustomer, type Submission,
} from "../types/application";
import type { z } from "zod";

export const demoMode = !dashboardApiRoot;

function businessId(value: string, record: "customer" | "assessment") {
  const id = value.trim();
  const parsed = businessIdSchema.safeParse(Number(id));
  if (!/^\d+$/.test(id) || !parsed.success) throw new Error(`Enter a valid numeric ${record} ID.`);
  return parsed.data;
}

const demoCustomers: SavedCustomer[] = [
  { customer_id: "CL-1001", customer_source: "registered", name: "Mariam Hassan" },
  { customer_id: "CL-1002", customer_source: "registered", name: "Omar Adel" },
];

export async function lookupCustomer(id: string, source: CustomerSource, signal: AbortSignal): Promise<SavedCustomer> {
  if (dashboardApiRoot) {
    const customerId = businessId(id, "customer");
    const customer = await request(`${dashboardApiRoot}/customers/${customerId}?source=${source}`, customerSchema, { signal });
    if (customer.customer_id !== customerId) throw new Error("The API returned a different customer ID.");
    const loan = loanSchema.safeParse(customer.loan_request);
    return { customer_id: String(customer.customer_id), customer_source: source, profile: customer.profile, loan: loan.data };
  }
  const demoId = id.trim().toUpperCase().replace(/^SC-/, "CL-");
  const match = demoCustomers.find(customer => customer.customer_id === demoId);
  if (!match) throw new Error("No demo customer matches that ID.");
  return match;
}

function liveResult(result: z.infer<typeof assessmentResponseSchema>): ApplicationResult {
  if (!result.saved) throw new Error("The assessment was scored without saving. Check the PostgreSQL connection before submitting again.");
  if (result.assessment_id == null || result.application_id == null || result.customer_id == null) {
    throw new Error("The API did not return the saved record IDs. Check Overview before submitting again.");
  }
  return {
    assessmentId: String(result.assessment_id),
    applicationId: String(result.application_id),
    customerId: String(result.registered_customer_id ?? result.customer_id),
    loan: result.loan_request,
    riskScore: result.risk_score,
    threshold: result.threshold,
    riskBand: riskLabels[result.risk_status],
    modelVersion: result.model_version,
    note: result.note,
  };
}

function sampleResult(result: z.infer<typeof resultSchema>): ApplicationResult {
  return {
    assessmentId: result.application_id,
    applicationId: result.application_id,
    loan: { ...result.loan_request, currency: result.currency },
    riskScore: result.assessment.probability_of_payment_difficulty,
    threshold: result.assessment.threshold ?? null,
    riskBand: result.assessment.risk_band ?? undefined,
  };
}

export async function submitAssessment({ application, prepared }: { application: Submission; prepared?: PreparedAssessment }) {
  if (dashboardApiRoot) {
    const loan = { ...application.loan_request, currency: "DATASET_UNITS" };
    const body = "customer_id" in application ? {
      customer_type: "existing", customer_id: businessId(application.customer_id, "customer"),
      customer_source: application.customer_source,
      loan_request: loan,
      ...(application.customer_source === "registered" ? prepared : undefined),
    } : {
      customer_type: "new",
      customer_profile: {
        personal_information: application.personal_information,
        education_and_employment: {
          ...application.education_and_employment,
          occupation: application.education_and_employment.occupation === "__MISSING__" ? null : application.education_and_employment.occupation,
        },
        financial_profile: application.financial_profile,
      },
      loan_request: loan,
      ...prepared,
    };
    const response = await request(`${dashboardApiRoot}/assessments`, assessmentResponseSchema, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const result = liveResult(response);
    return { ...result, loan: result.loan ?? loan };
  }
  const id = `DEMO-${crypto.randomUUID()}`;
  const result: z.infer<typeof resultSchema> = {
    application_id: id, loan_request: application.loan_request, currency,
    assessment: { probability_of_payment_difficulty: 0.18, threshold: 0.5, risk_band: "Sample band A" },
  };
  sessionStorage.setItem("creditlens:demo:" + id, JSON.stringify(result));
  return sampleResult(result);
}

export const resultKey = (id: string) => ["assessment-result", id] as const;

export async function loadResult(id: string, signal: AbortSignal): Promise<ApplicationResult> {
  if (dashboardApiRoot) {
    const assessmentId = businessId(id, "assessment");
    const response = await request(`${dashboardApiRoot}/assessments/${assessmentId}`, assessmentResponseSchema, { signal });
    if (response.assessment_id !== assessmentId) throw new Error("The API returned a different assessment ID.");
    return liveResult(response);
  }
  const saved = sessionStorage.getItem("creditlens:demo:" + id)
    ?? sessionStorage.getItem("scorecast:demo:" + id);
  if (!saved) throw new Error("This demo application was not found in this tab.");
  const result = sampleResult(resultSchema.parse(JSON.parse(saved)));
  if (result.assessmentId !== id) throw new Error("This demo result belongs to a different assessment.");
  return result;
}
