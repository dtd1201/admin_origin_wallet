import type { PaymentFinancials, PaymentMoney } from "@/types/admin";
import { DetailRows, DetailSection } from "@/components/shared/PaymentDetails";
import { detailMoney, detailText, parsePaymentDetailsAdmin, type PaymentDetailsAdmin } from "@/lib/paymentDetails";

const money = (value: PaymentMoney | null) => value ? detailMoney(value) : "Not posted";

export default function PaymentFinancialDetails({ payment: p, providerReference, context }: {
  payment: PaymentFinancials; providerReference?: string | null; context?: PaymentDetailsAdmin | null;
}) {
  const admin = parsePaymentDetailsAdmin(context);
  return <div aria-label="Payment financial details" className="min-w-0 space-y-7">
    <DetailSection title="Accounting"><DetailRows rows={[
      ["Authorized debit", money(p.authorized)], ["Posted debit", money(p.posted_debit)],
      ["Reserved amount", money(p.reserved)], ["Refund credited", money(p.refund)],
      ["Financial state", p.financial_state], ["Reservation state", p.reservation_state],
    ]} /></DetailSection>
    <DetailSection title="Provider and reconciliation"><DetailRows rows={[
      ["Payment ID", p.intent_id], ["Provider reference", detailText(providerReference)],
      ["Provider status", detailText(p.provider_status)], ["Customer ID", detailText(admin?.customer_id)],
      ["Operational provider", detailText(admin?.provider_name)],
      ["Reconciliation state", admin?.financial_reconciled == null ? "Unavailable" : admin.financial_reconciled ? "Reconciled" : "Pending — see financial state"],
    ]} /><p className="mt-3 text-xs text-muted-foreground">Provider PAID and movement observations do not establish recipient-bank credit.</p>
      {p.provider_records.length > 0 && <div aria-label="Correlated provider activity" className="mt-5 space-y-5">{p.provider_records.map((row) => <DetailRows key={row.id} rows={[
        ["Movement", row.movement_id], ["Billing observation", detailMoney(row.billing)], ["Payout observation", detailMoney(row.destination)],
        ["Movement provider status", row.provider_status], ["Movement settlement status", row.settlement_status ?? "Settlement unverified"],
      ]} />)}</div>}
    </DetailSection>
  </div>;
}
