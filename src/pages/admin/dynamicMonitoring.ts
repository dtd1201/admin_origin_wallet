import { requestApi } from "@/lib/api";

export const dynamicDispatchStates = ["held", "eligible", "cancelled", "claimed", "submitted", "ambiguous", "matched", "exception"] as const;
export type DynamicDispatchState = typeof dynamicDispatchStates[number];
export type DynamicMoney = { currency: string; amount: string };
export type AdminDynamicPayment = {
  id: string; status_contract_version?: "nium-dynamic-admin-status-v2"; record_type: "PAYMENT_INTENT";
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
export type AdminDynamicPage = { data: AdminDynamicPayment[]; page: number; per_page: number; has_more: boolean; next_page: number | null };
const base = "/admin/nium/dynamic-payouts";
// Monitoring exposes only GET operations through the existing authenticated client.
export const getDynamicPayments = (token: string, page: number, status: DynamicDispatchState | "", search: string) => {
  const params = new URLSearchParams({ page: String(page), per_page: "15" });
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  return requestApi<AdminDynamicPage>(`${base}?${params}`, { method: "GET", token });
};
export const getDynamicPayment = (token: string, id: string) => requestApi<AdminDynamicPayment>(`${base}/${encodeURIComponent(id)}`, { method: "GET", token });
export const dynamicMoney = (value: DynamicMoney | null | undefined) => value
  && /^[A-Z]{3}$/.test(value.currency) && /^(0|[1-9]\d*)(\.\d+)?$/.test(value.amount)
  ? `${value.currency} ${value.amount}` : "Unavailable";
