import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { documentMetadata, downloadPaymentDocument, savedTracking, ownedVirtualAccounts, type DocumentContext } from "./paymentDocuments";
vi.mock("@/lib/api", () => ({ apiBaseUrl: "https://wallet.test/api" }));
const context: DocumentContext = { basePath: "/user/users/7/transaction-activity/48", token: "synthetic-token" };
const pdf = "%PDF-1.7\n%%EOF\n";
const response = (body = pdf, headers: Record<string,string> = { "Content-Type": "application/pdf" }) => new Response(body, { status: 200, headers });
const fetcher = vi.fn(); const revoke = vi.fn(); const create = vi.fn(() => "blob:synthetic-document");
beforeEach(() => {
  vi.stubGlobal("fetch", fetcher); fetcher.mockReset(); revoke.mockReset(); create.mockClear();
  vi.stubGlobal("crypto", { randomUUID: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
  URL.createObjectURL = create; URL.revokeObjectURL = revoke;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("BF45 scoped document transport F04 F12 F13 F22 F23", () => {
  it("sends only explicit POST to own API with no redirects/cache, safe filename and revoked ObjectURL", async () => {
    fetcher.mockResolvedValue(response(pdf, { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=../../private-SRN.pdf" }));
    const received = await downloadPaymentDocument(context, "proof-of-payment");
    received.save(); received.save();
    expect(revoke).not.toHaveBeenCalled(); received.dispose();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("https://wallet.test/api/user/users/7/transaction-activity/48/documents/proof-of-payment", expect.objectContaining({ method: "POST", redirect: "error", cache: "no-store", credentials: "omit",
      headers: expect.objectContaining({ Authorization: "Bearer synthetic-token", "Idempotency-Key": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) }));
    expect(create).toHaveBeenCalledTimes(2); expect(revoke).toHaveBeenCalledWith("blob:synthetic-document");
    expect(document.querySelector("a[download]")).toBeNull();
  });
  it("rejects cross-origin, absolute, traversal, external scope and unknown kind before fetch", async () => {
    for (const basePath of ["https://evil.invalid/x", "//evil.invalid/x", "/user/users/7/transaction-activity/../48", "/user/users/7/transaction-activity/48?srn=foreign", "/user/users/7/transaction-activity/48#x"]) {
      await expect(documentMetadata({ ...context, basePath })).rejects.toThrow();
    }
    await expect(downloadPaymentDocument(context, "url" as never)).rejects.toThrow(); expect(fetcher).not.toHaveBeenCalled();
  });
  it("metadata and tracking are local GETs, supporting encoded dynamic selector without document dispatch", async () => {
    fetcher.mockImplementation((url) => Promise.resolve(response(String(url).endsWith('/tracking') ? JSON.stringify({availability:'UNAVAILABLE',coverage:'LATEST_ONLY',events:[],status:'UNKNOWN'}) : '{"documents":[]}', { "Content-Type": "application/json" })));
    await documentMetadata(context); await savedTracking({ ...context, basePath: "/admin/transaction-activity/dynamic%3Aaaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
    expect(fetcher).toHaveBeenCalledTimes(2); for (const call of fetcher.mock.calls) expect(call[1].method).toBe("GET");
  });
  it("rejects redirects, invalid media, truncation and oversized declared/chunked bytes without a blob", async () => {
    for (const r of [new Response(null, { status: 302, headers: { Location: "https://evil.invalid" } }), response("{\"error\":true}", { "Content-Type": "application/json" }), response(pdf, { "Content-Type": "application/pdf", "Content-Length": "999999999" }), response(pdf, { "Content-Type": "application/pdf", "Content-Length": "100" })]) {
      fetcher.mockResolvedValueOnce(r); await expect(downloadPaymentDocument(context, "proof-of-payment")).rejects.toThrow();
    }
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(4194304)); controller.enqueue(new Uint8Array(1)); controller.close(); } });
    fetcher.mockResolvedValueOnce(new Response(stream, { headers: { "Content-Type": "application/pdf" } }));
    await expect(downloadPaymentDocument(context, "proof-of-payment")).rejects.toThrow(/limit/); expect(create).not.toHaveBeenCalled();
  });
  it("propagates abort and never retries", async () => {
    const controller = new AbortController(); controller.abort();
    fetcher.mockImplementation((_url, options) => { expect(options.signal.aborted).toBe(true); return Promise.reject(new DOMException("Aborted", "AbortError")); });
    await expect(downloadPaymentDocument(context, "proof-of-payment", controller.signal)).rejects.toThrow(); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("owned admin inventory uses only fixed existing read endpoint and internal account filter", async () => {
    fetcher.mockResolvedValue(response('{"data":[]}', { "Content-Type": "application/json" }));
    await ownedVirtualAccounts(7,"nium",6,"synthetic-token");
    expect(fetcher.mock.calls[0][0]).toBe("https://wallet.test/api/admin/users/7/provider-accounts/nium/virtual-accounts?provider_account_id=6");
    expect(fetcher.mock.calls[0][1].method).toBe("GET"); await expect(ownedVirtualAccounts(-1,"nium",6,"synthetic-token")).rejects.toThrow();
  });
  it("rejects numeric or unsafe provider selectors and invalid owner/account IDs before fetch", async () => {
    for (const code of [8, "8", "", "../nium", "nium/other", "nium?account=other", "nium#other", "nium%2fother", "https://other.invalid", "NIUM"] as unknown as string[]) {
      await expect(ownedVirtualAccounts(27, code, 83, "synthetic-token")).rejects.toThrow();
    }
    for (const [userId, accountId] of [[0, 83], [27, 0], [27.5, 83], [27, Number.MAX_SAFE_INTEGER + 1]]) {
      await expect(ownedVirtualAccounts(userId, "nium", accountId, "synthetic-token")).rejects.toThrow();
    }
    await expect(ownedVirtualAccounts(27, "nium", 83, "")).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it("rejects invalid metadata/tracking schemas and never trusts free text status or timezone-less dates", async () => {
  fetcher.mockResolvedValueOnce(response('{"documents":[{"kind":"proof-of-payment","availability":"AVAILABLE","reason":"private free text"}]}',{ "Content-Type":"application/json" }));
  await expect(documentMetadata(context)).rejects.toThrow(/invalid/);
  fetcher.mockResolvedValueOnce(response(JSON.stringify({availability:"AVAILABLE",status:"private future status",coverage:"LATEST_ONLY",event_at:"2026-12-30T04:00:00",events:[]}),{ "Content-Type":"application/json" }));
  const data=await savedTracking(context);expect(data.status).toBe("UNKNOWN");expect(data.event_at).toBeNull();
});
it("returns only validated audit/status from an own API error, discarding upstream free text", async () => {
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify({audit_reference:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",provider_status:403,message:"private provider response"}),{status:422}));
  try { await downloadPaymentDocument(context,"proof-of-payment");throw new Error("must fail"); }
  catch(error){expect((error as Error).message).not.toContain("private");expect(error).toHaveProperty("auditReference","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");expect(error).toHaveProperty("providerStatus",403);}
  expect(create).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);
});

it("BF45.56 browser save failure preserves a received document without reacquisition", async () => {
  fetcher.mockResolvedValue(response());
  const received = await downloadPaymentDocument(context, "proof-of-payment");
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => { throw new Error("browser-private"); });
  expect(() => received.save()).toThrow("Browser download could not start");
  received.save(); expect(fetcher).toHaveBeenCalledTimes(1);
  received.dispose(); expect(() => received.save()).toThrow("no longer held");
});
it("BF45.56 revokes after browser consumption delay and rejects wrong signature despite PDF MIME", async () => {
  vi.useFakeTimers();
  try {
    fetcher.mockResolvedValueOnce(response()); const received = await downloadPaymentDocument(context, "proof-of-payment");
    received.save(); expect(revoke).not.toHaveBeenCalled(); vi.advanceTimersByTime(30000); expect(revoke).toHaveBeenCalledTimes(1); received.dispose();
    fetcher.mockResolvedValueOnce(response("<html>not a PDF</html>"));
    await expect(downloadPaymentDocument(context, "proof-of-payment")).rejects.toHaveProperty("failureCategory", "invalid_document_response");
  } finally { vi.useRealTimers(); }
});
it.each(["document_unavailable", "provider_rejected", "provider_access_denied", "provider_authentication_denied", "transport_failure"])("BF45.56 allows only safe failure category %s", async (failure_category) => {
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify({failure_category,message:"secret upstream",reason:"secret raw"}),{status:422}));
  await expect(downloadPaymentDocument(context, "proof-of-payment")).rejects.toHaveProperty("failureCategory", failure_category);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("BF45.56 network errors remain uncertain and never retry", async () => {
  fetcher.mockRejectedValue(new Error("private network details"));
  await expect(downloadPaymentDocument(context, "proof-of-payment")).rejects.toHaveProperty("failureCategory", "transport_failure");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
