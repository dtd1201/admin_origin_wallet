import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { documentMetadata, downloadPaymentDocument, savedTracking,
  type DocumentCapability, type DocumentContext, type DocumentKind, type PaymentTracking } from "@/lib/paymentDocuments";

const labels: Record<DocumentKind, string> = { "account-ownership-certificate": "Account Ownership Certificate (USD)",
  "proof-of-payment": "Proof of Payment", "transaction-receipt": "Uploaded Transaction Receipt" };
const date = (value: string | null) => value ? new Date(value).toLocaleString() : "Unavailable";
const coverage = { LATEST_ONLY: "Latest saved observation only", PARTIAL_HISTORY: "Partial saved history", VERIFIED_HISTORY: "Verified saved history" };

export default function PaymentDocumentsPanel(props: { context: DocumentContext; account?: boolean }) {
  return <DocumentPanel key={`${props.context.basePath}:${props.context.token}`} {...props} />;
}
function DocumentPanel({ context, account = false }: { context: DocumentContext; account?: boolean }) {
  const [documents, setDocuments] = useState<DocumentCapability[] | null>(null);
  const [tracking, setTracking] = useState<PaymentTracking | null>(null);
  const [error, setError] = useState(""); const [trackingError, setTrackingError] = useState("");
  const [busy, setBusy] = useState<DocumentKind | null>(null); const [message, setMessage] = useState("");
  const [attempted, setAttempted] = useState<DocumentKind[]>([]); const dispatching = useRef(false);
  const downloadController = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void documentMetadata(context, controller.signal).then((data) => { if (!controller.signal.aborted) setDocuments(data.documents); })
      .catch(() => { if (!controller.signal.aborted) setError("Document availability could not be checked."); });
    if (!account) void savedTracking(context, controller.signal).then((data) => { if (!controller.signal.aborted) setTracking(data); })
      .catch(() => { if (!controller.signal.aborted) setTrackingError("Saved tracking is unavailable."); });
    return () => { controller.abort(); downloadController.current?.abort(); };
  }, [context.basePath, context.token, account]);
  const download = async (kind: DocumentKind) => {
    if (dispatching.current || attempted.includes(kind) || documents?.find((d) => d.kind === kind)?.availability !== "AVAILABLE") return;
    dispatching.current = true; setBusy(kind); setMessage(""); setAttempted((old) => [...old, kind]);
    const controller = new AbortController(); downloadController.current = controller;
    try {
      const reference = await downloadPaymentDocument(context, kind, controller.signal);
      if (!controller.signal.aborted) setMessage(`Download prepared.${context.admin && reference ? ` Audit reference: ${reference}` : ""}`);
    } catch (error) {
      if (!controller.signal.aborted) {
        const safe = error as { auditReference?: string; providerStatus?: number };
        const reference = typeof safe?.auditReference === "string" && /^[a-f0-9-]{36}$/.test(safe.auditReference) ? safe.auditReference : null;
        setMessage(`The download outcome needs review before another attempt. Contact support if the file did not arrive.${context.admin && reference ? ` Audit reference: ${reference} · HTTP ${Number.isInteger(safe.providerStatus) ? safe.providerStatus : "unknown"}` : ""}`);
      }
    }
    finally { dispatching.current = false; if (!controller.signal.aborted) setBusy(null); }
  };
  const kinds: DocumentKind[] = account ? ["account-ownership-certificate"] : ["proof-of-payment", "transaction-receipt"];
  return <div className="min-w-0 space-y-6 border-t pt-5">
    <section aria-label={account ? "Account Documents" : "Payment Documents"} className="space-y-3">
      <h3 className="text-base font-semibold">{account ? "Account Documents" : "Payment Documents"}</h3>
      {account && <p className="text-sm text-muted-foreground">This customer certificate may cover multiple USD accounts.</p>}
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      {kinds.map((kind) => {
        const d = documents?.find((item) => item.kind === kind); const available = d?.availability === "AVAILABLE";
        return <div key={kind} className="rounded-xl border p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium">{labels[kind]}</span>
            <Button type="button" variant="outline" size="sm" className="h-auto max-w-full whitespace-normal py-2 text-left" disabled={!available || busy !== null || attempted.includes(kind)} onClick={() => void download(kind)}>
              {busy === kind ? "Preparing download…" : `Download ${labels[kind]}`}</Button></div>
          <p role="status" className="text-xs text-muted-foreground">{!documents && !error ? "Checking availability…" : attempted.includes(kind) ? "This acquisition needs review before another download." : available ? "Available on request." : kind === "transaction-receipt" ? "A previously uploaded receipt has not been confirmed for this transaction." : "This document is not available yet. Contact support for details."}</p>
          {context.admin && d && <p className="break-words text-xs text-muted-foreground">{d.availability} · {d.reason}{d.attempt ? ` · ${d.attempt.state} · HTTP ${d.attempt.provider_status ?? "unknown"} · Audit ${d.attempt.audit_reference}` : ""}</p>}
        </div>;
      })}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
    {!account && <section aria-label="Payment Tracking" className="space-y-3">
      <h3 className="text-base font-semibold">Payment Tracking</h3>
      {trackingError ? <p role="alert" className="text-sm text-muted-foreground">{trackingError}</p> : !tracking ? <p role="status" className="text-sm">Loading saved tracking…</p> : tracking.availability !== "AVAILABLE" ? <p className="text-sm text-muted-foreground">No scoped tracking observation is saved for this payment.</p> : <>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Provider status</dt><dd>{tracking.status}{tracking.substatus ? ` · ${tracking.substatus.replace(/_/g, " ")}` : ""}</dd></div>
          <div><dt className="text-muted-foreground">Provider event time</dt><dd>{date(tracking.event_at)}</dd></div>
          <div><dt className="text-muted-foreground">Captured</dt><dd>{date(tracking.capture_at)}</dd></div>
          <div><dt className="text-muted-foreground">Coverage</dt><dd>{coverage[tracking.coverage] ?? "Coverage unavailable"}</dd></div>
          {tracking.estimated_delivery && <div><dt className="text-muted-foreground">Estimated delivery</dt><dd>{date(tracking.estimated_delivery)} (estimate)</dd></div>}
          {tracking.gpi && <div><dt className="text-muted-foreground">SWIFT GPI observation</dt><dd>{tracking.gpi.reason_code}{tracking.gpi.reason_code === "G001" ? " · Further updates may be unavailable" : ""}</dd></div>}
        </dl>
        <p className="text-xs text-muted-foreground">Saved observations may not be current. PAID does not confirm credit to the recipient’s account.</p>
        {tracking.events.length > 0 ? <ol aria-label="Saved provider events" className="space-y-2 border-l pl-4">{tracking.events.map((event, index) => <li key={index} className="text-sm">
          <span>{event.status}{event.substatus ? ` · ${event.substatus.replace(/_/g, " ")}` : ""}</span><span className="block text-xs text-muted-foreground">{event.event_at ? date(event.event_at) : "Provider event time unavailable"}</span>
        </li>)}</ol> : <p className="text-sm text-muted-foreground">No verified event timeline is saved.</p>}
        {!tracking.chronology_verified && tracking.events.length > 1 && <p className="text-xs text-muted-foreground">Event order has not been verified.</p>}
      </>}
    </section>}
  </div>;
}
