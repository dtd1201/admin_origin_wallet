import { useQuery } from "@tanstack/react-query";
import { Eye, ReceiptText } from "lucide-react";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import TransactionRecordDetails from "./TransactionRecordDetails";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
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
    <div className="space-y-6">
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
            {rows.length ? rows.map((record) => <TableRow key={record.id}><TableCell><div className="break-all font-semibold leading-5 text-slate-900">{displayIdentifier(record.external_transaction_id)}</div><div className="text-xs text-slate-400">Record {displayIdentifier(record.id)}</div></TableCell><TableCell className="break-words text-xs leading-5 [overflow-wrap:anywhere]">{record.transaction_type || "-"}</TableCell><TableCell className="break-words text-xs leading-5 [overflow-wrap:anywhere]">{record.direction || "-"}</TableCell><TableCell className="whitespace-nowrap text-sm">{record.payment && !record.payment.posted_debit ? `Authorized ${formatAmount(record.payment.authorized.amount, record.payment.authorized.currency)}` : record.billing_observation ? `Observed ${formatAmount(record.billing_observation.amount, record.billing_observation.currency)}` : formatAmount(record.amount, record.currency)}</TableCell><TableCell className="whitespace-nowrap text-sm">{formatAmount(record.fee_amount, record.currency)}</TableCell><TableCell><Badge className={statusClassName(record.status)}>{record.status || "unknown"}</Badge></TableCell><TableCell className="text-xs leading-5">{formatDate(record.booked_at)}</TableCell><TableCell className="text-right"><Button type="button" size="sm" variant="outline" onClick={(event) => { detailTrigger.current = event.currentTarget; setSelectedId(record.id); }}><Eye className="h-4 w-4" />Inspect</Button></TableCell></TableRow>) : <TableRow><TableCell colSpan={8} className="h-36 text-center text-slate-500">{recordsQuery.isLoading ? "Loading transaction records..." : "No transaction records found."}</TableCell></TableRow>}
          </TableBody></Table></div></div>
          <div className="flex items-center justify-between text-sm text-slate-500"><span>Page {recordsQuery.data?.current_page ?? page} of {recordsQuery.data?.last_page ?? 1}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={!canBack} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><Button type="button" size="sm" variant="outline" disabled={!canNext} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </CardContent>
      </Card>

      <Dialog open={selectedId !== null} onOpenChange={(open) => { if (!open) setSelectedId(null); }}>
        <DialogContent className="wallet-ui max-h-[90dvh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto rounded-3xl p-5 sm:p-8"
          onCloseAutoFocus={(event) => { event.preventDefault(); detailTrigger.current?.focus(); }}>
          <DialogHeader className="sr-only"><DialogTitle>Transaction detail</DialogTitle>
            <DialogDescription>Payment information, accounting and authorized operational information.</DialogDescription></DialogHeader>
          {detailQuery.isLoading && <Loading text="Loading transaction detail..." />}
          {detailQuery.isError && <ErrorPanel message={detailQuery.error instanceof Error ? detailQuery.error.message : "Unable to load transaction detail."} />}
          {!detailQuery.isLoading && !detailQuery.isError && detailQuery.data && <TransactionRecordDetails record={detailQuery.data} documentContext={token ? { token, admin: true, basePath: `/admin/transaction-activity/${encodeURIComponent(String(detailQuery.data.id))}` } : undefined} />}
        </DialogContent>
      </Dialog>
    </div>
  </div>;
};

const Loading = ({ text }: { text: string }) => <div className="rounded-3xl border border-dashed border-slate-300 py-16 text-center text-slate-500">{text}</div>;
const ErrorPanel = ({ message }: { message: string }) => <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{message}</div>;
export default function AuthenticatedTransactionRecords() {
  const { token } = useAuth();
  return <AdminTransactionRecords key={token ?? ""} />;
}
