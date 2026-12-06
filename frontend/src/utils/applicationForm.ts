import { applicationSchema, loanSchema, type ApplicationRequest, type SavedCustomer, type Submission, type FieldName } from "../types/application";

export const labels = {
  date_of_birth: "Date of birth",
  family_status: "Family status",
  number_of_children: "Number of children",
  household_size: "Household size (including applicant)",
  education_level: "Education level",
  income_type: "Income type",
  occupation: "Occupation",
  employment_start_date: "Employment start date",
  total_income: "Annual income",
  housing_situation: "Housing situation",
  owns_property: "Owns property",
  owns_car: "Owns a car",
  car_age_years: "Car age (years)",
  requested_credit_amount: "Requested credit amount",
  contract_type: "Contract type",
  goods_price: "Goods price",
  quoted_annuity: "Quoted annuity",
} satisfies Record<FieldName, string>;

export const sectionTitles = {
  personal_information: "Personal information",
  education_and_employment: "Education and employment",
  financial_profile: "Financial profile",
  loan_request: "Loan request",
} satisfies Record<keyof ApplicationRequest, string>;

export function buildApplication(data: FormData, customer?: SavedCustomer): Submission {
  function value(name: FieldName) {
    return String(data.get(name) ?? "").trim();
  }

  function number(name: FieldName) {
    const raw = value(name);
    if (!raw || !Number.isFinite(Number(raw))) throw new Error("Enter a valid " + labels[name].toLowerCase() + ".");
    return Number(raw);
  }

  const loanResult = loanSchema.safeParse({
      requested_credit_amount: number("requested_credit_amount"),
      contract_type: value("contract_type"),
      goods_price: value("goods_price") ? number("goods_price") : null,
      quoted_annuity: value("quoted_annuity") ? number("quoted_annuity") : null,
  });
  if (!loanResult.success) throw new Error(loanResult.error.issues.map(issue => issue.message).join(" "));
  const loan = loanResult.data;
  if (customer) return { customer_id: customer.customer_id, customer_source: customer.customer_source, loan_request: loan };
  const ownsCar = value("owns_car") === "true";
  const result = applicationSchema.safeParse({
    personal_information: {
      date_of_birth: value("date_of_birth"),
      family_status: value("family_status"),
      number_of_children: number("number_of_children"),
      household_size: number("household_size"),
    },
    education_and_employment: {
      education_level: value("education_level"),
      income_type: value("income_type"),
      occupation: value("occupation"),
      employment_start_date: value("employment_start_date") || null,
    },
    financial_profile: {
      total_income: number("total_income"),
      housing_situation: value("housing_situation"),
      owns_property: value("owns_property") === "true",
      owns_car: ownsCar,
      car_age_years: ownsCar && value("car_age_years") ? number("car_age_years") : null,
    },
    loan_request: loan,
  });
  if (!result.success) throw new Error(result.error.issues.map(issue => issue.message).join(" "));
  return result.data;
}
