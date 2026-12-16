import type { AdminApplicantKycStatus, AdminKycProviderSubmission } from "@/types/admin";

/** Display existing evidence without promoting local workflow/status fields to provider facts. */
export function kycSubmissionPresentation(
  submission: AdminKycProviderSubmission,
  applicant?: AdminApplicantKycStatus | null,
) {
  if (submission.provider?.code.toLowerCase() !== "nium") {
    return { submissionStatus: submission.status, accountStatus: submission.provider_account?.status || "-",
      onboardingSubmittedAt: submission.submitted_at, badgeStatus: submission.status };
  }

  const account = submission.provider_account;
  const customerCreated = !!account?.external_customer_id && !!account.customer_id_verified_at;
  const workflow = applicant?.workflow_state;
  // Biometric approval retains this neutral local state after real provider
  // outcomes arrive. It does not identify an explicit Manual operation.
  const neutralBiometricWorkflow = applicant?.approved_method === "biometric_kyc" && workflow === "awaiting_provider";
  const manual = applicant?.approved_method === "manual_kyc" || (!!workflow && !neutralBiometricWorkflow);
  // A previous Biometric observation cannot prove submission of the Manual operation.
  const current = neutralBiometricWorkflow
    ? (applicant?.provider_mode === "biometric_kyc" ? applicant.current_status : null)
    : manual && applicant?.provider_mode !== "manual_kyc" ? null : applicant?.current_status;
  const accountStatus = customerCreated
    ? ({ active: "Active", under_review: "Under review", rejected: "Rejected", failed: "Failed", blocked: "Blocked" }[account?.status ?? ""] ?? "Customer created")
    : "Customer creation unconfirmed";
  const workflowLabels: Record<string, string> = {
    blocked: "Blocked",
    unknown: "Submission outcome unknown",
    response_review: "Submission response requires review",
    submitting: "Submitting to Nium",
    rejected: "Submission rejected",
    awaiting_admin_submit: "Not submitted to Nium", queued: "Workflow initiated",
    waiting_documents: "Preparing documents", waiting_provider_eligibility: "Waiting for provider eligibility",
    eligible_first_submission: "Ready for submission", awaiting_provider: "Waiting for provider",
  };
  let submissionStatus = neutralBiometricWorkflow ? undefined : workflowLabels[workflow ?? ""];
  if (!submissionStatus && customerCreated) {
    submissionStatus = ({
      initiated: "Submitted to Nium", submitted: "Submitted to Nium", under_review: "Provider processing",
      pending: "Provider KYC pending", verified: "KYC approved", approved: "KYC approved", completed: "KYC approved",
      rejected: "KYC rejected", failed: "KYC failed",
    }[current ?? ""]);
    if (!submissionStatus && workflow === "accepted") submissionStatus = "Submitted to Nium";
  }
  submissionStatus ??= neutralBiometricWorkflow ? workflowLabels.awaiting_provider
    : customerCreated ? "Customer created; KYC submission unconfirmed" : "Submission unconfirmed";

  return { submissionStatus, accountStatus,
    // This existing field records customer onboarding, not the separate Submit KYC POST.
    // Missing evidence never supplies a successful timestamp.
    onboardingSubmittedAt: customerCreated ? submission.submitted_at : null,
    badgeStatus: submissionStatus === "KYC approved" ? "approved"
      : submissionStatus.toLowerCase().includes("rejected") ? "rejected"
      : submissionStatus === "KYC failed" ? "failed" : "pending" };
}

export function kycSubmissionUnresolved(applicant?: AdminApplicantKycStatus | null): boolean {
  return ["blocked", "submitting", "unknown", "response_review"].includes(applicant?.workflow_state ?? "")
    || ["reservation_requires_review", "invalid_approval", "admission_review_required", "onboarding_unconfirmed"].includes(applicant?.condition ?? "");
}

export function manualKycRequiresReview(applicant?: AdminApplicantKycStatus | null): boolean {
  const recovery = applicant?.document_upload_recovery;
  if (recovery?.evaluation_allowed === true
    && ["retry_available", "reconciliation_required"].includes(recovery.state)
    && applicant?.approved_method === "manual_kyc"
    && applicant?.workflow_state === "blocked"
    && ["admission_review_required", "onboarding_unconfirmed"].includes(applicant.condition ?? "")) return false;
  if (recovery?.state === "reconciliation_required") return true;
  if (applicant?.post_customer_continuation_eligible === true
    && applicant.approved_method === "manual_kyc"
    && (applicant.provider_mode === null || applicant.provider_mode === "manual_kyc")
    && applicant.workflow_state === "blocked"
    && applicant.condition === "admission_review_required"
    && ["kyc_required", "retry"].includes(applicant.current_status ?? "")) return false;
  // Permit evaluation through the existing action; backend admission still owns
  // approval, original Manual initiation, customer-write fences and idempotency.
  if (applicant?.approved_method === "manual_kyc"
    && applicant.workflow_state === "blocked"
    && ["onboarding_unconfirmed", "customer_lookup_unconfirmed"].includes(applicant.condition ?? "")) return false;
  return kycSubmissionUnresolved(applicant) || ["accepted", "rejected"].includes(applicant?.workflow_state ?? "");
}
