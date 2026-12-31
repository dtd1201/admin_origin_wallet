import { useEffect, useState } from "react";
import { ownedVirtualAccounts } from "@/lib/paymentDocuments";
import PaymentDocumentsPanel from "./PaymentDocumentsPanel";

export default function OwnedAccountDocuments({ userId, providerId, accountId, token }: { userId: number; providerId: number; accountId: number; token: string }) {
  const [accounts, setAccounts] = useState<{ id: number; currency: string }[] | null>(null); const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setAccounts(null); setError(false);
    void ownedVirtualAccounts(userId, providerId, accountId, token, controller.signal).then((p) => { if (!controller.signal.aborted) setAccounts(p.data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [userId, providerId, accountId, token]);
  return <section aria-label="Owned virtual account documents" className="space-y-3 rounded-2xl border p-4">
    <h3 className="font-semibold">Owned virtual account documents</h3>
    {error ? <p role="status" className="text-sm">Owned inventory is unavailable with the current access.</p> : accounts === null ? <p role="status" className="text-sm">Loading saved owned inventory…</p> : accounts.length === 0 ? <p className="text-sm">No owned virtual accounts are saved for this account.</p> : accounts.map((va) => <div key={va.id}>
      <p className="text-sm">Virtual account {va.id} · {va.currency}</p>
      <PaymentDocumentsPanel account context={{ token, admin: true, basePath: `/admin/users/${userId}/virtual-accounts/${va.id}` }} />
    </div>)}
  </section>;
}
