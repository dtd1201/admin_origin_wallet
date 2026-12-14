import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { CurrencyDisplay } from "@/components/shared/CurrencyDisplay";
import { detailDate, detailFees, detailMoney, detailRate, detailText, parsePaymentDetails,
  type DetailMoney, type DisplayField, type PaymentDetailsFallback } from "@/lib/paymentDetails";

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="min-w-0 border-t border-border pt-6">
    <h3 className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</h3>
    {children}
  </section>;
}
export function DetailRows({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) {
  return <dl className="min-w-0 divide-y divide-border/60">{rows.map(([label, value]) => <div key={label}
    className="grid min-w-0 gap-1.5 py-3 first:pt-0 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)] sm:gap-6">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="min-w-0 whitespace-pre-wrap break-words text-sm font-medium text-foreground [overflow-wrap:anywhere]">{value ?? "Unavailable"}</dd>
  </div>)}</dl>;
}
const statusTone = (status: string | null | undefined) => ["completed", "paid", "posted"].includes(status?.toLowerCase() ?? "")
  ? "border-emerald-600/20 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
  : ["failed", "rejected", "cancelled", "exception", "requires_attention"].includes(status?.toLowerCase() ?? "")
    ? "border-rose-600/20 bg-rose-500/10 text-rose-800 dark:text-rose-300" : "border-border bg-muted text-foreground";

/** All party fields come exclusively from the validated additive projection. */
export default function PaymentDetails({ details, fallback }: { details?: unknown; fallback: PaymentDetailsFallback }) {
  const parsed = parsePaymentDetails(details);
  const d = parsed?.transaction_id === String(fallback.id) ? parsed : null;
  const party = (field: DisplayField, value: string | null | undefined) => {
    if (value == null) return "Unavailable";
    const source = d?.display_sources?.[field];
    const label = source === "current_linked_profile" ? "Current linked profile"
      : source === "correlated_provider_webhook" ? "Historical provider record"
      : source === "bound_dynamic_receiving_record" ? "Historical confirmed record"
      : source === "retained_sgd_acceptance" ? "Historical accepted instruction" : null;
    return label ? <span>{value}<span className="mt-1 block text-xs font-normal text-muted-foreground">{label}</span></span> : value;
  };
  const providerReportedPayout = d?.destination_amount_basis === "provider_reported_payout";
  const payoutLabel = providerReportedPayout ? "Provider-reported payout" : "Destination payout";
  const kind = d?.record_kind ?? fallback.recordKind;
  const payment = kind === "dynamic" || kind === "legacy_payment";
  const state = d ? d.status : fallback.status;
  const complete = ["completed", "paid"].includes(state?.toLowerCase() ?? "");
  const source = d ? d.amounts.source_principal : fallback.sourcePrincipal;
  const actual = d ? d.amounts.actual_principal : fallback.actualPrincipal;
  const posted = d ? d.amounts.posted_debit : fallback.postedDebit;
  const authorized = d ? d.amounts.authorized_debit : fallback.authorizedDebit;
  const destination = d ? d.amounts.destination : fallback.destination;
  const recorded = d ? d.amounts.recorded : fallback.recorded;
  let hero: DetailMoney | null | undefined;
  let heroLabel = "Amount unavailable";
  if (payment && actual) { hero = actual; heroLabel = complete ? "Amount sent" : "Posted principal"; }
  else if (payment && source && complete) { hero = source; heroLabel = kind === "dynamic" ? "Agreed principal" : "Amount sent"; }
  else if (posted) { hero = posted; heroLabel = "Posted debit"; }
  else if (authorized) { hero = authorized; heroLabel = "Authorized amount"; }
  else if (source) { hero = source; heroLabel = kind === "historical" ? "Historical principal" : "Source principal"; }
  else if (recorded) { hero = recorded; heroLabel = "Amount recorded"; }
  const rail = d ? d.transfer_method : fallback.rail;
  const date = d?.timestamps;
  const purpose = d ? d.purpose_code : fallback.purposeCode;
  const reference = d ? d.payment_reference : fallback.paymentReference;
  const title = payment ? "Payment details" : /refund|return/i.test(fallback.transactionType ?? "") ? "Refund details" : "Transaction details";
  const rows: [string, ReactNode][] = [
    ["Transaction ID", detailText(d ? d.transaction_id : fallback.id)],
    ...(!payment && fallback.transactionType ? [["Transaction type", fallback.transactionType], ["Direction", detailText(d ? d.direction : fallback.direction)]] as [string, ReactNode][] : []),
    ...(payment ? [
      ["Pay with", d?.pay_with === "origin_wallet" ? "Origin Wallet" : "Unavailable"],
      ["Transfer method", party("transfer_method", rail)],
      [kind === "dynamic" ? "Source principal (agreed)" : "Source principal", detailMoney(source)],
      ["Actual principal", detailMoney(actual)], ["Authorized amount", detailMoney(authorized)],
      ["Posted debit", detailMoney(posted)], [payoutLabel, detailMoney(destination)],
      ...(d?.amounts.recipient_credited ? [["Recipient credited (verified)", detailMoney(d.amounts.recipient_credited)]] : []),
      ["Agreed exchange rate", detailRate(d ? d.exchange_rate.agreed : fallback.agreedRate ?? null)],
      [d?.display_sources?.["exchange_rate.executed"] === "correlated_provider_webhook" ? "Historical exchange rate (provider)" : "Executed exchange rate", detailRate(d?.exchange_rate.executed ?? null)],
      ["Transfer fee (agreed)", detailFees(d?.fees.agreed ?? null)],
      ["Transfer fee (actual)", detailFees(d?.fees.actual ?? null)],
      ["Payment reference", d && reference === null && d.provenance.instruction !== "unavailable" ? "Not provided / unavailable" : detailText(reference)],
      ["Client reference", detailText(d ? d.client_reference : fallback.clientReference)],
      ["Payment purpose", detailText(purpose)],
    ] as [string, ReactNode][] : [
      ...(kind === "historical" ? [["Historical principal", detailMoney(source)]] : [["Recorded amount", detailMoney(recorded)]]),
      ["Record reference", detailText(reference)],
    ] as [string, ReactNode][]),
    [payment ? "Payment status" : "Transaction status", detailText(state).replace(/_/g, " ")],
    [payment ? "Created date" : "Record created date", detailDate(d ? date?.created_at : fallback.createdAt)],
    ...((d ? date?.payment_created_at : fallback.paymentCreatedAt) ? [["Payment created date", detailDate(d ? date?.payment_created_at : fallback.paymentCreatedAt)]] as [string, ReactNode][] : []),
    ["Booked date", detailDate(d ? date?.booked_at : fallback.bookedAt)],
    ["Value date", detailDate(d ? date?.value_date : fallback.valueDate, true)],
    ["Submitted date", detailDate(d ? date?.submitted_at : fallback.submittedAt)],
    ["Provider payment reference number", detailText(d ? d.provider_payment_reference : fallback.providerPaymentReference)],
    ["Provider transfer reference", detailText(d ? d.provider_transfer_reference : fallback.providerTransferReference)],
  ];
  return <article aria-label={title} className="wallet-ui min-w-0 space-y-7 text-foreground">
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-5 border-b border-border pb-6">
      <div className="flex min-w-0 items-center gap-3">
        <img src="/logo/logo.jpg" alt="Origin Wallet" className="h-11 w-11 shrink-0 rounded-xl object-contain" />
        <div><p className="text-xs font-medium tracking-wide text-muted-foreground">Origin Wallet</p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{title}</h2></div>
      </div>
      <Badge variant="outline" className={`max-w-full whitespace-normal break-words px-3 py-1.5 capitalize [overflow-wrap:anywhere] ${statusTone(state)}`}>
        {detailText(state).replace(/_/g, " ")}
      </Badge>
    </header>
    {!d && <p className="text-sm text-muted-foreground">Historical detail projection is unavailable. Showing the available transaction record; historical party information is unavailable.</p>}
    <div className="min-w-0 space-y-3">
      <p className="text-sm text-muted-foreground">{heroLabel}</p>
      <div className="min-w-0 break-words text-3xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-4xl">
        {hero ? <CurrencyDisplay currency={hero.currency}>{detailMoney(hero)}</CurrencyDisplay> : "Unavailable"}
      </div>
      {payment && <p className="text-sm text-muted-foreground">{`${payoutLabel}: ${detailMoney(destination)}`}</p>}
      {destination && <p className="text-xs leading-5 text-muted-foreground">{d?.destination_amount_basis === "saved_transfer_amount" || (!d && kind === "legacy_payment") ? "Saved transfer amount." : providerReportedPayout ? "Historical provider-reported payout; this is not a saved customer-agreed amount." : "Instructed payout."} The amount credited by the recipient bank is not verified here.</p>}
      {kind === "historical" && <p className="text-sm text-muted-foreground">Historical terms do not establish verified wallet settlement.</p>}
    </div>
    {payment ? <div className="grid min-w-0 gap-6 border-t border-border pt-6 sm:grid-cols-2 sm:gap-8">
      <section aria-label="From" className="min-w-0"><h3 className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">From</h3>
        <DetailRows rows={[["Account name", party("sender.name", d?.sender.name)], ["Source account", detailText(d?.sender.account_display)],
          ["Payment source", d?.sender.account_kind === "wallet" ? "Origin Wallet balance" : detailText(d?.sender.account_kind)],
          ["Source currency", detailText(d ? d.sender.currency : fallback.sourceCurrency)]]} /></section>
      <section aria-label="To" className="min-w-0"><h3 className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">To</h3>
        <DetailRows rows={[["Beneficiary account name", party("beneficiary.name", d?.beneficiary.name)], ["Bank location", detailText(d?.beneficiary.bank_country)],
          ["Bank name", party("beneficiary.bank_name", d?.beneficiary.bank_name)], ["Account number / IBAN", party("beneficiary.account_display", d?.beneficiary.account_display)],
          ["Destination country", party("beneficiary.destination_country", d?.beneficiary.destination_country)],
          ["Destination currency", detailText(destination?.currency ?? (d ? d.exchange_rate.agreed?.destination_currency : fallback.destinationCurrency))],
          ...(d?.beneficiary.routing_display ? [["Routing / SWIFT code", party("beneficiary.routing_display", d.beneficiary.routing_display)]] as [string, ReactNode][] : [])]} /></section>
    </div> : <p className="border-t border-border pt-5 text-sm text-muted-foreground">Historical sender and recipient bank information is unavailable for this transaction record.</p>}
    <DetailSection title="Transaction information"><DetailRows rows={rows} /></DetailSection>
    {d?.disclosures.map((disclosure) => <p key={disclosure} className="border-t border-border pt-5 text-sm leading-6 text-muted-foreground">{disclosure}</p>)}
    {rail === "SWIFT" && !d?.disclosures.length && <p className="border-t border-border pt-5 text-sm leading-6 text-muted-foreground">Intermediary bank charges may reduce the amount credited to the recipient. Final recipient-bank credit is not verified.</p>}
  </article>;
}
