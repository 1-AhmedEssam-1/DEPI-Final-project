"""Schemas describe the JSON that the API accepts and returns."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictFloat, StrictInt, StrictStr, field_validator, model_validator


class FormModel(BaseModel):
    # Keep financial values finite and reject misspelled/unexpected field names.
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, str_strip_whitespace=True)


class PersonalInformation(FormModel):
    date_of_birth: date
    family_status: str = Field(min_length=1, max_length=100)
    number_of_children: int = Field(ge=0, strict=True)
    household_size: int = Field(ge=1, strict=True)

    @field_validator("date_of_birth")
    @classmethod
    def birth_is_in_the_past(cls, value):
        if value >= date.today():
            raise ValueError("Date of birth must be before today.")
        return value


class EducationAndEmployment(FormModel):
    education_level: str = Field(min_length=1, max_length=100)
    income_type: str = Field(min_length=1, max_length=100)
    occupation: str | None = Field(default=None, min_length=1, max_length=100)
    employment_start_date: date | None = None

    @field_validator("employment_start_date")
    @classmethod
    def employment_is_not_in_the_future(cls, value):
        if value is not None and value > date.today():
            raise ValueError("Employment start date cannot be in the future.")
        return value


class FinancialProfile(FormModel):
    total_income: float = Field(gt=0, strict=True)
    housing_situation: str = Field(min_length=1, max_length=100)
    owns_property: bool = Field(strict=True)
    owns_car: bool = Field(strict=True)
    car_age_years: int | None = Field(default=None, ge=0, strict=True)

    @model_validator(mode="after")
    def car_age_matches_ownership(self):
        if not self.owns_car and self.car_age_years is not None:
            raise ValueError("Car age must be null when the customer does not own a car.")
        return self


class CustomerProfile(FormModel):
    personal_information: PersonalInformation
    education_and_employment: EducationAndEmployment
    financial_profile: FinancialProfile

    @model_validator(mode="after")
    def employment_is_after_birth(self):
        start = self.education_and_employment.employment_start_date
        if start is not None and start <= self.personal_information.date_of_birth:
            raise ValueError("Employment must start after date of birth.")
        return self


class LoanRequest(FormModel):
    requested_credit_amount: float = Field(gt=0, strict=True)
    contract_type: str = Field(min_length=1, max_length=100)
    goods_price: float | None = Field(default=None, gt=0, strict=True)
    quoted_annuity: float | None = Field(default=None, gt=0, strict=True)
    currency: Literal["DATASET_UNITS"] = "DATASET_UNITS"


CustomerSource = Literal["dataset", "registered"]


class AssessmentCreate(FormModel):
    customer_type: Literal["new", "existing"]
    customer_source: CustomerSource | None = None
    customer_id: int | None = Field(default=None, gt=0, le=2_147_483_647, strict=True)
    customer_profile: CustomerProfile | None = None
    loan_request: LoanRequest
    assessment_date: date = Field(default_factory=date.today)
    # Optional integration input, not fields the customer should type manually.
    prepared_features: dict[str, StrictFloat | StrictInt | StrictStr | None] | None = None

    @model_validator(mode="after")
    def customer_is_identified(self):
        if self.customer_type == "new" and (self.customer_profile is None or self.customer_id is not None or self.customer_source is not None):
            raise ValueError("New customer: provide customer_profile and omit customer_id and customer_source.")
        if self.customer_type == "existing" and (self.customer_id is None or self.customer_profile is not None):
            raise ValueError("Existing customer: provide customer_id and omit customer_profile.")
        if self.assessment_date > date.today():
            raise ValueError("Assessment date cannot be in the future.")
        if self.customer_profile is not None:
            birth = self.customer_profile.personal_information.date_of_birth
            start = self.customer_profile.education_and_employment.employment_start_date
            if birth >= self.assessment_date or (start is not None and start > self.assessment_date):
                raise ValueError("Profile dates are inconsistent with the assessment date.")
        return self


class ApplicantRequest(BaseModel):
    # Reject unexpected fields and IDs such as "hello", 1.5, or True.
    model_config = ConfigDict(extra="forbid")
    applicant_id: int = Field(gt=0, le=2_147_483_647, strict=True)


class FeatureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    applicant_id: int | None = Field(default=None, gt=0, le=2_147_483_647, strict=True)
    # Every required feature must be present. Use JSON null for unknown values.
    features: dict[str, StrictFloat | StrictInt | StrictStr | None]


class PredictionResponse(BaseModel):
    risk_status: Literal["risk", "needs_attention", "lower_risk"]
    risk_color: Literal["red", "yellow", "green"]
    attention_threshold: float
    risk_policy_version: str
    applicant_id: int | None
    risk_score: float = Field(ge=0, le=1)
    review_required: bool
    threshold: float
    model_version: str
    individual_scores: dict[str, float]
    note: str


class HealthResponse(BaseModel):
    status: str
    models_loaded: bool
    model_version: str


class FeatureListResponse(BaseModel):
    model_version: str
    feature_count: int
    numeric_features: list[str]
    categorical_features: list[str]
    note: str
