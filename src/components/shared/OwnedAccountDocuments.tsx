import { useEffect, useState } from "react";
import { ownedVirtualAccounts, OwnedInventoryError, type OwnedInventoryFailure } from "@/lib/paymentDocuments";
import PaymentDocumentsPanel from "./PaymentDocumentsPanel";

const errors: Record<OwnedInventoryFailure, string> = {
  unauthenticated: "Your session is no longer valid. Sign in again to view owned inventory.",
  forbidden: "You do not have permission to view this owned inventory.",
  not_found: "Owned inventory is unavailable for the selected customer or provider.",
  unavailable: "Saved owned inventory is unavailable.",
  server: "A server error prevented loading owned inventory. Try again later.",
  network: "Unable to connect to load owned inventory. Check your connection and try again.",
};

export default function OwnedAccountDocuments({ userId, providerCode, accountId, token }: { userId: number; providerCode: string; accountId: number; token: string }) {
  const [accounts, setAccounts] = useState<{ id: number; currency: string }[] | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController(); setAccounts(null); setError(null);
    void ownedVirtualAccounts(userId, providerCode, accountId, token, controller.signal).then((p) => { if (!controller.signal.aborted) setAccounts(p.data); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(errors[failure instanceof OwnedInventoryError ? failure.kind : "unavailable"]); });
    return () => controller.abort();
  }, [userId, providerCode, accountId, token]);
  return <section aria-label="Owned virtual account documents" className="space-y-3 rounded-2xl border p-4">
    <h3 className="font-semibold">Owned virtual account documents</h3>
    {error ? <p role="alert" className="text-sm">{error}</p> : accounts === null ? <p role="status" className="text-sm">Loading saved owned inventory…</p> : accounts.length === 0 ? <p className="text-sm">No owned virtual accounts are saved for this account.</p> : accounts.map((va) => <div key={va.id}>
      <p className="text-sm">Virtual account {va.id} · {va.currency}</p>
      <PaymentDocumentsPanel account context={{ token, admin: true, basePath: `/admin/users/${userId}/virtual-accounts/${va.id}` }} />
    </div>)}
  </section>;
}
