-- Customer identity is separate from Kaggle application IDs.
CREATE TABLE IF NOT EXISTS customers (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 profile jsonb NOT NULL,
 source text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customer_feature_snapshots (
 customer_id integer PRIMARY KEY REFERENCES customers(id),
 features jsonb NOT NULL,
 context jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS loan_applications (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 customer_id integer NOT NULL REFERENCES customers(id),
 profile jsonb NOT NULL,
 loan jsonb NOT NULL,
 assessment_date date NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS assessments (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 application_id integer NOT NULL REFERENCES loan_applications(id),
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assessments_application_idx ON assessments(application_id);
CREATE INDEX IF NOT EXISTS applications_submitted_idx ON loan_applications(submitted_at);

-- Exclude explicitly identified integration demos from business Overview counts.
ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

-- Keep dataset application IDs separate from generated business customer IDs.
CREATE TABLE IF NOT EXISTS dataset_customer_links (
 source_applicant_id integer PRIMARY KEY,
 customer_id integer NOT NULL UNIQUE REFERENCES customers(id)
);
ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS source_applicant_id integer;
