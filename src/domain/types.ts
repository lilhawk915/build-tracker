// Row shapes match supabase/migrations/0001_init.sql. Money is integer cents.
export type Role = 'admin' | 'staff' | 'crew' | 'sub' | 'none';
export type ContactStatus = 'not_contacted' | 'contacted' | 'confirmed';
export type MaterialStatus = 'needed' | 'ordered' | 'arrived';
export type JobStatus = 'planning' | 'active' | 'closed';
export type PoStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'closed';
export type BillStatus = 'submitted' | 'approved' | 'rejected' | 'paid';
export type CoStatus = 'pending' | 'approved' | 'rejected';
export type DrawStatus = 'draft' | 'requested' | 'funded';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type WaiverKind =
  | 'conditional_progress'
  | 'unconditional_progress'
  | 'conditional_final'
  | 'unconditional_final';

import type { AutoTextSettings } from '../../supabase/functions/_shared/autotext';
import type { CatalogRow, CompanyRow, EstimateRow, MarkupDefaultsRow, MarkupsRow } from '../estimator/convert';
import type { CatalogItem as EstCatalogItem, Project as EstProject, Settings as EstSettings } from '../estimator/domain/types';

export interface EstimateVersionRow {
  id: string; estimate_id: string; label: string; created_at: string;
  data: { project: EstProject; catalog: EstCatalogItem[]; settings: EstSettings };
}
export interface Expense {
  id: string; job_id: string; budget_line_id: string | null; expense_date: string; vendor_name: string; description: string;
  category: string; amount_cents: number; paid: boolean; file_path: string | null;
}

export type JobType = 'spec' | 'client' | 'rental' | 'flip' | 'remodel' | 'addition' | 'repair' | 'other';
export const JOB_TYPES: { value: JobType; label: string }[] = [
  { value: 'spec', label: 'Spec home' },
  { value: 'client', label: 'Client build' },
  { value: 'rental', label: 'Rental to keep' },
  { value: 'flip', label: 'Flip' },
  { value: 'remodel', label: 'Remodel' },
  { value: 'addition', label: 'Addition' },
  { value: 'repair', label: 'Repair or small job' },
  { value: 'other', label: 'Other' },
];
export const isNewHouse = (t: JobType) => t === 'spec' || t === 'client' || t === 'rental';
// Jobs you own, as opposed to work a customer pays you for.
export const isOwnProject = (t: JobType) => t === 'spec' || t === 'flip' || t === 'rental';
// Built to keep (a multifamily, say): no sale and no profit. The goal is a refi that pays back everything put in.
export const isRental = (t: JobType) => t === 'rental';

export interface Vendor {
  id: string; name: string; trade: string;
  coi_expires: string | null; w9_on_file: boolean; notes: string;
}
export interface VendorContact {
  id: string; vendor_id: string; name: string; title: string; mobile: string; office_phone: string; email: string;
  address: string; notes: string; is_primary: boolean; auto_text_ok?: boolean;
}
export interface AutoTextLog {
  id: string; task_id: string | null; job_id: string | null; vendor_id: string | null; kind: 'notice' | 'reminder'; start_date: string;
  recipient: string; phone: string; body: string; status: 'accepted' | 'failed'; error: string; created_at: string;
}
export const canSeeContacts = (p: Pick<Profile, 'role' | 'can_view_contacts'>) => p.role === 'admin' || (p.role === 'staff' && Boolean(p.can_view_contacts));
export interface MaterialRequest {
  id: string; job_id: string; name: string; quantity: string; status: MaterialStatus; needed_by: string | null;
  expected_date: string | null; arrived_date: string | null; notes: string;
}
export interface Profile { id: string; email: string; name: string; role: Role; vendor_id: string | null; phone?: string; can_view_contacts?: boolean; username?: string | null; is_owner?: boolean }
export interface Invite { email: string; role: Exclude<Role, 'none'>; vendor_id: string | null }
export interface Job {
  id: string; name: string; address: string; job_type: JobType; status: JobStatus;
  sale_price_cents: number; loan_amount_cents: number; lender: string;
  start_date: string | null; target_finish: string | null; notes: string;
  type_note?: string; client_name?: string; client_phone?: string; client_email?: string; plan_name?: string; permit_number?: string;
  square_feet?: number | null; bedrooms?: number | null; bathrooms?: number | null; stories?: number | null;
  finish_date?: string | null;
  /** Yearly interest rate on the construction loan, as a percent (12 = 12%). */
  interest_rate?: number | null;
  /** Other carrying costs per month: taxes, insurance, utilities. */
  holding_monthly_cents?: number | null;
  /** Partner deals: the percent of the profit that's ours. Null means all of it. */
  profit_share_pct?: number | null;
}
export interface BudgetLine {
  id: string; job_id: string; code: string; name: string; budget_cents: number; bought_out: boolean; sort: number;
  /** How much of this line's work is done, 0 to 100. Null until someone sets it. */
  pct_complete?: number | null;
}
/** One item on a step's walk-through checklist. The step can't be started until every item is ticked. */
export interface StepCheck {
  id: string; job_id: string; task_id: string; label: string; done: boolean; done_at: string | null; done_by: string; sort: number;
}
/** A county inspection. task_id is the step that can't start until it passes. */
export interface Inspection {
  id: string; job_id: string; task_id: string | null; name: string;
  result: 'not_scheduled' | 'scheduled' | 'passed' | 'failed' | 'not_needed';
  scheduled_date: string | null; result_date: string | null; inspector: string; notes: string;
  /** Whose work failed the last time it failed. */
  vendor_id: string | null;
  /** How many times it has failed. */
  fail_count: number; sort: number;
}
export interface Po {
  id: string; job_id: string; vendor_id: string; budget_line_id: string; number: number; description: string;
  amount_cents: number; approved_co_cents: number; status: PoStatus;
}
export interface Bill {
  id: string; job_id: string; vendor_id: string; po_id: string | null; budget_line_id: string; invoice_no: string;
  amount_cents: number; bill_date: string; status: BillStatus; notes: string; file_path: string | null;
  paid_date: string | null; override_reason: string | null;
}
export interface ChangeOrder {
  id: string; job_id: string; budget_line_id: string; po_id: string | null; number: number; description: string;
  cost_delta_cents: number; price_delta_cents: number; status: CoStatus;
}
export interface Draw {
  id: string; job_id: string; number: number; status: DrawStatus; requested_date: string | null;
  funded_date: string | null; funded_cents: number; notes: string;
}
export interface DrawLine { id: string; draw_id: string; budget_line_id: string; amount_cents: number }
export interface Waiver {
  id: string; job_id: string; vendor_id: string; bill_id: string | null; kind: WaiverKind; amount_cents: number;
  through_date: string | null; status: 'requested' | 'received'; file_path: string | null;
}
export interface Task {
  id: string; job_id: string; vendor_id: string | null; name: string; start_date: string; end_date: string;
  depends_on: string | null; status: TaskStatus; notes: string; sort: number;
  assigned_to?: string | null; contact_status: ContactStatus;
  /** When the step was marked done. Set by the database. */
  completed_at?: string | null;
  /** The end date as it stood when the step started: the finish the sub is held to. Set by the database. */
  promised_end?: string | null;
}
export interface DailyLog { id: string; job_id: string; log_date: string; weather: string; notes: string; author: string }
export interface Photo {
  id: string; job_id: string; vendor_id: string | null; task_id: string | null; file_path: string; caption: string;
  review_status: 'pending' | 'approved' | 'rejected'; review_note: string;
  /** When the shot was taken, and where (job-site camera). Null on older photos. */
  taken_at?: string | null; lat?: number | null; lng?: number | null;
  /** Office-only switch: shown on the client's page. Never true unless approved. */
  client_visible?: boolean; created_at?: string;
}
export interface Selection {
  id: string; job_id: string; category: string; room: string; item: string; brand: string; color_name: string;
  color_code: string; finish: string; supplier: string; vendor_id: string | null; notes: string; file_path: string | null;
}
export interface Document {
  created_at?: string;
  id: string; job_id: string; category: string; title: string; file_path: string; file_name: string; revision: string;
  doc_date: string | null; notes: string;
}
export interface JobStep {
  id: string; job_id: string; step: string; vendor_id: string | null; other_name: string; start_date: string | null;
  end_date: string | null; cost_cents: number | null; notes: string;
}
export interface ScopeItem {
  id: string; job_id: string; title: string; location: string; details: string; status: TaskStatus; sort: number;
}
export interface Material {
  id: string; job_id: string; name: string; quantity: string; supplier: string; order_number: string; status: MaterialStatus;
  needed_by: string | null; ordered_date: string | null; expected_date: string | null; arrived_date: string | null;
  cost_cents: number | null; notes: string; requested_by?: string | null; requested_by_name?: string;
  /** Days the supplier takes from order to delivery. */
  lead_days?: number | null;
  /** The schedule step this item is for. Its start date is when the item is needed, so it moves with the schedule. */
  task_id?: string | null;
}
export interface Notification {
  id: string; job_id: string; task_id: string | null; recipient: string; channel: 'text' | 'email' | 'call'; body: string;
}
export interface SubJob { id: string; name: string; address: string }

/** One line on a customer invoice, in cents. */
export interface InvoiceLine {
  description: string; detail: string; amount_cents: number;
  /** Set on a line that bills an approved change order, so it is never billed twice. */
  change_order_id?: string;
}
/** deposit: the up-front part of a quote. final: quote + change orders - deposits. standard: anything else. */
export type InvoiceKind = 'standard' | 'deposit' | 'final';
/** A customer invoice. Admins only: it carries client prices. */
export interface Invoice {
  id: string; number: number; job_id: string | null; estimate_id: string | null; bill_to: string; address: string;
  invoice_date: string; due_date: string | null; terms: string; lines: InvoiceLine[]; paid_cents: number;
  paid_date: string | null; notes: string; created_at: string; kind: InvoiceKind;
}

/** One payment on an invoice. Only the owner adds, changes or deletes them. */
/** A Friday build update the office sent (from Blake) or skipped for a week. */
export interface ClientUpdate {
  id: string; job_id: string; week_of: string; status: 'sent' | 'skipped'; to_email: string; subject: string; body_text: string;
  photo_ids: string[]; acted_by: string | null; acted_at: string;
}
export interface InvoicePayment {
  id: string; invoice_id: string; paid_on: string; amount_cents: number; method: string; note: string; created_at: string;
}

export type LeadKind = 'custom_home' | 'investor' | 'development' | 'multi_family' | 'remodel' | 'other';
export type LeadStage = 'new' | 'appointment' | 'met' | 'waiting' | 'quoted' | 'won' | 'lost';
export interface LeadLogEntry { at: string; text: string }
/** Someone who wants you to build for them, before there is a job. Admins only. */
export interface Lead {
  id: string; name: string; phone: string; email: string; kind: LeadKind; stage: LeadStage;
  address: string; county: string; houses: number; profit_per_house_cents: number | null; deal_terms: string;
  source: string; next_step: string; next_date: string | null; lost_reason: string; notes: string;
  log: LeadLogEntry[]; job_id: string | null; estimate_id: string | null; created_at: string; updated_at: string;
}
export interface LeadAppointment {
  id: string; lead_id: string; appt_date: string; appt_time: string | null; place: string; who: string; notes: string;
}

export interface Tables {
  vendors: Vendor; profiles: Profile; team_invites: Invite; jobs: Job; budget_lines: BudgetLine; pos: Po; bills: Bill;
  change_orders: ChangeOrder; draws: Draw; draw_lines: DrawLine; lien_waivers: Waiver; tasks: Task;
  daily_logs: DailyLog; photos: Photo; selections: Selection; documents: Document; job_steps: JobStep; step_checks: StepCheck; inspections: Inspection;
  scope_items: ScopeItem; materials: Material; notifications: Notification; vendor_contacts: VendorContact;
  auto_text_settings: AutoTextSettings; auto_texts: AutoTextLog;
  estimates: EstimateRow; estimate_markups: MarkupsRow; estimate_versions: EstimateVersionRow; catalog_items: CatalogRow;
  company_settings: CompanyRow & { id: string }; markup_defaults: MarkupDefaultsRow & { id: string }; expenses: Expense;
  invoices: Invoice; leads: Lead; lead_appointments: LeadAppointment; invoice_payments: InvoicePayment; client_updates: ClientUpdate;
}
export type TableName = keyof Tables;

export const jobTypeLabel = (j: Pick<Job, 'job_type' | 'type_note'>) => {
  const base = JOB_TYPES.find((t) => t.value === j.job_type)?.label ?? 'Other';
  return j.type_note ? `${base}: ${j.type_note}` : base;
};
