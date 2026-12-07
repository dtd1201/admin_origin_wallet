import { useQuery } from "@tanstack/react-query";
import { Eye, ReceiptText } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import PaymentFinancialDetails from "./PaymentFinancialDetails";
import { getAdminTransactionRecord, getAdminTransactionRecords } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const formatDate = (value?: string | null, dateOnly = false) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return new Intl.DateTimeFormat("en-US", dateOnly ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" }).format(parsed);
};

const formatAmount = (value?: string | number | null, currency?: string | null) => {
  if (value === null || value === undefined || value === "") return "-";
  const numeric = Number(value);
  const amount = Number.isFinite(numeric)
    ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 }).format(numeric)
    : String(value);
  return `${amount} ${currency || ""}`.trim();
};

const displayIdentifier = (value?: string | number | null) => {
  const normalized = String(value ?? "").trim();
  return normalized || "-";
};

const statusClassName = (status?: string | null) => {
  const normalized = String(status || "").toLowerCase();
  if (["completed", "posted", "clear"].includes(normalized)) return "bg-emerald-100 text-emerald-700 hover:bg-emerald-100";
  if (["failed", "rejected"].includes(normalized)) return "bg-red-100 text-red-700 hover:bg-red-100";
  if (["pending", "processing"].includes(normalized)) return "bg-amber-100 text-amber-700 hover:bg-amber-100";
  return "bg-slate-100 text-slate-700 hover:bg-slate-100";
};

const AdminTransactionRecords = () => {
  const { token } = useAuth();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [currency, setCurrency] = useState("");
  const [sort, setSort] = useState("newest");
  const filters = new URLSearchParams({ search, sort, ...(status ? { status } : {}), ...(currency.length === 3 ? { currency } : {}) }).toString();
  const recordsQuery = useQuery({
    queryKey: ["admin", "transaction-records", page, token, filters],
    enabled: !!token,
    queryFn: () => getAdminTransactionRecords(page, token, filters),
    refetchInterval: 15000,
  });
  const detailQuery = useQuery({
    queryKey: ["admin", "transaction-records", "detail", selectedId, token],
    enabled: !!token && selectedId !== null,
    queryFn: () => getAdminTransactionRecord(selectedId!, token),
    refetchInterval: 15000,
  });
  const rows = recordsQuery.data?.data ?? [];
  const canBack = (recordsQuery.data?.current_page ?? page) > 1;
  const canNext = (recordsQuery.data?.current_page ?? page) < (recordsQuery.data?.last_page ?? page);

  return <div className="px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
    <div className="grid gap-6 [min-width:1800px]:grid-cols-[minmax(0,1.8fr)_minmax(360px,0.65fr)]">
      <Card className="rounded-[28px] border-0 shadow-[0_18px_60px_rgba(15,23,42,0.08)]">
        <CardHeader><CardTitle className="flex items-center gap-2 text-2xl"><ReceiptText className="h-6 w-6 text-emerald-600" />Transaction records</CardTitle><CardDescription>Payment activity and provider observations. Authorized funds and posted debits are shown separately.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input className="h-10 rounded-xl border px-3" aria-label="Search transactions" value={search} placeholder="Search reference" onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select aria-label="Transaction status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{["processing","pending","completed","exception","failed","returned","refunded","cancelled"].map((s) => <option key={s}>{s}</option>)}</select>
            <input aria-label="Transaction currency" className="h-10 w-28 rounded-xl border px-3" placeholder="Currency" maxLength={3} value={currency} onChange={(e) => { setCurrency(e.target.value.toUpperCase().replace(/[^A-Z]/g, "")); setPage(1); }} />
            <select aria-label="Sort transactions" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
          </div>
          {recordsQuery.isError ? <ErrorPanel message={recordsQuery.error instanceof Error ? recordsQuery.error.message : "Unable to load transaction records."} /> : null}
          <div className="overflow-hidden rounded-3xl border border-slate-200"><div className="overflow-x-auto"><Table className="min-w-[900px] table-fixed [min-width:1800px]:min-w-0"><TableHeader><TableRow><TableHead className="w-[16%]">Record</TableHead><TableHead className="w-[18%]">Type</TableHead><TableHead className="w-[14%]">Direction</TableHead><TableHead className="w-[12%]">Amount</TableHead><TableHead className="w-[9%]">Fee</TableHead><TableHead className="w-[10%]">Status</TableHead><TableHead className="w-[13%]">Booked</TableHead><TableHead className="w-[8%] text-right">Detail</TableHead></TableRow></TableHeader><TableBody>
            {rows.length ? rows.map((record) => <TableRow key={record.id}><TableCell><div className="break-all font-semibold leading-5 text-slate-900">{displayIdentifier(record.external_transaction_id)}</div><div className="text-xs text-slate-400">Record {displayIdentifier(record.id)}</div></TableCell><TableCell className="break-words text-xs leading-5 [overflow-wrap:anywhere]">{record.transaction_type || "-"}</TableCell><TableCell className="break-words text-xs leading-5 [overflow-wrap:anywhere]">{record.direction || "-"}</TableCell><TableCell className="whitespace-nowrap text-sm">{record.payment && !record.payment.posted_debit ? `Authorized ${formatAmount(record.payment.authorized.amount, record.payment.authorized.currency)}` : record.billing_observation ? `Observed ${formatAmount(record.billing_observation.amount, record.billing_observation.currency)}` : formatAmount(record.amount, record.currency)}</TableCell><TableCell className="whitespace-nowrap text-sm">{formatAmount(record.fee_amount, record.currency)}</TableCell><TableCell><Badge className={statusClassName(record.status)}>{record.status || "unknown"}</Badge></TableCell><TableCell className="text-xs leading-5">{formatDate(record.booked_at)}</TableCell><TableCell className="text-right"><Button type="button" size="sm" variant="outline" onClick={() => setSelectedId(record.id)}><Eye className="h-4 w-4" />Inspect</Button></TableCell></TableRow>) : <TableRow><TableCell colSpan={8} className="h-36 text-center text-slate-500">{recordsQuery.isLoading ? "Loading transaction records..." : "No transaction records found."}</TableCell></TableRow>}
          </TableBody></Table></div></div>
          <div className="flex items-center justify-between text-sm text-slate-500"><span>Page {recordsQuery.data?.current_page ?? page} of {recordsQuery.data?.last_page ?? 1}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={!canBack} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><Button type="button" size="sm" variant="outline" disabled={!canNext} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </CardContent>
      </Card>

      <Card className="rounded-[28px] border-0 shadow-[0_18px_60px_rgba(15,23,42,0.08)]">
        <CardHeader><CardTitle>Transaction detail</CardTitle><CardDescription>Inspect payment references and financial observations.</CardDescription></CardHeader>
        <CardContent>{detailQuery.isLoading ? <Loading text="Loading transaction detail..." /> : detailQuery.isError ? <ErrorPanel message={detailQuery.error instanceof Error ? detailQuery.error.message : "Unable to load transaction detail."} /> : detailQuery.data ? <div className="space-y-4">
          <div className="rounded-3xl bg-slate-950 p-5 text-white"><div className="text-xs uppercase tracking-[0.2em] text-emerald-300">Transaction</div><div className="mt-2 text-xl font-semibold">{displayIdentifier(detailQuery.data.external_transaction_id)}</div><div className="mt-3"><Badge className={statusClassName(detailQuery.data.status)}>{detailQuery.data.status || "unknown"}</Badge></div></div>
          <div className="grid gap-3 md:grid-cols-2 [min-width:1800px]:grid-cols-1"><Detail label="Record ID" value={displayIdentifier(detailQuery.data.id)} /><Detail label="External transaction" value={displayIdentifier(detailQuery.data.external_transaction_id)} /><Detail label="User ID" value={displayIdentifier(detailQuery.data.user_id)} /><Detail label="Provider ID" value={displayIdentifier(detailQuery.data.provider_id)} /><Detail label="Bank account" value={displayIdentifier(detailQuery.data.bank_account_id)} /><Detail label="Transfer" value={displayIdentifier(detailQuery.data.transfer_id)} /><Detail label="Type" value={detailQuery.data.transaction_type || "-"} /><Detail label="Direction" value={detailQuery.data.direction || "-"} /><Detail label="Amount" value={formatAmount(detailQuery.data.amount, detailQuery.data.currency)} /><Detail label="Fee" value={formatAmount(detailQuery.data.fee_amount, detailQuery.data.currency)} /><Detail label="Status" value={detailQuery.data.status || "-"} /><Detail label="Booked" value={formatDate(detailQuery.data.booked_at)} /><Detail label="Value date" value={formatDate(detailQuery.data.value_date, true)} /><Detail label="Compliance review" value={detailQuery.data.compliance_review_required ? "required" : "not required"} /><Detail label="Compliance status" value={detailQuery.data.compliance_status || "-"} /><Detail label="Compliance reviewed" value={formatDate(detailQuery.data.compliance_reviewed_at)} /><Detail label="Created" value={formatDate(detailQuery.data.created_at)} /><Detail label="Updated" value={formatDate(detailQuery.data.updated_at)} /></div>
          {detailQuery.data.payment && <PaymentFinancialDetails payment={detailQuery.data.payment} providerReference={detailQuery.data.provider_reference} />}
          {detailQuery.data.billing_observation && <Detail label="Billing observation" value={formatAmount(detailQuery.data.billing_observation.amount, detailQuery.data.billing_observation.currency)} />}
          {detailQuery.data.destination_observation && <Detail label="Payout observation" value={formatAmount(detailQuery.data.destination_observation.amount, detailQuery.data.destination_observation.currency)} />}
          {detailQuery.data.correlation_pending && <p>Provider activity is awaiting verified payment correlation.</p>}
          {detailQuery.data.description ? <TextDetail label="Description" value={detailQuery.data.description} /> : null}
          {detailQuery.data.reference_text ? <TextDetail label="Reference" value={displayIdentifier(detailQuery.data.reference_text)} /> : null}
        </div> : <Loading text="Select a transaction record to inspect." />}</CardContent>
      </Card>
    </div>
  </div>;
};

const Detail = ({ label, value }: { label: string; value: string }) => <div className="rounded-2xl border border-slate-200 p-3"><div className="text-xs uppercase tracking-[0.14em] text-slate-400">{label}</div><div className="mt-1 break-words font-medium text-slate-900">{value}</div></div>;
const TextDetail = ({ label, value }: { label: string; value: string }) => <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="text-xs uppercase tracking-[0.14em] text-slate-400">{label}</div><div className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{value}</div></div>;
const Loading = ({ text }: { text: string }) => <div className="rounded-3xl border border-dashed border-slate-300 py-16 text-center text-slate-500">{text}</div>;
const ErrorPanel = ({ message }: { message: string }) => <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{message}</div>;
export default function AuthenticatedTransactionRecords() {
  const { token } = useAuth();
  return <AdminTransactionRecords key={token ?? ""} />;
}
