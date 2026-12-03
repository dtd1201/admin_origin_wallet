import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { swiftDisclosure, dynamicDispatchStates, dynamicMoney, getDynamicPayment, getDynamicPayments, type AdminDynamicPayment, type DynamicDispatchState } from "./dynamicMonitoring";

const value = (text: string | number | null | undefined) => text === null || text === undefined || text === "" ? "Unavailable" : String(text);
const message = (error: unknown) => error instanceof Error ? error.message : "Dynamic monitoring is unavailable.";

export default function AdminDynamicMonitoring() {
  const { token } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DynamicDispatchState | "">("");
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["admin", "dynamic-monitoring", token, page, status, search], enabled: !!token,
    retry: false, queryFn: () => getDynamicPayments(token!, page, status, search) });
  const detail = useQuery({ queryKey: ["admin", "dynamic-monitoring-detail", token, selected], enabled: !!token && !!selected,
    retry: false, staleTime: 0, refetchOnMount: "always", queryFn: () => getDynamicPayment(token!, selected!) });
  return <div className="wallet-ui px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
    <Card className="wallet-card min-w-0 rounded-[28px] border-0">
      <CardHeader><CardTitle>Dynamic payments</CardTitle>
        <CardDescription>Read-only monitoring of existing payments. Financial Candidates are not payment transactions. Provider status and wallet settlement are separate.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setSelected(null); setPage(1); setSearch(draftSearch); }}>
          <label className="grid gap-2">Dispatch state<select aria-label="Dynamic dispatch state" value={status}
            className="h-10 rounded-xl border bg-background px-3" onChange={(event) => {
              const next = event.target.value;
              if (next === "" || dynamicDispatchStates.some((state) => state === next)) {
                setStatus(next as DynamicDispatchState | ""); setPage(1); setSelected(null);
              }
            }}><option value="">All dispatch states</option>{dynamicDispatchStates.map((state) => <option key={state} value={state}>{state}</option>)}</select></label>
          <label className="grid min-w-0 flex-1 gap-2">Exact customer email, transaction ID or reference
            <Input aria-label="Dynamic exact search" maxLength={100} value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} /></label>
          <Button type="submit" variant="outline">Search Dynamic payments</Button>
          <Button type="button" variant="outline" disabled={list.isFetching} onClick={() => void list.refetch()}>Refresh Dynamic payments</Button>
        </form>
        {list.isLoading && <p role="status">Loading Dynamic payments…</p>}
        {list.isError && <p role="alert">{message(list.error)}</p>}
        {!list.isLoading && !list.isError && list.data?.data.length === 0 && <p>No Dynamic payments found.</p>}
        {!list.isError && !!list.data?.data.length && <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Payment / Customer</TableHead><TableHead>Corridor</TableHead><TableHead>Authorized debit</TableHead>
            <TableHead>Reservation</TableHead><TableHead>Dispatch / Provider</TableHead><TableHead>Accounting</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
          <TableBody>{list.data.data.map((item) => <TableRow key={item.id}>
            <TableCell className="max-w-xs break-all">{item.id}<br />{value(item.customer.email)}<br />{value(item.client_reference)}</TableCell>
            <TableCell>{value(item.corridor.destination_country)} · {value(item.corridor.destination_currency)} · {value(item.corridor.payout_rail)}</TableCell>
            <TableCell>{dynamicMoney(item.amounts.authorized_debit)}</TableCell>
            <TableCell><Badge variant="outline">{value(item.reservation?.state)}</Badge></TableCell>
            <TableCell>{value(item.dispatch.state)} / {value(item.dispatch.provider_status)}{item.dispatch.outcome_uncertain && <p>Provider outcome uncertain. Do not resubmit.</p>}</TableCell>
            <TableCell>{item.accounting.reconciled ? "Wallet accounting reconciled" : item.contract.v2_authority ? "See provider and financial states" : "Wallet settlement unverified"}<br />{value(item.accounting.financial_state)}</TableCell>
            <TableCell><Button variant="outline" onClick={() => setSelected(item.id)}>View Dynamic payment {item.id}</Button></TableCell>
          </TableRow>)}</TableBody></Table></div>}
        <div className="flex items-center gap-3" aria-label="Dynamic pagination">
          <Button variant="outline" disabled={list.isFetching || page <= 1} onClick={() => setPage((current) => current - 1)}>Previous Dynamic page</Button>
          <span>Page {page}</span><Button variant="outline" disabled={list.isFetching || !list.data?.has_more || list.isError}
            onClick={() => { if (list.data?.next_page) setPage(list.data.next_page); }}>Next Dynamic page</Button>
        </div>
      </CardContent>
    </Card>
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Dynamic payment details</DialogTitle>
        <DialogDescription>Monitoring only. Recovery eligibility is informational and does not authorize a financial action.</DialogDescription></DialogHeader>
        {detail.isLoading && <p role="status">Loading Dynamic payment details…</p>}
        {detail.isError && <p role="alert">{message(detail.error)}</p>}
        {!detail.isError && detail.data?.id === selected && <DynamicPaymentDetail item={detail.data} />}
        <Button variant="outline" disabled={detail.isFetching} onClick={() => void detail.refetch()}>Refresh Dynamic details</Button>
      </DialogContent>
    </Dialog>
  </div>;
}

export function DynamicPaymentDetail({ item: i }: { item: AdminDynamicPayment }) {
  const swift = i.status_contract_version === "nium-dynamic-admin-status-v3" ? i.financial_semantics : null;
  const rows: [string, string][] = [
    ...(swift ? [["Instructed payout", dynamicMoney(i.amounts.destination)], ["SWIFT charge treatment", "SHA · provider default omitted"],
      ["Final recipient net", "Unknown — not guaranteed"], ["Intermediary deductions", "Unknown; may reduce payout"]] as [string,string][] : []),
    ["Transaction", i.id], ["Customer", `${value(i.customer.name)} · ${value(i.customer.email)} · #${i.customer.id}`],
    ["Beneficiary", `${value(i.beneficiary.name)} · #${i.beneficiary.id}`], ["Client reference", value(i.client_reference)],
    ["Financial contract", `${value(i.contract.version)} · ${i.contract.interpretation}`], ["V2 financial authority", i.contract.v2_authority ? "Verified customer consent" : "Unavailable"],
    ["Corridor", `${value(i.corridor.source_currency)} → ${value(i.corridor.destination_country)} / ${value(i.corridor.destination_currency)} / ${value(i.corridor.payout_rail)}`],
    ["Amount direction", value(i.amount_mode)], ["Amount classification", i.amounts.classification],
    ["Source input", dynamicMoney(i.amounts.source_input)], ["Destination input", dynamicMoney(i.amounts.destination_input)],
    [i.contract.v2_authority ? "Confirmed principal" : "Historical principal", dynamicMoney(i.amounts.principal)], [i.contract.v2_authority ? "Confirmed authorized debit" : "Historical authorized debit", dynamicMoney(i.amounts.authorized_debit)],
    [i.contract.v2_authority ? "Confirmed destination amount" : "Historical destination amount", dynamicMoney(i.amounts.destination)], ["Historical fee", dynamicMoney(i.amounts.historical_fee)],
    ["Provider fee evidence", i.amounts.provider_fee_classification],
    [i.contract.v2_authority ? "Customer-confirmed Nium fees" : "Observed provider fees", i.amounts.provider_fees === null ? "Unavailable" : i.amounts.provider_fees.length
      ? i.amounts.provider_fees.map(dynamicMoney).join(", ") : "No fee records projected"],
    ["Recipient net", swift ? "Unknown — not guaranteed" : dynamicMoney(i.amounts.recipient_net)], ["Reservation", value(i.reservation?.state)],
    ["Reservation amount", dynamicMoney(i.reservation?.amount)], ["Debit posted", i.reservation?.debit_posted ? "Yes" : "No posting established"],
    ["Reservation released", value(i.reservation?.released_at)], ["Dispatch state", value(i.dispatch.state)],
    ["Submission attempts", value(i.dispatch.attempts)], ["Provider reference", value(i.dispatch.provider_reference)], ["Provider status", value(i.dispatch.provider_status)],
    ["Provider outcome", i.dispatch.outcome_uncertain ? "Uncertain — do not resubmit" : "See provider status"],
    ["Financial state", value(i.accounting.financial_state)], ["Financial risk", value(i.accounting.risk_state)],
    [i.contract.v2_authority ? "Overall completion" : "Wallet accounting", i.accounting.reconciled ? "Reconciled" : i.contract.v2_authority ? "Pending — see financial state" : "Settlement unverified"], ["Exception", value(i.accounting.exception_code)],
    ["Observed provider wallet debit USD", value(i.accounting.observed_wallet_debit_usd)],
    ["Observed provider wallet debits", i.accounting.observed_wallet_debits === null ? "Unavailable" : i.accounting.observed_wallet_debits.map(dynamicMoney).join(", ") || "No debit records projected"],
    ["Provider minus customer USD", value(i.accounting.provider_minus_customer_usd)], ["Destination minus historical amount", value(i.accounting.destination_minus_estimate)],
    ["Read-only reconciliation eligible", i.recovery.read_only_reconciliation_eligible === null ? "Unavailable" : i.recovery.read_only_reconciliation_eligible ? "Yes — informational only" : "No"],
    ["Reference present", i.recovery.reference_present ? "Yes" : "No — reference recovery requires review"],
    ["Recovery scheduled", i.recovery.scheduled ? "Yes" : "No"], ["Reconciliation attempts", value(i.recovery.attempts)],
    ["Next reconciliation", value(i.recovery.next_at)],
    ["Reconciliation claimed", value(i.recovery.claimed_at)],
    ...(i.financial_v2 ? [
      ["Observed remittance debit (financial verification pending)", dynamicMoney(i.financial_v2.unverified_provider_debit)],
      ["Verified actual principal", dynamicMoney(i.financial_v2.actual_principal)],
      ["Verified actual fees", i.financial_v2.actual_fees?.map(dynamicMoney).join(", ") ?? "Unavailable"],
      ["Observed verified principal", dynamicMoney(i.financial_v2.observed_principal)],
      ["Observed verified fees", i.financial_v2.observed_fees?.map(dynamicMoney).join(", ") ?? "Unavailable"],
      ["Verified actual debit USD", value(i.financial_v2.actual_debit_usd)], ["Actual USD refund credited", value(i.financial_v2.actual_refund_usd)],
      ["Actual return credits", i.financial_v2.refunds.map(dynamicMoney).join(", ") || "No credits posted"],
      ["Return funds pending", i.financial_v2.return_funds_pending ? "Yes — actual credits required" : "See financial state"],
    ] as [string,string][] : []),
    ...Object.entries(i.times).map(([key, time]): [string, string] => [key.replace(/_/g, " "), value(time)]),
  ];
  return <section aria-label="Dynamic financial monitoring" className="space-y-4">
    {swift && <p>{swiftDisclosure}</p>}
    <p>Provider PAID does not alone establish wallet settlement or beneficiary-bank delivery. {i.contract.v2_authority ? "RETURNED does not establish a refund; only actual posted return credits are shown." : "Historical fees are not verified V2 terms."}</p>
    {i.contract.interpretation === "UNSUPPORTED" && <p role="alert">Unsupported financial contract. Historical accounting interpretation is unavailable.</p>}
    <dl className="space-y-3">{rows.map(([label, text]) => <div key={label} className="grid gap-1 border-b pb-2 sm:grid-cols-2">
      <dt>{label}</dt><dd className="break-all font-medium">{text}</dd></div>)}</dl>
  </section>;
}
