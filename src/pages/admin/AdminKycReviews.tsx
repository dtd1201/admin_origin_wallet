import { requirementUpdateTarget, type UpdateRequestTarget } from "./kycReviewTargets";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, ExternalLink, Loader2, RefreshCcw, ShieldCheck, XCircle } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  adminEndpointConfig,
  approveAdminCorrectionProofOfAddress,
  authorizeAdminManualKycResubmission,
  clearAdminAmlScreening,
  confirmAdminAmlMatch,
  getAdminAmlScreenings,
  getAdminKycProfile,
  getAdminKycCorrections,
  getAdminKycProviderSubmissions,
  getAdminManualKycResubmissionAuthorization,
  requestApi,
  requestApiBlob,
  reviewAdminKycCorrection,
  resolveAdminKycCorrectionFailure,
  requestAdminKycCorrection,
  requestAdminCorrectionProofOfAddress,
  requestChangesAdminCorrectionProofOfAddress,
  syncAdminKycCorrection,
  uploadAdminCorrectionProofOfAddress,
  type PaginatedResponse,
} from "@/lib/api";
import type {
  AdminAmlScreening,
  AdminKycCompanyDirector,
  AdminKycCorrection,
  AdminKycDocument,
  AdminKycProfile,
  AdminManualSubmitKycResponse,
  AdminApplicantManualKycSubmitResponse,
  AdminKycRelatedPerson,
  AdminKycRequirement,
  AdminKycReviewResponse,
} from "@/types/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { CorporateRfiPanel } from "@/components/admin/CorporateRfiPanel";
import { kycSubmissionPresentation, kycSubmissionUnresolved, manualKycRequiresReview } from "./kycSubmissionPresentation";

const statusOptions = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "needs_more_info", label: "Needs more info" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
] as const;

const displayKycStatus = (status?: string | null) => {
  return status || "-";
};

const readableStatus = (status?: string | null) => status
  ? status.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
  : "-";

const manualKycConditionMessage = (condition?: string | null) => ({
  provider_applicant_eligibility_unverified: "Nium must confirm Applicant identity and an eligible KYC status before Manual submission.",
  proof_of_address_contract_unverified: "Approved Applicant Proof of Address evidence is missing. The provider contract for omitting it remains unverified.",
  manual_document_prerequisite_missing: "Review approved Applicant passport/address documents and their Nium upload evidence.",
  documents_processing: "Approved documents are processing. An explicitly initiated operation will continue when they are available.",
  reservation_requires_review: "An existing Manual submission reservation requires review. No provider request will be replayed.",
  onboarding_unconfirmed: "Customer onboarding is unconfirmed. Review its reconciliation state before continuing.",
  customer_lookup_unconfirmed: "Customer lookup is unconfirmed. The existing reference is preserved and Customer Creation remains blocked.",
  admission_review_required: "Current eligibility or submission evidence requires review.",
  invalid_approval: "The saved method decision requires review before submission.",
}[condition ?? ""] ?? "");

const correctionStatusLabel = (status: string) => ({
  submitted: "Pending review",
  requested: "Waiting for customer",
  approved: "Approved",
  needs_more_info: "Needs more information",
}[status] ?? readableStatus(status));

const correctionStatusOptions = [
  { value: "all", label: "All correction statuses" },
  { value: "submitted", label: "Pending review" },
  { value: "requested", label: "Waiting for customer" },
  { value: "approved", label: "Approved" },
  { value: "needs_more_info", label: "Needs more information" },
  { value: "syncing", label: "Syncing" },
  { value: "verification_pending", label: "Verification pending" },
  { value: "sync_failed", label: "Sync failed" },
  { value: "manual_kyc_evidence_approved", label: "Manual KYC evidence approved" },
  { value: "manual_kyc_compliance_review", label: "Waiting for Nium Compliance" },
  { value: "unknown", label: "Unknown outcome" },
  { value: "synced", label: "Synced" },
] as const;

const statusClassName = (status: string) => {
  const normalized = status.toLowerCase();

  if (["verified", "approved", "clear", "manual_clear"].includes(normalized)) {
    return "bg-emerald-100 text-emerald-700 hover:bg-emerald-100";
  }

  if (["rejected", "confirmed_match", "failed"].includes(normalized)) {
    return "bg-red-100 text-red-700 hover:bg-red-100";
  }

  if (["needs_more_info", "potential_match"].includes(normalized)) {
    return "bg-amber-100 text-amber-700 hover:bg-amber-100";
  }

  return "bg-slate-100 text-slate-700 hover:bg-slate-100";
};

const formatDate = (value?: string | null) => {
  if (!value) return "-";

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
};

const formatDateOnly = (value?: string | null) => {
  if (!value) return "-";

  return String(value).slice(0, 10);
};

const formatPercent = (value?: string | number | null) => {
  if (value === null || value === undefined || value === "") return "-";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${numeric}%` : String(value);
};

const formatDirectorAddress = (director: AdminKycCompanyDirector) =>
  [
    director.address_line1,
    director.address_line2,
    director.city,
    director.state,
    director.postal_code,
  ].filter(Boolean).join(", ") || "-";

const formatMetadataValue = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "-";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "-";
  if (typeof value === "object") return "-";

  return String(value);
};

const maskSensitiveValue = (value?: string | null) => {
  const normalized = value?.trim();
  if (!normalized) return "-";
  if (normalized.length <= 4) return "*".repeat(normalized.length);
  return `${"*".repeat(Math.min(8, normalized.length - 4))}${normalized.slice(-4)}`;
};

const getProfileName = (profile: AdminKycProfile) =>
  profile.applicant_type === "business" ? profile.business_name || profile.legal_name : profile.legal_name;

const getRequiredRequirementCount = (profile: AdminKycProfile) =>
  profile.requirements?.filter((requirement) => requirement.applicability?.blocking).length ?? 0;

const hasBlockingRequiredRequirements = (profile: AdminKycProfile) =>
  profile.requirement_policy?.has_blockers ?? true;

const isAmlClearForApproval = (
  status?: string | null,
  complianceDecision?: string | null,
) => {
  return (
    String(status ?? "").toLowerCase() === "completed" &&
    String(complianceDecision ?? "").toLowerCase() === "clear"
  );
};

const requiresManualAmlReview = (
  status?: string | null,
  complianceDecision?: string | null,
) => {
  return (
    String(status ?? "").toLowerCase() === "manual_review" &&
    String(complianceDecision ?? "").toLowerCase() === "pending_review"
  );
};

const isActiveAmlScreening = (screening: AdminAmlScreening) => screening.superseded_at == null;
const hasConfiguredAmlProvider = (screening: AdminAmlScreening) =>
  (screening.provider ?? screening.screening_provider) !== "unconfigured";


const profileUpdateTarget = (profile: AdminKycProfile): UpdateRequestTarget => ({
  key: "profile_information",
  label: "Profile information",
  category: "profile",
  requirement_type: "form",
  subject_type: "profile",
  subject_id: profile.id,
  metadata: {
    applicant_type: profile.applicant_type,
    target_user_id: profile.user_id,
  },
});


const documentUpdateTarget = (
  document: AdminKycDocument,
  relatedPerson?: AdminKycRelatedPerson,
): UpdateRequestTarget => ({
  key: relatedPerson ? `related_person_document_${document.id}` : `document_${document.id}`,
  label: relatedPerson ? `${relatedPerson.legal_name} ${document.type}` : document.type,
  category: relatedPerson ? "related_person_document" : "document",
  requirement_type: "document",
  subject_type: "document",
  subject_id: document.id,
  metadata: {
    document_type: document.type,
    ...(relatedPerson ? { related_person_id: relatedPerson.id, related_person_name: relatedPerson.legal_name } : {}),
  },
});

const relatedPersonUpdateTarget = (person: AdminKycRelatedPerson): UpdateRequestTarget => ({
  key: `related_person_${person.id}`,
  label: `${person.legal_name} information`,
  category: "related_person",
  requirement_type: "related_person",
  subject_type: "related_person",
  subject_id: person.id,
  metadata: {
    relationship_type: person.relationship_type,
  },
});

const personalCorrectionTarget = (
  person: AdminKycRelatedPerson,
  kind: "document" | "contact",
  legacy?: UpdateRequestTarget | null,
  documentType = "proof_of_address",
): UpdateRequestTarget => ({
  key: legacy?.key ?? `related_person_${person.id}_${kind === "document" ? documentType : "contact"}`,
  label: `${person.legal_name} — ${kind === "document" ? documentType === "proof_of_address" ? "personal Proof of Address" : documentType : "mobile contact"}`,
  category: kind === "document" ? "related_person_document" : "related_person",
  requirement_type: kind === "document" ? "document" : "related_person",
  subject_type: "related_person",
  subject_id: person.id,
  ...(legacy?.existing_requirement_id ? { existing_requirement_id: legacy.existing_requirement_id, retarget_legacy: true } : {}),
  metadata: kind === "document"
    ? { document_type: documentType, related_person_id: person.id }
    : { requested_fields: ["metadata.phone", "metadata.mobile_country_code"] },
});

const AdminKycReviews = () => {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const handledDeepLinkUserIdRef = useRef<number | null>(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<(typeof statusOptions)[number]["value"]>("all");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<AdminKycProfile | null>(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [approvalReviewNote, setApprovalReviewNote] = useState("");
  const [rejectionReviewNote, setRejectionReviewNote] = useState("");
  const [updateReviewNote, setUpdateReviewNote] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [updateRequestDialogOpen, setUpdateRequestDialogOpen] = useState(false);
  const [updateRequestTarget, setUpdateRequestTarget] = useState<UpdateRequestTarget | null>(null);
  const [updateRequestReason, setUpdateRequestReason] = useState("");
  const [personalRequestKind, setPersonalRequestKind] = useState<"existing" | "document" | "contact">("existing");
  const [requestPersonId, setRequestPersonId] = useState("");
  const [personalDocumentType, setPersonalDocumentType] = useState("proof_of_address");
  const [selectedAmlScreening, setSelectedAmlScreening] = useState<AdminAmlScreening | null>(null);
  const [amlAction, setAmlAction] = useState<"confirm" | "clear" | null>(null);
  const [amlReviewNote, setAmlReviewNote] = useState("");
  const [amlActionError, setAmlActionError] = useState("");
  const [submitKycDialogOpen, setSubmitKycDialogOpen] = useState(false);
  const [submitKycResult, setSubmitKycResult] = useState<AdminManualSubmitKycResponse | null>(null);
  const [manualKycDialogOpen, setManualKycDialogOpen] = useState(false);
  const [manualKycResult, setManualKycResult] = useState<AdminApplicantManualKycSubmitResponse | null>(null);
  const [approvalKycMethod, setApprovalKycMethod] = useState<"biometric_kyc" | "manual_kyc">("biometric_kyc");
  const [correctionChangesOpen, setCorrectionChangesOpen] = useState(false);
  const [correctionChangesReason, setCorrectionChangesReason] = useState("");
  const [failureResolutionOpen, setFailureResolutionOpen] = useState(false);
  const [failureResolutionReason, setFailureResolutionReason] = useState("");
  const [correctionStatusFilter, setCorrectionStatusFilter] = useState<(typeof correctionStatusOptions)[number]["value"]>("all");
  const [scopedRequestOpen, setScopedRequestOpen] = useState(false);
  const [scopedRequestFields, setScopedRequestFields] = useState<string[]>([]);
  const [scopedRequestPassport, setScopedRequestPassport] = useState(false);
  const [scopedRequestInstruction, setScopedRequestInstruction] = useState("");
  const [proofOfAddressFile, setProofOfAddressFile] = useState<File | null>(null);
  const [proofOfAddressIssuedAt, setProofOfAddressIssuedAt] = useState("");
  const [proofOfAddressLine1, setProofOfAddressLine1] = useState("");
  const [proofOfAddressCity, setProofOfAddressCity] = useState("");
  const [proofOfAddressPostalCode, setProofOfAddressPostalCode] = useState("");
  const [proofOfAddressCountry, setProofOfAddressCountry] = useState("");
  const [proofOfAddressInstruction, setProofOfAddressInstruction] = useState("");
  const [proofOfAddressReviewReason, setProofOfAddressReviewReason] = useState("");
  const [proofOfAddressIssuer, setProofOfAddressIssuer] = useState("");
  const [resubmissionReason, setResubmissionReason] = useState("");
  const [priorSubmitLogId, setPriorSubmitLogId] = useState("184");

  const deepLinkUserId = useMemo(() => {
    const value = searchParams.get("user_id");
    if (!value || !/^[1-9]\d*$/.test(value)) return null;

    const userId = Number(value);
    return Number.isSafeInteger(userId) ? userId : null;
  }, [searchParams]);

  useEffect(() => {
    if (!token) return;
    if (deepLinkUserId === null) {
      handledDeepLinkUserIdRef.current = null;
      return;
    }
    if (handledDeepLinkUserIdRef.current === deepLinkUserId) return;

    handledDeepLinkUserIdRef.current = deepLinkUserId;
    setSelectedUserId(deepLinkUserId);
    setSelectedProfile(null);
    setReviewDialogOpen(true);
  }, [deepLinkUserId, token]);

  const queryPath = useMemo(() => {
    const params = new URLSearchParams({ page: String(page) });
    if (statusFilter !== "all") params.set("status", statusFilter);

    return `${adminEndpointConfig.kycProfiles}?${params.toString()}`;
  }, [page, statusFilter]);

  const profilesQuery = useQuery({
    queryKey: ["admin", "kyc-profiles", statusFilter, page, token],
    enabled: !!token,
    queryFn: async () => requestApi<PaginatedResponse<AdminKycProfile>>(queryPath, { method: "GET", token }),
  });

  const profileDetailQuery = useQuery({
    queryKey: ["admin", "kyc-profile-detail", selectedUserId, token],
    enabled: !!token && reviewDialogOpen && selectedUserId !== null,
    queryFn: () => getAdminKycProfile(selectedUserId as number, token),
  });

  const providerSubmissionsQuery = useQuery({
    queryKey: ["admin", "kyc-provider-submissions", selectedUserId, token],
    enabled: !!token && reviewDialogOpen && selectedUserId !== null,
    queryFn: () => getAdminKycProviderSubmissions(selectedUserId as number, token),
  });

  const correctionsQuery = useQuery({
    queryKey: ["admin", "kyc-corrections", selectedUserId, correctionStatusFilter, token],
    enabled: !!token && reviewDialogOpen && selectedUserId !== null,
    queryFn: () => getAdminKycCorrections(
      selectedUserId as number,
      token,
      correctionStatusFilter === "all" ? undefined : correctionStatusFilter,
    ),
  });

  const resubmissionAuthorizationQuery = useQuery({
    queryKey: ["admin", "manual-kyc-resubmission-authorization", selectedUserId, token],
    enabled: !!token && reviewDialogOpen && selectedUserId !== null,
    queryFn: () => getAdminManualKycResubmissionAuthorization(selectedUserId as number, token),
  });

  const amlScreeningsQuery = useQuery({
    queryKey: ["admin", "aml-screenings", selectedUserId, token],
    enabled: !!token && reviewDialogOpen && selectedUserId !== null,
    queryFn: () => getAdminAmlScreenings(selectedUserId as number, token),
  });

  const rows = useMemo(() => profilesQuery.data?.data ?? [], [profilesQuery.data?.data]);
  const canGoBack = (profilesQuery.data?.current_page ?? page) > 1;
  const canGoNext = (profilesQuery.data?.current_page ?? page) < (profilesQuery.data?.last_page ?? page);
  useEffect(() => {
    if (profileDetailQuery.data) setSelectedProfile(profileDetailQuery.data.kyc_profile);
  }, [profileDetailQuery.data]);

  const applicantKyc = profileDetailQuery.data?.applicant_kyc;
  useEffect(() => {
    setApprovalKycMethod(applicantKyc?.approved_method ?? "biometric_kyc");
  }, [selectedUserId, applicantKyc?.approved_method]);

  useEffect(() => {
    setApprovalReviewNote("");
    setRejectionReviewNote("");
    setUpdateReviewNote("");
    setRejectionReason("");
    setReviewError("");
    setDocumentError("");
    setUpdateRequestTarget(null);
    setUpdateRequestReason("");
    setUpdateRequestDialogOpen(false);
    setSelectedAmlScreening(null);
    setAmlAction(null);
    setAmlReviewNote("");
    setAmlActionError("");
    setSubmitKycDialogOpen(false);
    setSubmitKycResult(null);
    setManualKycDialogOpen(false);
    setManualKycResult(null);
    setCorrectionChangesOpen(false);
    setCorrectionChangesReason("");
    setFailureResolutionOpen(false);
    setFailureResolutionReason("");
    setCorrectionStatusFilter("all");
    setProofOfAddressFile(null);
    setProofOfAddressIssuedAt("");
    setProofOfAddressLine1("");
    setProofOfAddressCity("");
    setProofOfAddressPostalCode("");
    setProofOfAddressCountry("");
    setResubmissionReason("");
  }, [selectedProfile?.id]);

  const activeCorrection = correctionsQuery.data?.data.find((correction) => correction.status === "submitted")
    ?? correctionsQuery.data?.data.find((correction) => correction.status === "manual_kyc_evidence_approved")
    ?? correctionsQuery.data?.data.find((correction) => correction.status === "manual_kyc_compliance_review")
    ?? correctionsQuery.data?.data[0]
    ?? null;

  const correctionReviewMutation = useMutation({
    mutationFn: ({ correction, action, reason }: { correction: AdminKycCorrection; action: "approve" | "request-changes"; reason?: string }) =>
      reviewAdminKycCorrection({
        userId: selectedUserId as number,
        correctionId: correction.id,
        action,
        correctionVersion: correction.correction_version,
        sourceFingerprint: correction.source_fingerprint,
        token,
        reason,
      }),
    onSuccess: async (response) => {
      setReviewError("");
      setReviewMessage(response.message);
      setCorrectionChangesOpen(false);
      setCorrectionChangesReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId, token] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to review the KYC correction."),
  });

  const scopedRequestMutation = useMutation({
    mutationFn: () => requestAdminKycCorrection({
      userId: selectedUserId as number,
      fields: scopedRequestFields,
      documentTypes: scopedRequestPassport ? ["passport"] : [],
      instruction: scopedRequestInstruction.trim(),
      token,
    }),
    onSuccess: async () => {
      setScopedRequestOpen(false); setScopedRequestFields([]); setScopedRequestPassport(false); setScopedRequestInstruction("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to request the scoped KYC update."),
  });

  const correctionSyncMutation = useMutation({
    mutationFn: ({ correction, action }: { correction: AdminKycCorrection; action: "sync" | "reconcile" }) =>
      syncAdminKycCorrection({
        userId: selectedUserId as number,
        correctionId: correction.id,
        action,
        token,
      }),
    onSuccess: async (response) => {
      setReviewError("");
      setReviewMessage(response.message);
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId, token] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-profile-detail", selectedUserId, token] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to synchronize the KYC correction."),
  });

  const proofOfAddressUploadMutation = useMutation({
    mutationFn: () => {
      if (!activeCorrection || !proofOfAddressFile) throw new Error("Select a Proof of Address file.");
      return uploadAdminCorrectionProofOfAddress({
        userId: selectedUserId as number,
        correctionId: activeCorrection.id,
        file: proofOfAddressFile,
        issuedAt: proofOfAddressIssuedAt || undefined,
        address: {
          address_line1: proofOfAddressLine1,
          city: proofOfAddressCity,
          postal_code: proofOfAddressPostalCode,
          country_code: proofOfAddressCountry,
        },
        token,
      });
    },
    onSuccess: async (response) => {
      setReviewError(""); setReviewMessage(response.message); setProofOfAddressFile(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to upload Proof of Address."),
  });

  const proofOfAddressApproveMutation = useMutation({
    mutationFn: (documentId: number) => approveAdminCorrectionProofOfAddress({
      userId: selectedUserId as number,
      correctionId: activeCorrection?.id as number,
      documentId,
      reason: proofOfAddressReviewReason || undefined,
      issuer: proofOfAddressIssuer || undefined,
      issuedAt: proofOfAddressIssuedAt || undefined,
      address: { address_line1: proofOfAddressLine1, city: proofOfAddressCity, postal_code: proofOfAddressPostalCode, country_code: proofOfAddressCountry },
      token,
    }),
    onSuccess: async (response) => {
      setReviewError(""); setReviewMessage(response.message);
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to approve Proof of Address."),
  });

  const proofOfAddressRequestMutation = useMutation({
    mutationFn: () => requestAdminCorrectionProofOfAddress({ userId: selectedUserId as number, correctionId: activeCorrection?.id as number, instruction: proofOfAddressInstruction.trim(), token }),
    onSuccess: async (response) => { setReviewError(""); setReviewMessage(response.message); await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] }); },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to request Proof of Address."),
  });

  const proofOfAddressChangesMutation = useMutation({
    mutationFn: (documentId: number) => requestChangesAdminCorrectionProofOfAddress({ userId: selectedUserId as number, correctionId: activeCorrection?.id as number, documentId, reason: proofOfAddressReviewReason.trim(), token }),
    onSuccess: async (response) => { setReviewError(""); setReviewMessage(response.message); await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] }); },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to request document changes."),
  });

  const resubmissionAuthorizationMutation = useMutation({
    mutationFn: () => authorizeAdminManualKycResubmission({
      userId: selectedUserId as number,
      priorApiRequestLogId: Number(priorSubmitLogId),
      reason: resubmissionReason.trim(),
      token,
    }),
    onSuccess: async () => {
      setReviewError(""); setReviewMessage("Manual KYC resubmission authorized. Final Submit KYC remains a separate action.");
      await queryClient.invalidateQueries({ queryKey: ["admin", "manual-kyc-resubmission-authorization", selectedUserId] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to authorize Manual KYC resubmission."),
  });

  const failureResolutionMutation = useMutation({
    mutationFn: ({ correction, reason }: { correction: AdminKycCorrection; reason: string }) => {
      if (!correction.sync?.request_id || !correction.sync.request_fingerprint) {
        throw new Error("Deterministic failure evidence is incomplete.");
      }
      return resolveAdminKycCorrectionFailure({
        userId: selectedUserId as number,
        correctionId: correction.id,
        requestId: correction.sync.request_id,
        requestFingerprint: correction.sync.request_fingerprint,
        reason,
        token,
      });
    },
    onSuccess: async (response) => {
      setReviewError("");
      setReviewMessage(response.message);
      setFailureResolutionOpen(false);
      setFailureResolutionReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId, token] });
    },
    onError: (error) => setReviewError(error instanceof Error ? error.message : "Unable to resolve the deterministic failure."),
  });

  const stats = useMemo(
    () => [
      { label: "Total profiles", value: profilesQuery.data?.total ?? 0 },
      { label: "Submitted", value: rows.filter((row) => row.status === "submitted").length },
      { label: "Required items", value: rows.reduce((total, row) => total + getRequiredRequirementCount(row), 0) },
    ],
    [profilesQuery.data?.total, rows],
  );

  const openDocument = async (document: { file_url: string; mime_type?: string | null }) => {
    if (!token) {
      setDocumentError("Missing admin session.");
      return;
    }

    setDocumentError("");

    try {
      const blob = await requestApiBlob(document.file_url, {
        token,
        accept: document.mime_type,
      });
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : "Unable to open document.");
    }
  };

  const invalidateKycProfiles = async () => {
    await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-profiles"] });
  };

  const invalidateSelectedKycProfile = async () => {
    await queryClient.invalidateQueries({ queryKey: ["admin", "kyc-profile-detail", selectedUserId] });
  };

  const approveMutation = useMutation({
    mutationFn: async (profile: AdminKycProfile) =>
      requestApi<AdminKycReviewResponse>(`/admin/users/${profile.user_id}/kyc-profile/approve`, {
        method: "POST",
        token,
        body: { review_note: approvalReviewNote.trim() || null,
          ...(profile.applicant_type === "business" && String(profile.metadata?.nium_region).toUpperCase() === "HK"
            && String(profile.metadata?.nium_kyc_type).toLowerCase() === "full"
            ? { applicant_kyc_method: approvalKycMethod } : {}),
        },
      }),
    onSuccess: async (response) => {
      await Promise.all([
        invalidateKycProfiles(),
        invalidateSelectedKycProfile(),
        queryClient.invalidateQueries({ queryKey: ["admin", "kyc-provider-submissions", selectedUserId] }),
      ]);
      setSelectedProfile(response.kyc_profile);
      setReviewError("");
      setReviewMessage(
        response.aml_bypass_reason === "staging_aml_provider_unavailable_bypass"
          ? "AML provider unavailable. Staging bypass applied."
          : response.applicant_kyc?.approved_method === "manual_kyc"
            ? "Approved for Manual KYC. Use Submit Manual KYC to initiate the submission when eligible."
            : "",
      );
    },
    onError: (error) => {
      setReviewMessage("");
      setReviewError(error instanceof Error ? error.message : "Unable to approve KYC/KYB profile.");
    },
  });
  const approvalInFlightRef = useRef(false);
  const submitKycInFlightRef = useRef(false);

  const submitKycMutation = useMutation({
    mutationFn: async ({ profile, idempotencyKey }: { profile: AdminKycProfile; idempotencyKey: string }) =>
      requestApi<AdminManualSubmitKycResponse>(`/admin/users/${profile.user_id}/kyc-profile/submit-kyc`, {
        method: "POST",
        token,
        headers: { "Idempotency-Key": idempotencyKey },
      }),
    onSuccess: async (response) => {
      setSubmitKycResult(response);
      setSubmitKycDialogOpen(false);
      setReviewError("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "kyc-corrections", selectedUserId] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "manual-kyc-resubmission-authorization", selectedUserId] }),
      ]);
    },
    onError: (error) => {
      setSubmitKycResult(null);
      setSubmitKycDialogOpen(false);
      setReviewError(error instanceof Error ? error.message : "Unable to submit KYC to Nium.");
    },
  });

  const submitSelectedKyc = async (profile: AdminKycProfile) => {
    if (submitKycInFlightRef.current || kycSubmissionUnresolved(applicantKyc)) return;

    submitKycInFlightRef.current = true;
    try {
      await submitKycMutation.mutateAsync({
        profile,
        idempotencyKey: globalThis.crypto.randomUUID(),
      });
    } catch {
      // React Query's onError handler owns the safe user-facing diagnostic.
    } finally {
      submitKycInFlightRef.current = false;
    }
  };

  const refreshManualKycStatus = async () => {
    await Promise.all([
      invalidateKycProfiles(), invalidateSelectedKycProfile(),
      queryClient.invalidateQueries({ queryKey: ["admin", "kyc-provider-submissions", selectedUserId] }),
    ]);
  };

  const manualKycMutation = useMutation({
    mutationFn: (profile: AdminKycProfile) => requestApi<AdminApplicantManualKycSubmitResponse>(
      `/admin/users/${profile.user_id}/kyc-profile/submit-manual-kyc`, { method: "POST", token },
    ),
    onSuccess: async (response) => {
      setManualKycResult(response);
      setSubmitKycResult(null);
      setManualKycDialogOpen(false);
      setReviewError("");
      setReviewMessage("");
      await refreshManualKycStatus();
    },
    onError: async (error) => {
      setManualKycResult(null);
      setSubmitKycResult(null);
      setManualKycDialogOpen(false);
      setReviewMessage("");
      setReviewError(error instanceof Error ? error.message : "Unable to confirm Manual KYC. Refresh status before trying again.");
      await refreshManualKycStatus();
    },
  });

  const submitSelectedManualKyc = async (profile: AdminKycProfile) => {
    if (submitKycInFlightRef.current) return;
    submitKycInFlightRef.current = true;
    try {
      await manualKycMutation.mutateAsync(profile);
    } catch {
      // The existing API client and mutation handler own the safe diagnostic.
    } finally {
      submitKycInFlightRef.current = false;
    }
  };

  const approveSelectedProfile = async (profile: AdminKycProfile) => {
    if (approvalInFlightRef.current) return;

    approvalInFlightRef.current = true;
    try {
      await approveMutation.mutateAsync(profile);
    } catch {
      // React Query's onError handler owns the safe user-facing diagnostic.
    } finally {
      approvalInFlightRef.current = false;
    }
  };

  const rejectMutation = useMutation({
    mutationFn: async (profile: AdminKycProfile) =>
      requestApi<AdminKycReviewResponse>(`/admin/users/${profile.user_id}/kyc-profile/reject`, {
        method: "POST",
        token,
        body: {
          rejection_reason: rejectionReason.trim(),
          review_note: rejectionReviewNote.trim() || null,
        },
      }),
    onSuccess: async (response) => {
      await Promise.all([invalidateKycProfiles(), invalidateSelectedKycProfile()]);
      setSelectedProfile(response.kyc_profile);
      setRejectDialogOpen(false);
      setRejectionReason("");
      setRejectionReviewNote("");
      setReviewError("");
    },
    onError: (error) => {
      setReviewError(error instanceof Error ? error.message : "Unable to reject KYC/KYB profile.");
    },
  });

  const amlMutation = useMutation({
    mutationFn: async (profile: AdminKycProfile) =>
      requestApi<{ message?: string; aml_screenings: AdminAmlScreening[] }>(
        `/admin/users/${profile.user_id}/kyc-profile/aml-screenings/run`,
        {
          method: "POST",
          token,
        },
      ),
    onSuccess: async () => {
      await Promise.all([
        invalidateKycProfiles(),
        invalidateSelectedKycProfile(),
        queryClient.invalidateQueries({ queryKey: ["admin", "aml-screenings", selectedUserId] }),
      ]);
      setReviewError("");
    },
    onError: (error) => {
      setReviewError(error instanceof Error ? error.message : "Unable to run AML screening.");
    },
  });

  const closeAmlAction = () => {
    setAmlAction(null);
    setSelectedAmlScreening(null);
    setAmlReviewNote("");
    setAmlActionError("");
  };

  const refreshAmlData = async () => {
    await Promise.all([
      invalidateKycProfiles(),
      invalidateSelectedKycProfile(),
      queryClient.invalidateQueries({ queryKey: ["admin", "aml-screenings", selectedUserId] }),
    ]);
  };

  const amlClearMutation = useMutation({
    mutationFn: (screening: AdminAmlScreening) =>
      clearAdminAmlScreening(screening.id, amlReviewNote.trim() || null, token),
    onSuccess: async () => {
      closeAmlAction();
      await refreshAmlData();
    },
    onError: (error) => {
      setAmlActionError(error instanceof Error ? error.message : "Unable to manually clear AML screening.");
    },
  });

  const amlConfirmMutation = useMutation({
    mutationFn: (screening: AdminAmlScreening) =>
      confirmAdminAmlMatch(screening.id, amlReviewNote.trim() || null, token),
    onSuccess: async () => {
      closeAmlAction();
      await refreshAmlData();
    },
    onError: (error) => {
      setAmlActionError(error instanceof Error ? error.message : "Unable to confirm AML match.");
    },
  });

  const updateRequestInFlightRef = useRef(false);
  const [updateRequestFieldErrors, setUpdateRequestFieldErrors] = useState<Record<string, string[]>>({});

  const requestUpdateMutation = useMutation({
    mutationFn: async ({
      profile,
      target,
      reason,
    }: {
      profile: AdminKycProfile;
      target: UpdateRequestTarget;
      reason: string;
    }) =>
      requestApi<AdminKycReviewResponse>(`/admin/users/${profile.user_id}/kyc-profile/requirements/request-update`, {
        method: "POST",
        token,
        body: {
          existing_requirement_id: target.existing_requirement_id,
          retarget_legacy: target.retarget_legacy,
          key: target.key,
          label: target.label,
          category: target.category,
          requirement_type: target.requirement_type,
          subject_type: target.subject_type ?? null,
          subject_id: target.subject_id ?? null,
          reason: reason.trim(),
          review_note: updateReviewNote.trim() || null,
          metadata: target.metadata ?? {},
        },
      }),
    onSuccess: async (response) => {
      await Promise.all([invalidateKycProfiles(), invalidateSelectedKycProfile()]);
      setSelectedProfile(response.kyc_profile);
      setUpdateRequestDialogOpen(false);
      setUpdateRequestTarget(null);
      setUpdateRequestReason("");
      setUpdateReviewNote("");
      setReviewError("");
    },
    onError: (error) => {
      const apiError = (error && typeof error === "object" ? error : {}) as { status?: number; errors?: Record<string, string[]> };
      setReviewError(apiError.status && apiError.status >= 500 ? "Unable to request a KYC/KYB update. Please retry."
        : error instanceof Error ? error.message : "Unable to request a KYC/KYB update.");
      setUpdateRequestFieldErrors(apiError.errors ?? {});
    },
    onSettled: () => { updateRequestInFlightRef.current = false; },
  });

  const openUpdateRequestDialog = (target: UpdateRequestTarget) => {
    setUpdateRequestTarget(target);
    setUpdateReviewNote("");
    setUpdateRequestFieldErrors({});
    setPersonalRequestKind("existing");
    setRequestPersonId("");
    setUpdateRequestReason("");
    setReviewError("");
    setReviewMessage("");
    setUpdateRequestDialogOpen(true);
  };

  const openPersonalRequest = (legacy?: UpdateRequestTarget) => {
    openUpdateRequestDialog(legacy ?? { key: "new_personal_item", label: "Personal KYC item", category: "related_person", requirement_type: "document" });
    setPersonalRequestKind(legacy?.requirement_type === "related_person" ? "contact" : "document");
    setPersonalDocumentType(typeof legacy?.metadata?.document_type === "string" ? legacy.metadata.document_type
      : ["passport", "identity_document_front", "identity_document_back", "proof_of_address"].includes(legacy?.key ?? "") ? legacy!.key : "proof_of_address");
  };
  const requestPerson = selectedProfile?.related_persons?.find((person) => String(person.id) === requestPersonId);
  const selectedTargetDocument = selectedProfile?.documents?.find((document) => `document:${document.id}` === requestPersonId);
  const companyDocumentType = requestPersonId.startsWith("company:") ? requestPersonId.slice(8) : null;
  const confirmedDocumentTarget: UpdateRequestTarget | null = selectedTargetDocument
    ? { ...documentUpdateTarget(selectedTargetDocument),
        ...(updateRequestTarget?.existing_requirement_id ? { key: updateRequestTarget.key, existing_requirement_id: updateRequestTarget.existing_requirement_id, retarget_legacy: true } : {}) }
    : companyDocumentType && selectedProfile
      ? { key: updateRequestTarget?.key ?? `company_${companyDocumentType}`, label: companyDocumentType.replace(/_/g, " "),
          existing_requirement_id: updateRequestTarget?.existing_requirement_id, retarget_legacy: Boolean(updateRequestTarget?.existing_requirement_id),
          category: "document", requirement_type: "document", subject_type: "profile", subject_id: selectedProfile.id,
          metadata: { document_type: companyDocumentType } }
      : null;
  const effectiveUpdateRequestTarget = personalRequestKind === "existing" ? updateRequestTarget
    : confirmedDocumentTarget ?? (requestPerson ? personalCorrectionTarget(requestPerson, personalRequestKind, updateRequestTarget?.existing_requirement_id ? updateRequestTarget : null, personalDocumentType) : null);

  const selectedRequiredRequirementsBlockApproval = selectedProfile
    ? hasBlockingRequiredRequirements(selectedProfile)
    : false;
  const selectedActiveAmlScreenings =
    selectedProfile?.aml_screenings?.filter(isActiveAmlScreening) ?? [];
  const displayedAmlScreenings = amlScreeningsQuery.data?.data.filter(isActiveAmlScreening) ?? [];
  const hasDisplayableAmlScreenings = selectedActiveAmlScreenings.some(hasConfiguredAmlProvider)
    || displayedAmlScreenings.some(hasConfiguredAmlProvider);
  const selectedAmlMissing = Boolean(selectedProfile) && selectedActiveAmlScreenings.length === 0;
  const selectedBlockingAmlCount = selectedActiveAmlScreenings.filter(
    (screening) => !isAmlClearForApproval(screening.status, screening.compliance_decision),
  ).length;
  const selectedAmlProviderUnavailableBypass =
    selectedActiveAmlScreenings.length > 0 &&
    selectedActiveAmlScreenings.every(
      (screening) =>
        screening.provider === "unconfigured" && screening.result_summary?.error === "provider_failure",
    );
  const selectedAmlApprovalBlocked =
    selectedAmlMissing || (!selectedAmlProviderUnavailableBypass && selectedBlockingAmlCount > 0);
  const isReviewing =
    manualKycMutation.isPending ||
    approveMutation.isPending ||
    rejectMutation.isPending ||
    amlMutation.isPending ||
    amlClearMutation.isPending ||
    amlConfirmMutation.isPending ||
    requestUpdateMutation.isPending;

  const isHkCorporateFull = selectedProfile?.applicant_type === "business"
    && String(selectedProfile.metadata?.nium_region).toUpperCase() === "HK"
    && String(selectedProfile.metadata?.nium_kyc_type).toLowerCase() === "full";
  const manualKycTerminal = manualKycRequiresReview(applicantKyc);
  const canSubmitManualKyc = !!token && profileDetailQuery.data?.permissions?.submit_manual_kyc === true
    && isHkCorporateFull && ["approved", "verified"].includes(selectedProfile?.status ?? "")
    && !manualKycTerminal
    && applicantKyc?.condition !== "reservation_requires_review" && applicantKyc?.condition !== "invalid_approval";

  const openAmlAction = (screening: AdminAmlScreening, action: "confirm" | "clear") => {
    setSelectedAmlScreening(screening);
    setAmlAction(action);
    setAmlReviewNote("");
    setAmlActionError("");
  };

  return (
    <div className="px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
      <Card className="rounded-[28px] border-0 shadow-[0_18px_60px_rgba(15,23,42,0.08)]">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <CardTitle className="text-2xl">KYC/KYB reviews</CardTitle>
            <CardDescription>
              Review customer identity profiles, required documents, related persons, and AML results before provider handoff.
            </CardDescription>
          </div>
          <div className="w-full max-w-xs">
            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value as typeof statusFilter);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-11 rounded-2xl border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-5 grid gap-4 md:grid-cols-3">
            {stats.map((item) => (
              <div key={item.label} className="rounded-3xl border border-slate-200 bg-slate-50 p-5">
                <div className="text-xs uppercase tracking-[0.22em] text-slate-500">{item.label}</div>
                <div className="mt-2 text-2xl font-semibold text-slate-950">{item.value}</div>
              </div>
            ))}
          </div>

          {reviewError && (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {reviewError}
            </div>
          )}

          {reviewMessage && (
            <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              {reviewMessage}
            </div>
          )}

          {profilesQuery.isError && (
            <div role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {profilesQuery.error instanceof Error ? profilesQuery.error.message : "Unable to load KYC/KYB profiles."}
            </div>
          )}

          <div className="space-y-5">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
              <div className="space-y-3 p-3 md:hidden">
                {rows.length > 0 ? rows.map((profile) => {
                  const requiredRequirements = getRequiredRequirementCount(profile);

                  return (
                    <article key={profile.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-950">{getProfileName(profile)}</div>
                          <div className="mt-1 truncate text-xs text-slate-500">
                            {profile.user?.email ?? `User #${profile.user_id}`}
                          </div>
                        </div>
                        <Badge className={statusClassName(displayKycStatus(profile.status))}>
                          {displayKycStatus(profile.status)}
                        </Badge>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                        <DetailItem label="Type" value={profile.applicant_type} />
                        <DetailItem label="Country" value={profile.country_code || profile.registered_country_code || "-"} />
                        <DetailItem label="Nium status" value={profile.provider_status || "-"} />
                        <DetailItem label="Requirements" value={`${requiredRequirements} required`} />
                        <DetailItem label="Documents" value={profile.documents?.length ?? 0} />
                        <DetailItem label="Submitted" value={formatDate(profile.submitted_at)} />
                      </div>
                      <Button
                        className="mt-4 w-full bg-slate-950 text-white hover:bg-slate-800"
                        onClick={() => {
                          setSelectedUserId(profile.user_id);
                          setSelectedProfile(null);
                          setReviewDialogOpen(true);
                        }}
                      >
                        Review customer
                      </Button>
                    </article>
                  );
                }) : (
                  <div className="py-12 text-center text-sm text-slate-500">
                    {profilesQuery.isLoading ? "Loading KYC/KYB profiles..." : "No KYC/KYB profiles found."}
                  </div>
                )}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <Table className="min-w-[840px] table-fixed xl:min-w-0">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[24%]">Customer</TableHead>
                      <TableHead className="w-[9%]">Type</TableHead>
                      <TableHead className="w-[9%]">Country</TableHead>
                      <TableHead className="w-[10%]">Status</TableHead>
                      <TableHead className="w-[10%]">Nium Status</TableHead>
                      <TableHead className="w-[11%]">Requirements</TableHead>
                      <TableHead className="w-[10%]">Documents</TableHead>
                      <TableHead className="w-[14%]">Submitted</TableHead>
                      <TableHead className="w-[10%] text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.length > 0 ? (
                      rows.map((profile) => {
                        const requiredRequirements = getRequiredRequirementCount(profile);

                        return (
                          <TableRow key={profile.id}>
                            <TableCell>
                              <div className="break-words font-medium leading-5 text-slate-900">{getProfileName(profile)}</div>
                              <div className="break-all text-xs leading-5 text-slate-500">
                                {profile.user?.email ?? `User #${profile.user_id}`}
                              </div>
                            </TableCell>
                            <TableCell className="capitalize">{profile.applicant_type}</TableCell>
                            <TableCell>{profile.country_code || profile.registered_country_code || "-"}</TableCell>
                            <TableCell>
                              <Badge className={statusClassName(displayKycStatus(profile.status))}>
                                {displayKycStatus(profile.status)}
                              </Badge>
                            </TableCell>
                            <TableCell className="w-[10%]">
                              <Badge className={`text-xs ${statusClassName(profile.provider_status || "pending")}`}>
                                {profile.provider_status || "-"}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant={requiredRequirements > 0 ? "secondary" : "outline"}>
                                {requiredRequirements} required
                              </Badge>
                            </TableCell>
                            <TableCell>{profile.documents?.length ?? 0}</TableCell>
                            <TableCell className="text-xs leading-5">{formatDate(profile.submitted_at)}</TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                className="bg-slate-950 text-white hover:bg-slate-800"
                                onClick={() => {
                                  setSelectedUserId(profile.user_id);
                                  setSelectedProfile(null);
                                  setReviewDialogOpen(true);
                                }}
                              >
                                Review
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="h-36 text-center text-slate-500">
                          {profilesQuery.isLoading ? "Loading KYC/KYB profiles..." : "No KYC/KYB profiles found."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
              <div>
                Page {profilesQuery.data?.current_page ?? page} of {profilesQuery.data?.last_page ?? 1}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canGoBack}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canGoNext}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>

            <Dialog
              open={reviewDialogOpen}
              onOpenChange={(open) => {
                setReviewDialogOpen(open);
                if (!open) {
                  setSelectedUserId(null);
                  setSelectedProfile(null);
                }
              }}
            >
              <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto rounded-3xl">
                <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-xl">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  KYC/KYB review
                </DialogTitle>
                <DialogDescription>
                  Approval validates KYC and active AML results. Biometric onboarding keeps its existing behavior; Manual KYC requires the separate Submit Manual KYC action.
                </DialogDescription>
              </DialogHeader>
              <div>
                {profileDetailQuery.isLoading ? (
                  <div className="rounded-3xl border border-dashed border-slate-300 py-16 text-center text-slate-500">
                    Loading KYC/KYB detail...
                  </div>
                ) : profileDetailQuery.isError ? (
                  <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {profileDetailQuery.error instanceof Error
                      ? profileDetailQuery.error.message
                      : "Unable to load KYC/KYB detail."}
                  </div>
                ) : selectedProfile ? (
                  <div className="space-y-6">
                    {reviewError && (
                      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                        {reviewError}
                      </div>
                    )}

                    {reviewMessage && (
                      <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                        {reviewMessage}
                      </div>
                    )}

                    {submitKycResult && (
                      <div role="status" className="rounded-2xl border border-cyan-200 bg-cyan-50 p-4 text-sm text-cyan-950">
                        <div className="font-semibold">Manual Nium Submit KYC result</div>
                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          <DetailItem label="KYC status" value={submitKycResult.kyc_status || "-"} />
                          <DetailItem label="KYC mode" value={submitKycResult.kyc_mode || "-"} />
                          <DetailItem label="Nium reference ID" value={submitKycResult.reference_id || "-"} />
                        </div>
                        {submitKycResult.biometric_url && submitKycResult.kyc_mode === "biometric_kyc" && applicantKyc?.approved_method !== "manual_kyc" && applicantKyc?.biometric_url !== null ? (
                          <div className="mt-4 flex flex-wrap items-center gap-3">
                            <Button type="button" size="sm" asChild className="bg-cyan-700 text-white hover:bg-cyan-800">
                              <a href={submitKycResult.biometric_url} target="_blank" rel="noreferrer noopener">
                                <ExternalLink className="h-4 w-4" />
                                Continue KYC
                              </a>
                            </Button>
                          </div>
                        ) : (
                          <div className="mt-4 font-medium">{submitKycResult.kyc_mode === "manual_kyc" || applicantKyc?.approved_method === "manual_kyc"
                            ? "Manual KYC proceeds through compliance review; no Biometric verification link is required."
                            : "Nium did not return a biometric KYC URL."}</div>
                        )}
                      </div>
                    )}

                    {manualKycResult && (
                      <div role="status" className="rounded-2xl border border-cyan-200 bg-cyan-50 p-4 text-sm text-cyan-950">
                        <div className="font-semibold">Manual KYC submission</div>
                        <p className="mt-2">{manualKycResult.message}</p>
                        <DetailItem label="Submission state" value={readableStatus(manualKycResult.state)} />
                      </div>
                    )}

                    {isHkCorporateFull && (
                      <div className="rounded-2xl border border-slate-200 p-4 text-sm">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <DetailItem label="Approved Applicant method" value={readableStatus(applicantKyc?.approved_method)} />
                          <DetailItem label="Provider Applicant mode" value={readableStatus(applicantKyc?.provider_mode)} />
                          <DetailItem label="Current Applicant status" value={readableStatus(applicantKyc?.current_status)} />
                          <DetailItem label="Manual workflow" value={readableStatus(applicantKyc?.workflow_state)} />
                        </div>
                        {manualKycConditionMessage(applicantKyc?.condition) && <p className="mt-3">{manualKycConditionMessage(applicantKyc?.condition)}</p>}
                        {applicantKyc?.document_upload_recovery?.state === "retry_available"
                          && applicantKyc.document_upload_recovery.eligible === true && (
                          <p role="status" className="mt-3">Document upload retry available. Use Submit Manual KYC to resume this approved application. Valid uploaded files will be reused.</p>
                        )}
                        {applicantKyc?.document_upload_recovery?.state === "reconciliation_required" && (
                          <p role="status" className="mt-3">Document upload reconciliation required. The backend must verify upload recovery eligibility before sending another request. Approval and existing documents are preserved.</p>
                        )}
                        {applicantKyc?.document_upload_recovery?.evaluation_allowed === true
                          && applicantKyc.document_upload_recovery.eligible !== true && (
                          <p role="status" className="mt-3">Recovery evaluation available. Use Submit Manual KYC to check this application. The backend checks retained evidence, current approval and document readiness before allowing a controlled retry.</p>
                        )}
                        {applicantKyc?.approved_method !== "manual_kyc" && (
                          <p className="mt-3">Submit Manual KYC explicitly starts a separate Manual operation using the existing internal approval. Previous Biometric approval or submissions do not prevent this action; current eligibility and unresolved submissions are checked by the backend.</p>
                        )}
                        {applicantKyc?.workflow_state === "awaiting_admin_submit" && <p className="mt-3">Approval is complete. Submit Manual KYC explicitly starts the operation and checks provider eligibility.</p>}
                        {manualKycTerminal && ["blocked", "unknown", "submitting", "response_review", "rejected"].includes(applicantKyc?.workflow_state ?? "") && (
                          <p className="mt-3">Review the existing submission before taking further action. No new provider request will be replayed.</p>
                        )}
                      </div>
                    )}

                    <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-lg font-semibold text-slate-950">{getProfileName(selectedProfile)}</div>
                          <div className="text-sm text-slate-500">
                            {selectedProfile.user?.email ?? `User #${selectedProfile.user_id}`}
                          </div>
                        </div>
                        <Badge className={statusClassName(displayKycStatus(selectedProfile.status))}>
                          {displayKycStatus(selectedProfile.status)}
                        </Badge>
                      </div>
                      <div className="mt-4 grid gap-3 text-sm md:grid-cols-2">
                        <DetailItem label="User ID" value={`#${selectedProfile.user_id}`} />
                        <DetailItem label="Email" value={selectedProfile.user?.email || "-"} />
                        <DetailItem label="Phone" value={selectedProfile.user?.phone || "-"} />
                        <DetailItem label="Applicant type" value={selectedProfile.applicant_type} />
                        <DetailItem label="Country" value={selectedProfile.country_code} />
                        <DetailItem label="Submitted" value={formatDate(selectedProfile.submitted_at)} />
                        <DetailItem label="Reviewed" value={formatDate(selectedProfile.reviewed_at)} />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      {correctionsQuery.data?.permissions.request_changes ? (
                        <Button type="button" variant="outline" className="mr-3" onClick={() => setScopedRequestOpen(true)}>Request KYC Update</Button>
                      ) : null}
                      <Select value={correctionStatusFilter} onValueChange={(value) => setCorrectionStatusFilter(value as typeof correctionStatusFilter)}>
                        <SelectTrigger className="w-full sm:w-64" aria-label="Correction status filter"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {correctionStatusOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>

                    {correctionsQuery.isLoading ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Loading applicant corrections...</div>
                    ) : activeCorrection ? (
                      <Section title="Applicant correction review">
                        <div className="rounded-2xl border border-cyan-200 bg-cyan-50 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-cyan-950">Correction version {activeCorrection.correction_version}</div>
                              <div className="mt-1 text-xs text-cyan-800">Submitted {formatDate(activeCorrection.submitted_at)}</div>
                            </div>
                            <Badge className={statusClassName(activeCorrection.status)}>{correctionStatusLabel(activeCorrection.status)}</Badge>
                          </div>
                          {activeCorrection.request_instruction ? <div className="mt-3 rounded-xl bg-white/70 p-3 text-sm text-cyan-950"><span className="font-medium">Admin instruction:</span> {activeCorrection.request_instruction}</div> : null}
                          <Table className="mt-4">
                            <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Approved value</TableHead><TableHead>Proposed value</TableHead></TableRow></TableHeader>
                            <TableBody>
                              {([
                                ["Legal name", "legal_name"],
                                ["First Name (Given Names)", "first_name"],
                                ["Last Name (Surname / Family Name)", "last_name"],
                                ["Date of birth", "date_of_birth"],
                              ] as const).map(([label, field]) => (
                                <TableRow key={field}>
                                  <TableCell className="font-medium">{label}</TableCell>
                                  <TableCell>{activeCorrection.before_values[field] || "-"}</TableCell>
                                  <TableCell className="font-semibold text-cyan-950">{activeCorrection.proposed_values[field] || "-"}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                          {activeCorrection.proposed_documents?.length ? (
                            <div className="mt-4 space-y-2">
                              <div className="text-sm font-semibold">Submitted documents</div>
                              {activeCorrection.proposed_documents.map((document, index) => (
                                <div key={`${document.type}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/70 p-3 text-sm">
                                  <div>
                                    <div>{document.type}: {document.original_name || "Uploaded evidence"}</div>
                                    {document.type === "passport" ? (
                                      <div className="mt-1 space-y-1 text-xs text-slate-600">
                                        <div>Passport number: {document.document_number ? maskSensitiveValue(document.document_number) : "Missing"}</div>
                                        <div>Issuing country: {document.issuing_country_code || "Missing"}</div>
                                        <div>Expiry date: {document.expires_at || "Missing"}</div>
                                      </div>
                                    ) : null}
                                  </div>
                                  {document.file_url ? <Button type="button" variant="link" className="h-auto p-0 text-cyan-700 underline" onClick={() => {
                                    const fileUrl = document.file_url;
                                    if (fileUrl) {
                                      void openDocument({ file_url: fileUrl, mime_type: document.mime_type });
                                    }
                                  }}>Review document</Button> : null}
                                </div>
                              ))}
                            </div>
                          ) : null}
                          {documentError ? <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{documentError}</div> : null}
                          {activeCorrection.review_note ? <div className="mt-3 text-sm text-amber-800">Review note: {activeCorrection.review_note}</div> : null}
                          {activeCorrection.status === "manual_kyc_evidence_approved" ? (
                            <div className="mt-3 space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                              <div>Evidence approved for provider-directed Manual KYC. Proof of Address upload, approval, resubmission authorization and final Submit KYC are separate actions.</div>
                              <div className="rounded-xl border border-amber-200 bg-white p-4">
                                <div className="font-semibold">Applicant Proof of Address</div>
                                <div className="mt-3 grid gap-3 md:grid-cols-2">
                                  <div className="md:col-span-2"><Label htmlFor="proof-address-instruction">Customer upload instruction</Label><Input id="proof-address-instruction" value={proofOfAddressInstruction} onChange={(event) => setProofOfAddressInstruction(event.target.value)} /></div>
                                  <div className="md:col-span-2"><Button type="button" variant="outline" disabled={!proofOfAddressInstruction.trim() || proofOfAddressRequestMutation.isPending} onClick={() => proofOfAddressRequestMutation.mutate()}>Request customer upload</Button></div>
                                </div>
                                {activeCorrection.proof_of_address_documents?.length ? (
                                  <div className="mt-3 space-y-2">
                                    {activeCorrection.proof_of_address_documents.map((document) => (
                                      <div key={document.id} className="rounded-lg border border-slate-200 p-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div><span className="font-medium">{document.original_name || `Document ${document.id}`}</span> · {readableStatus(document.status)}</div>
                                          <Button type="button" variant="link" onClick={() => void openDocument(document)}>Review document</Button>
                                        </div>
                                        <div className="mt-2 grid gap-1 text-xs text-slate-600 md:grid-cols-2">
                                          <div>Issue date: {document.issued_at || "Not recorded"}</div>
                                          <div>Nium File API: {readableStatus(document.nium_file_state || (document.has_nium_file_id ? "file id stored" : "not uploaded"))}</div>
                                          <div>Country: {document.verified_residence_address?.country_code || "Not recorded"}</div>
                                          <div>Approved: {document.approved_at ? formatDate(document.approved_at) : "No"}</div>
                                          <div>Origin: {readableStatus(document.upload_origin || "admin_uploaded")}</div>
                                          <div>Customer country: {document.customer_provided_residence_address?.country_code || "Not provided"}</div>
                                        </div>
                                        {document.status === "pending_admin_review" && correctionsQuery.data?.permissions.approve ? (
                                          <div className="mt-3 space-y-3">
                                            <div className="grid gap-3 md:grid-cols-2"><div><Label>Verified issuer</Label><Input value={proofOfAddressIssuer} onChange={(event) => setProofOfAddressIssuer(event.target.value)} /></div><div><Label>Verified issue date</Label><Input type="date" value={proofOfAddressIssuedAt} onChange={(event) => setProofOfAddressIssuedAt(event.target.value)} /></div><div><Label>Verified address line</Label><Input value={proofOfAddressLine1} onChange={(event) => setProofOfAddressLine1(event.target.value)} /></div><div><Label>Verified city</Label><Input value={proofOfAddressCity} onChange={(event) => setProofOfAddressCity(event.target.value)} /></div><div><Label>Verified postal code</Label><Input value={proofOfAddressPostalCode} onChange={(event) => setProofOfAddressPostalCode(event.target.value)} /></div><div><Label>Verified country code</Label><Input maxLength={2} value={proofOfAddressCountry} onChange={(event) => setProofOfAddressCountry(event.target.value.toUpperCase())} /></div><div className="md:col-span-2"><Label>Audit reason / customer feedback</Label><Input value={proofOfAddressReviewReason} onChange={(event) => setProofOfAddressReviewReason(event.target.value)} /></div></div>
                                            <div className="flex flex-wrap gap-2"><Button type="button" disabled={proofOfAddressApproveMutation.isPending || (document.upload_origin === "customer_uploaded" && (!proofOfAddressReviewReason.trim() || !proofOfAddressLine1.trim() || !proofOfAddressCity.trim() || !proofOfAddressCountry.trim()))} onClick={() => proofOfAddressApproveMutation.mutate(document.id)}>Approve Proof of Address</Button>
                                            {correctionsQuery.data?.permissions.request_changes ? <Button type="button" variant="outline" disabled={!proofOfAddressReviewReason.trim() || proofOfAddressChangesMutation.isPending} onClick={() => proofOfAddressChangesMutation.mutate(document.id)}>Request document changes</Button> : null}</div>
                                          </div>
                                        ) : null}
                                      </div>
                                    ))}
                                  </div>
                                ) : correctionsQuery.data?.permissions.approve ? (
                                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                                    <div className="md:col-span-2"><Label htmlFor="proof-address-file">PDF, JPG or PNG (maximum 20 MB)</Label><Input id="proof-address-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setProofOfAddressFile(event.target.files?.[0] ?? null)} /></div>
                                    <div><Label htmlFor="proof-address-issued">Actual issue date, if shown</Label><Input id="proof-address-issued" type="date" value={proofOfAddressIssuedAt} onChange={(event) => setProofOfAddressIssuedAt(event.target.value)} /></div>
                                    <div><Label htmlFor="proof-address-country">Verified residence country</Label><Input id="proof-address-country" maxLength={2} value={proofOfAddressCountry} onChange={(event) => setProofOfAddressCountry(event.target.value.toUpperCase())} /></div>
                                    <div><Label htmlFor="proof-address-line1">Verified address line, if available</Label><Input id="proof-address-line1" value={proofOfAddressLine1} onChange={(event) => setProofOfAddressLine1(event.target.value)} /></div>
                                    <div><Label htmlFor="proof-address-city">City, if available</Label><Input id="proof-address-city" value={proofOfAddressCity} onChange={(event) => setProofOfAddressCity(event.target.value)} /></div>
                                    <div><Label htmlFor="proof-address-postal">Postal code, if available</Label><Input id="proof-address-postal" value={proofOfAddressPostalCode} onChange={(event) => setProofOfAddressPostalCode(event.target.value)} /></div>
                                    <div className="flex items-end"><Button type="button" disabled={!proofOfAddressFile || proofOfAddressUploadMutation.isPending} onClick={() => proofOfAddressUploadMutation.mutate()}>{proofOfAddressUploadMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Upload for review</Button></div>
                                  </div>
                                ) : <div className="mt-2 text-slate-600">No Proof of Address is attached.</div>}
                              </div>
                              <div className="rounded-xl border border-amber-200 bg-white p-4">
                                <div className="font-semibold">Manual KYC resubmission authorization</div>
                                {resubmissionAuthorizationQuery.data?.authorization ? (
                                  <div className="mt-2 space-y-1 text-sm">
                                    <div>State: {readableStatus(resubmissionAuthorizationQuery.data.authorization.state)}</div>
                                    <div>Outcome: {readableStatus(resubmissionAuthorizationQuery.data.authorization.outcome_state)}</div>
                                    <div>Prior attempt: rejected HTTP 400, log #{resubmissionAuthorizationQuery.data.authorization.prior_attempt.api_request_log_id}</div>
                                  </div>
                                ) : correctionsQuery.data?.permissions.approve
                                  && activeCorrection.proof_of_address_documents?.some((document) => document.status === "approved") ? (
                                  <div className="mt-3 grid gap-3">
                                    <div><Label htmlFor="prior-submit-log">Rejected Submit KYC log ID</Label><Input id="prior-submit-log" inputMode="numeric" value={priorSubmitLogId} onChange={(event) => setPriorSubmitLogId(event.target.value)} /></div>
                                    <div><Label htmlFor="resubmission-reason">Authorization reason</Label><Textarea id="resubmission-reason" value={resubmissionReason} onChange={(event) => setResubmissionReason(event.target.value)} /></div>
                                    <Button type="button" className="w-fit" disabled={!resubmissionReason.trim() || !Number.isInteger(Number(priorSubmitLogId)) || resubmissionAuthorizationMutation.isPending} onClick={() => resubmissionAuthorizationMutation.mutate()}>Authorize one resubmission</Button>
                                  </div>
                                ) : <div className="mt-2 text-slate-600">
                                  {correctionsQuery.data?.permissions.approve
                                    ? "Approve the correction-bound Proof of Address before authorizing resubmission."
                                    : "No resubmission authorization exists."}
                                </div>}
                              </div>
                            </div>
                          ) : null}
                          {activeCorrection.status === "manual_kyc_compliance_review" ? (
                            <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-950">
                              Waiting for Nium Compliance review. Notify Su for provider review. Customer identity fields have not been updated by this submission.
                              {resubmissionAuthorizationQuery.data?.authorization ? (
                                <div className="mt-2">Resubmission authorization: {readableStatus(resubmissionAuthorizationQuery.data.authorization.state)} · Outcome: {readableStatus(resubmissionAuthorizationQuery.data.authorization.outcome_state)}</div>
                              ) : null}
                            </div>
                          ) : null}
                          {activeCorrection.sync ? (
                            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                              <div className="font-semibold text-slate-900">Nium synchronization</div>
                              <div className="mt-1 text-slate-600">Status: {readableStatus(activeCorrection.sync.status || "not_started")}</div>
                              {activeCorrection.sync.reason ? <div className="mt-1 text-amber-700">{activeCorrection.sync.reason}</div> : null}
                              {activeCorrection.sync.request_fingerprint ? <div className="mt-1 font-mono text-xs text-slate-500">Request fingerprint: {activeCorrection.sync.request_fingerprint}</div> : null}
                              {activeCorrection.sync.verification ? (
                                <div className="mt-2 grid gap-1 md:grid-cols-2">
                                  {Object.entries(activeCorrection.sync.verification.checks).map(([check, passed]) => (
                                    <div key={check} className={passed ? "text-emerald-700" : "text-red-700"}>
                                      {readableStatus(check)}: {passed ? "Verified" : "Mismatch"}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                              {correctionsQuery.data?.permissions.sync && activeCorrection.sync.can_sync ? (
                                <Button className="mt-3" type="button" disabled={correctionSyncMutation.isPending} onClick={() => correctionSyncMutation.mutate({ correction: activeCorrection, action: "sync" })}>
                                  {correctionSyncMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                  Sync approved correction
                                </Button>
                              ) : null}
                              {correctionsQuery.data?.permissions.sync && activeCorrection.sync.can_reconcile ? (
                                <Button className="mt-3" variant="outline" type="button" disabled={correctionSyncMutation.isPending} onClick={() => correctionSyncMutation.mutate({ correction: activeCorrection, action: "reconcile" })}>
                                  Reconcile with Nium GET
                                </Button>
                              ) : null}
                              {correctionsQuery.data?.permissions.sync && activeCorrection.sync.can_resolve_failure ? (
                                <Button className="mt-3" variant="outline" type="button" disabled={failureResolutionMutation.isPending} onClick={() => setFailureResolutionOpen(true)}>
                                  Close deterministic failure
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                          {activeCorrection.status === "submitted" ? (
                            <div className="mt-4 flex flex-wrap gap-3">
                              {correctionsQuery.data?.permissions.approve && activeCorrection.review_capability?.can_approve ? (
                                <Button
                                  type="button"
                                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                                  disabled={correctionReviewMutation.isPending}
                                  onClick={() => correctionReviewMutation.mutate({ correction: activeCorrection, action: "approve" })}
                                >Approve correction</Button>
                              ) : null}
                              {activeCorrection.review_capability?.reason ? <div className="text-sm text-amber-800">Approval unavailable: {activeCorrection.review_capability.reason}</div> : null}
                              {correctionsQuery.data?.permissions.request_changes ? (
                                <Button type="button" variant="outline" disabled={correctionReviewMutation.isPending} onClick={() => setCorrectionChangesOpen(true)}>
                                  Request correction changes
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </Section>
                    ) : null}

                    <Section title="Profile information">
                      <div className="mb-3 flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-full border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                          onClick={() => openUpdateRequestDialog(profileUpdateTarget(selectedProfile))}
                        >
                          Request profile update
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => openPersonalRequest()}>
                          Request personal item
                        </Button>
                      </div>
                      <div className="grid gap-3 text-sm md:grid-cols-2">
                        <DetailItem label="Legal name" value={selectedProfile.legal_name} />
                        <DetailItem label="Date of birth" value={formatDateOnly(selectedProfile.date_of_birth)} />
                        <DetailItem label="Nationality" value={selectedProfile.nationality_country_code || "-"} />
                        <DetailItem label="Residence" value={selectedProfile.residence_country_code || "-"} />
                        {selectedProfile.applicant_type === "business" && (
                          <>
                            <DetailItem label="Business name" value={selectedProfile.business_name || "-"} />
                            <DetailItem
                              label="Registration no."
                              value={selectedProfile.business_registration_number || "-"}
                            />
                            <DetailItem label="Tax ID" value={maskSensitiveValue(selectedProfile.tax_id)} />
                            <DetailItem label="Registered country" value={selectedProfile.registered_country_code || "-"} />
                            <DetailItem label="Business website" value={String(selectedProfile.metadata?.business_website ?? "").trim() || "-"} />
                            <DetailItem label="Business activity" value={String(selectedProfile.metadata?.business_activity ?? "").trim() || "-"} />
                          </>
                        )}
                        <DetailItem
                          label="Address"
                          value={[
                            selectedProfile.address_line1,
                            selectedProfile.city,
                            selectedProfile.state,
                            selectedProfile.postal_code,
                            selectedProfile.country_code,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        />
                      </div>
                    </Section>

                    <Section title="Requirements">
                      <div className="space-y-2">
                        {selectedProfile.requirements?.length ? (
                          selectedProfile.requirements.map((requirement) => {
                            const resubmittedAt =
                              typeof requirement.metadata?.resubmitted_at === "string"
                                ? requirement.metadata.resubmitted_at
                                : "";
                            const resubmissionNote =
                              typeof requirement.metadata?.resubmission_note === "string"
                                ? requirement.metadata.resubmission_note
                                : "";

                            return (
                              <div
                                key={requirement.key}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3 text-sm"
                              >
                                <div>
                                  <div className="font-medium text-slate-900">{requirement.label}</div>
                                  <div className="text-xs text-slate-500">
                                    {requirement.applicability?.reason}
                                    {requirement.metadata?.related_person_name ? ` · ${String(requirement.metadata.related_person_name)}` : ""}
                                    {requirement.metadata?.relationship_type ? ` · ${String(requirement.metadata.relationship_type)}` : ""}
                                    {requirement.metadata?.document_type ? ` · ${String(requirement.metadata.document_type)}` : ""}
                                    {Array.isArray(requirement.metadata?.requested_fields) ? ` · ${requirement.metadata.requested_fields.join(", ")}` : ""}
                                  </div>
                                  {requirement.rejection_reason && (
                                    <div className="text-xs text-red-600">{requirement.rejection_reason}</div>
                                  )}
                                  {resubmittedAt && (
                                    <div className="mt-1 text-xs font-medium text-emerald-700">
                                      Resubmitted {formatDate(resubmittedAt)}
                                    </div>
                                  )}
                                  {resubmissionNote && (
                                    <div className="mt-1 text-xs text-slate-500">Customer note: {resubmissionNote}</div>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge className={statusClassName(requirement.status)}>{requirement.status}</Badge>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-full border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                                    onClick={() => requirement.applicability?.retargetable
                                      ? openPersonalRequest(requirementUpdateTarget(requirement))
                                      : openUpdateRequestDialog(requirementUpdateTarget(requirement))}
                                  >
                                    {requirement.applicability?.retargetable ? "Correct request target" : "Request update"}
                                  </Button>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-sm text-slate-500">No requirements recorded.</div>
                        )}
                      </div>
                    </Section>

                    <Section title="Documents">
                      <div className="space-y-2">
                        {documentError && (
                          <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                            {documentError}
                          </div>
                        )}
                        {selectedProfile.documents?.length ? (
                          selectedProfile.documents.map((document) => (
                            <div
                              key={document.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3 text-sm"
                            >
                              <div>
                                <div className="font-medium text-slate-900">{document.type}</div>
                                <div className="mt-1 break-all text-xs text-slate-500">
                                  {document.original_name || "Stored KYC evidence"}
                                </div>
                                {document.document_number && (
                                  <div className="mt-1 text-xs text-slate-500">
                                    Document no. {maskSensitiveValue(document.document_number)}
                                  </div>
                                )}
                                {document.metadata?.resubmission_requirement_key && (
                                  <div className="mt-1 text-xs font-medium text-emerald-700">
                                    Resubmitted for {formatMetadataValue(document.metadata.resubmission_requirement_key)}
                                  </div>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="mt-2 rounded-full"
                                  onClick={() => void openDocument(document)}
                                >
                                  Open document
                                </Button>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge className={statusClassName(document.status)}>{document.status}</Badge>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="rounded-full border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                                  onClick={() => openUpdateRequestDialog(documentUpdateTarget(document))}
                                >
                                  Request resend
                                </Button>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-sm text-slate-500">No documents submitted.</div>
                        )}
                      </div>
                    </Section>

                    <Section title="Related persons">
                      <div className="space-y-2">
                        {selectedProfile.related_persons?.length ? (
                          selectedProfile.related_persons.map((person) => (
                            <div key={person.id} className="rounded-2xl border border-slate-200 p-3 text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-medium text-slate-900">{person.legal_name}</div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge className={statusClassName(person.status)}>{person.status}</Badge>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-full border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                                    onClick={() => openUpdateRequestDialog(relatedPersonUpdateTarget(person))}
                                  >
                                    Request update
                                  </Button>
                                </div>
                              </div>
                              <div className="mt-2 grid gap-2 text-slate-600 md:grid-cols-2">
                                <DetailItem label="Role" value={person.relationship_type} />
                                <DetailItem label="Mobile phone" value={String(person.metadata?.phone ?? "-")} />
                                <DetailItem label="Mobile country code" value={String(person.metadata?.mobile_country_code ?? "-")} />
                                <DetailItem label="Ownership" value={formatPercent(person.ownership_percentage)} />
                                <DetailItem label="Country" value={person.country_code || "-"} />
                                <DetailItem label="DOB" value={formatDateOnly(person.date_of_birth)} />
                              </div>
                              {person.documents?.length ? (
                                <div className="mt-3 space-y-2">
                                  <div className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                                    Documents
                                  </div>
                                  {person.documents.map((document) => (
                                    <div
                                      key={document.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                                    >
                                      <div>
                                        <div className="font-medium text-slate-900">{document.type}</div>
                                        <div className="break-all text-xs text-slate-500">
                                          {document.original_name || "Stored related-person evidence"}
                                        </div>
                                        {document.document_number && (
                                          <div className="text-xs text-slate-500">
                                            Document no. {maskSensitiveValue(document.document_number)}
                                          </div>
                                        )}
                                        {document.metadata?.resubmission_requirement_key && (
                                          <div className="text-xs font-medium text-emerald-700">
                                            Resubmitted for {formatMetadataValue(document.metadata.resubmission_requirement_key)}
                                          </div>
                                        )}
                                      </div>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="rounded-full"
                                        onClick={() => void openDocument(document)}
                                      >
                                        Open
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="rounded-full border-amber-200 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                                        onClick={() => openUpdateRequestDialog(documentUpdateTarget(document, person))}
                                      >
                                        Request resend
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ))
                        ) : (
                          <div className="text-sm text-slate-500">No related persons submitted.</div>
                        )}
                      </div>
                    </Section>

                    <Section title="Company directors">
                      <div className="space-y-2">
                        {selectedProfile.company_directors?.length ? (
                          selectedProfile.company_directors.map((director) => (
                            <div key={director.id} className="rounded-2xl border border-slate-200 p-3 text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-medium text-slate-900">{director.legal_name}</div>
                                <Badge className={statusClassName(director.status || "submitted")}>
                                  {director.status || "-"}
                                </Badge>
                              </div>
                              <div className="mt-2 grid gap-2 text-slate-600 md:grid-cols-2">
                                <DetailItem label="Position" value={director.position || "-"} />
                                <DetailItem label="DOB" value={formatDateOnly(director.date_of_birth)} />
                                <DetailItem label="Nationality" value={director.nationality_country_code || "-"} />
                                <DetailItem label="Residence country" value={director.residence_country_code || "-"} />
                                <DetailItem label="Country" value={director.country_code || "-"} />
                                <DetailItem label="Address" value={formatDirectorAddress(director)} />
                              </div>
                              {director.documents?.length ? (
                                <div className="mt-3 space-y-2">
                                  <div className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                                    Documents
                                  </div>
                                  {director.documents.map((document) => (
                                    <div
                                      key={document.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                                    >
                                      <div>
                                        <div className="font-medium text-slate-900">{document.type}</div>
                                        <div className="break-all text-xs text-slate-500">
                                          {document.original_name || "Stored company-director evidence"}
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Badge className={statusClassName(document.status)}>{document.status}</Badge>
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="rounded-full"
                                          onClick={() => void openDocument(document)}
                                        >
                                          Open
                                        </Button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ))
                        ) : (
                          <div className="text-sm text-slate-500">No company directors submitted.</div>
                        )}
                      </div>
                    </Section>

                    {hasDisplayableAmlScreenings ? <Section title="AML screenings">
                      {amlScreeningsQuery.isLoading ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                          Loading AML screenings...
                        </div>
                      ) : amlScreeningsQuery.isError ? (
                        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                          {amlScreeningsQuery.error instanceof Error
                            ? amlScreeningsQuery.error.message
                            : "Unable to load AML screenings."}
                        </div>
                      ) : displayedAmlScreenings.length ? (
                        <div className="space-y-3">
                          {displayedAmlScreenings.map((screening) => (
                            <div key={screening.id} className="rounded-2xl border border-slate-200 p-3 text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="font-medium text-slate-900">AML screening</div>
                                  <div className="text-xs text-slate-500">{screening.subject_role}</div>
                                </div>
                                <Badge className={statusClassName(screening.status)}>{screening.status}</Badge>
                              </div>
                              <div className="mt-3 grid gap-3 text-slate-600 md:grid-cols-2 lg:grid-cols-3">
                                <DetailItem label="Screening status" value={screening.status} />
                                <DetailItem label="Provider" value={screening.screening_provider} />
                                <DetailItem label="Created" value={formatDate(screening.created_at)} />
                                <DetailItem label="Completed" value={formatDate(screening.screened_at)} />
                                <DetailItem label="Review status" value={screening.status} />
                                <DetailItem
                                  label="Reviewer"
                                  value={screening.reviewed_by?.full_name || screening.reviewed_by?.email || "-"}
                                />
                              </div>
                              <div className="mt-3 space-y-2">
                                {screening.matches?.length ? (
                                  screening.matches.map((match) => (
                                    <div key={match.id} className="grid gap-2 rounded-xl bg-slate-50 p-3 text-slate-600 md:grid-cols-3">
                                      <DetailItem label="Match status" value={match.status} />
                                      <DetailItem label="Match type" value={match.list_type} />
                                      <DetailItem label="Match score" value={match.score ?? "-"} />
                                    </div>
                                  ))
                                ) : (
                                  <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">No AML matches found.</div>
                                )}
                              </div>
                              {screening.review_note ? (
                                <div className="mt-2 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">
                                  Review note: {screening.review_note}
                                </div>
                              ) : null}
                              <div className="mt-3 flex flex-wrap gap-2">
                                {isAmlClearForApproval(screening.status, screening.compliance_decision) ? (
                                  <div className="text-xs font-medium text-emerald-700">AML cleared automatically</div>
                                ) : null}
                                {requiresManualAmlReview(screening.status, screening.compliance_decision) ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="rounded-full border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                                      disabled={isReviewing}
                                      onClick={() => openAmlAction(screening, "clear")}
                                    >
                                      Clear AML
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="rounded-full border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                      disabled={isReviewing}
                                      onClick={() => openAmlAction(screening, "confirm")}
                                    >
                                      Confirm AML Match
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                          No AML screenings found.
                        </div>
                      )}
                    </Section> : null}

                    <Section title="Corporate RFI">
                      {selectedUserId ? <CorporateRfiPanel userId={selectedUserId} token={token} customerName={selectedProfile.business_name || selectedProfile.legal_name} /> : null}
                    </Section>

                    <Section title="Nium submission">
                      {profileDetailQuery.data?.biometric_kyc && applicantKyc?.approved_method !== "manual_kyc" && applicantKyc?.biometric_url !== null ? (
                        <div className="mb-4 rounded-2xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-emerald-50 p-4 text-sm text-slate-900">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">Identity verification</div>
                              <div className="mt-1 text-base font-semibold">Biometric KYC</div>
                              <div className="mt-2 flex items-center gap-2 text-slate-600">
                                <span>Current status</span>
                                <Badge className={statusClassName(profileDetailQuery.data.biometric_kyc.status)}>
                                  {readableStatus(profileDetailQuery.data.biometric_kyc.status)}
                                </Badge>
                              </div>
                            </div>
                            <Button type="button" asChild className="w-full bg-cyan-700 text-white hover:bg-cyan-800 sm:w-auto">
                              <a
                                href={profileDetailQuery.data.biometric_kyc.url}
                                target="_blank"
                                rel="noreferrer noopener"
                              >
                                <ExternalLink className="h-4 w-4" />
                                Open Biometric KYC
                              </a>
                            </Button>
                          </div>
                        </div>
                      ) : null}
                      {providerSubmissionsQuery.isLoading ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                          Loading Nium submission status...
                        </div>
                      ) : providerSubmissionsQuery.isError ? (
                        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                          {providerSubmissionsQuery.error instanceof Error
                            ? providerSubmissionsQuery.error.message
                            : "Unable to load Nium submission status."}
                        </div>
                      ) : providerSubmissionsQuery.data?.data.length ? (
                        <div className="space-y-3">
                          {providerSubmissionsQuery.data.data.map((submission) => {
                            const presentation = kycSubmissionPresentation(submission,
                              submission.kyc_profile_id === selectedProfile.id ? applicantKyc : null);
                            return (
                              <div key={submission.id} className="rounded-2xl border border-slate-200 p-4 text-sm">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex items-center gap-2">
                                    <Building2 className="h-4 w-4 text-slate-500" />
                                    <div className="font-semibold text-slate-900">
                                      {submission.provider?.name || "Provider unavailable"}
                                    </div>
                                  </div>
                                  <Badge className={statusClassName(presentation.badgeStatus)}>{presentation.submissionStatus}</Badge>
                                </div>
                                <div className="mt-4 grid gap-3 text-slate-600 md:grid-cols-2 lg:grid-cols-3">
                                  <DetailItem label="Submission status" value={presentation.submissionStatus} />
                                  <DetailItem label="Provider account status" value={presentation.accountStatus} />
                                  <DetailItem label="Customer onboarding submitted" value={formatDate(presentation.onboardingSubmittedAt)} />
                                </div>
                                {submission.failure_reason ? (
                                  <div className="mt-3 rounded-xl border border-red-100 bg-red-50 p-3 text-red-700">
                                    Failure reason: {submission.failure_reason}
                                  </div>
                                ) : null}
                                {submission.review_note ? (
                                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-slate-600">
                                    Review note: {submission.review_note}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                          No Nium submission has been prepared yet.
                        </div>
                      )}
                    </Section>

                    <div className="space-y-2">
                      <Label htmlFor="approval-review-note">Approval review note</Label>
                      <Textarea
                        id="approval-review-note"
                        value={approvalReviewNote}
                        onChange={(event) => setApprovalReviewNote(event.target.value)}
                        placeholder="Optional internal note"
                        className="min-h-24 rounded-2xl border-slate-200"
                      />
                    </div>

                    {isHkCorporateFull && (
                      <div className="space-y-2">
                        <Label htmlFor="applicant-kyc-method">Applicant KYC method for approval</Label>
                        <Select value={approvalKycMethod}
                          onValueChange={(value: "biometric_kyc" | "manual_kyc") => setApprovalKycMethod(value)}
                          disabled={isReviewing || submitKycMutation.isPending || !!applicantKyc?.approved_method || ["approved", "verified"].includes(selectedProfile.status)}>
                          <SelectTrigger id="applicant-kyc-method" className="rounded-2xl"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="biometric_kyc">Biometric KYC</SelectItem>
                            <SelectItem value="manual_kyc">Manual KYC</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-sm text-slate-500">Manual approval waits for Submit Manual KYC. Method changes after onboarding starts require review.</p>
                      </div>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-2xl"
                        disabled={isReviewing}
                        onClick={() => void amlMutation.mutateAsync(selectedProfile)}
                      >
                        <RefreshCcw className="h-4 w-4" />
                        Run AML
                      </Button>
                      <Button
                        type="button"
                        className="rounded-2xl bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                        disabled={isReviewing || selectedRequiredRequirementsBlockApproval || selectedAmlApprovalBlocked}
                        onClick={() => void approveSelectedProfile(selectedProfile)}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-2xl border-cyan-300 text-cyan-800 hover:bg-cyan-50"
                        disabled={isReviewing || submitKycMutation.isPending || kycSubmissionUnresolved(applicantKyc)}
                        onClick={() => setSubmitKycDialogOpen(true)}
                      >
                        {submitKycMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        Submit KYC
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-2xl border-cyan-300 text-cyan-800 hover:bg-cyan-50"
                        disabled={!canSubmitManualKyc || isReviewing || submitKycMutation.isPending}
                        onClick={() => setManualKycDialogOpen(true)}
                      >
                        {manualKycMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        Submit Manual KYC
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-2xl border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                        disabled={isReviewing}
                        onClick={() => setRejectDialogOpen(true)}
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>

                    {selectedRequiredRequirementsBlockApproval && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                        Submit all required KYC requirements before approving this profile.
                        <ul className="mt-1 list-disc pl-4">
                          {selectedProfile.requirement_policy?.blockers.map((reason, index) => <li key={index}>{reason}</li>)}
                          {!selectedProfile.requirement_policy && <li>Refresh the profile to confirm the requirement policy.</li>}
                        </ul>
                      </div>
                    )}

                    {selectedAmlApprovalBlocked && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                        {selectedAmlMissing
                          ? "Run AML screening before approving this profile."
                          : "Clear or manually clear all active AML screenings before approving this profile."}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-3xl border border-dashed border-slate-300 py-16 text-center text-slate-500">
                    Select a KYC/KYB profile to review.
                  </div>
                )}
              </div>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>

      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Reject KYC/KYB profile</DialogTitle>
            <DialogDescription>
              Give the customer a clear reason so the profile can be corrected and resubmitted.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="rejection-reason">Rejection reason</Label>
            <Textarea
              id="rejection-reason"
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              placeholder="Missing document, mismatch, expired document..."
              className="min-h-28 rounded-2xl border-slate-200"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rejection-review-note">Internal review note</Label>
            <Textarea
              id="rejection-review-note"
              value={rejectionReviewNote}
              onChange={(event) => setRejectionReviewNote(event.target.value)}
              placeholder="Optional note retained with this rejection"
              className="min-h-24 rounded-2xl border-slate-200"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={!selectedProfile || !rejectionReason.trim() || rejectMutation.isPending}
              onClick={() => selectedProfile && void rejectMutation.mutateAsync(selectedProfile)}
            >
              Reject profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={submitKycDialogOpen} onOpenChange={setSubmitKycDialogOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Submit KYC to Nium?</DialogTitle>
            <DialogDescription>
              This sends a new Submit KYC request for the customer&apos;s existing Nium account. It does not approve the profile or create another Nium customer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={submitKycMutation.isPending} onClick={() => setSubmitKycDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-cyan-700 text-white hover:bg-cyan-800"
              disabled={!selectedProfile || submitKycMutation.isPending || kycSubmissionUnresolved(applicantKyc)}
              onClick={() => selectedProfile && void submitSelectedKyc(selectedProfile)}
            >
              {submitKycMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Confirm Submit KYC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={manualKycDialogOpen} onOpenChange={setManualKycDialogOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Submit Manual KYC to Nium?</DialogTitle>
            <DialogDescription>
              Start the independent Manual Applicant operation using the existing approval and documents. Nium eligibility and verified available files are required. This does not switch an active Biometric session or approve KYC at Nium.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={manualKycMutation.isPending} onClick={() => setManualKycDialogOpen(false)}>Cancel</Button>
            <Button type="button" className="bg-cyan-700 text-white hover:bg-cyan-800"
              disabled={!selectedProfile || !canSubmitManualKyc || isReviewing || submitKycMutation.isPending}
              onClick={() => selectedProfile && void submitSelectedManualKyc(selectedProfile)}>
              {manualKycMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Confirm Submit Manual KYC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={correctionChangesOpen}
        onOpenChange={(open) => {
          setCorrectionChangesOpen(open);
          if (!open) setCorrectionChangesReason("");
        }}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Request correction changes</DialogTitle>
            <DialogDescription>Explain what must be corrected before this applicant change can be approved.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="correction-changes-reason">Reason sent to customer</Label>
            <Textarea id="correction-changes-reason" value={correctionChangesReason} onChange={(event) => setCorrectionChangesReason(event.target.value)} className="min-h-28" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCorrectionChangesOpen(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={!activeCorrection || !correctionChangesReason.trim() || correctionReviewMutation.isPending}
              onClick={() => activeCorrection && correctionReviewMutation.mutate({ correction: activeCorrection, action: "request-changes", reason: correctionChangesReason.trim() })}
            >Send request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={amlAction !== null}
        onOpenChange={(open) => {
          if (!open) closeAmlAction();
        }}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>{amlAction === "confirm" ? "Confirm AML match" : "Clear AML screening"}</DialogTitle>
            <DialogDescription>
              {amlAction === "confirm"
                ? "Confirm that the potential AML match is a true match. This decision affects KYC eligibility."
                : "Confirm that this screening has been reviewed and can be manually cleared. The backend remains authoritative."}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Current status</div>
            <div className="mt-1 font-semibold text-slate-900">{selectedAmlScreening?.status || "-"}</div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="aml-review-note">Review note</Label>
            <Textarea
              id="aml-review-note"
              value={amlReviewNote}
              onChange={(event) => setAmlReviewNote(event.target.value)}
              placeholder="Optional internal review note"
              className="min-h-24 rounded-2xl border-slate-200"
            />
          </div>
          {amlActionError ? (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {amlActionError}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeAmlAction}>Cancel</Button>
            <Button
              type="button"
              className={amlAction === "confirm" ? "bg-red-600 text-white hover:bg-red-700" : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"}
              disabled={!selectedAmlScreening || amlClearMutation.isPending || amlConfirmMutation.isPending}
              onClick={() => {
                if (!selectedAmlScreening) return;
                if (amlAction === "confirm") amlConfirmMutation.mutate(selectedAmlScreening);
                if (amlAction === "clear") amlClearMutation.mutate(selectedAmlScreening);
              }}
            >
              {amlAction === "confirm" ? "Confirm AML match" : "Confirm AML clear"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={updateRequestDialogOpen}
        onOpenChange={(open) => {
          if (updateRequestInFlightRef.current || requestUpdateMutation.isPending) return;
          setUpdateRequestDialogOpen(open);
          if (!open) {
            setUpdateRequestTarget(null);
            setUpdateRequestReason("");
          }
        }}
      >
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Request customer update</DialogTitle>
            <DialogDescription>
              Ask the customer to correct or resend this specific KYC/KYB item.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">Requested item</div>
              <div className="mt-1 font-semibold">{effectiveUpdateRequestTarget?.label || "Select the person and requested item"}</div>
            </div>
            {personalRequestKind !== "existing" && (
              <div className="space-y-3">
                {updateRequestTarget?.existing_requirement_id && (
                  <p className="text-sm text-amber-800">This explicitly repairs the unresolved legacy request and preserves its ID and history.</p>
                )}
                <Label htmlFor="request-related-person">Exact correction target</Label>
                <select id="request-related-person" className="w-full rounded-xl border p-2" value={requestPersonId} onChange={(event) => setRequestPersonId(event.target.value)}>
                  <option value="">Select the exact subject or existing document</option>
                  {personalRequestKind === "document" && selectedProfile?.documents?.map((document) => <option key={`document:${document.id}`} value={`document:${document.id}`}>Existing {document.type} (document #{document.id}{document.kyc_related_person_id ? `, person #${document.kyc_related_person_id}` : ", company"})</option>)}
                  {personalRequestKind === "document" && selectedProfile?.applicant_type === "business" && ["proof_of_business_address", "business_registration", "certificate_of_incorporation", "ownership_structure", "account_opening_application_form"].map((type) => <option key={type} value={`company:${type}`}>Company — {type.replace(/_/g, " ")} (missing document)</option>)}
                  {selectedProfile?.related_persons?.map((person) => (
                    <option key={person.id} value={person.id}>{person.legal_name} ({person.relationship_type}, #{person.id})</option>
                  ))}
                </select>
                <Label htmlFor="personal-request-kind">Requested item</Label>
                <select id="personal-request-kind" className="w-full rounded-xl border p-2" value={personalRequestKind} disabled={Boolean(updateRequestTarget?.existing_requirement_id)} onChange={(event) => setPersonalRequestKind(event.target.value as "document" | "contact")}>
                  <option value="document">Personal Proof of Address</option>
                  <option value="contact">Mobile phone and country code</option>
                </select>
                {personalRequestKind === "document" && !confirmedDocumentTarget && <>
                  <Label htmlFor="personal-document-type">Personal document type</Label>
                  <select id="personal-document-type" className="w-full rounded-xl border p-2" value={personalDocumentType} onChange={(event) => setPersonalDocumentType(event.target.value)}>
                    {["proof_of_address", "passport", "identity_document", "identity_document_front", "identity_document_back", "passport_front", "passport_back", "national_id", "national_id_front", "national_id_back", "driver_license", "driver_license_front", "driver_license_back", "authorized_representative_identity_document", "beneficial_owner_identity_document", "ubo_identity_document"].map((type) => <option key={type} value={type}>{type === "proof_of_address" ? "Personal Proof of Address" : type.replace(/_/g, " ")}</option>)}
                  </select>
                </>}
                {personalRequestKind === "contact" && <p className="text-xs">Requested fields: metadata.phone, metadata.mobile_country_code</p>}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="update-request-reason">Reason sent to customer</Label>
              <Textarea
                id="update-request-reason"
                value={updateRequestReason}
                onChange={(event) => setUpdateRequestReason(event.target.value)}
                placeholder="Explain what is inaccurate, missing, unclear, expired, or must be resent."
                className="min-h-32 rounded-2xl border-slate-200"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="update-review-note">Internal review note</Label>
              <Textarea
                id="update-review-note"
                value={updateReviewNote}
                onChange={(event) => setUpdateReviewNote(event.target.value)}
                placeholder="Optional internal context for this request"
                className="min-h-24 rounded-2xl border-slate-200"
              />
            </div>
          </div>
          {reviewError && <p role="alert" className="text-sm text-red-700">{reviewError}</p>}
          {Object.entries(updateRequestFieldErrors).filter(([field]) => ["target", "reason", "review_note", "subject_id", "metadata.document_type", "retarget_legacy"].includes(field)).map(([field, errors]) =>
            <p key={field} role="alert" className="text-sm text-red-700">{field === "reason" ? "Reason" : field === "review_note" ? "Review note" : "Correction target"}: {errors.join(" ")}</p>)}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={requestUpdateMutation.isPending} onClick={() => setUpdateRequestDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-amber-500 text-slate-950 hover:bg-amber-400"
              disabled={
                !selectedProfile ||
                !effectiveUpdateRequestTarget ||
                !updateRequestReason.trim() ||
                requestUpdateMutation.isPending
              }
              onClick={() => {
                if (!selectedProfile || !effectiveUpdateRequestTarget || updateRequestInFlightRef.current) return;
                updateRequestInFlightRef.current = true;
                setReviewError("");
                setUpdateRequestFieldErrors({});
                requestUpdateMutation.mutate({ profile: selectedProfile, target: effectiveUpdateRequestTarget, reason: updateRequestReason });
              }}
            >
              Send update request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={failureResolutionOpen} onOpenChange={setFailureResolutionOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Close deterministic Nium failure</DialogTitle>
            <DialogDescription>
              This only closes a confirmed 4xx attempt and returns the correction to the customer. It does not send another PUT.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="failure-resolution-reason">Reason sent to customer</Label>
            <Textarea
              id="failure-resolution-reason"
              value={failureResolutionReason}
              onChange={(event) => setFailureResolutionReason(event.target.value)}
              placeholder="Explain what must be corrected before a new version is submitted."
              className="min-h-28"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFailureResolutionOpen(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={!activeCorrection || !failureResolutionReason.trim() || failureResolutionMutation.isPending}
              onClick={() => activeCorrection && failureResolutionMutation.mutate({ correction: activeCorrection, reason: failureResolutionReason.trim() })}
            >Return for new correction</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={scopedRequestOpen} onOpenChange={setScopedRequestOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader><DialogTitle>Request KYC Update</DialogTitle><DialogDescription>Corporate HK applicant only. The approved KYC record is not changed.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="text-sm font-medium">Applicant fields</div>
            {([['legal_name','Legal name'],['first_name','First Name (Given Names)'],['last_name','Last Name (Surname)'],['date_of_birth','Date of birth']] as const).map(([field,label]) => (
              <label key={field} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scopedRequestFields.includes(field)} onChange={(event) => setScopedRequestFields((current) => event.target.checked ? [...current, field] : current.filter((value) => value !== field))} />{label}</label>
            ))}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={scopedRequestPassport} onChange={(event) => setScopedRequestPassport(event.target.checked)} />Passport document (required)</label>
            <Label htmlFor="scoped-request-instruction">Instructions to customer</Label>
            <Textarea id="scoped-request-instruction" value={scopedRequestInstruction} onChange={(event) => setScopedRequestInstruction(event.target.value)} />
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setScopedRequestOpen(false)}>Cancel</Button><Button disabled={scopedRequestMutation.isPending || !scopedRequestInstruction.trim() || (scopedRequestFields.length === 0 && !scopedRequestPassport)} onClick={() => scopedRequestMutation.mutate()}>Send KYC update request</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</h3>
      {children}
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-[0.16em] text-slate-400">{label}</div>
      <div className="mt-1 break-words font-medium text-slate-900">{value || "-"}</div>
    </div>
  );
}

export default AdminKycReviews;
