import { z } from "zod";
import { apiRoot, applicationsEndpoint, currency, demoMode, request } from "./http";
import { customerSchema, idSchema, resultSchema, type ApplicationResult, type Submission } from "../types/application";

export { demoMode };

// A tab can retry the same submission after a reload without storing the profile.
export async function submissionIntent(application: Submission) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(application)));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const storageKey = "scorecast:pending:" + (applicationsEndpoint ?? "demo") + ":" + hash;
  const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
  sessionStorage.setItem(storageKey, key);
  return { key, complete: () => sessionStorage.removeItem(storageKey) };
}

const demoCustomers = [
  { customer_id: "SC-1001", name: "Mariam Hassan" },
  { customer_id: "SC-1002", name: "Omar Adel" },
];

export async function lookupCustomer(id: string, signal: AbortSignal) {
  if (!demoMode) return request(apiRoot + "/customers/" + encodeURIComponent(id.trim()), customerSchema, { signal });
  const match = demoCustomers.find(customer => customer.customer_id === id.trim().toUpperCase());
  if (!match) throw new Error("No demo customer matches that ID.");
  return match;
}

export async function saveApplication(application: Submission, key: string): Promise<string> {
  if (demoMode) return "DEMO-" + key;
  const saved = await request(applicationsEndpoint!, z.object({ application_id: idSchema }), {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(application),
  });
  return saved.application_id;
}

function verifyId(id: string, result: ApplicationResult) {
  if (result.application_id !== id) throw new Error("The assessment belongs to a different application.");
  return result;
}

export async function assessApplication(id: string, loan: Submission["loan_request"], key: string): Promise<ApplicationResult> {
  if (!demoMode) {
    const result = await request(applicationsEndpoint + "/" + encodeURIComponent(id) + "/assess", resultSchema, {
      method: "POST", headers: { "Idempotency-Key": key },
    });
    return verifyId(id, result);
  }
  const result = {
    application_id: id, loan_request: loan, currency,
    assessment: { probability_of_payment_difficulty: 0.18, threshold: 0.5, risk_band: "Sample band A",
      recommendation: "Illustrative manual review", contributing_factors: [] },
  };
  // Persist only the fictional result summary so a demo result can be refreshed in this tab.
  sessionStorage.setItem("scorecast:demo:" + id, JSON.stringify(result));
  return result;
}

export const resultKey = (id: string) => ["application-result", id] as const;

export async function loadResult(id: string, signal: AbortSignal): Promise<ApplicationResult> {
  if (!demoMode) return verifyId(id, await request(applicationsEndpoint + "/" + encodeURIComponent(id), resultSchema, { signal }));
  const saved = sessionStorage.getItem("scorecast:demo:" + id);
  if (!saved) throw new Error("This demo application was not found in this tab.");
  return verifyId(id, resultSchema.parse(JSON.parse(saved)));
}
