import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PaymentDetails from "./PaymentDetails";
import { activityFallback, detailBalance, detailDate, detailFees, detailMoney, parsePaymentDetails, type PaymentDetailsFallback } from "@/lib/paymentDetails";
import { paymentDetailsFixture, sgdDetailsFixture } from "@/test/paymentDetailsFixture";

afterEach(cleanup);
const fallback = (): PaymentDetailsFallback => ({ recordKind: "dynamic", id: paymentDetailsFixture().transaction_id!, status: "processing", sourceCurrency: "USD" });
const row = (label: string) => within(screen.getByRole("region", { name: "Transaction information" })).getByText(label).closest("div")!;

describe("historical payment document", () => {
  it("renders the available SGD history and Origin Wallet identity without live-party fallback", () => {
    const details = sgdDetailsFixture();
    render(<PaymentDetails details={details} fallback={{ ...fallback(), id: details.transaction_id!, recordKind: "legacy_payment" }} />);
    expect(screen.getByRole("heading", { name: "Payment details" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Origin Wallet" })).toHaveAttribute("src", "/logo/logo.jpg");
    const recipient = within(screen.getByRole("region", { name: "To" }));
    expect(recipient.getByText("Historical recipient")).toBeVisible();
    expect(recipient.getByText("Historical bank")).toBeVisible();
    expect(recipient.getByText("•••• 1234")).toBeVisible();
    expect(recipient.getByText("Bank location").closest("div")).toHaveTextContent("Unavailable");
    expect(row("Agreed exchange rate")).toHaveTextContent("1 USD = 1.31 SGD");
    expect(row("Payment reference")).toHaveTextContent("Historical payment comment");
    expect(screen.queryByRole("button", { name: /download|pdf/i })).not.toBeInTheDocument();
  });

  it("keeps agreed principal, actual principal, authorization, posted debit and fee components distinct", () => {
    render(<PaymentDetails details={paymentDetailsFixture()} fallback={fallback()} />);
    expect(screen.getByText("Amount sent")).toBeVisible();
    expect(row("Source principal (agreed)")).toHaveTextContent("100.00 USD");
    expect(row("Actual principal")).toHaveTextContent("100.01 USD");
    expect(row("Authorized amount")).toHaveTextContent("100.30 USD");
    expect(row("Posted debit")).toHaveTextContent("100.30 USD");
    expect(row("Transfer fee (agreed)")).toHaveTextContent("0.30 USD");
    expect(row("Transfer fee (actual)")).toHaveTextContent("0.29 USD");
    expect(row("Executed exchange rate")).toHaveTextContent("Unavailable");
    expect(screen.getByText(/The amount credited by the recipient bank is not verified/)).toBeVisible();
  });

  it("does not turn missing actual values or unavailable fees into zero", () => {
    const d = paymentDetailsFixture(); d.status = "processing";
    d.amounts.actual_principal = null; d.amounts.posted_debit = null; d.fees.actual = null;
    render(<PaymentDetails details={d} fallback={fallback()} />);
    expect(screen.getByText("Authorized amount", { selector: "p" })).toBeVisible();
    expect(row("Actual principal")).toHaveTextContent("Unavailable");
    expect(row("Transfer fee (actual)")).toHaveTextContent("Unavailable");
    expect(screen.queryByText("Amount sent")).not.toBeInTheDocument();
    expect(screen.queryByText("0.00 USD")).not.toBeInTheDocument();
  });

  it("preserves a verified zero fee and distinguishes an empty complete fee list", () => {
    const d = paymentDetailsFixture(); d.fees.agreed = [{ amount: "0", currency: "USD" }]; d.fees.actual = [];
    render(<PaymentDetails details={d} fallback={fallback()} />);
    expect(row("Transfer fee (agreed)")).toHaveTextContent("0.00 USD");
    expect(row("Transfer fee (actual)")).toHaveTextContent("No fee components");
    expect(detailFees(null)).toBe("Unavailable");
  });

  it("does not round financial strings or use binary floating point", () => {
    expect(detailMoney({ amount: "12345678901234567890.12345678", currency: "USD" })).toBe("12,345,678,901,234,567,890.12345678 USD");
    expect(detailBalance("-12345678901234567890.12345678", "USD")).toBe("-12,345,678,901,234,567,890.12345678 USD");
  });

  it("keeps Created and Booked separate, showing UTC and never filling a missing booking", () => {
    const d = paymentDetailsFixture(); d.timestamps.booked_at = null;
    render(<PaymentDetails details={d} fallback={{ ...fallback(), bookedAt: "2026-01-01T00:00:00Z" }} />);
    expect(row("Created date")).toHaveTextContent("01 Dec 2026");
    expect(row("Created date")).toHaveTextContent("UTC");
    expect(row("Booked date")).toHaveTextContent("Unavailable");
    expect(row("Booked date")).not.toHaveTextContent("Dec");
    expect(detailDate("2026-12-01 01:00:00")).toContain("timezone unavailable");
  });

  it("renders full long identifiers with wrapping instead of truncating", () => {
    const d = paymentDetailsFixture(); d.transaction_id = `dynamic:${"a".repeat(220)}`;
    render(<PaymentDetails details={d} fallback={{ ...fallback(), id: d.transaction_id }} />);
    const identifier = screen.getByText(d.transaction_id);
    expect(identifier).toHaveClass("[overflow-wrap:anywhere]");
    expect(identifier).not.toHaveClass("truncate");
  });

  it("keeps Dynamic historical parties unavailable even when other summary fields exist", () => {
    const d = paymentDetailsFixture();
    render(<PaymentDetails details={d} fallback={{ ...fallback(), paymentReference: "CURRENT-COMMENT" }} />);
    expect(within(screen.getByRole("region", { name: "From" })).getByText("Account name").closest("div")).toHaveTextContent("Unavailable");
    expect(within(screen.getByRole("region", { name: "To" })).getByText("Beneficiary account name").closest("div")).toHaveTextContent("Unavailable");
    expect(screen.queryByText("CURRENT-COMMENT")).not.toBeInTheDocument();
  });

  it("uses a limited backward-compatible Dynamic summary without calling its debit principal", () => {
    render(<PaymentDetails fallback={{ ...fallback(), authorizedDebit: { amount: "12.78", currency: "USD" },
      postedDebit: null, destination: { amount: "100", currency: "HKD" }, createdAt: "2026-12-01T00:00:00Z" }} />);
    expect(screen.getByText("Authorized amount", { selector: "p" })).toBeVisible();
    expect(row("Source principal (agreed)")).toHaveTextContent("Unavailable");
    expect(row("Booked date")).toHaveTextContent("Unavailable");
    expect(screen.getByText(/Historical detail projection is unavailable/)).toBeVisible();
  });

  it("does not fall back from valid null fields, and treats an absent comment separately from a reference", () => {
    const d = paymentDetailsFixture(); d.payment_reference = null; d.exchange_rate.agreed = null;
    render(<PaymentDetails details={d} fallback={{ ...fallback(), paymentReference: "DO-NOT-SUBSTITUTE",
      agreedRate: { rate: "99", source_currency: "USD", destination_currency: "GBP" } }} />);
    expect(row("Payment reference")).toHaveTextContent("Not provided");
    expect(row("Agreed exchange rate")).toHaveTextContent("Unavailable");
    expect(screen.queryByText("DO-NOT-SUBSTITUTE")).not.toBeInTheDocument();
  });

  it("rejects malformed/unknown/mismatched projection identity and excludes extra private fields", () => {
    const d = paymentDetailsFixture();
    const parsed = parsePaymentDetails({ ...d, raw_data: "SECRET", sender: { ...d.sender, token: "SECRET" },
      amounts: { ...d.amounts, source_principal: { amount: "100", currency: "USD", receipt_id: "SECRET" } } });
    expect(JSON.stringify(parsed)).not.toContain("SECRET");
    expect(parsePaymentDetails({ ...d, version: "future-unknown" })).toBeNull();
    expect(parsePaymentDetails({ ...d, fees: { agreed: [{ amount: 0, currency: "USD" }], actual: null } })).toBeNull();
    render(<PaymentDetails details={sgdDetailsFixture()} fallback={fallback()} />);
    expect(screen.queryByText("Historical recipient")).not.toBeInTheDocument();
  });

  it.each(["Wallet_Funding_Credit", "Remittance_Refund_Credit"])("keeps %s as a record without invented payment parties", (type) => {
    const summary = activityFallback({ id: 77, transaction_type: type, direction: "credit", status: "completed", currency: "USD", amount: "25.50" });
    render(<PaymentDetails fallback={summary} />);
    expect(screen.queryByRole("region", { name: "From" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "To" })).not.toBeInTheDocument();
    expect(screen.getByText("Amount recorded")).toBeVisible();
    expect(row("Recorded amount")).toHaveTextContent("25.50 USD");
    expect(within(screen.getByRole("region", { name: "Transaction information" })).queryByText("Source principal")).not.toBeInTheDocument();
  });
});
