import { swiftCharge, type AdminDynamicPayment } from "@/pages/admin/dynamicMonitoring";

// Synthetic offline fixture, copied from the existing approved SWIFT reader tests.
export const swiftMonitoringFixture=():AdminDynamicPayment=>({
  id:"11111111-1111-4111-8111-111111111111",record_type:"PAYMENT_INTENT",status_contract_version:"nium-dynamic-admin-status-v3",
  financial_semantics:{financial_semantics_version:"NIUM_SWIFT_SHA_PAYOUT_V1",quoted_destination_amount:"80.03",destination_amount_semantics:"INSTRUCTED_PAYOUT",
    recipient_net:null,net_amount_guarantee:"NOT_GUARANTEED",intermediary_deductions:"UNKNOWN_MAY_REDUCE_PAYOUT",swift_fee:{...swiftCharge},disclosure_version:"SWIFT_SHA_NET_UNCERTAIN_V1"},
  customer:{id:12,name:"Synthetic Customer",email:"synthetic@example.test"},beneficiary:{id:4,name:"Synthetic Payee"},client_reference:"synthetic-reference",
  contract:{version:"nium-dynamic-execution-intent-v2",interpretation:"VERIFIED_V2",v2_authority:true},
  corridor:{source_currency:"USD",destination_country:"GB",destination_currency:"GBP",payout_rail:"SWIFT"},amount_mode:"SOURCE_AMOUNT",
  amounts:{classification:"VERIFIED_CUSTOMER_CONSENT",source_input:{currency:"USD",amount:"100.01"},destination_input:null,principal:{currency:"USD",amount:"100.01"},
    authorized_debit:{currency:"USD",amount:"100.01"},destination:{currency:"GBP",amount:"80.03"},historical_fee:null,provider_fee_classification:"VERIFIED_CONSENT_COMPONENTS",provider_fees:[],recipient_net:null},
  reservation:{state:"consumed",amount:{currency:"USD",amount:"100.01"},debit_posted:true,released_at:null},
  dispatch:{state:"matched",attempts:1,provider_reference:"RT-synthetic",provider_status:"PAID",outcome_uncertain:false},
  accounting:{financial_state:"settled",risk_state:"V2_AUTHENTICATED_ACCOUNTING",reconciled:true,exception_code:null,provider_minus_customer_usd:null,destination_minus_estimate:null,
    observed_wallet_debit_usd:"100.01",observed_wallet_debits:[{currency:"USD",amount:"100.01"}],binding_supported:true},
  financial_v2:{actual_principal:{currency:"USD",amount:"100.01"},actual_fees:[],observed_principal:{currency:"USD",amount:"100.01"},observed_fees:[],
    actual_debit_usd:"100.01",actual_refund_usd:"40",refunds:[{currency:"USD",amount:"40"}],return_funds_pending:false,latest_observation_verified:true,settlement_receipt_id:"synthetic-receipt",can_resubmit:false},
  recovery:{informational_only:true,reference_present:true,read_only_reconciliation_eligible:false,scheduled:true,attempts:1,next_at:null,claimed_at:null},
  times:{created_at:null,consented_at:null,quote_expires_at:null,claimed_at:null,submission_started_at:null,reconciled_at:null},
});
