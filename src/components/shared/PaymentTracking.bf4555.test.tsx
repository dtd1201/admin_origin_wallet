import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import PaymentDocumentsPanel from "./PaymentDocumentsPanel";
import { savedTracking } from "@/lib/paymentDocuments";

vi.mock("@/lib/api", () => ({ apiBaseUrl: "https://wallet.test/api" }));
const context = { basePath: "/user/users/71/transaction-activity/11", token: "synthetic-token" };
const fetcher = vi.fn();
const observation = (extra = {}) => ({ status: "PAID", substatus: null, event_at: null, event_time_source: null,
  capture_at: "2026-12-30T10:00:00Z", capture_time_source: "webhook_events.received_at",
  processed_at: "2026-12-30T10:00:01Z", processed_time_source: "webhook_events.processed_at",
  sources: ["retained_webhook"], estimated_delivery: null, gpi: null, ...extra });
const tracking = (extra = {}) => ({ ...observation(), availability: "AVAILABLE", coverage: "PARTIAL_HISTORY",
  history_complete: false, chronology_verified: false, sources_truncated: false, ordering: "CAPTURE_TIME",
  current_observation_basis: "system_capture_time", events: [observation()], ...extra });
function serve(data: unknown) {
  fetcher.mockImplementation((url: string) => Promise.resolve(new Response(JSON.stringify(url.endsWith("/tracking") ? data : {
    documents: ["proof-of-payment", "transaction-receipt"].map((kind) => ({ kind, availability: "UNKNOWN", reason: "provider_confirmation_required" })),
  }), { status: 200, headers: { "Content-Type": "application/json" } })));
}
beforeEach(() => { fetcher.mockReset(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(["COMPLIANCE_COMPLETED", "EXPIRED", "PG_PROCESSING", "RETURN", "RFI_REQUESTED", "RFI_RESPONDED", "SCHEDULED", "SENT_TO_BANK"])(
  "preserves documented %s in both customer and admin tracking contracts", async (status) => {
    serve(tracking({ status, events: [observation({ status })] }));
    const customer = await savedTracking(context);
    const admin = await savedTracking({ ...context, basePath: "/admin/transaction-activity/11", admin: true });
    expect(customer).toEqual(admin);
    expect(customer.status).toBe(status); expect(customer.events[0].status).toBe(status);
    expect(fetcher.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
  });

it.each(["PROCESSED_BY_CLEARING", "DEEMED_PAID", "SENT_TO_BENEFICIARY_BANK", "SENT_TO_BENEFICIARY_BANK_ACCOUNT", "SENT_TO_BENEFICIARY", "TIMED_OUT"])(
  "keeps provider substatus %s separate from PAID", async (substatus) => {
    serve(tracking({ substatus, events: [observation({ substatus })] }));
    const data = await savedTracking(context);
    expect(data.status).toBe("PAID"); expect(data.substatus).toBe(substatus);
  });

it.each([
  ["paid with deemed-paid observation", tracking({ substatus: "DEEMED_PAID", events: [observation(), observation({ substatus: "DEEMED_PAID", capture_at: "2026-12-30T11:00:00Z" })] })],
  ["paid with retained history", tracking({ events: [observation({ status: "INITIATED" }), observation()] })],
  ["pending compliance-completed", tracking({ status: "COMPLIANCE_COMPLETED", events: [observation({ status: "COMPLIANCE_COMPLETED" })], coverage: "LATEST_ONLY" })],
])("renders Production-equivalent %s without acquisition or beneficiary-credit claims", async (_name, data) => {
  serve(data);
  render(<PaymentDocumentsPanel context={context} />);
  const panel = screen.getByRole("region", { name: "Payment Tracking" });
  expect(await within(panel).findByText("Partial history")).toBeVisible();
  expect(within(panel).getAllByText(data.status).length).toBeGreaterThan(0);
  expect(within(panel).queryByText("UNKNOWN")).toBeNull();
  expect(within(panel).getByText(/DEEMED_PAID does not verify beneficiary credit/)).toBeVisible();
  expect(within(panel).getByRole("list", { name: "Saved provider events" }).children).toHaveLength(data.events.length);
  for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  expect(fetcher.mock.calls).toHaveLength(2);
  for (const [url, options] of fetcher.mock.calls) { expect(url).toMatch(/^https:\/\/wallet.test\/api\//); expect(options.method).toBe("GET"); }
});

it("renders UTC provider, capture and processing times with separate provenance", async () => {
  const timed = observation({ event_at: "2026-12-30T10:00:00+07:00", event_time_source: "provider.lastUpdatedAt" });
  serve(tracking({ ...timed, events: [timed], chronology_verified: true, ordering: "PROVIDER_EVENT_TIME", current_observation_basis: "provider_event_time" }));
  render(<PaymentDocumentsPanel context={context} />);
  const list = await screen.findByRole("list", { name: "Saved provider events" });
  const item = within(list).getByRole("listitem");
  expect(within(item).getByText("Provider event time")).toBeVisible();
  expect(within(item).getByText("System received / captured time")).toBeVisible();
  expect(within(item).getByText("System processed time")).toBeVisible();
  expect(item.querySelectorAll("time")).toHaveLength(3);
  for (const value of item.querySelectorAll("time")) expect(value.textContent).toContain("UTC");
  expect(item.querySelector("time")?.getAttribute("datetime")).toBe(timed.event_at);
});

it("does not turn capture time into provider time or leak arbitrary fields and fingerprints", async () => {
  serve(tracking({ event_at: "2026-12-30T09:00:00Z", event_time_source: "transfers.provider_status_at",
    raw_payload: { credentials: "synthetic-secret" }, client_identity_sha256: "private-fingerprint",
    events: [{ ...observation(), status: "new private status", event_at: "2026-12-30 09:00:00", event_time_source: "provider.lastUpdatedAt",
      raw_payload: "private-bank-info", sources: ["retained_webhook", "private-source"] }] }));
  const data = await savedTracking(context);
  expect(data.event_at).toBeNull(); expect(data.events[0].event_at).toBeNull();
  expect(data.events[0].status).toBe("UNKNOWN"); expect(data.events[0].sources).toEqual(["retained_webhook"]);
  expect(JSON.stringify(data)).not.toMatch(/synthetic-secret|private-fingerprint|private-bank-info|new private status/);
  render(<PaymentDocumentsPanel context={context} />);
  const list = await screen.findByRole("list", { name: "Saved provider events" });
  expect(within(list).getByText("Provider event time unavailable")).toBeVisible();
  expect(within(list).getByText("System received / captured time")).toBeVisible();
});

it("refuses complete-history claims when timestamps or completeness evidence are missing", async () => {
  serve(tracking({ coverage: "VERIFIED_HISTORY", history_complete: true, chronology_verified: true, sources_truncated: true }));
  const data = await savedTracking(context);
  expect(data.history_complete).toBe(false); expect(data.coverage).toBe("PARTIAL_HISTORY"); expect(data.chronology_verified).toBe(false);
  render(<PaymentDocumentsPanel context={context} />);
  expect(await screen.findByText("Only a limited set of saved observations is shown.")).toBeVisible();
  expect(screen.queryByText("Complete history verified")).toBeNull();
});

it.each(["2026-02-30T10:00:00Z", "2026-12-30T10:00:00+25:00", "2026-12-30T24:00:00Z"])("rejects invalid provider timestamp %s without replacing it with capture time", async (event_at) => {
  serve(tracking({ event_at, event_time_source: "provider.lastUpdatedAt", events: [observation({ event_at, event_time_source: "provider.lastUpdatedAt" })] }));
  const data = await savedTracking(context);
  expect(data.event_at).toBeNull(); expect(data.events[0].event_at).toBeNull(); expect(data.events[0].capture_at).not.toBeNull();
});
