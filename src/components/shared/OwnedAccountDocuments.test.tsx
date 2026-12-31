import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OwnedAccountDocuments from "./OwnedAccountDocuments";

vi.mock("@/lib/api", () => ({ apiBaseUrl: "https://wallet.test/api" }));

const props = { userId: 27, providerCode: "nium", accountId: 83, token: "synthetic-token" };
const fetcher = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});
const certificate = { documents: [{ kind: "account-ownership-certificate", availability: "UNKNOWN", reason: "provider_confirmation_required" }] };

beforeEach(() => { fetcher.mockReset(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("BF45.52 owned inventory contract and presentation", () => {
  it("reads the selected owner/account using provider code, filters foreign VAs, and never acquires a document on open", async () => {
    fetcher.mockResolvedValueOnce(json({ data: [
      { id: 12, user_provider_account_id: 83, currency: "USD" },
      { id: 44, user_provider_account_id: 84, currency: "USD" },
      { id: 45, user_provider_account_id: "83", currency: "USD" },
      { id: -1, user_provider_account_id: 83, currency: "USD" },
      { id: 46, user_provider_account_id: 83, currency: "usd" },
    ] })).mockResolvedValueOnce(json(certificate));
    render(<OwnedAccountDocuments {...props} />);

    expect(await screen.findByText("Virtual account 12 · USD")).toBeVisible();
    expect(screen.getByText("Account Ownership Certificate (USD)")).toBeVisible();
    await screen.findByText("UNKNOWN · provider_confirmation_required");
    const download = screen.getByRole("button", { name: "Download Account Ownership Certificate (USD)" });
    expect(download).toBeDisabled();
    fireEvent.click(download);
    expect(screen.queryByText(/Virtual account (44|45|46)/)).toBeNull();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://wallet.test/api/admin/users/27/provider-accounts/nium/virtual-accounts?provider_account_id=83",
      "https://wallet.test/api/admin/users/27/virtual-accounts/12/payment-document-capabilities",
    ]);
    for (const [, options] of fetcher.mock.calls) {
      expect(options.method).toBe("GET");
      expect(options.redirect).toBe("error");
    }
  });

  it.each([
    ["empty", []],
    ["foreign account only", [{ id: 44, user_provider_account_id: 84, currency: "USD" }]],
  ])("shows an empty state for %s inventory without metadata or acquisition", async (_name, data) => {
    fetcher.mockResolvedValueOnce(json({ data }));
    render(<OwnedAccountDocuments {...props} />);
    expect(await screen.findByText("No owned virtual accounts are saved for this account.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    [401, "Your session is no longer valid. Sign in again to view owned inventory."],
    [403, "You do not have permission to view this owned inventory."],
    [404, "Owned inventory is unavailable for the selected customer or provider."],
    [422, "Saved owned inventory is unavailable."],
    [500, "A server error prevented loading owned inventory. Try again later."],
    [503, "A server error prevented loading owned inventory. Try again later."],
  ])("renders a safe, distinct outcome for HTTP %s", async (status, message) => {
    fetcher.mockResolvedValueOnce(json({ message: "private-provider-response secret-token", raw: { credential: "secret-token" } }, status));
    render(<OwnedAccountDocuments {...props} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(document.body.textContent).not.toMatch(/private-provider-response|secret-token/);
    expect(screen.queryByText("No owned virtual accounts are saved for this account.")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    new TypeError("private network diagnostic"),
    new DOMException("private timeout diagnostic", "AbortError"),
  ])("distinguishes network/timeout failures without exposing diagnostics", async (failure) => {
    fetcher.mockRejectedValueOnce(failure);
    render(<OwnedAccountDocuments {...props} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to connect to load owned inventory. Check your connection and try again.");
    expect(document.body.textContent).not.toMatch(/private|diagnostic/);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(["private invalid JSON", "null", '{"data":{}}', '{"message":"private"}'])(
    "treats an invalid response as unavailable, not empty or access denied", async (body) => {
      fetcher.mockResolvedValueOnce(new Response(body));
      render(<OwnedAccountDocuments {...props} />);
      expect(await screen.findByRole("alert")).toHaveTextContent("Saved owned inventory is unavailable.");
      expect(document.body.textContent).not.toContain("private");
      expect(screen.queryByText("No owned virtual accounts are saved for this account.")).toBeNull();
    },
  );

  it("aborts the previous scope and ignores a late inventory response after account selection changes", async () => {
    let resolveOld!: (response: Response) => void;
    fetcher.mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(json({ data: [] }));
    const { rerender } = render(<OwnedAccountDocuments {...props} />);
    const previousSignal = fetcher.mock.calls[0][1].signal as AbortSignal;
    rerender(<OwnedAccountDocuments {...props} userId={28} accountId={84} />);
    expect(previousSignal.aborted).toBe(true);
    await screen.findByText("No owned virtual accounts are saved for this account.");
    resolveOld(json({ data: [{ id: 12, user_provider_account_id: 83, currency: "USD" }] }));
    await waitFor(() => expect(screen.queryByText("Virtual account 12 · USD")).toBeNull());
    expect(fetcher.mock.calls[1][0]).toBe("https://wallet.test/api/admin/users/28/provider-accounts/nium/virtual-accounts?provider_account_id=84");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
