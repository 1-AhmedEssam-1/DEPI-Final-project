import { z } from "zod";

// Wire values come from the combined preprocessor's fitted category manifest.
export const categories = {
  family_status: ["Married", "Single / not married", "Civil marriage", "Separated", "Widow", "Unknown"],
  education_level: ["Higher education", "Secondary / secondary special", "Incomplete higher", "Lower secondary", "Academic degree"],
  income_type: ["Working", "Commercial associate", "State servant", "Pensioner", "Student", "Businessman", "Unemployed", "Maternity leave"],
  occupation: ["Accountants", "Cleaning staff", "Cooking staff", "Core staff", "Drivers", "HR staff", "High skill tech staff", "IT staff", "Laborers", "Low-skill Laborers", "Managers", "Medicine staff", "Private service staff", "Realty agents", "Sales staff", "Secretaries", "Security staff", "Waiters/barmen staff", "__MISSING__"],
  housing_situation: ["House / apartment", "Rented apartment", "With parents", "Municipal apartment", "Office apartment", "Co-op apartment"],
  contract_type: ["Cash loans", "Revolving loans"],
} as const;

const friendly: Partial<Record<typeof categories[keyof typeof categories][number], string>> = {
  "Secondary / secondary special": "Secondary or vocational education", "Incomplete higher": "Some higher education",
  "Commercial associate": "Commercial-sector employment", "Businessman": "Business owner", "State servant": "Public-sector employment",
  "Single / not married": "Single", "Widow": "Widowed", "Cash loans": "Cash loan", "Revolving loans": "Revolving credit",
  "Medicine staff": "Healthcare staff", "High skill tech staff": "Skilled technical staff", "Office apartment": "Employer-provided apartment",
  "Waiters/barmen staff": "Waiting and bar staff", "__MISSING__": "Not provided",
};
export function displayCategory(value: string) {
  return Object.hasOwn(friendly, value) ? (friendly[value as keyof typeof friendly] ?? value) : value;
}

const pastDate = z.iso.date().refine(value => value <= new Date().toLocaleDateString("en-CA"), "Choose today or an earlier date.");
export const loanSchema = z.object({
  requested_credit_amount: z.number().positive(),
  contract_type: z.enum(categories.contract_type),
  goods_price: z.number().positive().nullable(),
  quoted_annuity: z.number().positive().nullish(),
});
export const applicationSchema = z.object({
  personal_information: z.object({
    date_of_birth: pastDate, family_status: z.enum(categories.family_status),
    number_of_children: z.number().int().nonnegative(), household_size: z.number().int().positive(),
  }),
  education_and_employment: z.object({
    education_level: z.enum(categories.education_level), income_type: z.enum(categories.income_type),
    occupation: z.enum(categories.occupation), employment_start_date: pastDate.nullable(),
  }),
  financial_profile: z.object({
    total_income: z.number().positive(), housing_situation: z.enum(categories.housing_situation),
    owns_property: z.boolean(), owns_car: z.boolean(), car_age_years: z.number().int().nonnegative().nullable(),
  }),
  loan_request: loanSchema,
}).superRefine((application, ctx) => {
  const { personal_information: personal, education_and_employment: employment } = application;
  if (personal.household_size <= personal.number_of_children) {
    ctx.addIssue({ code: "custom", path: ["personal_information","household_size"], message: "Household size must include the applicant and their children." });
  }
  const sixteenthBirthday = new Date(personal.date_of_birth);
  if (!Number.isNaN(sixteenthBirthday.getTime()) && employment.employment_start_date) {
    sixteenthBirthday.setUTCFullYear(sixteenthBirthday.getUTCFullYear() + 16);
    if (employment.employment_start_date < sixteenthBirthday.toISOString().slice(0,10)) {
      ctx.addIssue({ code: "custom", path: ["education_and_employment","employment_start_date"], message: "Check the employment start date. It precedes the applicant’s 16th birthday." });
    }
  }
});

export type ApplicationRequest = z.infer<typeof applicationSchema>;
export type CustomerSource = "registered" | "dataset";
export type Submission = ApplicationRequest | { customer_id: string; customer_source: CustomerSource; loan_request: ApplicationRequest["loan_request"] };
export type FieldName = { [K in keyof ApplicationRequest]: keyof ApplicationRequest[K] }[keyof ApplicationRequest];

export const idSchema = z.union([z.string().trim().min(1), z.number().int()]).transform(String);
export const businessIdSchema = z.number().int().positive().max(2_147_483_647);
const profileValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const customerSchema = z.object({
  customer_id: businessIdSchema,
  profile: z.object({
    personal_information: z.record(z.string(), profileValueSchema),
    education_and_employment: z.record(z.string(), profileValueSchema),
    financial_profile: z.record(z.string(), profileValueSchema),
  }),
  source: z.string(),
  loan_request: z.unknown().optional(),
});
export type SavedCustomer = {
  customer_id: string;
  customer_source: CustomerSource;
  name?: string;
  profile?: z.infer<typeof customerSchema>["profile"];
  loan?: z.infer<typeof loanSchema>;
};

const preparedFeaturesSchema = z.record(z.string().min(1), z.union([z.string(), z.number(), z.null()]));
export const preparedAssessmentSchema = z.object({
  prepared_features: preparedFeaturesSchema.refine(value => Object.keys(value).length > 0, "The feature file cannot be empty."),
  assessment_date: z.iso.date().optional(),
});
export type PreparedAssessment = z.infer<typeof preparedAssessmentSchema>;

const probability = z.number().min(0).max(1);
export const assessmentSchema = z.object({
  probability_of_payment_difficulty: probability, threshold: probability.nullish(),
  risk_band: z.string().min(1).nullish(), recommendation: z.string().min(1).nullish(),
  contributing_factors: z.array(z.string().min(1)).nullish(),
});
export const resultSchema = z.object({
  application_id: idSchema,
  loan_request: loanSchema.extend({ goods_price: z.number().nonnegative().nullable() }),
  currency: z.string().regex(/^[A-Z]{3}$/),
  assessment: assessmentSchema,
});

const riskStatusSchema = z.enum(["lower_risk", "needs_attention", "risk"]);
export const riskLabels = { lower_risk: "Low risk", needs_attention: "Medium risk", risk: "High risk" } as const;
export const assessmentResponseSchema = z.object({
  application_id: businessIdSchema.nullable(),
  assessment_id: businessIdSchema.nullable(),
  customer_id: businessIdSchema.nullable(),
  registered_customer_id: businessIdSchema.nullish(),
  saved: z.boolean(),
  risk_score: probability,
  threshold: probability,
  risk_status: riskStatusSchema,
  loan_request: z.object({
    requested_credit_amount: z.number().positive(),
    contract_type: z.string(),
    goods_price: z.number().nonnegative().nullish(),
    quoted_annuity: z.number().positive().nullish(),
    currency: z.string().optional(),
  }).optional(),
  model_version: z.string(),
  note: z.string(),
});

export type ApplicationResult = {
  applicationId: string;
  assessmentId: string;
  customerId?: string;
  loan?: z.infer<typeof assessmentResponseSchema>["loan_request"];
  riskScore: number;
  threshold: number | null;
  riskBand?: string;
  modelVersion?: string;
  note?: string;
};
