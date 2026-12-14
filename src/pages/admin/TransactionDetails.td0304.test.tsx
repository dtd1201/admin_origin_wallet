import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AdminTransactions from "./AdminTransactions";
import AdminTransactionRecords from "./AdminTransactionRecords";
import { DynamicPaymentDetail } from "./AdminDynamicMonitoring";
import { parseAdminDynamicPayment, swiftDisclosure } from "./dynamicMonitoring";
import { paymentDetailsFixture, sgdDetailsFixture } from "@/test/paymentDetailsFixture";
import { swiftMonitoringFixture } from "@/test/swiftMonitoringFixture";
import type { AdminTransaction, AdminTransfer, DynamicQueueTransfer, PaymentFinancials } from "@/types/admin";

const api = vi.hoisted(() => ({ requestApi: vi.fn(), getAdminTransactionRecords: vi.fn(), getAdminTransactionRecord: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), ...api }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ token: "offline-admin", user: { id: 20, status: "active" } }) }));
const clients: QueryClient[] = [];
let transfer: AdminTransfer;
function genericTransfer(): AdminTransfer {
  const d = paymentDetailsFixture(); d.transaction_id = "PAY-42"; d.record_kind = "legacy_payment"; d.status = "approval_required";
  d.amounts.actual_principal = null; d.amounts.posted_debit = null; d.amounts.authorized_debit = null;
  d.fees.agreed = null; d.fees.actual = null; d.pay_with = null; d.transfer_method = null;
  d.destination_amount_basis = "saved_transfer_amount";
  d.provenance.financial_terms = "saved_transfer"; d.provenance.instruction = "saved_transfer";
  d.provenance.actual_financials = "unavailable"; d.provenance.destination = "saved_transfer_amount";
  return { id: 42, transfer_no: "PAY-42", user_id: 7, provider_id: 3, transfer_type: "payout",
    provider: { id: 3, code: "other", name: "Operational provider", status: "active" },
    beneficiary: { full_name: "Current edited recipient", bank_name: "Current bank", country_code: "GB", currency: "GBP" },
    source_currency: "USD", source_amount: "100", target_currency: "GBP", target_amount: "80", fx_rate: "0.8",
    status: "approval_required", allowed_actions: { approve: true, reject: true, sync: false }, approvals: [],
    reference_text: d.payment_reference, purpose_code: d.purpose_code, payment_details: d };
}
const mount = (element = <AdminTransactions />) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } }); clients.push(client);
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
};
beforeEach(() => {
  vi.clearAllMocks(); transfer = genericTransfer();
  api.requestApi.mockImplementation(async (url: string, options: { method: string }) => {
    if (url.startsWith("/admin/transfer-queue?")) return { data: [transfer], current_page: 1, last_page: 1, total: 1 };
    if (url === "/admin/transfers/42" && options.method === "GET") return transfer;
    if (/\/admin\/transfers\/42\/(approve|reject|sync-status)$/.test(url) && options.method === "POST") return { transfer, message: "Synthetic outcome" };
    throw new Error(`Unexpected offline request ${url}`);
  });
});
afterEach(() => { cleanup(); clients.splice(0).forEach((client) => client.clear()); });
async function openTransfer() {
  fireEvent.click((await screen.findAllByRole("button", { name: "Review" }))[0]);
  const dialog = within(await screen.findByRole("dialog", { name: "Transfer review" }));
  await dialog.findByRole("heading", { name: "Payment details" });
  return dialog;
}

it("keeps current beneficiary context out of historical parties on the Transfer Queue", async () => {
  mount(); const dialog = await openTransfer();
  const recipient = within(dialog.getByRole("region", { name: "To" }));
  expect(recipient.getByText("Beneficiary account name").closest("div")).toHaveTextContent("Unavailable");
  expect(recipient.queryByText("Current edited recipient")).not.toBeInTheDocument();
  expect(dialog.getByRole("region", { name: "Provider and reconciliation" })).toHaveTextContent("Current edited recipient");
  expect(dialog.getByRole("region", { name: "Accounting" })).toBeVisible();
  expect(api.requestApi.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
});

it("shows validated historical SGD parties separately from the current workflow", async () => {
  transfer = { ...transfer, provider: { id: 3, code: "nium", name: "Nium", status: "active" }, target_currency: "SGD",
    status: "completed", source_amount: "5", target_amount: null, allowed_actions: { approve: false, reject: false, sync: false }, payment_details: sgdDetailsFixture() };
  mount(); const dialog = await openTransfer();
  expect(within(dialog.getByRole("region", { name: "To" })).getByText("Historical recipient")).toBeVisible();
  expect(dialog.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  const approve = dialog.queryByRole("button", { name: "Approve & submit" });
  if (approve) expect(approve).toBeDisabled();
  expect(dialog.getByRole("region", { name: "Customer payment instruction" })).toHaveTextContent("Approval is blocked");
});

it("preserves denied actions and the GET-only detail Refresh", async () => {
  transfer.allowed_actions = { approve: false, reject: false, sync: false };
  mount(); const dialog = await openTransfer();
  expect(dialog.queryByRole("button", { name: /^Approve/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  const reads = api.requestApi.mock.calls.length;
  fireEvent.click(dialog.getByRole("button", { name: "Refresh transfer detail" }));
  await waitFor(() => expect(api.requestApi.mock.calls.length).toBeGreaterThan(reads));
  expect(api.requestApi.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
});

it.each([["Approve", "Confirm approval", "approve"], ["Reject", "Confirm rejection", "reject"]])(
  "preserves %s confirmation, fresh-detail checking and the existing single mutation handler", async (action, confirmation, suffix) => {
    mount(); const dialog = await openTransfer();
    fireEvent.click(dialog.getByRole("button", { name: action }));
    expect(api.requestApi.mock.calls.some(([, options]) => options.method === "POST")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: confirmation }));
    await waitFor(() => expect(api.requestApi.mock.calls.filter(([url, options]) => options.method === "POST" && url === `/admin/transfers/42/${suffix}`)).toHaveLength(1));
    const calls = api.requestApi.mock.calls;
    const mutation = calls.findIndex(([url, options]) => options.method === "POST" && url.endsWith(`/${suffix}`));
    expect(calls.slice(0, mutation).filter(([url, options]) => url === "/admin/transfers/42" && options.method === "GET").length).toBeGreaterThanOrEqual(2);
  });

it("preserves authorized Sync Status through its fresh GET and existing POST route", async () => {
  transfer.status = "submitted"; transfer.external_payment_id = "existing-order";
  transfer.allowed_actions = { approve: false, reject: false, sync: true };
  mount(); fireEvent.click((await screen.findAllByRole("button", { name: "Sync" }))[0]);
  await waitFor(() => expect(api.requestApi).toHaveBeenCalledWith("/admin/transfers/42/sync-status", expect.objectContaining({ method: "POST" })));
  expect(api.requestApi.mock.calls.some(([url, options]) => url === "/admin/transfers/42" && options.method === "GET")).toBe(true);
});

it("uses the common document for Dynamic queue detail while retaining accounting and GET refresh", async () => {
  const d = paymentDetailsFixture();
  const p: PaymentFinancials = { intent_id: "11111111-1111-4111-8111-111111111111", authorized: d.amounts.authorized_debit!,
    reserved: { amount: "0", currency: "USD" }, posted_debit: d.amounts.posted_debit, destination: d.amounts.destination!,
    refund: { amount: "0", currency: "USD" }, provider_status: "PAID", financial_state: "settled", reservation_state: "consumed", payout_rail: "LOCAL", provider_records: [] };
  const item: DynamicQueueTransfer = { id: p.intent_id, activity_key: `dynamic:${p.intent_id}`, record_kind: "dynamic", transfer_no: "Dynamic-queue-item",
    user_id: 7, provider_id: 3, transfer_type: "dynamic_payment", source_currency: "USD", source_amount: "100.3", target_currency: "GBP", target_amount: "80",
    status: "completed", payment: p, allowed_actions: { approve: false, reject: false, sync: false } };
  const detail: AdminTransaction = { id: d.transaction_id!, user_id: 7, provider_id: 3, external_transaction_id: item.transfer_no,
    currency: "USD", amount: "100.30", status: "completed", record_kind: "dynamic", compliance_review_required: false, payment: p, payment_details: d };
  api.requestApi.mockImplementation(async (url: string, options: { method: string }) => {
    if (options.method !== "GET") throw new Error("Dynamic detail attempted mutation");
    return url.includes("dynamic%3A") ? detail : { data: [item], current_page: 1, last_page: 1, total: 1 };
  });
  mount(); const dialog = await openTransfer();
  expect(dialog.getByText("Historical payment comment")).toBeVisible();
  expect(dialog.getByRole("region", { name: "Accounting" })).toHaveTextContent("Refund credited");
  expect(dialog.getByRole("button", { name: "Refresh transfer detail" })).toBeEnabled();
  expect(dialog.queryByRole("button", { name: /^Approve|^Reject$/ })).not.toBeInTheDocument();
});

it("uses the common document in Transaction Records and preserves safe operational/compliance data", async () => {
  const d = paymentDetailsFixture();
  const item: AdminTransaction = { id: d.transaction_id!, user_id: 7, provider_id: 3, external_transaction_id: "record-reference",
    currency: "USD", amount: "100.30", status: "completed", record_kind: "dynamic", payment_details: d,
    compliance_review_required: false, compliance_status: "CLEAR", description: "Saved transaction description" };
  api.getAdminTransactionRecords.mockResolvedValue({ data: [item], current_page: 1, last_page: 1 });
  api.getAdminTransactionRecord.mockResolvedValue({ ...item, raw_data: { token: "DO-NOT-EXPOSE" }, beneficiary: { name: "DO-NOT-SUBSTITUTE" } });
  mount(<AdminTransactionRecords />); fireEvent.click(await screen.findByRole("button", { name: "Inspect" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Transaction detail" }));
  expect(await dialog.findByText("Saved transaction description")).toBeVisible();
  expect(dialog.getByText("CLEAR")).toBeVisible();
  expect(dialog.getByRole("heading", { name: "Payment details" })).toBeVisible();
  expect(dialog.queryByText("DO-NOT-EXPOSE")).not.toBeInTheDocument();
  expect(dialog.queryByText("DO-NOT-SUBSTITUTE")).not.toBeInTheDocument();
});

it("retains strict SWIFT validation while allowlisting the additive monitoring detail", () => {
  const item = swiftMonitoringFixture(); const d = paymentDetailsFixture();
  d.amounts.source_principal = d.amounts.actual_principal!; d.amounts.authorized_debit = d.amounts.actual_principal!;
  d.amounts.posted_debit = d.amounts.actual_principal!; d.amounts.destination = { amount: "80.03", currency: "GBP" };
  d.fees = { agreed: [], actual: [] }; d.transfer_method = "SWIFT"; d.disclosures = [swiftDisclosure];
  const parsed = parseAdminDynamicPayment({ ...item, payment_details: { ...d, raw_payload: "DO-NOT-EXPOSE" },
    payment_details_admin: { customer_id: 12, provider_name: "Operational provider", financial_reconciled: true, token: "DO-NOT-EXPOSE" } });
  expect(parsed).not.toBeNull(); expect(JSON.stringify(parsed)).not.toContain("DO-NOT-EXPOSE");
  render(<DynamicPaymentDetail item={parsed!} />);
  expect(screen.getByRole("heading", { name: "Payment details" })).toBeVisible();
  expect(screen.getByRole("region", { name: "Accounting" })).toBeVisible();
  expect(screen.getByRole("region", { name: "Provider and reconciliation" })).toBeVisible();
  expect(screen.getByText("Final recipient net").closest("div")).toHaveTextContent("Unknown — not guaranteed");
  expect(screen.queryByRole("button", { name: /approve|send|retry|refund/i })).not.toBeInTheDocument();
  if (item.status_contract_version !== "nium-dynamic-admin-status-v3") throw new Error("Synthetic SWIFT fixture required");
  expect(parseAdminDynamicPayment({ ...item, financial_semantics: { ...item.financial_semantics, net_amount_guarantee: "GUARANTEED" }, payment_details: d })).toBeNull();
});
