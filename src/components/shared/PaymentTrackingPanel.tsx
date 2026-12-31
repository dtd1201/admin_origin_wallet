import type { PaymentTracking, TrackingEvent } from "@/lib/paymentDocuments";

const coverage = { LATEST_ONLY: "Latest saved observation only", PARTIAL_HISTORY: "Partial saved history", VERIFIED_HISTORY: "Verified saved history" };
const sourceLabels: Record<string, string> = { retained_webhook: "Saved webhook", transfer_webhook_snapshot: "Saved transfer observation",
  saved_remittance_audit: "Saved audit response", saved_transfer_observation: "Saved transfer observation" };

function time(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Unavailable";
  return <time dateTime={value}>{new Date(value).toLocaleString("en-GB", { timeZone: "UTC", timeZoneName: "short" })}</time>;
}

function ObservationTimes({ event }: { event: TrackingEvent }) {
  return <dl className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
    <div><dt>Provider event time</dt><dd>{event.event_at ? time(event.event_at) : "Provider event time unavailable"}</dd></div>
    <div><dt>System received / captured time</dt><dd>{time(event.capture_at)}</dd></div>
    {event.processed_at && <div><dt>System processed time</dt><dd>{time(event.processed_at)}</dd></div>}
  </dl>;
}

export default function PaymentTrackingPanel({ tracking, error }: { tracking: PaymentTracking | null; error: string }) {
  return <section aria-label="Payment Tracking" className="space-y-3">
    <h3 className="text-base font-semibold">Payment Tracking</h3>
    {error ? <p role="alert" className="text-sm text-muted-foreground">{error}</p> : !tracking
      ? <p role="status" className="text-sm">Loading saved tracking…</p>
      : tracking.availability !== "AVAILABLE"
        ? <p className="text-sm text-muted-foreground">No scoped tracking observation is saved for this payment.</p>
        : <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Provider status</dt><dd>{tracking.status}</dd></div>
            {tracking.substatus && <div><dt className="text-muted-foreground">Provider substatus</dt><dd>{tracking.substatus.replace(/_/g, " ")}</dd></div>}
            <div><dt className="text-muted-foreground">Coverage</dt><dd>{coverage[tracking.coverage] ?? "Coverage unavailable"}</dd></div>
            <div><dt className="text-muted-foreground">History completeness</dt><dd>{tracking.history_complete === true ? "Complete history verified" : "Partial history"}</dd></div>
            {tracking.estimated_delivery && <div><dt className="text-muted-foreground">Estimated delivery</dt><dd>{time(tracking.estimated_delivery)} (estimate)</dd></div>}
            {tracking.gpi && <div><dt className="text-muted-foreground">SWIFT GPI observation</dt><dd>{tracking.gpi.reason_code}{tracking.gpi.reason_code === "G001" ? " · Further updates may be unavailable" : ""}</dd></div>}
          </dl>
          <ObservationTimes event={tracking} />
          <p className="text-xs text-muted-foreground">Times shown in UTC. Saved observations may not be current. PAID does not confirm credit to the recipient’s account. DEEMED_PAID does not verify beneficiary credit.</p>
          {tracking.current_observation_basis === "system_capture_time" && <p className="text-xs text-muted-foreground">The matching observation was selected by system capture time; provider event order is not established.</p>}
          {tracking.events.length > 0 ? <ol aria-label="Saved provider events" className="space-y-3 border-l pl-4">
            {tracking.events.map((event, index) => <li key={index} className="text-sm">
              <div>{event.status}</div>
              {event.substatus && <div className="text-xs">Provider substatus: {event.substatus.replace(/_/g, " ")}</div>}
              <ObservationTimes event={event} />
              {event.sources?.length > 0 && <div className="mt-1 text-xs text-muted-foreground">{[...new Set(event.sources.map((source) => sourceLabels[source]).filter(Boolean))].join(" · ")}</div>}
            </li>)}
          </ol> : <p className="text-sm text-muted-foreground">No verified event timeline is saved.</p>}
          {!tracking.chronology_verified && tracking.events.length > 1 && <p className="text-xs text-muted-foreground">Event order has not been verified. Provider-timed events are listed first; observations without provider times use system capture order where available.</p>}
          {tracking.sources_truncated && <p className="text-xs text-muted-foreground">Only a limited set of saved observations is shown.</p>}
        </>}
  </section>;
}
