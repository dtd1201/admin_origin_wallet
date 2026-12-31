import { apiBaseUrl } from "@/lib/api";

export type DocumentKind = "account-ownership-certificate" | "proof-of-payment" | "transaction-receipt";
export type DocumentCapability = { kind: DocumentKind; availability: "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN"; reason: string;
  customer_scoped?: boolean; attempt?: { audit_reference: string; state: string; reason: string | null; provider_status: number | null } };
export type TrackingEvent = { status: string; substatus: string | null; event_at: string | null; capture_at: string | null;
  processed_at: string | null; event_time_source: string | null; capture_time_source: string | null;
  processed_time_source: string | null; sources: string[];
  estimated_delivery: string | null; gpi: { reason_code: string; timestamp: string | null } | null };
export type PaymentTracking = Omit<TrackingEvent, "estimated_delivery" | "gpi"> & { availability: string;
  coverage: "LATEST_ONLY" | "PARTIAL_HISTORY" | "VERIFIED_HISTORY"; chronology_verified: boolean; events: TrackingEvent[];
  history_complete: boolean; sources_truncated: boolean;
  ordering: "PROVIDER_EVENT_TIME" | "PROVIDER_EVENT_TIME_THEN_CAPTURE_TIME" | "CAPTURE_TIME" | "UNORDERED";
  current_observation_basis: "provider_event_time" | "system_capture_time" | null;
  estimated_delivery: string | null; gpi: TrackingEvent["gpi"] };
export type DocumentContext = { basePath: string; token: string; admin?: boolean };

const selector = "(?:[0-9]+|dynamic%3A[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})";
const resource = new RegExp(`^/(?:user/users/[0-9]+/transaction-activity/${selector}|admin/transaction-activity/${selector}|(?:user|admin)/users/[0-9]+/virtual-accounts/[0-9]+)$`);
function ownUrl(path: string): string {
  if (!apiBaseUrl || !path.startsWith("/") || path.startsWith("//") || /[\\?#]/.test(path)) throw new Error("Document request is unavailable.");
  const base = new URL(apiBaseUrl);
  const target = new URL(`${apiBaseUrl}${path}`);
  if (target.origin !== base.origin || target.username || target.password || !target.pathname.startsWith(`${base.pathname.replace(/\/$/, "")}/`)) throw new Error("Document request is unavailable.");
  return target.href;
}
function endpoint(context: DocumentContext, suffix: string) {
  if (!context.token || !resource.test(context.basePath)) throw new Error("Document request is unavailable.");
  return ownUrl(`${context.basePath}/${suffix}`);
}
async function bounded(response: Response, max: number): Promise<Uint8Array> {
  const length = response.headers.get("Content-Length");
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > max)) { await response.body?.cancel(); throw Object.assign(new Error("Document response is invalid."), { failureCategory: "invalid_document_response" }); }
  if (!response.body) throw Object.assign(new Error("Document response is incomplete."), { failureCategory: "invalid_document_response" });
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > max) throw Object.assign(new Error("Document response exceeds the download limit."), { failureCategory: "invalid_document_response" });
      chunks.push(value);
    }
    if (!size || (length !== null && !response.headers.has("Content-Encoding") && Number(length) !== size)) throw Object.assign(new Error("Document response is incomplete."), { failureCategory: "invalid_document_response" });
    const bytes = new Uint8Array(size); let offset = 0;
    chunks.forEach((chunk) => { bytes.set(chunk, offset); offset += chunk.length; });
    return bytes;
  } catch (error) { await reader.cancel().catch(() => undefined); throw error; }
  finally { reader.releaseLock(); }
}
async function ownRequest(url: string, token: string, method: "GET" | "POST", signal?: AbortSignal) {
  const controller = new AbortController(); const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true }); if (signal?.aborted) controller.abort();
  const timer = setTimeout(abort, 35000);
  try {
    const response = await fetch(url, { method, signal: controller.signal, redirect: "error", cache: "no-store", credentials: "omit",
      headers: { Authorization: `Bearer ${token}`, Accept: method === "GET" ? "application/json" : "application/pdf, image/png, image/jpeg",
        ...(method === "POST" ? { "Idempotency-Key": crypto.randomUUID() } : {}) } });
    if (!response.ok || response.redirected) {
      let auditReference: string | null = null; let providerStatus: number | null = null; let failureCategory = "review_required";
      if (method === "POST") {
        try { const error = JSON.parse(new TextDecoder().decode(await bounded(response, 8192)));
          auditReference = safeReference(error.audit_reference);
          if (documentFailureCategories.includes(error.failure_category)) failureCategory = error.failure_category;
          providerStatus = Number.isInteger(error.provider_status) && error.provider_status >= 100 && error.provider_status <= 599 ? error.provider_status : null;
        } catch { await response.body?.cancel().catch(() => undefined); }
      } else await response.body?.cancel();
      throw Object.assign(new Error(method === "POST" ? "The download outcome needs review before another attempt." : "Saved document information is unavailable."), { httpStatus: response.status, auditReference, providerStatus, failureCategory });
    }
    // Keep abort/timeout active through the bounded body read.
    const bytes = await bounded(response, method === "POST" ? 4194304 : 262144);
    return { response, bytes };
  } catch (error) {
    if (method === "POST" && !(error as { failureCategory?: string })?.failureCategory) {
      throw Object.assign(new Error("The connection failed; the acquisition outcome needs review."), { failureCategory: "transport_failure" });
    }
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
}
export async function documentMetadata(context: DocumentContext, signal?: AbortSignal): Promise<{ documents: DocumentCapability[] }> {
  const { bytes } = await ownRequest(endpoint(context, "payment-document-capabilities"), context.token, "GET", signal);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(data.documents) || data.documents.length > 3) throw new Error("Document availability is invalid.");
  const seen = new Set<string>();
  return { documents: data.documents.map((d: DocumentCapability) => {
    if (!d || !["account-ownership-certificate", "proof-of-payment", "transaction-receipt"].includes(d.kind) || seen.has(d.kind)
      || !["AVAILABLE", "UNAVAILABLE", "UNKNOWN"].includes(d.availability) || typeof d.reason !== "string" || !/^[a-z_]{1,64}$/.test(d.reason)) throw new Error("Document availability is invalid.");
    seen.add(d.kind);
    const attempt = d.attempt && safeReference(d.attempt.audit_reference) && ["RESERVED", "UNKNOWN_OUTCOME", "VALIDATED", "REJECTED"].includes(d.attempt.state)
      ? { audit_reference: d.attempt.audit_reference, state: d.attempt.state, reason: null,
        provider_status: Number.isInteger(d.attempt.provider_status) && d.attempt.provider_status >= 100 && d.attempt.provider_status <= 599 ? d.attempt.provider_status : null } : undefined;
    return { kind: d.kind, availability: d.availability, reason: d.reason, customer_scoped: d.customer_scoped === true, ...(attempt ? { attempt } : {}) };
  }) };
}
const safeReference = (value: unknown): string | null => typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value) ? value : null;
const knownTime = (value: unknown): string | null => {
  if (typeof value !== "string"
    || !/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(value)
    || !Number.isFinite(Date.parse(value))) return null;
  // Date.parse normalizes some invalid calendar dates; do not accept that repair.
  const calendar = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(calendar.getTime()) && calendar.toISOString().slice(0, 10) === value.slice(0, 10) ? value : null;
};
const providerTimeSources = ["provider.lastUpdatedAt", "provider.dateTime"];
const captureTimeSources = ["webhook_events.received_at", "api_request_logs.request_finished_at"];
const observationSources = ["transfer_webhook_snapshot", "retained_webhook", "saved_remittance_audit", "saved_transfer_observation"];
function event(value: TrackingEvent): TrackingEvent {
  if (!value || typeof value !== "object") throw new Error("Saved tracking is invalid.");
  const statuses = ["ACCEPTED", "INITIATED", "PROCESSING", "PENDING", "PAID", "FAILED", "REJECTED", "RETURNED", "CANCELLED", "COMPLETED", "IN_PROGRESS", "AWAITING_FUNDS",
    "COMPLIANCE_COMPLETED", "EXPIRED", "PG_PROCESSING", "RETURN", "RFI_REQUESTED", "RFI_RESPONDED", "SCHEDULED", "SENT_TO_BANK"];
  const eventAt = providerTimeSources.includes(value.event_time_source) ? knownTime(value.event_at) : null;
  const captureAt = captureTimeSources.includes(value.capture_time_source) ? knownTime(value.capture_at) : null;
  const processedAt = value.processed_time_source === "webhook_events.processed_at" ? knownTime(value.processed_at) : null;
  return { status: statuses.includes(value.status) ? value.status : "UNKNOWN",
    substatus: ["PROCESSED_BY_CLEARING", "DEEMED_PAID", "SENT_TO_BENEFICIARY_BANK", "SENT_TO_BENEFICIARY_BANK_ACCOUNT", "SENT_TO_BENEFICIARY", "TIMED_OUT"].includes(value.substatus) ? value.substatus : null,
    event_at: eventAt, event_time_source: eventAt ? value.event_time_source : null,
    capture_at: captureAt, capture_time_source: captureAt ? value.capture_time_source : null,
    processed_at: processedAt, processed_time_source: processedAt ? "webhook_events.processed_at" : null,
    sources: Array.isArray(value.sources) ? [...new Set(value.sources.filter((source) => observationSources.includes(source)))] : [],
    estimated_delivery: knownTime(value.estimated_delivery),
    gpi: value.gpi && /^G00[0-6]$/.test(value.gpi.reason_code) ? { reason_code: value.gpi.reason_code, timestamp: knownTime(value.gpi.timestamp) } : null };
}
export async function savedTracking(context: DocumentContext, signal?: AbortSignal): Promise<PaymentTracking> {
  const { bytes } = await ownRequest(endpoint(context, "tracking"), context.token, "GET", signal);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!["AVAILABLE", "UNAVAILABLE"].includes(data.availability) || !["LATEST_ONLY", "PARTIAL_HISTORY", "VERIFIED_HISTORY"].includes(data.coverage) || !Array.isArray(data.events) || data.events.length > 256) throw new Error("Saved tracking is invalid.");
  const events = data.events.map(event);
  const chronologyVerified = data.chronology_verified === true && events.length > 0 && events.every((item) => item.event_at !== null);
  const historyComplete = data.history_complete === true && data.coverage === "VERIFIED_HISTORY" && chronologyVerified && data.sources_truncated !== true;
  return { ...event(data), availability: data.availability,
    coverage: data.coverage === "VERIFIED_HISTORY" && !historyComplete ? "PARTIAL_HISTORY" : data.coverage,
    chronology_verified: chronologyVerified, events, history_complete: historyComplete, sources_truncated: data.sources_truncated === true,
    ordering: ["PROVIDER_EVENT_TIME", "PROVIDER_EVENT_TIME_THEN_CAPTURE_TIME", "CAPTURE_TIME", "UNORDERED"].includes(data.ordering) ? data.ordering : "UNORDERED",
    current_observation_basis: ["provider_event_time", "system_capture_time"].includes(data.current_observation_basis) ? data.current_observation_basis : null };
}
export type OwnedInventoryFailure = "unauthenticated" | "forbidden" | "not_found" | "unavailable" | "server" | "network";
export class OwnedInventoryError extends Error {
  constructor(public readonly kind: OwnedInventoryFailure) {
    super("Saved owned inventory is unavailable.");
    this.name = "OwnedInventoryError";
  }
}
export async function ownedVirtualAccounts(userId: number, providerCode: string, accountId: number, token: string, signal?: AbortSignal): Promise<{ data: { id: number; currency: string }[] }> {
  if (![userId, accountId].every((id) => Number.isSafeInteger(id) && id > 0)
    || typeof providerCode !== "string" || !/^[a-z][a-z0-9_-]{0,49}$/.test(providerCode) || !token) throw new OwnedInventoryError("unavailable");
  let url: string;
  try { url = ownUrl(`/admin/users/${userId}/provider-accounts/${encodeURIComponent(providerCode)}/virtual-accounts`); }
  catch { throw new OwnedInventoryError("unavailable"); }
  // Only this fixed local inventory filter; no provider sync or caller supplied URL.
  let bytes: Uint8Array;
  try { ({ bytes } = await ownRequest(`${url}?provider_account_id=${accountId}`, token, "GET", signal)); }
  catch (error) {
    const status = (error as { httpStatus?: number } | null)?.httpStatus;
    const kind: OwnedInventoryFailure = status === 401 ? "unauthenticated" : status === 403 ? "forbidden"
      : status === 404 ? "not_found" : status >= 500 && status <= 599 ? "server"
      : error instanceof TypeError || (error as { name?: string } | null)?.name === "AbortError" ? "network" : "unavailable";
    throw new OwnedInventoryError(kind);
  }
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(data?.data)) throw new OwnedInventoryError("unavailable");
    return { data: data.data.filter((va: { id: number; user_provider_account_id: number; currency: string }) => va && Number.isSafeInteger(va.id) && va.id > 0 && va.user_provider_account_id === accountId && /^[A-Z]{3}$/.test(va.currency)).map((va: { id: number; currency: string }) => ({ id: va.id, currency: va.currency })) };
  } catch { throw new OwnedInventoryError("unavailable"); }
}
export const documentFailureCategories = ["provider_authentication_denied", "provider_access_denied", "document_unavailable",
  "transport_failure", "provider_rejected", "invalid_document_response", "review_required"];
export type PreparedPaymentDocument = { auditReference: string | null; save: () => void; dispose: () => void };
export async function downloadPaymentDocument(context: DocumentContext, kind: DocumentKind, signal?: AbortSignal): Promise<PreparedPaymentDocument> {
  if (!["account-ownership-certificate", "proof-of-payment", "transaction-receipt"].includes(kind)) throw new Error("Document type is unavailable.");
  const { response, bytes } = await ownRequest(endpoint(context, `documents/${kind}`), context.token, "POST", signal);
  const mime = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  const extension = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : null;
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 9));
  const tail = new TextDecoder("latin1").decode(bytes.slice(-64));
  const signature = mime === "application/pdf" ? /^%PDF-[12]\.[0-9][\r\n]/.test(head) && /%%EOF[\r\n \t]*$/.test(tail)
    : mime === "image/png" ? [137,80,78,71,13,10,26,10].every((b, i) => bytes[i] === b)
    : mime === "image/jpeg" && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
  if (!extension || !signature || (kind !== "transaction-receipt" && extension !== "pdf")) throw Object.assign(new Error("Document response is invalid."), { failureCategory: "invalid_document_response" });
  // Keep only this validated response in component-owned memory. No browser storage,
  // backend byte cache, or second provider acquisition is needed to save it again.
  let blob: Blob | null = new Blob([bytes as BlobPart], { type: mime });
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  const release = (url: string) => { URL.revokeObjectURL(url); pending.delete(url); };
  return {
    auditReference: safeReference(response.headers.get("X-Document-Audit-Reference")),
    save: () => {
      if (!blob) throw new Error("Document is no longer held in this session.");
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      try {
        anchor.href = url; anchor.download = `${kind}.${extension}`; anchor.rel = "noopener";
        document.body.appendChild(anchor); anchor.click();
        // Allow the browser to consume the blob before revocation. A click does not
        // acknowledge that a file was saved; a manual local save remains available.
        pending.set(url, setTimeout(() => release(url), 30000));
      } catch {
        release(url); throw new Error("Browser download could not start. Save the received document again.");
      } finally { anchor.remove(); }
    },
    dispose: () => { blob = null; for (const [url, timer] of pending) { clearTimeout(timer); release(url); } },
  };
}
