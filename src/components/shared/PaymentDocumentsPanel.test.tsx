import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PaymentDocumentsPanel from "./PaymentDocumentsPanel";
import { documentMetadata, savedTracking, downloadPaymentDocument } from "@/lib/paymentDocuments";
vi.mock("@/lib/paymentDocuments", () => ({ documentMetadata: vi.fn(), savedTracking: vi.fn(), downloadPaymentDocument: vi.fn() }));
const context = { token: "synthetic-token", basePath: "/user/users/7/transaction-activity/48" };
const caps = (availability = "UNKNOWN") => ({ documents: ["proof-of-payment", "transaction-receipt"].map((kind) => ({ kind, availability, reason: availability === "AVAILABLE" ? "eligible" : "scope_unverified" })) });
const tracking = { availability: "AVAILABLE", status: "PAID", substatus: null, event_at: null, capture_at: null, coverage: "LATEST_ONLY", chronology_verified: false, events: [], gpi: null, estimated_delivery: null };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(documentMetadata).mockResolvedValue(caps() as never); vi.mocked(savedTracking).mockResolvedValue(tracking as never); });
afterEach(cleanup);
it("F22 mount checks local metadata/tracking, shows separate document labels, disables UNKNOWN without dispatch", async () => {
  render(<PaymentDocumentsPanel context={context} />);
  expect(await screen.findByText(/Latest saved observation only/)).toBeVisible();
  expect(screen.getByText("Proof of Payment")).toBeVisible(); expect(screen.getByText("Uploaded Transaction Receipt")).toBeVisible();
  expect(screen.getByText("The uploaded receipt is unavailable for this transaction.")).toBeVisible();
  for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled(); expect(downloadPaymentDocument).not.toHaveBeenCalled();
  expect(screen.getByText(/PAID does not confirm credit/)).toBeVisible(); expect(screen.getByText("No verified event timeline is saved.")).toBeVisible();
});
it("F22 checking/loading then available allows one explicit click, blocking duplicate calls while in progress", async () => {
  let resolve!: (x: {documents: unknown[]}) => void; vi.mocked(documentMetadata).mockImplementation(() => new Promise((r) => { resolve = r as never; }));
  let finish!: (x: {auditReference: null; save: () => void; dispose: () => void}) => void; vi.mocked(downloadPaymentDocument).mockImplementation(() => new Promise((r) => { finish = r; }));
  render(<PaymentDocumentsPanel context={context} />); expect(screen.getAllByText("Checking availability…")).toHaveLength(2);
  resolve(caps("AVAILABLE")); const button = await screen.findByRole("button", { name: "Download Proof of Payment" });
  await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button); fireEvent.click(button);
  expect(screen.getByRole("button", { name: "Preparing download…" })).toBeDisabled(); expect(downloadPaymentDocument).toHaveBeenCalledTimes(1);
  finish({auditReference:null,save:vi.fn(),dispose:vi.fn()}); expect(await screen.findByText(/Download prepared/)).toBeVisible(); expect(screen.getByRole("button", { name: "Download Proof of Payment" })).toBeDisabled();
});
it("F15 timeout/error displays uncertain outcome and never offers automatic retry", async () => {
  vi.mocked(documentMetadata).mockResolvedValue(caps("AVAILABLE") as never); vi.mocked(downloadPaymentDocument).mockRejectedValue(new Error("private upstream failure"));
  render(<PaymentDocumentsPanel context={context} />); const button=screen.getByRole("button", { name: "Download Proof of Payment" }); await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button);
  expect(await screen.findByText(/outcome needs review/)).toBeVisible(); expect(screen.queryByText(/private upstream/)).toBeNull(); expect(button).toBeDisabled(); expect(downloadPaymentDocument).toHaveBeenCalledTimes(1);
});
it("F06 customer-scoped account certificate uses the selected currency without a single-VA promise", async () => {
  vi.mocked(documentMetadata).mockResolvedValue({ documents: [{kind:"account-ownership-certificate",availability:"UNKNOWN",reason:"compliance_unverified"}] } as never);
  render(<PaymentDocumentsPanel account context={{...context,basePath:"/user/users/7/virtual-accounts/1"}} />);
  expect(screen.getByText(/may cover multiple accounts in the selected currency/)).toBeVisible(); expect(screen.getByText("Account Ownership Certificate")).toBeVisible();
  await waitFor(() => expect(screen.getByRole("button")).toBeDisabled()); expect(savedTracking).not.toHaveBeenCalled();
});
it("F16 metadata failure has safe error and no provider fallback", async () => {
  vi.mocked(documentMetadata).mockRejectedValue(new Error("private"));vi.mocked(savedTracking).mockRejectedValue(new Error("private"));
  render(<PaymentDocumentsPanel context={context} />);expect(await screen.findByText("Document availability could not be checked.")).toBeVisible();expect(await screen.findByText("Saved tracking is unavailable.")).toBeVisible();expect(downloadPaymentDocument).not.toHaveBeenCalled();
});
it("F19 renders only actual estimate/GPI and labels partial unordered history", async () => {
  vi.mocked(savedTracking).mockResolvedValue({...tracking,coverage:"PARTIAL_HISTORY",estimated_delivery:"2026-12-31T00:00:00Z",gpi:{reason_code:"G001",timestamp:null},events:[{status:"PAID",event_at:null},{status:"RETURNED",event_at:null}]} as never);
  render(<PaymentDocumentsPanel context={context} />);expect(await screen.findByText("Partial saved history")).toBeVisible();expect(screen.getByText(/Further updates may be unavailable/)).toBeVisible();expect(screen.getByText(/Event order has not been verified/)).toBeVisible();expect(screen.getByText("Estimated delivery")).toBeVisible();expect(screen.queryByRole("button",{name:/cancel/i})).toBeNull();
});
it("F21 Admin displays sanitized audit correlation and status only", async () => {
  vi.mocked(documentMetadata).mockResolvedValue({documents:[{kind:"proof-of-payment",availability:"UNAVAILABLE",reason:"acquisition_requires_review",attempt:{audit_reference:"audit-synthetic",state:"UNKNOWN_OUTCOME",provider_status:null}}]} as never);
  render(<PaymentDocumentsPanel context={{...context,admin:true}} />);expect(await screen.findByText(/audit-synthetic/)).toBeVisible();expect(screen.getByText(/UNKNOWN_OUTCOME/)).toBeVisible();
});
it("F23 unmount aborts in-flight local reads", async () => {
  vi.mocked(documentMetadata).mockImplementation(() => new Promise(() => {})); const {unmount}=render(<PaymentDocumentsPanel context={context} />);
  const signal = vi.mocked(documentMetadata).mock.calls[0][1]; unmount();expect(signal?.aborted).toBe(true);
});

it("BF45.56 retries only local browser save and disposes the document on panel close", async () => {
  const save=vi.fn().mockImplementationOnce(() => { throw new Error("private browser failure"); }); const dispose=vi.fn();
  vi.mocked(documentMetadata).mockResolvedValue(caps("AVAILABLE") as never);
  vi.mocked(downloadPaymentDocument).mockResolvedValue({auditReference:null,save,dispose});
  const {unmount}=render(<PaymentDocumentsPanel context={context} />);
  const acquire=screen.getByRole("button",{name:"Download Proof of Payment"}); await waitFor(()=>expect(acquire).toBeEnabled()); fireEvent.click(acquire);
  expect(await screen.findByText(/Browser download could not start/)).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:/Save received document again — Proof of Payment/}));
  expect(save).toHaveBeenCalledTimes(2); expect(downloadPaymentDocument).toHaveBeenCalledTimes(1);expect(acquire).toBeDisabled();
  unmount();expect(dispose).toHaveBeenCalledTimes(1);
});
it.each([
  ["document_unavailable","The document is unavailable."], ["provider_rejected","The provider rejected"],
  ["provider_access_denied","Provider access was denied"], ["provider_authentication_denied","Provider authentication was denied"],
  ["transport_failure","connection or server failed"],
])("BF45.56 displays %s without offering acquisition retry", async (failureCategory, text) => {
  vi.mocked(documentMetadata).mockResolvedValue(caps("AVAILABLE") as never);
  vi.mocked(downloadPaymentDocument).mockRejectedValue({failureCategory,message:"sensitive raw provider error"});
  render(<PaymentDocumentsPanel context={context} />); const button=screen.getByRole("button",{name:"Download Proof of Payment"});
  await waitFor(()=>expect(button).toBeEnabled());fireEvent.click(button);
  expect(await screen.findByText(new RegExp(text))).toBeVisible();expect(button).toBeDisabled();expect(screen.queryByText(/sensitive raw/)).toBeNull();
});
