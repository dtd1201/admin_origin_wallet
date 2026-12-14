import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PaymentDetails from "./PaymentDetails";
import { detailBalance, detailFees, detailMoney, legacyMoney, parsePaymentDetails, type PaymentDetails as PaymentDetailsData } from "@/lib/paymentDetails";
import { paymentDetailsFixture } from "@/test/paymentDetailsFixture";

afterEach(cleanup);
const mount = (d: PaymentDetailsData) => render(<PaymentDetails details={d} fallback={{ recordKind: d.record_kind, id: d.transaction_id!, status: d.status }} />);
const field = (region: string, label: string) => within(screen.getByRole("region", { name: region })).getByText(label, { exact: true }).closest("div")!;
function historical(): PaymentDetailsData {
  const d = paymentDetailsFixture();
  d.record_kind = "legacy_payment"; d.transaction_id = "SYNTHETIC-LEGACY";
  d.sender.name = "Captured remitter";
  d.beneficiary = { name: "Captured supplier", bank_name: "Captured bank", account_display: "•••• 1987",
    bank_country: null, destination_country: "HK", routing_display: null };
  d.amounts.source_principal = { amount: "2345.12000000", currency: "USD" };
  d.amounts.actual_principal = null; d.amounts.posted_debit = null; d.amounts.authorized_debit = null;
  d.amounts.destination = { amount: "2345.12", currency: "USD" };
  d.destination_amount_basis = "provider_reported_payout";
  d.provenance.destination = "provider_reported_payout";
  d.exchange_rate = { agreed: null, executed: { rate: "1.000000000", source_currency: "USD", destination_currency: "USD" } };
  d.fees = { agreed: null, actual: null };
  d.display_sources = { "sender.name": "correlated_provider_webhook", "beneficiary.name": "correlated_provider_webhook",
    "beneficiary.bank_name": "correlated_provider_webhook", "beneficiary.account_display": "correlated_provider_webhook",
    "beneficiary.destination_country": "current_linked_profile", "transfer_method": "current_linked_profile",
    "exchange_rate.executed": "correlated_provider_webhook" };
  return d;
}

describe("TD08B read-side restoration", () => {
  it("renders captured history with explicit provider provenance and keeps reported payout distinct from credit or agreed terms", () => {
    const d = historical(); mount(d);
    expect(field("From", "Account name")).toHaveTextContent("Captured remitterHistorical provider record");
    expect(field("To", "Beneficiary account name")).toHaveTextContent("Captured supplierHistorical provider record");
    expect(field("To", "Bank name")).toHaveTextContent("Captured bankHistorical provider record");
    expect(field("To", "Account number / IBAN")).toHaveTextContent("•••• 1987");
    expect(field("To", "Bank location")).toHaveTextContent("Unavailable");
    expect(field("To", "Destination country")).toHaveTextContent("HKCurrent linked profile");
    expect(field("Transaction information", "Provider-reported payout")).toHaveTextContent("2,345.12 USD");
    expect(field("Transaction information", "Historical exchange rate (provider)")).toHaveTextContent("1 USD = 1.000000000 USD");
    expect(field("Transaction information", "Agreed exchange rate")).toHaveTextContent("Unavailable");
    expect(screen.getByText(/not a saved customer-agreed amount/)).toBeVisible();
    expect(screen.queryByText("Recipient credited (verified)")).not.toBeInTheDocument();
    expect(field("Transaction information", "Transfer fee (actual)")).toHaveTextContent("Unavailable");
    expect(field("From", "Source account")).toHaveTextContent("Unavailable");
  });

  it("labels every current party value and never replaces confirmed financial semantics", () => {
    const d = paymentDetailsFixture();
    d.sender.name = "Current sender"; d.beneficiary.name = "Current payee"; d.beneficiary.bank_name = "Current bank";
    d.beneficiary.account_display = "•••• 0999"; d.beneficiary.routing_display = "TESTHKHH";
    d.display_sources = { "sender.name": "current_linked_profile", "beneficiary.name": "current_linked_profile",
      "beneficiary.bank_name": "current_linked_profile", "beneficiary.account_display": "current_linked_profile",
      "beneficiary.routing_display": "current_linked_profile" };
    mount(d);
    expect(field("From", "Account name")).toHaveTextContent("Current senderCurrent linked profile");
    expect(field("To", "Bank name")).toHaveTextContent("Current bankCurrent linked profile");
    expect(field("To", "Routing / SWIFT code")).toHaveTextContent("TESTHKHHCurrent linked profile");
    expect(field("Transaction information", "Transfer method")).toHaveTextContent("LOCAL");
    expect(field("Transaction information", "Source principal (agreed)")).toHaveTextContent("100.00 USD");
    expect(field("Transaction information", "Actual principal")).toHaveTextContent("100.01 USD");
    expect(field("Transaction information", "Transfer fee (agreed)")).toHaveTextContent("0.30 USD");
    expect(field("Transaction information", "Transfer fee (actual)")).toHaveTextContent("0.29 USD");
  });

  it("recognizes the frozen receiving record separately from mutable profile values", () => {
    const d = paymentDetailsFixture(); d.beneficiary.name = "Confirmed payee";
    d.display_sources = { "beneficiary.name": "bound_dynamic_receiving_record" };
    mount(d);
    expect(field("To", "Beneficiary account name")).toHaveTextContent("Confirmed payeeHistorical confirmed record");
    expect(screen.queryByText("Current linked profile")).not.toBeInTheDocument();
  });

  it("accepts older contracts/empty PHP maps and strips unknown provenance or private payload fields", () => {
    const d = historical();
    const parsed = parsePaymentDetails({ ...d, raw_data: "PRIVATE-TOKEN", payment_details_admin: { secret: "PRIVATE-TOKEN" },
      display_sources: { ...d.display_sources, raw_payload: "PRIVATE-TOKEN" }, sender: { ...d.sender, dob: "PRIVATE-DOB" } });
    expect(parsed).not.toBeNull(); expect(JSON.stringify(parsed)).not.toMatch(/PRIVATE|raw_data|payment_details_admin/);
    expect(parsePaymentDetails({ ...d, display_sources: [] })).not.toBeNull();
    expect(parsePaymentDetails({ ...d, display_sources: undefined })).not.toBeNull();
    expect(parsePaymentDetails({ ...d, display_sources: { "sender.name": "unverified_silent_substitution" } })).toBeNull();
    expect(parsePaymentDetails({ ...d, beneficiary: { ...d.beneficiary, account_display: "987654321987" } })).toBeNull();
  });

  it("keeps genuinely missing fields unavailable and binds the document to its transaction", () => {
    const d = paymentDetailsFixture(); mount(d);
    expect(field("From", "Account name")).toHaveTextContent("Unavailable");
    expect(field("To", "Bank name")).toHaveTextContent("Unavailable");
    cleanup();
    render(<PaymentDetails details={historical()} fallback={{ recordKind: "dynamic", id: "different-transaction" }} />);
    expect(screen.queryByText("Captured supplier")).not.toBeInTheDocument();
    expect(screen.getByText(/Historical detail projection is unavailable/)).toBeVisible();
  });

  it.each([
    ["1960.00000000", "USD", "1,960.00 USD"], ["1394.89000000", "USD", "1,394.89 USD"],
    ["1800", "SGD", "1,800.00 SGD"], ["1000.00000000", "JPY", "1,000 JPY"],
    ["1000", "KRW", "1,000 KRW"], ["1000", "VND", "1,000 VND"],
    ["1.2", "KWD", "1.200 KWD"], ["1", "BHD", "1.000 BHD"], ["2", "CLF", "2.0000 CLF"],
    ["1.234567890000", "USD", "1.23456789 USD"], ["1.5000", "JPY", "1.5 JPY"],
    ["12345678901234567890.12345678", "USD", "12,345,678,901,234,567,890.12345678 USD"],
    ["0", "USD", "0.00 USD"], ["3.123400", "ZZZ", "3.1234 ZZZ"],
  ])("formats %s %s without unsafe number conversion or meaningful rounding", (amount, currency, expected) => {
    expect(detailMoney({ amount, currency })).toBe(expected);
  });

  it("keeps signed balances, unavailable fees and verified empty fee lists distinct", () => {
    expect(detailBalance("-1394.89000000", "USD")).toBe("-1,394.89 USD");
    expect(detailFees(null)).toBe("Unavailable"); expect(detailFees([])).toBe("No fee components");
    expect(detailFees([{ amount: "0.00000000", currency: "SGD" }])).toBe("0.00 SGD");
    expect(detailMoney({ amount: "NaN", currency: "USD" })).toBe("Unavailable");
    expect(legacyMoney(9007199254740992, "USD")).toBeNull();
    expect(legacyMoney(12.34, "USD")).toBeNull();
  });
});
