import { apiBaseUrl } from "@/lib/api";

export type DocumentKind = "account-ownership-certificate" | "proof-of-payment" | "transaction-receipt";
export type DocumentCapability = { kind: DocumentKind; availability: "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN"; reason: string;
  customer_scoped?: boolean; attempt?: { audit_reference: string; state: string; reason: string | null; provider_status: number | null } };
export type TrackingEvent = { status: string; substatus: string | null; event_at: string | null; capture_at: string | null;
  estimated_delivery: string | null; gpi: { reason_code: string; timestamp: string | null } | null };
export type PaymentTracking = Omit<TrackingEvent, "estimated_delivery" | "gpi"> & { availability: string;
  coverage: "LATEST_ONLY" | "PARTIAL_HISTORY" | "VERIFIED_HISTORY"; chronology_verified: boolean; events: TrackingEvent[];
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
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > max)) { await response.body?.cancel(); throw new Error("Document response is invalid."); }
  if (!response.body) throw new Error("Document response is incomplete.");
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > max) throw new Error("Document response exceeds the download limit.");
      chunks.push(value);
    }
    if (!size || (length !== null && !response.headers.has("Content-Encoding") && Number(length) !== size)) throw new Error("Document response is incomplete.");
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
      let auditReference: string | null = null; let providerStatus: number | null = null;
      if (method === "POST") {
        try { const error = JSON.parse(new TextDecoder().decode(await bounded(response, 8192)));
          auditReference = safeReference(error.audit_reference);
          providerStatus = Number.isInteger(error.provider_status) && error.provider_status >= 100 && error.provider_status <= 599 ? error.provider_status : null;
        } catch { await response.body?.cancel().catch(() => undefined); }
      } else await response.body?.cancel();
      throw Object.assign(new Error(method === "POST" ? "The download outcome needs review before another attempt." : "Saved document information is unavailable."), { httpStatus: response.status, auditReference, providerStatus });
    }
    // Keep abort/timeout active through the bounded body read.
    const bytes = await bounded(response, method === "POST" ? 4194304 : 262144);
    return { response, bytes };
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
const knownTime = (value: unknown): string | null => typeof value === "string" && /(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
function event(value: TrackingEvent): TrackingEvent {
  if (!value || typeof value !== "object") throw new Error("Saved tracking is invalid.");
  const statuses = ["ACCEPTED", "INITIATED", "PROCESSING", "PENDING", "PAID", "FAILED", "REJECTED", "RETURNED", "CANCELLED", "COMPLETED", "IN_PROGRESS", "AWAITING_FUNDS"];
  return { status: statuses.includes(value.status) ? value.status : "UNKNOWN",
    substatus: ["PROCESSED_BY_CLEARING", "DEEMED_PAID", "SENT_TO_BENEFICIARY_BANK", "SENT_TO_BENEFICIARY_BANK_ACCOUNT"].includes(value.substatus) ? value.substatus : null,
    event_at: knownTime(value.event_at), capture_at: knownTime(value.capture_at), estimated_delivery: knownTime(value.estimated_delivery),
    gpi: value.gpi && /^G00[0-6]$/.test(value.gpi.reason_code) ? { reason_code: value.gpi.reason_code, timestamp: knownTime(value.gpi.timestamp) } : null };
}
export async function savedTracking(context: DocumentContext, signal?: AbortSignal): Promise<PaymentTracking> {
  const { bytes } = await ownRequest(endpoint(context, "tracking"), context.token, "GET", signal);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!["AVAILABLE", "UNAVAILABLE"].includes(data.availability) || !["LATEST_ONLY", "PARTIAL_HISTORY", "VERIFIED_HISTORY"].includes(data.coverage) || !Array.isArray(data.events) || data.events.length > 256) throw new Error("Saved tracking is invalid.");
  return { ...event(data), availability: data.availability, coverage: data.coverage, chronology_verified: data.chronology_verified === true, events: data.events.map(event) };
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
export async function downloadPaymentDocument(context: DocumentContext, kind: DocumentKind, signal?: AbortSignal): Promise<string | null> {
  if (!["account-ownership-certificate", "proof-of-payment", "transaction-receipt"].includes(kind)) throw new Error("Document type is unavailable.");
  const { response, bytes } = await ownRequest(endpoint(context, `documents/${kind}`), context.token, "POST", signal);
  const mime = response.headers.get("Content-Type")?.split(";")[0].toLowerCase();
  const extension = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : null;
  if (!extension || (kind !== "transaction-receipt" && extension !== "pdf")) throw new Error("Document response is invalid.");
  const blob = new Blob([bytes as BlobPart], { type: mime }); const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  try { anchor.href = objectUrl; anchor.download = `${kind}.${extension}`; document.body.appendChild(anchor); anchor.click(); }
  finally { anchor.remove(); URL.revokeObjectURL(objectUrl); }
  return safeReference(response.headers.get("X-Document-Audit-Reference"));
}
