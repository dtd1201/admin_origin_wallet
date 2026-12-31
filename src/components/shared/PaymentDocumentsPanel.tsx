import { useEffect, useRef, useState } from "react";
import PaymentTrackingPanel from "./PaymentTrackingPanel";
import { Button } from "@/components/ui/button";
import { documentMetadata, downloadPaymentDocument, savedTracking,
  type PreparedPaymentDocument, type DocumentCapability, type DocumentContext, type DocumentKind, type PaymentTracking } from "@/lib/paymentDocuments";

const labels: Record<DocumentKind, string> = { "account-ownership-certificate": "Account Ownership Certificate",
  "proof-of-payment": "Proof of Payment", "transaction-receipt": "Uploaded Transaction Receipt" };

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
  const received = useRef<Partial<Record<DocumentKind, PreparedPaymentDocument>>>({});
  const [savedKinds, setSavedKinds] = useState<DocumentKind[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void documentMetadata(context, controller.signal).then((data) => { if (!controller.signal.aborted) setDocuments(data.documents); })
      .catch(() => { if (!controller.signal.aborted) setError("Document availability could not be checked."); });
    if (!account) void savedTracking(context, controller.signal).then((data) => { if (!controller.signal.aborted) setTracking(data); })
      .catch(() => { if (!controller.signal.aborted) setTrackingError("Saved tracking is unavailable."); });
    return () => { controller.abort(); downloadController.current?.abort(); Object.values(received.current).forEach((item) => item.dispose()); received.current = {}; };
  }, [context.basePath, context.token, account]);
  const download = async (kind: DocumentKind) => {
    if (dispatching.current || attempted.includes(kind) || documents?.find((d) => d.kind === kind)?.availability !== "AVAILABLE") return;
    dispatching.current = true; setBusy(kind); setMessage(""); setAttempted((old) => [...old, kind]);
    const controller = new AbortController(); downloadController.current = controller;
    try {
      const document = await downloadPaymentDocument(context, kind, controller.signal);
      if (controller.signal.aborted) { document.dispose(); return; }
      received.current[kind] = document; setSavedKinds((old) => [...old, kind]);
      try { document.save(); setMessage("Download prepared. If the browser did not save it, use Save received document again."); }
      catch { setMessage("Browser download could not start. Use Save received document again; no new acquisition is needed."); }
      if (context.admin && document.auditReference) setMessage((old) => `${old} Audit reference: ${document.auditReference}`);
    } catch (error) {
      if (!controller.signal.aborted) {
        const safe = error as { auditReference?: string; providerStatus?: number; failureCategory?: string };
        const reference = typeof safe?.auditReference === "string" && /^[a-f0-9-]{36}$/.test(safe.auditReference) ? safe.auditReference : null;
        const categories: Record<string, string> = {
          document_unavailable: "The document is unavailable.", provider_rejected: "The provider rejected the document request.",
          provider_authentication_denied: "Provider authentication was denied.",
          provider_access_denied: "Provider access was denied.",
          transport_failure: "The provider connection or server failed; its outcome may be unknown.",
          invalid_document_response: "The returned document failed validation.",
        };
        setMessage(`${categories[safe?.failureCategory ?? ""] ?? ""} The download outcome needs review before another attempt. Contact support if the file did not arrive.${context.admin && reference ? ` Audit reference: ${reference} · HTTP ${Number.isInteger(safe.providerStatus) ? safe.providerStatus : "unknown"}` : ""}`);
      }
    }
    finally { dispatching.current = false; if (!controller.signal.aborted) setBusy(null); }
  };
  const kinds: DocumentKind[] = account ? ["account-ownership-certificate"] : ["proof-of-payment", "transaction-receipt"];
  return <div className="min-w-0 space-y-6 border-t pt-5">
    <section aria-label={account ? "Account Documents" : "Payment Documents"} className="space-y-3">
      <h3 className="text-base font-semibold">{account ? "Account Documents" : "Payment Documents"}</h3>
      {account && <p className="text-sm text-muted-foreground">This customer certificate may cover multiple accounts in the selected currency.</p>}
      {error && <p role="alert" className="text-sm text-muted-foreground">{error}</p>}
      {kinds.map((kind) => {
        const d = documents?.find((item) => item.kind === kind); const available = d?.availability === "AVAILABLE";
        return <div key={kind} className="rounded-xl border p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium">{labels[kind]}</span>
            <Button type="button" variant="outline" size="sm" className="h-auto max-w-full whitespace-normal py-2 text-left" disabled={!available || busy !== null || attempted.includes(kind)} onClick={() => void download(kind)}>
              {busy === kind ? "Preparing download…" : `Download ${labels[kind]}`}</Button></div>
          {savedKinds.includes(kind) && <Button type="button" variant="outline" size="sm" onClick={() => {
            try { received.current[kind]?.save(); setMessage("Saving the received document again. No new provider request was made."); }
            catch { setMessage("Browser download could not start. The received document remains available while this panel is open."); }
          }}>Save received document again — {labels[kind]}</Button>}
          <p role="status" className="text-xs text-muted-foreground">{!documents && !error ? "Checking availability…" : savedKinds.includes(kind) ? "Received in this session. Save it before closing this panel; the browser cannot confirm a completed save." : attempted.includes(kind) ? "This acquisition needs review before another download." : available ? "Available on request." : kind === "transaction-receipt" ? "The uploaded receipt is unavailable for this transaction." : "This document is not available yet. Contact support for details."}</p>
          {context.admin && d && <p className="break-words text-xs text-muted-foreground">{d.availability} · {d.reason}{d.attempt ? ` · ${d.attempt.state} · HTTP ${d.attempt.provider_status ?? "unknown"} · Audit ${d.attempt.audit_reference}` : ""}</p>}
        </div>;
      })}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
    {!account && <PaymentTrackingPanel tracking={tracking} error={trackingError} />}
  </div>;
}
