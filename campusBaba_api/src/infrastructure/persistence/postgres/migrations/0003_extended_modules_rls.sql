-- 0003: Extended module tables (fees engine, CRM/admissions, HR/payroll, documents, SMS, support).
-- Every table is tenant-scoped with FORCE RLS and the restrictive tenant_isolation_policy (see 0001).
-- The running API persists these through the RLS document store (0002_document_store); this file is
-- the relational target schema used for reporting/BI replicas and for the CI RLS gate.

CREATE TABLE IF NOT EXISTS otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  purpose varchar(30) NOT NULL CHECK (purpose IN ('password_reset','signup','login','phone_verify')),
  channel varchar(10) NOT NULL DEFAULT 'sms',
  destination varchar(255) NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_otp_codes_tenant ON otp_codes (tenant_id);
ALTER TABLE otp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON otp_codes AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(150) NOT NULL,
  code varchar(30) NOT NULL,
  address text,
  phone_e164 varchar(25),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, code),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_branches_tenant ON branches (tenant_id);
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON branches AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS class_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(60) NOT NULL,
  numeric_level integer,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, name),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_class_levels_tenant ON class_levels (tenant_id);
ALTER TABLE class_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_levels FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON class_levels AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(60) NOT NULL,
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shifts_tenant ON shifts (tenant_id);
ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON shifts AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL,
  code varchar(30) NOT NULL,
  class_level_id uuid,
  full_marks numeric(6,2) NOT NULL DEFAULT 100,
  pass_marks numeric(6,2) NOT NULL DEFAULT 33,
  is_optional boolean NOT NULL DEFAULT false,
  UNIQUE (tenant_id, code),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subjects_tenant ON subjects (tenant_id);
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON subjects AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS subject_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  academic_year_id uuid,
  class_section_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  teacher_staff_id uuid NOT NULL,
  UNIQUE (tenant_id, academic_year_id, class_section_id, subject_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subject_allocations_tenant ON subject_allocations (tenant_id);
ALTER TABLE subject_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE subject_allocations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON subject_allocations AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS batch_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  room varchar(60),
  teacher_staff_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_batch_schedules_tenant ON batch_schedules (tenant_id);
ALTER TABLE batch_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON batch_schedules AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS course_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(150) NOT NULL,
  course_ids uuid[] NOT NULL DEFAULT '{}',
  price_bdt numeric(12,2) NOT NULL CHECK (price_bdt >= 0),
  duration_months integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_course_packages_tenant ON course_packages (tenant_id);
ALTER TABLE course_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE course_packages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON course_packages AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  full_name varchar(150) NOT NULL,
  phone_e164 varchar(25) NOT NULL,
  source varchar(40) NOT NULL DEFAULT 'walk_in',
  interested_in varchar(150),
  stage varchar(20) NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','visited','applied','admitted','lost')),
  assigned_to uuid,
  next_follow_up_at timestamptz,
  converted_student_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leads_tenant ON leads (tenant_id);
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON leads AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL,
  kind varchar(20) NOT NULL,
  note text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_activities_tenant ON lead_activities (tenant_id);
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_activities FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON lead_activities AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS admission_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  application_no varchar(40) NOT NULL,
  applicant jsonb NOT NULL,
  desired_class varchar(60),
  status varchar(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','under_review','accepted','rejected','enrolled')),
  lead_id uuid,
  student_id uuid,
  UNIQUE (tenant_id, application_no),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admission_applications_tenant ON admission_applications (tenant_id);
ALTER TABLE admission_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE admission_applications FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON admission_applications AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(150) NOT NULL,
  academic_year_id uuid,
  class_level_id uuid,
  batch_id uuid,
  items jsonb NOT NULL,
  frequency varchar(20) NOT NULL DEFAULT 'monthly',
  due_day smallint NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 28),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fee_structures_tenant ON fee_structures (tenant_id);
ALTER TABLE fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_structures FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON fee_structures AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS fine_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(120) NOT NULL,
  grace_days integer NOT NULL DEFAULT 0,
  kind varchar(20) NOT NULL CHECK (kind IN ('flat','per_day','percent')),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  max_amount numeric(12,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fine_rules_tenant ON fine_rules (tenant_id);
ALTER TABLE fine_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE fine_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON fine_rules AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  receipt_no varchar(40) NOT NULL,
  invoice_id uuid,
  student_id uuid NOT NULL,
  amount_bdt numeric(12,2) NOT NULL CHECK (amount_bdt > 0),
  method varchar(20) NOT NULL,
  reference varchar(120),
  received_by uuid,
  voided_at timestamptz,
  UNIQUE (tenant_id, receipt_no),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_receipts_tenant ON receipts (tenant_id);
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON receipts AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS staff_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  date date NOT NULL,
  status varchar(15) NOT NULL CHECK (status IN ('present','absent','late','leave','half_day')),
  check_in time,
  check_out time,
  UNIQUE (tenant_id, staff_id, date),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_tenant ON staff_attendance (tenant_id);
ALTER TABLE staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_attendance FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON staff_attendance AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name varchar(60) NOT NULL,
  days_per_year integer NOT NULL DEFAULT 0,
  is_paid boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leave_types_tenant ON leave_types (tenant_id);
ALTER TABLE leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_types FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON leave_types AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  leave_type_id uuid NOT NULL,
  from_date date NOT NULL,
  to_date date NOT NULL,
  reason text,
  status varchar(15) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  decided_by uuid,
  CHECK (to_date >= from_date),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_tenant ON leave_requests (tenant_id);
ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON leave_requests AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS salary_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  basic numeric(12,2) NOT NULL CHECK (basic >= 0),
  allowances jsonb NOT NULL DEFAULT '[]',
  deductions jsonb NOT NULL DEFAULT '[]',
  effective_from date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_salary_structures_tenant ON salary_structures (tenant_id);
ALTER TABLE salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE salary_structures FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON salary_structures AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  period char(7) NOT NULL,
  gross numeric(12,2) NOT NULL,
  deductions numeric(12,2) NOT NULL DEFAULT 0,
  net numeric(12,2) NOT NULL,
  status varchar(15) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  UNIQUE (tenant_id, staff_id, period),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payslips_tenant ON payslips (tenant_id);
ALTER TABLE payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE payslips FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON payslips AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS teacher_remuneration_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  teacher_staff_id uuid NOT NULL,
  batch_id uuid,
  kind varchar(20) NOT NULL CHECK (kind IN ('per_class','per_student','percent_of_fee','fixed_monthly')),
  rate numeric(12,2) NOT NULL CHECK (rate >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_teacher_remuneration_rules_tenant ON teacher_remuneration_rules (tenant_id);
ALTER TABLE teacher_remuneration_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_remuneration_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON teacher_remuneration_rules AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS teacher_payables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  teacher_staff_id uuid NOT NULL,
  period char(7) NOT NULL,
  amount numeric(12,2) NOT NULL,
  breakdown jsonb NOT NULL DEFAULT '[]',
  status varchar(15) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  UNIQUE (tenant_id, teacher_staff_id, period),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_teacher_payables_tenant ON teacher_payables (tenant_id);
ALTER TABLE teacher_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE teacher_payables FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON teacher_payables AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS sms_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code varchar(60) NOT NULL,
  name varchar(120) NOT NULL,
  body text NOT NULL,
  is_promotional boolean NOT NULL DEFAULT false,
  UNIQUE (tenant_id, code),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sms_templates_tenant ON sms_templates (tenant_id);
ALTER TABLE sms_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON sms_templates AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS sms_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  reason varchar(120) NOT NULL,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sms_credit_ledger_tenant ON sms_credit_ledger (tenant_id);
ALTER TABLE sms_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_credit_ledger FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON sms_credit_ledger AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS scheduled_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  template_id uuid,
  body text NOT NULL,
  audience jsonb NOT NULL,
  send_at timestamptz NOT NULL,
  status varchar(15) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','sending','sent','cancelled','failed')),
  sent_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scheduled_messages_tenant ON scheduled_messages (tenant_id);
ALTER TABLE scheduled_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON scheduled_messages AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS document_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  kind varchar(30) NOT NULL,
  name varchar(120) NOT NULL,
  html text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_document_templates_tenant ON document_templates (tenant_id);
ALTER TABLE document_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON document_templates AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS issued_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  kind varchar(30) NOT NULL,
  serial_no varchar(40) NOT NULL,
  subject_id uuid NOT NULL,
  verify_token varchar(64) NOT NULL,
  payload jsonb NOT NULL,
  issued_by uuid,
  revoked_at timestamptz,
  UNIQUE (tenant_id, serial_no),
  UNIQUE (verify_token),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_issued_documents_tenant ON issued_documents (tenant_id);
ALTER TABLE issued_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE issued_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON issued_documents AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  kind varchar(30) NOT NULL,
  status varchar(15) NOT NULL DEFAULT 'validated' CHECK (status IN ('validated','invalid','committing','committed','partial','failed')),
  total_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  report jsonb NOT NULL DEFAULT '{}',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_import_jobs_tenant ON import_jobs (tenant_id);
ALTER TABLE import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON import_jobs AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS transport_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  route_id uuid NOT NULL,
  name varchar(120) NOT NULL,
  sequence integer NOT NULL,
  pickup_time time,
  monthly_fee_bdt numeric(12,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transport_stops_tenant ON transport_stops (tenant_id);
ALTER TABLE transport_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport_stops FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON transport_stops AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  subject varchar(200) NOT NULL,
  body text NOT NULL,
  category varchar(30) NOT NULL DEFAULT 'general',
  priority varchar(10) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status varchar(15) NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','resolved','closed')),
  opened_by uuid,
  assigned_platform_admin varchar(64),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant ON support_tickets (tenant_id);
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON support_tickets AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

CREATE TABLE IF NOT EXISTS online_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL,
  student_id uuid NOT NULL,
  gateway varchar(20) NOT NULL CHECK (gateway IN ('bkash','sslcommerz','nagad','aamarpay')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status varchar(15) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled','needs_review')),
  session_id varchar(120),
  transaction_id varchar(120),
  receipt_id uuid,
  initiated_by uuid,
  failure_reason text,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_online_payments_tenant ON online_payments (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_online_payments_txn ON online_payments (tenant_id, gateway, transaction_id) WHERE transaction_id IS NOT NULL;
ALTER TABLE online_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON online_payments AS RESTRICTIVE FOR ALL TO app_user
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());
