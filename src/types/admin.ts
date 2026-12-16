export interface AdminRoleRecord {
  id?: number;
  user_id?: number;
  role_code?: string;
  created_at?: string;
}

export interface AdminProfileRecord {
  user_id?: number;
  user_type?: string;
  country_code?: string;
  company_name?: string | null;
  company_reg_no?: string | null;
  tax_id?: string | null;
  address_line1?: string | null;
  city?: string | null;
  postal_code?: string | null;
}

export interface ProviderSummary {
  id: number;
  code: string;
  name: string;
  logo_url?: string | null;
  status: string;
  provider_status?: string | null;
  is_available_for_onboarding?: boolean;
  supports_beneficiaries?: boolean;
  supports_data_sync?: boolean;
  supports_quotes?: boolean;
  supports_transfers?: boolean;
  supports_webhooks?: boolean;
}

export interface AdminBankAccount {
  id: number;
  user_id: number;
  provider_id?: number | null;
  currency: string;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminBeneficiary {
  id: number;
  user_id: number;
  provider_id?: number | null;
  external_beneficiary_id?: string | null;
  full_name?: string | null;
  company_name?: string | null;
  country_code?: string | null;
  currency: string;
  bank_name?: string | null;
  bank_code?: string | null;
  branch_code?: string | null;
  account_number?: string | null;
  iban?: string | null;
  swift_bic?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminProviderHealth {
  id?: number;
  provider_id?: number;
  provider_code: string;
  provider?: ProviderSummary | null;
  status: "operational" | "degraded" | "down" | "maintenance" | string;
  environment?: "sandbox" | "production" | string | null;
  last_checked_at?: string | null;
  last_success_at?: string | null;
  last_failure_at?: string | null;
  latency_ms?: number | string | null;
  error_message?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface AdminProviderWebhookEvent {
  id: number;
  provider_id?: number | null;
  provider_code: string;
  provider?: ProviderSummary | null;
  event_id?: string | null;
  event_type: string;
  status: "received" | "processed" | "failed" | "ignored" | "retrying" | string;
  related_reference?: string | null;
  attempts?: number | null;
  received_at?: string | null;
  processed_at?: string | null;
  next_retry_at?: string | null;
  error_message?: string | null;
  payload?: Record<string, unknown> | null;
}

export type AdminComplianceReviewStatus = "pending" | "resolved" | "ignored" | "not_required";

export type AdminComplianceMatchStatus =
  | "unmatched"
  | "matched_customer"
  | "matched_transfer"
  | "matched_transaction";

export interface AdminComplianceEvent {
  id: number;
  event_id?: string | null;
  request_id?: string | null;
  reference?: string | null;
  customer_reference?: string | null;
  event_type?: string | null;
  compliance_status?: string | null;
  match_status: AdminComplianceMatchStatus;
  review_status: AdminComplianceReviewStatus;
  requires_action: boolean;
  processing_status: string;
  duplicate_count: number;
  provider?: ProviderSummary | null;
  user_id?: number | null;
  transfer_id?: number | null;
  transaction_id?: number | null;
  received_at?: string | null;
  last_received_at?: string | null;
  processed_at?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: number | null;
  resolution_note?: string | null;
  error_message?: string | null;
}

export interface AdminComplianceReviewRequest {
  status: "resolved" | "ignored";
  resolution_note: string;
}

export interface AdminComplianceReviewResponse {
  message: string;
  event: AdminComplianceEvent;
}

export type AdminRfiScope = "customer" | "transaction";

export type AdminRfiSubmissionState =
  | "new"
  | "sent_to_user"
  | "user_draft"
  | "user_submitted"
  | "admin_review"
  | "revision_requested"
  | "admin_approved"
  | "nium_submission_pending"
  | "nium_submitted"
  | "nium_submission_failed"
  | "not_claimed"
  | "draft"
  | "approved"
  | "claimed"
  | "provider_acknowledged"
  | "unknown"
  | "rejected"
  | "responded"
  | "reconciled";

export interface AdminRfiCase {
  id: number;
  scope: AdminRfiScope;
  status: string;
  provider_status?: string | null;
  contract_gate: string;
  submission_state: AdminRfiSubmissionState;
  approved_at?: string | null;
  claimed_at?: string | null;
  reconciled_at?: string | null;
  last_activity_at?: string | null;
  customer_submitted_at?: string | null;
  admin_approved_at?: string | null;
  provider_acknowledged_at?: string | null;
  provider_responded_at?: string | null;
  last_synced_at?: string | null;
  evidence?: Record<string, unknown> | null;
  response_draft?: Array<{
    questionId?: string;
    answer?: unknown;
    provenance?: {
      source?: string;
      reviewer_id?: number | null;
      recorded_at?: string | null;
    } | null;
  }> | null;
  supporting_file_count?: number;
  origin?: string;
  template_name?: string | null;
  provider_remarks?: string | null;
  required_document_count?: number;
  submission_eligible?: boolean;
  live_submit_permitted?: boolean;
  submission_blockers?: string[];
  status_refresh_eligible?: boolean;
  provider_reference_fingerprint?: string | null;
  template_fingerprint?: string | null;
  submission_http_status?: number | null;
  submission_outcome?: "PENDING" | "ACKNOWLEDGED" | "REJECTED" | "UNKNOWN" | "RECONCILED" | null;
  authoritative_rfi_status?: string | null;
  reconciliation_required?: boolean | null;
  customer_id?: number | null;
  customer_name?: string | null;
  legal_name?: string | null;
  business_name?: string | null;
  customer?: { legal_name?: string | null; business_name?: string | null } | null;
  user_explanation?: string | null;
  revision_reason?: string | null;
  sent_to_user_at?: string | null;
  user_submitted_at?: string | null;
  admin_reviewed_at?: string | null;
  documents?: Array<{ id: number; type?: string | null; original_name?: string | null; mime_type?: string | null; file_size?: number | null; file_url?: string | null; status?: string | null }>;
  history?: Array<{ event_type: string; from_state?: string | null; to_state?: string | null; created_at?: string | null }>;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminRfiDraftRequest {
  answers: Array<{ questionId: string; answer: string }>;
}

export interface ManagedExchangeRate {
  id: number;
  rate_type: "provider" | "bank";
  audience: "public" | "authenticated";
  provider_id?: number | null;
  provider?: ProviderSummary | null;
  source_code: string;
  source_name: string;
  source_currency: string;
  target_currency: string;
  buy_rate: string | number | null;
  sell_rate: string | number | null;
  mid_rate: string | number | null;
  fee_amount: string | number;
  status: string;
  display_order: number;
  notes?: string | null;
  published_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminIntegrationLink {
  id?: number;
  user_id?: number;
  provider_id?: number;
  provider_code?: string;
  link_url: string;
  link_label: string;
  is_active: boolean;
  provider?: ProviderSummary;
  created_at?: string;
  updated_at?: string;
}

export interface AdminIntegrationRequest {
  id: number;
  user_id: number;
  provider_id: number;
  status: string;
  note: string | null;
  requested_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUserIntegrationLinkSlot {
  provider: ProviderSummary;
  integration_link: AdminIntegrationLink | null;
  integration_request: AdminIntegrationRequest | null;
}

export interface AdminUserIntegrationLinksResponse {
  user_id: number;
  data: AdminUserIntegrationLinkSlot[];
}

export interface AdminIntegrationLinkUpsertResponse {
  message: string;
  user_id: number;
  provider: ProviderSummary;
  integration_link: AdminIntegrationLink;
  integration_request: AdminIntegrationRequest | null;
}
export interface AdminUser {
  id: number;
  email: string;
  phone: string | null;
  full_name: string;
  status: string;
  kyc_status: string;
  profile: AdminProfileRecord | null;
  kyc_profile?: AdminKycProfile | null;
  roles: Array<string | AdminRoleRecord>;
  integration_links?: AdminIntegrationLink[];
  available_providers?: ProviderSummary[];
}

export interface AdminUserDetail extends AdminUser {
  integration_links: AdminIntegrationLink[];
  available_providers: ProviderSummary[];
}

export interface AdminKycDocument {
  id: number;
  kyc_profile_id?: number;
  kyc_related_person_id?: number | null;
  type: string;
  status: string;
  file_url: string;
  storage_disk?: string | null;
  file_path?: string | null;
  original_name?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  file_hash?: string | null;
  side?: string | null;
  document_number?: string | null;
  issuing_country_code?: string | null;
  issued_at?: string | null;
  expires_at?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycRelatedPerson {
  id: number;
  kyc_profile_id?: number;
  relationship_type: string;
  status: string;
  legal_name: string;
  date_of_birth?: string | null;
  nationality_country_code?: string | null;
  residence_country_code?: string | null;
  ownership_percentage?: string | number | null;
  address_line1?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country_code?: string | null;
  metadata?: Record<string, unknown> | null;
  documents?: AdminKycDocument[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycCompanyDirector {
  id: number;
  legal_name: string;
  date_of_birth?: string | null;
  nationality_country_code?: string | null;
  residence_country_code?: string | null;
  position?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country_code?: string | null;
  status?: string | null;
  documents?: AdminKycDocument[];
}

export interface AdminKycRequirementTarget {
  kind: "document" | "related_person" | "profile";
  subject_type: string;
  subject_id: number;
  related_person_id: number | null;
  document_type: string | null;
  previous_document_id: number | null;
  requested_fields: string[];
  strict_fields: boolean;
}

export interface AdminKycRequirement {
  id: number;
  key: string;
  label: string;
  category: string;
  status: string;
  requirement_type: string;
  applicability?: {
    applicable: boolean;
    blocking: boolean;
    actionable: boolean;
    retargetable: boolean;
    reason: string;
    target: AdminKycRequirementTarget | null;
  };
  subject_type?: string | null;
  subject_id?: number | null;
  review_note?: string | null;
  rejection_reason?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface AdminAmlMatch {
  id: number;
  aml_screening_id?: number;
  list_type: string;
  source: string;
  matched_name: string;
  score?: string | number | null;
  country_code?: string | null;
  date_of_birth?: string | null;
  status: string;
  resolved_by_user_id?: number | null;
  resolved_by?: AdminUser | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
}

export interface AdminAmlScreening {
  id: number;
  user_id?: number;
  kyc_profile_id?: number;
  subject_name: string;
  subject_role: string;
  screening_provider: string;
  provider?: string | null;
  status: string;
  compliance_decision?: string | null;
  risk_level?: string | null;
  risk_score?: string | number | null;
  screened_at?: string | null;
  reviewed_at?: string | null;
  superseded_at?: string | null;
  reviewed_by?: AdminUser | null;
  review_note?: string | null;
  result_summary?: Record<string, unknown> | null;
  matches?: AdminAmlMatch[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycProfile {
  requirement_policy?: { has_blockers: boolean; can_approve: boolean; blockers: string[] };
  id: number;
  user_id: number;
  user?: AdminUser | null;
  status: string;
  provider_status?: string | null;
  applicant_type: "individual" | "business" | string;
  legal_name: string;
  date_of_birth?: string | null;
  nationality_country_code?: string | null;
  residence_country_code?: string | null;
  business_name?: string | null;
  business_registration_number?: string | null;
  tax_id?: string | null;
  registered_country_code?: string | null;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state?: string | null;
  postal_code?: string | null;
  country_code: string;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: AdminUser | null;
  review_note?: string | null;
  rejection_reason?: string | null;
  metadata?: Record<string, unknown> | null;
  documents?: AdminKycDocument[];
  related_persons?: AdminKycRelatedPerson[];
  company_directors?: AdminKycCompanyDirector[];
  requirements?: AdminKycRequirement[];
  aml_screenings?: AdminAmlScreening[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycReviewResponse {
  message?: string;
  aml_bypass_reason?: string | null;
  user?: AdminUser;
  kyc_profile: AdminKycProfile;
  kyc_submission?: AdminKycProfile;
  applicant_kyc?: AdminApplicantKycStatus;
}

export interface AdminApplicantKycStatus {
  approved_method: "biometric_kyc" | "manual_kyc" | null;
  provider_mode: "biometric_kyc" | "manual_kyc" | null;
  current_status: string | null;
  workflow_state: string | null;
  condition: string | null;
  biometric_url: string | null;
  post_customer_continuation_eligible?: boolean;
  document_upload_recovery?: {
    state: "not_applicable" | "retry_available" | "reconciliation_required";
    eligible: boolean;
    evaluation_allowed: boolean;
    condition: string | null;
    rejected_document_count: number | null;
  };
}

export interface AdminApplicantManualKycSubmitResponse {
  message: string;
  state: string;
  condition: string | null;
  biometric_url: null;
  applicant_kyc: AdminApplicantKycStatus;
}

export interface AdminManualSubmitKycResponse {
  message: string;
  state: string | null;
  kyc_status: string | null;
  kyc_mode: string | null;
  reference_id: string | null;
  biometric_url: string | null;
  compliance_review_pending?: boolean;
}

export interface AdminKycCorrectionValues {
  legal_name: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
}

export interface AdminKycCorrection {
  id: number;
  kyc_profile_id: number;
  applicant_related_person_id: number;
  correction_version: number;
  source_fingerprint: string;
  status: "submitted" | "approved" | "needs_more_info" | string;
  before_values: AdminKycCorrectionValues;
  proposed_values: AdminKycCorrectionValues;
  requested_fields?: Array<keyof AdminKycCorrectionValues>;
  requested_document_types?: string[];
  proposed_documents?: Array<{
    type: string;
    file_url?: string | null;
    file_hash?: string | null;
    original_name?: string | null;
    mime_type?: string | null;
    document_number?: string | null;
    issuing_country_code?: string | null;
    expires_at?: string | null;
  }>;
  proof_of_address_documents?: AdminCorrectionProofOfAddress[];
  request_instruction?: string | null;
  request_origin?: string;
  customer_hash_fingerprint: string;
  applicant_reference_fingerprint: string;
  review_note?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  resolved_at?: string | null;
  reviewed_by?: Pick<AdminUser, "id" | "email" | "full_name"> | null;
  sync?: {
    can_sync: boolean;
    reason?: string | null;
    status?: string | null;
    request_id?: string | null;
    request_fingerprint?: string | null;
    http_status?: number | null;
    failure_code?: string | null;
    verification?: { verified: boolean; checks: Record<string, boolean> } | null;
    started_at?: string | null;
    verified_at?: string | null;
    can_reconcile: boolean;
    can_resolve_failure: boolean;
  };
  review_capability?: {
    can_approve: boolean;
    reason?: string | null;
  };
}

export interface AdminCorrectionProofOfAddress {
  id: number;
  type: "proof_of_address";
  status: string;
  file_url: string;
  original_name?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  issued_at?: string | null;
  verified_residence_address?: Record<string, string> | null;
  customer_provided_residence_address?: Record<string, string> | null;
  review_feedback?: string | null;
  upload_origin?: "customer_uploaded" | "admin_uploaded" | string | null;
  nium_file_state?: string | null;
  has_nium_file_id: boolean;
  approved_at?: string | null;
}

export interface AdminManualKycResubmissionAuthorization {
  id: number;
  state: "pending" | "consumed" | "invalidated" | "terminal";
  outcome_state?: string | null;
  correction_id: number;
  correction_version: number;
  prior_attempt: { state: "rejected"; http_status: 400; api_request_log_id: number };
  new_api_request_log_id?: number | null;
  authorized_at?: string | null;
  consumed_at?: string | null;
  invalidated_at?: string | null;
  terminal_at?: string | null;
  invalidation_code?: string | null;
}

export interface AdminKycCorrectionListResponse {
  data: AdminKycCorrection[];
  permissions: {
    approve: boolean;
    request_changes: boolean;
    sync: boolean;
  };
}

export interface AdminKycCorrectionReviewResponse {
  message: string;
  correction: AdminKycCorrection;
  idempotent: boolean;
}

export interface AdminKycCorrectionSyncResponse {
  message: string;
  correction: AdminKycCorrection;
}

export interface AdminKycDetailResponse {
  user: AdminUser;
  kyc_profile: AdminKycProfile | null;
  kyc_submission: AdminKycProfile | null;
  biometric_kyc?: AdminBiometricKycAction | null;
  applicant_kyc?: AdminApplicantKycStatus;
  permissions?: { submit_manual_kyc: boolean };
}

export interface AdminBiometricKycAction {
  status: "initiated" | "retry";
  mode: "biometric_kyc";
  url: string;
  reference_id: string | null;
}

export type AdminKycProviderSubmissionStatus = "pending" | "submitted" | "failed";

export interface AdminKycProviderAccount {
  id: number;
  user_id: number;
  provider_id: number;
  status: string;
  external_customer_id?: string | null;
  customer_id_verified_at?: string | null;
  provider_status?: string | null;
  provider_sub_status?: string | null;
  compliance_status?: string | null;
  rfi_status?: string | null;
  transactions_last_synced_at?: string | null;
  provider_status_updated_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycProviderSubmission {
  id: number;
  user_id: number;
  kyc_profile_id?: number | null;
  provider_id: number;
  provider_account_id?: number | null;
  status: AdminKycProviderSubmissionStatus;
  reviewed_by_user_id?: number | null;
  reviewed_at?: string | null;
  submitted_at?: string | null;
  review_note?: string | null;
  failure_reason?: string | null;
  user?: AdminUser | null;
  kyc_profile?: AdminKycProfile | null;
  provider?: ProviderSummary | null;
  provider_account?: AdminKycProviderAccount | null;
  reviewed_by?: AdminUser | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminKycProviderSubmissionsResponse {
  user: AdminUser;
  data: AdminKycProviderSubmission[];
}

export interface AdminProviderAccountSyncResponse {
  message?: string;
  provider: ProviderSummary;
  user_id: number;
  provider_account: AdminKycProviderAccount;
}

export interface AdminAmlReviewResponse {
  message: string;
  aml_screening: AdminAmlScreening;
}

export interface AdminOnboarding {
  profile_completed: boolean;
  selected_provider_code: string | null;
  selected_provider_account_status: string;
  provider_account_statuses: Record<string, unknown>;
  next_action: string | null;
  message: string;
}

export interface AdminAuthResponse {
  message?: string;
  token?: string;
  token_type?: string;
  user: AdminUser;
  onboarding?: AdminOnboarding;
  providers?: ProviderSummary[];
}

export interface AdminAuthChallenge {
  message: string;
  email: string;
  expires_in_minutes?: number | null;
}

export interface PaymentMoney { amount: string; currency: string }
export interface PaymentFinancials {
  intent_id: string; authorized: PaymentMoney; reserved: PaymentMoney; posted_debit: PaymentMoney | null;
  destination: PaymentMoney; refund: PaymentMoney; provider_status: string | null; financial_state: string;
  reservation_state: string; payout_rail: string;
  provider_records: { id: number; movement_id: string; billing: PaymentMoney; destination: PaymentMoney;
    provider_status: string; settlement_status: string | null }[];
}
export interface AdminTransaction {
  payment_details?: import("@/lib/paymentDetails").PaymentDetails | null;
  payment_details_admin?: import("@/lib/paymentDetails").PaymentDetailsAdmin | null;
  id: number | string;
  activity_key?: string;
  record_kind?: "provider" | "dynamic";
  payment?: PaymentFinancials;
  provider_reference?: string | null;
  correlation_pending?: boolean;
  billing_observation?: PaymentMoney | null;
  destination_observation?: PaymentMoney | null;
  user_id: number;
  provider_id: number;
  bank_account_id?: number | null;
  transfer_id?: number | null;
  external_transaction_id: string;
  transaction_type?: string | null;
  direction?: string | null;
  currency: string;
  amount: string | number | null;
  fee_amount?: string | number | null;
  description?: string | null;
  reference_text?: string | null;
  status?: string | null;
  booked_at?: string | null;
  value_date?: string | null;
  compliance_review_required: boolean;
  compliance_status?: string | null;
  compliance_reviewed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminTransferApproval {
  id: number;
  transfer_id: number;
  approver_user_id?: number | null;
  action: "approved" | "rejected" | string;
  note?: string | null;
  created_at?: string | null;
  approver?: AdminUser | null;
}

// Read-only projections from the Admin Transfer resources and NIUM workflow presentation.
export interface AdminPayoutFinancialTerms {
  expires_at?: string;
  pricing_version?: string;
  intent_sha256?: string;
  fee_amount?: string | null;
  fee_currency?: string;
  total_wallet_debit?: string | null;
  funding_basis?: string;
  policy?: string;
  authorization_id?: string;
  reservation_amount?: string;
  fee_status?: string;
  risk_acknowledgement?: string;
  pilot_reserve?: { currency?: string; amount?: string; charge_ceiling?: string } | null;
  charge_ceiling?: string | null;
  authorization_reference?: string;
}

export interface AdminPayoutInstruction {
  transfer_id?: number;
  transfer_no?: string;
  user_id?: number;
  provider_id?: number;
  provider_context?: Record<string, unknown>;
  beneficiary_id?: number;
  external_beneficiary_id?: string;
  source_currency?: string;
  destination_currency?: string;
  source_amount?: string;
  purpose_code?: string;
  client_reference?: string | null;
  reference_text?: string;
  payout_method?: string;
  fx_quote_id?: number;
  audit_id?: string; // Historical captured instructions only.
  quote_id?: string;
  rate?: string;
  expires_at?: string;
  receiving_account?: { name?: string | null; bank?: string | null; last_four?: string; sha256?: string };
  financial_terms?: AdminPayoutFinancialTerms | null;
}

export interface AdminTransfer {
  payment_details?: import("@/lib/paymentDetails").PaymentDetails | null;
  id: number;
  record_kind?: "legacy";
  activity_key?: string;
  transfer_no: string;
  user_id: number;
  provider_id: number;
  user?: AdminUser | null;
  provider?: ProviderSummary | null;
  beneficiary?: {
    id?: number;
    full_name?: string | null;
    company_name?: string | null;
    country_code?: string | null;
    currency?: string | null;
    bank_name?: string | null;
    status?: string | null;
  } | null;
  beneficiary_id?: number | null;
  external_transfer_id?: string | null;
  external_payment_id?: string | null;
  transfer_type: string;
  source_currency: string;
  target_currency: string;
  source_amount: string | number;
  target_amount?: string | number | null;
  fee_amount?: string | number | null;
  status: string;
  provider_status?: string | null;
  failure_code?: string | null;
  failure_reason?: string | null;
  submitted_at?: string | null;
  completed_at?: string | null;
  provider_status_at?: string | null;
  created_at?: string | null;
  approvals?: AdminTransferApproval[];
  allowed_actions?: { approve?: boolean; reject?: boolean; sync?: boolean };
  fx_rate?: string | number | null;
  fee_currency?: string | null;
  purpose_code?: string | null;
  reference_text?: string | null;
  client_reference?: string | null;
  payout_workflow?: {
    state?: string;
    fx_lock_active?: boolean;
    checker_approval_allowed?: boolean;
    provider_fee_status?: string;
    dispatch_owner?: string;
    dispatch_allowed?: boolean;
    customer_instruction?: AdminPayoutInstruction | null;
    submission_token?: string | null;
    customer_authorization?: {
      accepted_by?: number;
      accepted_at?: string;
      basis?: string;
      payment_terms_accepted?: boolean;
      purpose_confirmed?: boolean;
      submission_token?: string;
      risk_acknowledgement?: string | null;
      instruction?: AdminPayoutInstruction | null;
    } | null;
    recovery_kind?: string | null;
    recovery_review_requested_at?: string | null;
    can_reconcile_status?: boolean;
    can_restart_review?: boolean;
    can_refresh_review?: boolean;
    blockers?: string[];
  };
  payout_amounts?: {
    source_amount?: string | number;
    source_currency?: string;
    destination_currency?: string;
    fx_rate?: string | null;
    fx_lock_expires_at?: string | null;
    transfer_fee?: { amount: string; currency: string } | null;
    total_wallet_debit?: string | null;
    actual_debit?: { state?: string; charge_completeness?: string; observed_total_debit?: string; currency?: string; pilot_charge_exposure?: string } | null;
  };
  pilot_authorization_renewal?: {
    policy: string;
    risk_acknowledgement: string;
    expected_fee?: { amount: string; currency: string; basis: string };
    provider_fee_status: string;
    total_wallet_debit: string | null;
    renewal_allowed: boolean;
    state: string;
    reason?: string;
    authorization_id?: string;
    authorization_revision?: string | null;
    previous_revision?: string;
    fx_quote_id?: number;
    fx_rate?: string;
    expires_at?: string;
    confirmation_token?: string;
  } | null;
}

export interface AdminWalletAccount {
  id: number;
  user_id?: number | null;
  user?: AdminUser | null;
  provider_id?: number | null;
  provider?: ProviderSummary | null;
  provider_code?: string | null;
  account_reference?: string | null;
  currency: string;
  available_balance: string | number;
  ledger_balance?: string | number | null;
  hold_balance?: string | number | null;
  status: "active";
  last_reconciled_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminLedgerEntry {
  id: number;
  wallet_id?: number | null;
  wallet?: AdminWalletAccount | null;
  user_id?: number | null;
  user?: AdminUser | null;
  provider_id?: number | null;
  provider?: ProviderSummary | null;
  reference: string;
  entry_type: "credit" | "debit" | "hold" | "release" | "adjustment" | "reversal" | string;
  status: "pending" | "posted" | "reversed" | "failed" | string;
  currency: string;
  amount: string | number;
  balance_after?: string | number | null;
  source_type?: string | null;
  source_id?: number | string | null;
  description?: string | null;
  posted_at?: string | null;
  created_at?: string | null;
}

export interface AdminAuditLog {
  id: number;
  actor_id?: number | null;
  actor?: AdminUser | null;
  actor_email?: string | null;
  action: string;
  entity_type: string;
  entity_id?: number | string | null;
  summary?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
}

type SnapshotValue = string | number | boolean | null | undefined;

export interface AdminFxOrderCustomerSnapshot {
  user?: {
    id?: number;
    full_name?: string | null;
    email?: string | null;
    phone?: string | null;
    status?: string | null;
    kyc_status?: string | null;
  } | null;
  profile?: Record<string, SnapshotValue> | null;
  kyc_profile?: Record<string, SnapshotValue> | null;
  provider?: Record<string, SnapshotValue> | null;
}

export interface AdminFxOrder {
  id: number;
  order_no: string;
  user_id: number;
  provider_id: number;
  user?: AdminUser | null;
  provider?: ProviderSummary | null;
  source_currency: string;
  target_currency: string;
  source_amount: string | number;
  target_amount?: string | number | null;
  fx_rate?: string | number | null;
  fee_amount?: string | number | null;
  fee_currency?: string | null;
  status: "pending" | "confirmed" | "rejected" | "cancelled" | string;
  customer_snapshot?: AdminFxOrderCustomerSnapshot | null;
  raw_data?: Record<string, unknown> | null;
  admin_note?: string | null;
  confirmed_at?: string | null;
  cancelled_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AdminFxOrderResponse {
  message?: string;
  order: AdminFxOrder;
}

export interface ContactSubmission {
  id: number;
  name: string;
  email: string;
  company: string | null;
  subject: string;
  message: string;
  ip_address: string | null;
  user_agent: string | null;
  submitted_at: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type DynamicQueueTransfer = Omit<AdminTransfer, "id" | "record_kind"> & {
  id: string; record_kind: "dynamic"; activity_key: string; payment: PaymentFinancials;
};
export type QueueTransfer = AdminTransfer | DynamicQueueTransfer;
export const isDynamicQueueTransfer = (row: QueueTransfer): row is DynamicQueueTransfer => row.record_kind === "dynamic";
