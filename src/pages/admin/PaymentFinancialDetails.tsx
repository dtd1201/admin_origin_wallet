import type { PaymentFinancials, PaymentMoney } from "@/types/admin";

const money = (value: PaymentMoney | null) => value ? `${value.amount} ${value.currency}` : "Not posted";

export default function PaymentFinancialDetails({ payment: p, providerReference }: {
  payment: PaymentFinancials; providerReference?: string | null;
}) {
  const fields = [
    ["Payment ID", p.intent_id], ["Provider reference", providerReference ?? "Unavailable"],
    ["Authorized", money(p.authorized)], ["Reserved", money(p.reserved)],
    ["Posted debit", money(p.posted_debit)], ["Destination payout", money(p.destination)],
    ["Refund credited", money(p.refund)], ["Provider status", p.provider_status ?? "Unavailable"],
    ["Financial state", p.financial_state], ["Reservation", p.reservation_state],
  ];
  return <section aria-label="Payment financial details" className="space-y-4">
    <dl className="grid gap-3 sm:grid-cols-2">{fields.map(([label, value]) => <div key={label} className="rounded-2xl border p-3">
      <dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 break-all font-medium">{value}</dd>
    </div>)}</dl>
    {p.payout_rail === "SWIFT" && <p>Intermediary bank charges may reduce the amount credited to the recipient.</p>}
    {p.provider_records.length > 0 && <div aria-label="Correlated provider activity">{p.provider_records.map((row) => <div key={row.id} className="border-t py-3">
      <p className="break-all">Movement: {row.movement_id}</p><p>Billing observation: {money(row.billing)}</p>
      <p>Payout observation: {money(row.destination)}</p><p>{row.provider_status} · {row.settlement_status ?? "Settlement unverified"}</p>
    </div>)}</div>}
  </section>;
}
