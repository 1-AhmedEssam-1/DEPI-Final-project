import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { dashboardApiRoot, request } from "./http";

const overviewApiRoot = import.meta.env.VITE_OVERVIEW_API_ROOT?.replace(/\/+$/, "") || dashboardApiRoot;
export const overviewDemoMode = !overviewApiRoot;

export const activityPeriods = [7, 30] as const;
type ActivityPeriod = (typeof activityPeriods)[number];
const riskStatusSchema = z.enum(["lower_risk", "needs_attention", "risk"]);
export const riskFilters = ["all", ...riskStatusSchema.options] as const;
export type RiskStatus = z.infer<typeof riskStatusSchema>;
export type RiskFilter = (typeof riskFilters)[number];

const count = z.number().int().nonnegative();
const summarySchema = z.object({
  total_applications: count,
  lower_risk_applications: count,
  needs_attention_applications: count,
  risk_applications: count,
  approved_loan_amount: z.number().nonnegative(),
}).transform((summary) => ({
  totalApplications: summary.total_applications,
  lowerRiskApplications: summary.lower_risk_applications,
  needsAttentionApplications: summary.needs_attention_applications,
  riskApplications: summary.risk_applications,
  lowerRiskRequestedAmount: summary.approved_loan_amount,
}));

const activityDaySchema = z.object({ date: z.iso.date(), submitted: count });
const activitySchema = z.object({ items: z.array(activityDaySchema) }).transform(({ items }) => items);
export type ActivityDay = z.infer<typeof activityDaySchema>;

const submittedDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" });
const assessmentListSchema = z.object({
  items: z.array(z.object({
    application_id: z.number().int().positive(),
    submitted_at: z.iso.datetime({ offset: true }),
    requested_credit_amount: z.number().nonnegative().nullable(),
    risk_status: riskStatusSchema.nullable(),
  })),
}).transform(({ items }) => items.map((item) => ({
  id: String(item.application_id),
  submitted: submittedDate.format(new Date(item.submitted_at)),
  amount: item.requested_credit_amount,
  riskStatus: item.risk_status,
})));

export const overviewSummaryQuery = queryOptions({
  queryKey: ["overview", "summary"],
  queryFn: async ({ signal }) => overviewApiRoot
    ? request(`${overviewApiRoot}/overview`, summarySchema, { signal })
    : sampleOverview,
});

export function overviewActivityQuery(days: ActivityPeriod) {
  return queryOptions({
    queryKey: ["overview", "activity", days],
    queryFn: async ({ signal }) => overviewApiRoot
      ? request(`${overviewApiRoot}/overview/activity?days=${days}`, activitySchema, { signal })
      : sampleActivity.slice(-days),
  });
}

export function overviewApplicationsQuery(status: RiskFilter) {
  return queryOptions({
    queryKey: ["overview", "applications", status],
    queryFn: async ({ signal }) => overviewApiRoot
      ? request(`${overviewApiRoot}/assessments?status=${status}&limit=10&offset=0`, assessmentListSchema, { signal })
      : sampleApplications.filter((application) => status === "all" || application.riskStatus === status),
  });
}

const sampleOverview: z.infer<typeof summarySchema> = {
  totalApplications: 128,
  lowerRiskApplications: 72,
  needsAttentionApplications: 34,
  riskApplications: 22,
  lowerRiskRequestedAmount: 5_480_000,
};

const sampleApplications: z.infer<typeof assessmentListSchema> = [
  { id: "APP-0128", submitted: "5 Dec 2026", amount: 85_000, riskStatus: "needs_attention" },
  { id: "APP-0127", submitted: "5 Dec 2026", amount: 120_000, riskStatus: "lower_risk" },
  { id: "APP-0126", submitted: "4 Dec 2026", amount: 45_000, riskStatus: "risk" },
  { id: "APP-0125", submitted: "4 Dec 2026", amount: 72_000, riskStatus: "needs_attention" },
  { id: "APP-0124", submitted: "3 Dec 2026", amount: 96_000, riskStatus: "lower_risk" },
];

// Daily sample counts from 6 November to 5 December, inclusive.
const submitted = [2,3,4,2,5,4,3,4,5,3,4,6,4,3,2,4,5,4,6,4,3,5,6,4,7,4,5,5,6,6];

const sampleActivity: ActivityDay[] = submitted.map((total, index) => ({
  date: new Date(Date.UTC(2026, 10, 6 + index)).toISOString().slice(0, 10),
  submitted: total,
}));
