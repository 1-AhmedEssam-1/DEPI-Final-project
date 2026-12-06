import { z } from "zod";
import { apiRoot, currency, demoMode, request } from "./http";

const count = z.number().int().nonnegative();
const overviewSchema = z.object({
  totalApplications: count, assessedApplications: count, awaitingAssessment: count,
  recentApplications: z.array(z.object({
    id: z.string(), submitted: z.string(), amount: z.number().nonnegative(), status: z.enum(["Awaiting", "Assessed"]),
  })),
  activity: z.array(z.object({ date: z.iso.date(), submitted: count, assessed: count })),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type ActivityDay = z.infer<typeof overviewSchema>["activity"][number];

const sampleOverview = {
  totalApplications: 128,
  assessedApplications: 104,
  awaitingAssessment: 24,
};

const recentApplications = [
  { id: "APP-0128", submitted: "5 Dec 2026", amount: 85000, status: "Awaiting" },
  { id: "APP-0127", submitted: "5 Dec 2026", amount: 120000, status: "Assessed" },
  { id: "APP-0126", submitted: "4 Dec 2026", amount: 45000, status: "Assessed" },
  { id: "APP-0125", submitted: "4 Dec 2026", amount: 72000, status: "Awaiting" },
  { id: "APP-0124", submitted: "3 Dec 2026", amount: 96000, status: "Assessed" },
] as const;

// Daily sample counts from 6 November to 5 December, inclusive.
const submitted = [2,3,4,2,5,4,3,4,5,3,4,6,4,3,2,4,5,4,6,4,3,5,6,4,7,4,5,5,6,6];
const assessed = [1,2,3,2,4,3,3,3,4,3,3,5,3,2,2,3,4,3,5,3,3,4,5,3,5,4,4,4,5,6];

export async function loadOverview(signal: AbortSignal) {
  if (!demoMode) return request(apiRoot + "/overview", overviewSchema, { signal });
  const activity = submitted.map((count, i) => ({
    date: new Date(Date.UTC(2026, 10, 6 + i)).toISOString().slice(0,10), submitted: count, assessed: assessed[i],
  }));
  return { ...sampleOverview, recentApplications, activity, currency };
}
