import { requestApi } from "@/lib/api";
import { parsePaymentDetails, parsePaymentDetailsAdmin, type PaymentDetails, type PaymentDetailsAdmin } from "@/lib/paymentDetails";

export const dynamicDispatchStates = ["held", "eligible", "cancelled", "claimed", "submitted", "ambiguous", "matched", "exception"] as const;
export type DynamicDispatchState = typeof dynamicDispatchStates[number];
export type DynamicMoney = { currency: string; amount: string };
type AdminDynamicPaymentCommon = {
  payment_details?: PaymentDetails | null;
  payment_details_admin?: PaymentDetailsAdmin | null;
  id: string;  record_type: "PAYMENT_INTENT";
  customer: { id: number; name: string | null; email: string | null };
  beneficiary: { id: number; name: string | null }; client_reference: string | null;
  contract: { version: string | null; interpretation: "HISTORICAL_ONLY" | "UNSUPPORTED" | "VERIFIED_V2"; v2_authority: boolean };
  corridor: { source_currency: string | null; destination_country: string | null; destination_currency: string | null; payout_rail: string | null };
  amount_mode: "SOURCE_AMOUNT" | "DESTINATION_AMOUNT" | null;
  amounts: { classification: "HISTORICAL_AUTHORIZED_TERMS" | "UNAVAILABLE" | "VERIFIED_CUSTOMER_CONSENT"; source_input: DynamicMoney | null; destination_input: DynamicMoney | null; principal: DynamicMoney | null;
    authorized_debit: DynamicMoney | null; destination: DynamicMoney | null; historical_fee: DynamicMoney | null;
    provider_fee_classification: "UNVERIFIED" | "SETTLED_FEE_RECORDS" | "VERIFIED_CONSENT_COMPONENTS"; provider_fees: (DynamicMoney | null)[] | null; recipient_net: DynamicMoney | null };
  reservation: null | { state: string | null; amount: DynamicMoney | null; debit_posted: boolean; released_at: string | null };
  dispatch: { state: string | null; attempts: number | null; provider_reference: string | null; provider_status: string | null; outcome_uncertain: boolean };
  accounting: { financial_state: string | null; risk_state: string | null; reconciled: boolean; exception_code: string | null;
    provider_minus_customer_usd: string | null; destination_minus_estimate: string | null; observed_wallet_debit_usd: string | null;
    observed_wallet_debits: (DynamicMoney | null)[] | null; binding_supported: boolean };
  financial_v2?: { actual_principal: DynamicMoney | null; actual_fees: DynamicMoney[] | null; observed_principal: DynamicMoney | null; observed_fees: DynamicMoney[] | null; actual_debit_usd: string | null; actual_refund_usd: string; refunds: DynamicMoney[]; return_funds_pending: boolean;
    unverified_provider_debit?: DynamicMoney | null;
    latest_observation_verified: boolean; settlement_receipt_id: string | null; can_resubmit: false };
  recovery: { informational_only: true; reference_present: boolean; read_only_reconciliation_eligible: boolean | null;
    scheduled: boolean; attempts: number | null; next_at: string | null; claimed_at: string | null };
  times: { created_at: string | null; consented_at: string | null; quote_expires_at: string | null; claimed_at: string | null;
    submission_started_at: string | null; reconciled_at: string | null };
};
export const swiftDisclosure = "SWIFT charges are shared (SHA). Intermediary or correspondent banks may deduct charges from this payout. The final amount credited to the recipient is not guaranteed.";
export const swiftCharge = { effective_type: "SHA", wire_mode: "OMIT_PROVIDER_DEFAULT",
  contract_reference: "NIUM_OPENAPI_2026_11_23#/components/schemas/Payout/properties/swiftFeeType",
  snapshot_sha256: "8c300162f0b71426bbb8ee6f03f05353ffb67ee326f47c07d57e26a751a5a084" } as const;
export type SwiftFinancialSemantics = {
  financial_semantics_version: "NIUM_SWIFT_SHA_PAYOUT_V1"; quoted_destination_amount: string;
  destination_amount_semantics: "INSTRUCTED_PAYOUT"; recipient_net: null; net_amount_guarantee: "NOT_GUARANTEED";
  intermediary_deductions: "UNKNOWN_MAY_REDUCE_PAYOUT"; swift_fee: typeof swiftCharge; disclosure_version: "SWIFT_SHA_NET_UNCERTAIN_V1";
};
export type AdminDynamicPayment = AdminDynamicPaymentCommon & (
  { status_contract_version?: "nium-dynamic-admin-status-v2"; financial_semantics?: never }
  | { status_contract_version: "nium-dynamic-admin-status-v3"; financial_semantics: SwiftFinancialSemantics }
);
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const moneyToken = (x: unknown): x is string => typeof x === "string" && /^(0|[1-9]\d{0,11})(\.\d{1,8})?$/.test(x);
const positive = (x: unknown) => moneyToken(x) && !/^0(\.0+)?$/.test(x);
const keys = (x: Record<string, unknown>, names: string[]) => Object.keys(x).sort().join() === [...names].sort().join();
const pick = (x: Record<string, unknown>, names: string[]) => Object.fromEntries(names.map((k) => [k,x[k]]));
export function parseAdminDynamicPayment(x: unknown): AdminDynamicPayment | null {
  if (!record(x)) return null;
  if (x.status_contract_version !== "nium-dynamic-admin-status-v3") {
    if (x.financial_semantics !== undefined || (record(x.corridor) && x.corridor.payout_rail === "SWIFT")
      || (x.status_contract_version !== undefined && x.status_contract_version !== "nium-dynamic-admin-status-v2")) return null;
    return { ...x, payment_details: parsePaymentDetails(x.payment_details),
      payment_details_admin: parsePaymentDetailsAdmin(x.payment_details_admin) } as AdminDynamicPayment;
  }
  const s = x.financial_semantics, a = x.amounts, c = x.corridor, f = x.financial_v2;
  if (x.record_type !== "PAYMENT_INTENT" || typeof x.id !== "string" || !x.id || !record(s) || !record(a) || !record(c) || !record(f)
    || !keys(s,["financial_semantics_version","quoted_destination_amount","destination_amount_semantics","recipient_net","net_amount_guarantee","intermediary_deductions","swift_fee","disclosure_version"])
    || s.financial_semantics_version !== "NIUM_SWIFT_SHA_PAYOUT_V1" || !positive(s.quoted_destination_amount)
    || s.destination_amount_semantics !== "INSTRUCTED_PAYOUT" || s.recipient_net !== null
    || s.net_amount_guarantee !== "NOT_GUARANTEED" || s.intermediary_deductions !== "UNKNOWN_MAY_REDUCE_PAYOUT"
    || s.disclosure_version !== "SWIFT_SHA_NET_UNCERTAIN_V1" || !record(s.swift_fee)
    || !keys(s.swift_fee,Object.keys(swiftCharge)) || !Object.entries(swiftCharge).every(([k,v]) => (s.swift_fee as Record<string, unknown>)[k] === v)
    || c.payout_rail !== "SWIFT" || c.source_currency !== "USD" || typeof c.destination_currency !== "string"
    || !/^[A-Z]{3}$/.test(c.destination_currency) || c.destination_currency === "USD"
    || a.recipient_net !== null || a.classification !== "VERIFIED_CUSTOMER_CONSENT"
    || !record(a.destination) || a.destination.currency !== c.destination_currency || a.destination.amount !== s.quoted_destination_amount
    || !record(a.principal) || !record(a.authorized_debit) || a.principal.currency !== "USD" || a.authorized_debit.currency !== "USD"
    || !positive(a.principal.amount) || a.principal.amount !== a.authorized_debit.amount
    || !Array.isArray(a.provider_fees) || a.provider_fees.length !== 0
    || f.can_resubmit !== false || !(f.actual_debit_usd === null || moneyToken(f.actual_debit_usd)) || !moneyToken(f.actual_refund_usd)
    || !Array.isArray(f.refunds) || !f.refunds.every((v) => record(v) && v.currency === "USD" && moneyToken(v.amount))
    || !record(x.contract) || x.contract.interpretation !== "VERIFIED_V2" || x.contract.v2_authority !== true
    || !record(x.dispatch) || !record(x.accounting) || !record(x.recovery) || x.recovery.informational_only !== true
    || !record(x.customer) || !record(x.beneficiary) || !record(x.times)) return null;
  const textOrNull = (v: unknown) => v === null || typeof v === "string";
  const countOrNull = (v: unknown) => v === null || (Number.isSafeInteger(v) && Number(v) >= 0);
  const id = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0;
  const instantOrNull = (v: unknown) => v === null || (typeof v === "string"
    && /^\d{4}-\d\d-\d\dT.*Z$/.test(v) && Number.isFinite(Date.parse(v)));
  const money = (v: unknown) => record(v) && typeof v.currency === "string" && /^[A-Z]{3}$/.test(v.currency) && moneyToken(v.amount);
  const moneyOrNull = (v: unknown) => v === null || money(v);
  const moneyListOrNull = (v: unknown) => v === null || (Array.isArray(v) && v.every(moneyOrNull));
  const signedOrNull = (v: unknown) => v === null || (typeof v === "string" && /^-?(0|[1-9]\d{0,11})(\.\d{1,8})?$/.test(v));
  const r = x.reservation, dispatch = x.dispatch, books = x.accounting, recovery = x.recovery, times = x.times;
  if (!record(r) || !textOrNull(x.client_reference) || !id(x.customer.id) || !id(x.beneficiary.id)
    || !textOrNull(x.customer.name) || !textOrNull(x.customer.email) || !textOrNull(x.beneficiary.name)
    || typeof x.contract.version !== "string" || !/^[A-Z]{2}$/.test(String(c.destination_country))
    || !["SOURCE_AMOUNT","DESTINATION_AMOUNT"].includes(String(x.amount_mode))
    || a.historical_fee !== null || a.provider_fee_classification !== "VERIFIED_CONSENT_COMPONENTS"
    || (x.amount_mode === "SOURCE_AMOUNT"
      ? !record(a.source_input) || a.source_input.currency !== "USD" || a.source_input.amount !== a.authorized_debit.amount || a.destination_input !== null
      : !record(a.destination_input) || a.destination_input.currency !== c.destination_currency || a.destination_input.amount !== s.quoted_destination_amount || a.source_input !== null)
    || !textOrNull(r.state) || !record(r.amount) || r.amount.currency !== "USD" || !moneyToken(r.amount.amount)
    || typeof r.debit_posted !== "boolean" || !instantOrNull(r.released_at)
    || !textOrNull(dispatch.state) || !countOrNull(dispatch.attempts) || !textOrNull(dispatch.provider_reference)
    || !textOrNull(dispatch.provider_status) || typeof dispatch.outcome_uncertain !== "boolean"
    || !textOrNull(books.financial_state) || !textOrNull(books.risk_state) || !textOrNull(books.exception_code)
    || typeof books.reconciled !== "boolean" || books.binding_supported !== true
    || !signedOrNull(books.provider_minus_customer_usd) || !signedOrNull(books.destination_minus_estimate)
    || !(books.observed_wallet_debit_usd === null || moneyToken(books.observed_wallet_debit_usd))
    || !moneyListOrNull(books.observed_wallet_debits)
    || !moneyOrNull(f.actual_principal) || !moneyOrNull(f.observed_principal)
    || !moneyListOrNull(f.actual_fees) || !moneyListOrNull(f.observed_fees)
    || (f.unverified_provider_debit !== undefined && !moneyOrNull(f.unverified_provider_debit))
    || typeof f.return_funds_pending !== "boolean" || typeof f.latest_observation_verified !== "boolean"
    || !textOrNull(f.settlement_receipt_id) || typeof recovery.reference_present !== "boolean"
    || !(recovery.read_only_reconciliation_eligible === null || typeof recovery.read_only_reconciliation_eligible === "boolean")
    || typeof recovery.scheduled !== "boolean" || !countOrNull(recovery.attempts)
    || !instantOrNull(recovery.next_at) || !instantOrNull(recovery.claimed_at)
    || !["created_at","consented_at","quote_expires_at","claimed_at","submission_started_at","reconciled_at"].every((key) => instantOrNull(times[key]))) return null;
  // Project nested allowlists; raw provider evidence and future fields never enter monitoring state.
  const result = pick(x,["id","status_contract_version","record_type","client_reference","amount_mode"]);
  const shapes: Record<string,string[]> = {
    customer:["id","name","email"], beneficiary:["id","name"], contract:["version","interpretation","v2_authority"],
    corridor:["source_currency","destination_country","destination_currency","payout_rail"],
    amounts:["classification","source_input","destination_input","principal","authorized_debit","destination","historical_fee","provider_fee_classification","provider_fees","recipient_net"],
    reservation:["state","amount","debit_posted","released_at"],
    dispatch:["state","attempts","provider_reference","provider_status","outcome_uncertain"],
    accounting:["financial_state","risk_state","reconciled","exception_code","provider_minus_customer_usd","destination_minus_estimate","observed_wallet_debit_usd","observed_wallet_debits","binding_supported"],
    financial_v2:["actual_principal","actual_fees","observed_principal","observed_fees","actual_debit_usd","actual_refund_usd","refunds","return_funds_pending","unverified_provider_debit","latest_observation_verified","settlement_receipt_id","can_resubmit"],
    recovery:["informational_only","reference_present","read_only_reconciliation_eligible","scheduled","attempts","next_at","claimed_at"],
    times:["created_at","consented_at","quote_expires_at","claimed_at","submission_started_at","reconciled_at"],
  };
  const cleanMoney = (v: unknown): unknown => Array.isArray(v) ? v.map(cleanMoney)
    : record(v) && "currency" in v ? pick(v,["currency","amount"]) : v;
  for (const [k,names] of Object.entries(shapes)) result[k] = record(x[k])
    ? Object.fromEntries(names.map((n) => [n,cleanMoney((x[k] as Record<string, unknown>)[n])])) : null;
  result.financial_semantics = s;
  result.payment_details = parsePaymentDetails(x.payment_details);
  result.payment_details_admin = parsePaymentDetailsAdmin(x.payment_details_admin);
  return result as AdminDynamicPayment;
}
export type AdminDynamicPage = { data: AdminDynamicPayment[]; page: number; per_page: number; has_more: boolean; next_page: number | null };
const base = "/admin/nium/dynamic-payouts";
// Monitoring exposes only GET operations through the existing authenticated client.
export const getDynamicPayments = async (token: string, page: number, status: DynamicDispatchState | "", search: string) => {
  const params = new URLSearchParams({ page: String(page), per_page: "15" });
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  const pageResult = await requestApi<AdminDynamicPage>(`${base}?${params}`, { method: "GET", token });
  const data = Array.isArray(pageResult.data) ? pageResult.data.map(parseAdminDynamicPayment) : [];
  if (!Array.isArray(pageResult.data) || data.some((v) => v === null)) throw new Error("Unsupported Dynamic monitoring response.");
  return { ...pageResult, data: data as AdminDynamicPayment[] };
};
export const getDynamicPayment = async (token: string, id: string) => {
  const result = parseAdminDynamicPayment(await requestApi<unknown>(`${base}/${encodeURIComponent(id)}`, { method: "GET", token }));
  if (!result || result.id !== id) throw new Error("Unsupported Dynamic monitoring response.");
  return result;
};
export const dynamicMoney = (value: DynamicMoney | null | undefined) => value
  && /^[A-Z]{3}$/.test(value.currency) && /^(0|[1-9]\d*)(\.\d+)?$/.test(value.amount)
  ? `${value.currency} ${value.amount}` : "Unavailable";
