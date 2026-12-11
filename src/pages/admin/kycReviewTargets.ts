import type { AdminKycRequirement } from "@/types/admin";

export type UpdateRequestTarget = {
  existing_requirement_id?: number;
  retarget_legacy?: boolean;
  key: string;
  label: string;
  category: string;
  requirement_type: string;
  subject_type?: string | null;
  subject_id?: number | null;
  metadata?: Record<string, unknown>;
};

export const requirementUpdateTarget = (requirement: AdminKycRequirement): UpdateRequestTarget => ({
  existing_requirement_id: requirement.id,
  key: requirement.key,
  label: requirement.label,
  category: requirement.category,
  requirement_type: requirement.requirement_type,
  subject_type: requirement.applicability?.target?.subject_type ?? requirement.subject_type ?? null,
  subject_id: requirement.applicability?.target?.subject_id ?? requirement.subject_id ?? null,
  metadata: {
    ...((requirement.applicability?.target?.document_type ?? requirement.metadata?.document_type) ? { document_type: requirement.applicability?.target?.document_type ?? requirement.metadata?.document_type } : {}),
    ...((requirement.applicability?.target?.related_person_id ?? requirement.metadata?.related_person_id) ? { related_person_id: requirement.applicability?.target?.related_person_id ?? requirement.metadata?.related_person_id } : {}),
    ...(Array.isArray(requirement.metadata?.requested_fields) ? { requested_fields: requirement.metadata.requested_fields } : {}),
  },
});
