/** Display-only contract shared in source with the Admin portal. No pricing or party lookups. */
export interface DetailMoney { amount: string; currency: string }
export interface DetailRate { rate: string; source_currency: string; destination_currency: string }
export type DisplaySource = "current_linked_profile" | "correlated_provider_webhook" | "bound_dynamic_receiving_record" | "retained_sgd_acceptance";
export type DisplayField = "sender.name" | "beneficiary.name" | "beneficiary.bank_name" | "beneficiary.account_display" | "beneficiary.routing_display" | "beneficiary.destination_country" | "transfer_method" | "exchange_rate.executed";
export interface PaymentDetails {
  display_sources?: Partial<Record<DisplayField, DisplaySource>>;
  version: "payment-details-v1";
  record_kind: "dynamic" | "legacy_payment" | "provider_transaction";
  transaction_id: string | null; status: string | null; direction: string | null; client_reference: string | null;
  timestamps: { created_at: string | null; payment_created_at: string | null; booked_at: string | null; value_date: string | null; submitted_at: string | null };
  sender: { name: string | null; account_display: string | null; account_kind: string | null; currency: string | null };
  beneficiary: { name: string | null; bank_country: string | null; destination_country: string | null;
    bank_name: string | null; account_display: string | null; routing_display: string | null };
  amounts: { source_principal: DetailMoney | null; actual_principal: DetailMoney | null; authorized_debit: DetailMoney | null;
    posted_debit: DetailMoney | null; destination: DetailMoney | null; recipient_credited: DetailMoney | null; recorded: DetailMoney | null };
  destination_amount_basis: "instructed_payout" | "saved_transfer_amount" | "provider_reported_payout" | null;
  fees: { agreed: DetailMoney[] | null; actual: DetailMoney[] | null };
  exchange_rate: { agreed: DetailRate | null; executed: DetailRate | null };
  pay_with: "origin_wallet" | null; transfer_method: "LOCAL" | "SWIFT" | null;
  payment_reference: string | null; purpose_code: string | null;
  provider_payment_reference: string | null; provider_transfer_reference: string | null; disclosures: string[];
  provenance: { record: "saved_transaction" | null;
    financial_terms: "unavailable" | "bound_dynamic_consent" | "saved_transfer" | "retained_sgd_acceptance" | "retained_sgd_business_confirmation";
    actual_financials: "unavailable" | "retained_financial_receipt";
    instruction: "unavailable" | "bound_dynamic_consent" | "saved_transfer" | "retained_sgd_acceptance";
    beneficiary: "not_retained" | "retained_sgd_acceptance";
    destination: "instructed_payout" | "saved_transfer_amount" | "provider_reported_payout" | null };
}
export interface PaymentDetailsAdmin { customer_id: number; provider_name: string | null; financial_reconciled: boolean | null }

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 255 && !/[\x00-\x1f\x7f]/u.test(v);
const nullableText = (v: unknown) => v === null || text(v);
const decimal = (v: unknown): v is string => typeof v === "string" && v.length <= 128 && /^(0|[1-9]\d*)(\.\d+)?$/.test(v);
const currency = (v: unknown): v is string => typeof v === "string" && /^[A-Z]{3}$/.test(v);
const isMoney = (v: unknown): v is DetailMoney => record(v) && decimal(v.amount) && currency(v.currency);
const moneyOrNull = (v: unknown) => v === null || isMoney(v);
const isRate = (v: unknown): v is DetailRate => record(v) && decimal(v.rate) && !/^0(\.0+)?$/.test(v.rate)
  && currency(v.source_currency) && currency(v.destination_currency);
const cleanMoney = (v: DetailMoney | null): DetailMoney | null => v === null ? null : { amount: v.amount, currency: v.currency };
const cleanRate = (v: DetailRate | null): DetailRate | null => v === null ? null : {
  rate: v.rate, source_currency: v.source_currency, destination_currency: v.destination_currency,
};

/** Reject malformed/unknown contracts and project nested allowlists, including monitoring's strict reader. */
export function parsePaymentDetails(input: unknown): PaymentDetails | null {
  if (!record(input) || input.version !== "payment-details-v1"
    || !["dynamic", "legacy_payment", "provider_transaction"].includes(String(input.record_kind))) return null;
  const textFields = ["transaction_id", "status", "direction", "client_reference", "payment_reference", "purpose_code",
    "provider_payment_reference", "provider_transfer_reference"] as const;
  if (!textFields.every((key) => nullableText(input[key]))) return null;
  const groups = {
    timestamps: ["created_at", "payment_created_at", "booked_at", "value_date", "submitted_at"],
    sender: ["name", "account_display", "account_kind", "currency"],
    beneficiary: ["name", "bank_country", "destination_country", "bank_name", "account_display", "routing_display"],
  };
  for (const [key, names] of Object.entries(groups)) {
    const group = input[key];
    if (!record(group) || !names.every((name) => nullableText(group[name]))) return null;
  }
  const a = input.amounts, fees = input.fees, fx = input.exchange_rate, p = input.provenance;
  const amountKeys = ["source_principal", "actual_principal", "authorized_debit", "posted_debit", "destination", "recipient_credited", "recorded"] as const;
  if (!record(a) || !amountKeys.every((key) => moneyOrNull(a[key])) || !record(fees) || !record(fx) || !record(p)
    || !["agreed", "actual"].every((key) => fees[key] === null || (Array.isArray(fees[key]) && fees[key].every(isMoney)))
    || !["agreed", "executed"].every((key) => fx[key] === null || isRate(fx[key]))
    || ![null, "instructed_payout", "saved_transfer_amount", "provider_reported_payout"].includes(input.destination_amount_basis as string | null)
    || ![null, "origin_wallet"].includes(input.pay_with as string | null)
    || ![null, "LOCAL", "SWIFT"].includes(input.transfer_method as string | null)
    || !Array.isArray(input.disclosures) || !input.disclosures.every(text)
    || ![null, "saved_transaction"].includes(p.record as string | null)
    || !["unavailable", "bound_dynamic_consent", "saved_transfer", "retained_sgd_acceptance", "retained_sgd_business_confirmation"].includes(String(p.financial_terms))
    || !["unavailable", "retained_financial_receipt"].includes(String(p.actual_financials))
    || !["unavailable", "bound_dynamic_consent", "saved_transfer", "retained_sgd_acceptance"].includes(String(p.instruction))
    || !["not_retained", "retained_sgd_acceptance"].includes(String(p.beneficiary))
    || ![null, "instructed_payout", "saved_transfer_amount", "provider_reported_payout"].includes(p.destination as string | null)) return null;
  const displaySources: Partial<Record<DisplayField, DisplaySource>> = {};
  if (input.display_sources !== undefined) {
    const sources = input.display_sources;
    // PHP encodes an empty associative map as []; older v1 payloads omit this addition.
    if (!record(sources) && !(Array.isArray(sources) && sources.length === 0)) return null;
    for (const field of ["sender.name", "beneficiary.name", "beneficiary.bank_name", "beneficiary.account_display",
      "beneficiary.routing_display", "beneficiary.destination_country", "transfer_method", "exchange_rate.executed"] as DisplayField[]) {
      const source = (sources as Record<string, unknown>)[field];
      if (source === undefined) continue;
      if (!["current_linked_profile", "correlated_provider_webhook", "bound_dynamic_receiving_record", "retained_sgd_acceptance"].includes(String(source))) return null;
      displaySources[field] = source as DisplaySource;
    }
  }
  const account = (input.beneficiary as Record<string, unknown>).account_display;
  if (account !== null && (typeof account !== "string" || !/^•••• [A-Za-z0-9]{4}$/.test(account))) return null;
  const result: Record<string, unknown> = { version: input.version, record_kind: input.record_kind };
  result.display_sources = displaySources;
  textFields.forEach((key) => { result[key] = input[key]; });
  Object.entries(groups).forEach(([key, names]) => {
    const group = input[key] as Record<string, unknown>;
    result[key] = Object.fromEntries(names.map((name) => [name, group[name]]));
  });
  result.amounts = Object.fromEntries(amountKeys.map((key) => [key, cleanMoney(a[key] as DetailMoney | null)]));
  result.fees = Object.fromEntries(["agreed", "actual"].map((key) => [key, fees[key] === null ? null : (fees[key] as DetailMoney[]).map(cleanMoney)]));
  result.exchange_rate = { agreed: cleanRate(fx.agreed as DetailRate | null), executed: cleanRate(fx.executed as DetailRate | null) };
  result.destination_amount_basis = input.destination_amount_basis;
  result.pay_with = input.pay_with; result.transfer_method = input.transfer_method;
  result.disclosures = [...input.disclosures];
  result.provenance = Object.fromEntries(["record", "financial_terms", "actual_financials", "instruction", "beneficiary", "destination"].map((key) => [key, p[key]]));
  return result as unknown as PaymentDetails;
}

export function parsePaymentDetailsAdmin(input: unknown): PaymentDetailsAdmin | null {
  return record(input) && Number.isSafeInteger(input.customer_id) && Number(input.customer_id) > 0
    && nullableText(input.provider_name) && (input.financial_reconciled === null || typeof input.financial_reconciled === "boolean")
    ? { customer_id: input.customer_id as number, provider_name: input.provider_name as string | null,
      financial_reconciled: input.financial_reconciled as boolean | null } : null;
}

/** Exact decimal-string formatting; no Number/Intl conversion of financial amounts. */
export function detailDecimal(value: string): string {
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction === undefined ? "" : `.${fraction}`);
}
/** Currency scale comes from ECMA-402's ISO currency metadata; the amount never enters Number/Intl.
 * Remove insignificant zero padding, pad to the currency minimum, preserve every meaningful extra digit.
 * Unknown currencies keep their meaningful supplied precision rather than guessing a two-digit scale.
 */
export function detailCurrencyDecimal(value: string, code: string): string {
  let scale: number | undefined;
  const known = (() => {
    const supported = (Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
    // Older engines still format the portal's explicitly supported currencies correctly.
    return supported ? supported("currency").includes(code)
      : ["USD", "EUR", "GBP", "AUD", "CAD", "CHF", "HKD", "JPY", "KRW", "NZD", "SGD", "THB", "VND", "KWD", "BHD", "OMR", "JOD", "CLF"].includes(code);
  })();
  if (code === "CLF") scale = 4;
  else if (known) scale = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().minimumFractionDigits;
  const [whole, supplied = ""] = value.split(".");
  const fraction = supplied.replace(/0+$/, "").padEnd(scale ?? 0, "0");
  return detailDecimal(whole + (fraction ? `.${fraction}` : ""));
}
export const detailMoney = (value: DetailMoney | null | undefined): string => value && isMoney(value)
  ? `${detailCurrencyDecimal(value.amount, value.currency)} ${value.currency}` : "Unavailable";
export const detailFees = (values: DetailMoney[] | null): string => values === null ? "Unavailable"
  : values.length === 0 ? "No fee components" : values.map(detailMoney).join(" + ");
export const detailRate = (value: DetailRate | null): string => value
  ? `1 ${value.source_currency} = ${detailDecimal(value.rate)} ${value.destination_currency}` : "Unavailable";
export const detailText = (value: string | number | null | undefined): string => value === null || value === undefined || value === "" ? "Unavailable" : String(value);
/** Journal balance context may be signed; it is never fed back into payment amounts. */
export function detailBalance(value: string | number | null | undefined, code: string): string {
  if (value === null || value === undefined || value === "" || !currency(code)) return "Unavailable";
  if (typeof value === "number" && !Number.isSafeInteger(value)) return "Unavailable";
  const amount = String(value);
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(amount) ? `${detailCurrencyDecimal(amount, code)} ${code}` : "Unavailable";
}
export function detailDate(value: string | null | undefined, dateOnly = false): string {
  if (!value) return "Unavailable";
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/.test(value)) return "Unavailable";
  // Do not assign a timezone to an ambiguous legacy timestamp.
  if (!dateOnly && !/(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(value)) return `${value} (timezone unavailable)`;
  const normalized = value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  const parsed = new Date(dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : normalized);
  if (Number.isNaN(parsed.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en-GB", dateOnly ? { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }
    : { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC", timeZoneName: "short" }).format(parsed);
}

/** Compatibility input uses only existing retained financial/row fields, never live party relations. */
export interface PaymentDetailsFallback {
  recordKind: "dynamic" | "legacy_payment" | "provider_transaction" | "historical";
  id: string | number; status?: string | null; direction?: string | null; transactionType?: string | null;
  clientReference?: string | null; paymentReference?: string | null; providerPaymentReference?: string | null; providerTransferReference?: string | null;
  createdAt?: string | null; paymentCreatedAt?: string | null; bookedAt?: string | null; valueDate?: string | null; submittedAt?: string | null;
  sourceCurrency?: string | null; destinationCurrency?: string | null; sourcePrincipal?: DetailMoney | null;
  actualPrincipal?: DetailMoney | null; authorizedDebit?: DetailMoney | null; postedDebit?: DetailMoney | null;
  destination?: DetailMoney | null; recorded?: DetailMoney | null; agreedRate?: DetailRate | null;
  purposeCode?: string | null; rail?: "LOCAL" | "SWIFT" | null;
}
export function legacyMoney(amount: string | number | null | undefined, code: string | null | undefined): DetailMoney | null {
  if (amount === null || amount === undefined || amount === "" || !currency(code)) return null;
  const value = typeof amount === "number" && Number.isSafeInteger(amount) ? String(amount) : amount;
  return decimal(value) ? { amount: value, currency: code } : null;
}
type ActivityFallback = {
  id: string | number; record_kind?: string; direction?: string | null; status?: string | null; transaction_type?: string | null;
  currency: string; amount: string | number | null; reference_text?: string | null; external_transaction_id?: string | null;
  created_at?: string | null; booked_at?: string | null; value_date?: string | null; provider_reference?: string | null;
  payment?: { authorized: DetailMoney; posted_debit: DetailMoney | null; destination: DetailMoney; payout_rail: string };
};
export function activityFallback(row: ActivityFallback): PaymentDetailsFallback {
  const dynamic = row.record_kind === "dynamic";
  return { recordKind: dynamic ? "dynamic" : "provider_transaction", id: row.id, status: row.status, direction: row.direction,
    transactionType: row.transaction_type, sourceCurrency: row.currency, createdAt: row.created_at,
    bookedAt: row.booked_at, valueDate: row.value_date, paymentReference: dynamic ? null : row.reference_text,
    clientReference: dynamic ? row.external_transaction_id : null, providerPaymentReference: row.provider_reference,
    authorizedDebit: row.payment?.authorized, postedDebit: row.payment?.posted_debit, destination: row.payment?.destination,
    recorded: dynamic ? null : legacyMoney(row.amount, row.currency),
    rail: row.payment?.payout_rail === "SWIFT" ? "SWIFT" : row.payment?.payout_rail === "LOCAL" ? "LOCAL" : null };
}
