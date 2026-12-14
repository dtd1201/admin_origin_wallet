import PaymentDetails, { DetailRows, DetailSection } from "@/components/shared/PaymentDetails";
import { detailDate, detailMoney, detailText, legacyMoney, parsePaymentDetails, type PaymentDetailsFallback } from "@/lib/paymentDetails";
import type { AdminTransfer } from "@/types/admin";

/** Saved scalars only for an older backend; never promote current Customer/Beneficiary summaries to history. */
export function transferFallback(t: AdminTransfer): PaymentDetailsFallback {
  const specialSgd = t.source_currency === "USD" && t.target_currency === "SGD"
    && (!t.provider?.code || t.provider.code.toLowerCase() === "nium" || !!t.payout_workflow);
  const rate = !specialSgd && t.fx_rate != null ? legacyMoney(t.fx_rate, t.source_currency) : null;
  return { recordKind: "legacy_payment", id: t.transfer_no || t.id, status: t.status, direction: "debit",
    sourceCurrency: t.source_currency, destinationCurrency: t.target_currency,
    sourcePrincipal: legacyMoney(t.source_amount, t.source_currency),
    destination: specialSgd ? null : legacyMoney(t.target_amount, t.target_currency),
    agreedRate: rate && !/^0(\.0+)?$/.test(rate.amount) ? { rate: rate.amount, source_currency: t.source_currency, destination_currency: t.target_currency } : null,
    purposeCode: t.purpose_code, paymentReference: t.reference_text, clientReference: t.client_reference,
    providerPaymentReference: t.external_payment_id, providerTransferReference: t.external_transfer_id,
    createdAt: t.created_at, paymentCreatedAt: t.created_at, submittedAt: t.submitted_at };
}

export default function TransferPaymentDetails({ transfer: t }: { transfer: AdminTransfer }) {
  const parsed = parsePaymentDetails(t.payment_details);
  const d = parsed?.transaction_id === String(t.transfer_no || t.id) ? parsed : null;
  return <div className="min-w-0 space-y-7">
    <PaymentDetails details={t.payment_details} fallback={transferFallback(t)} />
    <DetailSection title="Accounting"><DetailRows rows={[
      ["Authorized debit", detailMoney(d?.amounts.authorized_debit)],
      ["Posted debit", detailMoney(d?.amounts.posted_debit)],
      ["Reserved amount", "Unavailable"], ["Refund credited", "Unavailable"],
      ["Financial state", "Unavailable"], ["Reservation state", "Unavailable"],
    ]} /><p className="mt-3 text-xs text-muted-foreground">This legacy transfer does not establish a canonical wallet posting or reservation history.</p></DetailSection>
    <DetailSection title="Provider and reconciliation"><DetailRows rows={[
      ["Customer ID", detailText(t.user_id)], ["Provider ID", detailText(t.provider_id)],
      ["Operational provider", detailText(t.provider?.name)],
      ["Current customer profile", [t.user?.full_name, t.user?.email].filter(Boolean).join(" · ") || "Unavailable"],
      ["Current beneficiary profile", t.beneficiary?.company_name || t.beneficiary?.full_name || "Unavailable"],
      ["Current beneficiary bank", detailText(t.beneficiary?.bank_name)],
      ["Current beneficiary country / currency", [t.beneficiary?.country_code, t.beneficiary?.currency].filter(Boolean).join(" · ") || "Unavailable"],
      ["Current beneficiary status", detailText(t.beneficiary?.status)],
      ["Provider payment reference", detailText(t.external_payment_id)], ["Provider transfer reference", detailText(t.external_transfer_id)],
      ["Provider status", detailText(t.provider_status)], ["Failure code", detailText(t.failure_code)],
      ["Failure reason", detailText(t.failure_reason)], ["Reconciliation state", "Unavailable"],
      ["Provider status updated", detailDate(t.provider_status_at)], ["Completed date", detailDate(t.completed_at)],
    ]} /><p className="mt-3 text-xs text-muted-foreground">Customer and provider summaries are current operational context, not historical sender details.</p></DetailSection>
  </div>;
}
