import PaymentDocumentsPanel from "@/components/shared/PaymentDocumentsPanel";
import type { DocumentContext } from "@/lib/paymentDocuments";
import PaymentDetails, { DetailRows, DetailSection } from "@/components/shared/PaymentDetails";
import { activityFallback, detailDate, detailMoney, detailText, legacyMoney, parsePaymentDetails } from "@/lib/paymentDetails";
import type { AdminTransaction } from "@/types/admin";
import PaymentFinancialDetails from "./PaymentFinancialDetails";

export default function TransactionRecordDetails({ record: row, documentContext }: { record: AdminTransaction; documentContext?: DocumentContext }) {
  const projected = parsePaymentDetails(row.payment_details);
  const hasPayment = row.record_kind === "dynamic" || (projected?.transaction_id === String(row.id) && projected.record_kind === "legacy_payment");
  return <div className="min-w-0 space-y-7">
    <PaymentDetails details={row.payment_details} fallback={activityFallback(row)} />
    {documentContext && <PaymentDocumentsPanel context={documentContext} />}
    {row.payment && <PaymentFinancialDetails payment={row.payment} providerReference={row.provider_reference} context={row.payment_details_admin} />}
    <DetailSection title="Transaction record"><DetailRows rows={[
      ["Record ID", detailText(row.id)], ["External transaction", detailText(row.external_transaction_id)],
      ["User ID", detailText(row.user_id)], ["Provider ID", detailText(row.provider_id)],
      ["Bank account", detailText(row.bank_account_id)], ["Transfer", detailText(row.transfer_id)],
      ["Type", detailText(row.transaction_type)], ["Direction", detailText(row.direction)],
      ["Recorded amount", detailMoney(legacyMoney(row.amount, row.currency))],
      ["Recorded fee (unverified)", detailMoney(legacyMoney(row.fee_amount, row.currency))],
      ["Compliance review", row.compliance_review_required ? "required" : "not required"],
      ["Compliance status", detailText(row.compliance_status)], ["Compliance reviewed", detailDate(row.compliance_reviewed_at)],
      ["Updated", detailDate(row.updated_at)], ["Description", detailText(row.description)],
      ...(hasPayment ? [["Record reference", detailText(row.reference_text)]] as [string, string][] : []),
    ]} /><p className="mt-3 text-xs text-muted-foreground">Saved provider amounts and fees do not independently establish a canonical wallet debit or actual payment fee.</p></DetailSection>
    {(row.billing_observation || row.destination_observation || row.correlation_pending) && <DetailSection title="Standalone provider observations">
      <DetailRows rows={[["Billing observation", detailMoney(row.billing_observation)], ["Payout observation", detailMoney(row.destination_observation)]]} />
      {row.correlation_pending && <p role="status" className="mt-3 text-sm">Provider activity is awaiting verified payment correlation.</p>}
    </DetailSection>}
  </div>;
}
