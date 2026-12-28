export const base = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://localledger.aiotfy.com'
).replace(/\/+$/, '')
export const homeTitle = 'LocalLedger | Private Financial File Converter'
export const homeDescription =
  'Convert Amazon, Stripe, PayPal and Shopify reports to journals, switch bank file formats and extract text PDFs. Your files stay in your browser.'
export const homeHowToSteps = [
  'Choose a module and load your file locally in the browser.',
  'Inspect the auto-mapped columns and check that the journal preview balances.',
  'Adjust account names or codes to match your chart of accounts if needed.',
  'Download the QBO, Xero, SaasAnt, OFX or CSV file for your workflow with 0 bytes uploaded.',
]
export const homeFAQ = [
  [
    'Where do my files go?',
    'Files stay in browser memory. LocalLedger reads them locally and creates downloads on your device. Reload the page to clear the active preview.',
  ],
  [
    'What can I export for free?',
    'Every bank conversion includes all transactions. Settlement journals and PDF conversions include a full preview and the first 10 export lines.',
  ],
  [
    'What is the difference between QBO and a QuickBooks journal?',
    'A QBO Web Connect file contains bank transactions. The settlement converter creates a CSV with debit and credit lines for a QuickBooks Online journal.',
  ],
  [
    'Can I use a photographed statement?',
    'Only PDFs with selectable text are supported. Scans and photos need a separate text recognition step.',
  ],
]

type Guide = {
  slug: string
  title: string
  description: string
  summary: string
  headers: { source: string; target: string; note: string }[]
  errors: { error: string; cause: string; fix: string }[]
  steps: string[]
  faq: [string, string][]
  manual?: boolean
  comparison?: boolean
  relatedSlugs?: string[]
  sampleCta?: { href: string; label: string; note: string }
}
export const labels = ['Settlement journals', 'Bank formats', 'PDF statements']
const settlement: Guide[] = [
  {
    slug: 'amazon-settlement-to-quickbooks',
    title: 'Amazon Settlement to QuickBooks Online',
    description:
      'Turn an Amazon Flat File V2 settlement into a QuickBooks journal CSV. Separate principal, shipping, tax and fees and check the deposit against the bank.',
    summary:
      'Build one QuickBooks Online journal per Amazon Flat File V2 settlement. Reconcile the net bank line after separating refund components, claims and liquidation fees from ordinary sales.',
    headers: [
      {
        source: 'settlement-id',
        target: 'Journal No',
        note: 'Repeat the same identifier across the entire entry.',
      },
      {
        source: 'deposit-date',
        target: 'Journal Date',
        note: 'Check the MM/DD/YYYY date against the transfer advice.',
      },
      {
        source: 'transaction-type',
        target: 'Account',
        note: 'Separate Order, Refund, Chargeback, A-to-z Guarantee and Liquidations. Split liquidation proceeds from brokerage fees.',
      },
      {
        source: 'amount-type / amount-description',
        target: 'Account',
        note: 'On Refund rows, map MarketplaceFacilitatorTax to Refund tax and ShippingChargeback to Refund shipping.',
      },
      {
        source: 'amount',
        target: 'Debits / Credits',
        note: 'A positive principal credits sales. A negative commission debits selling fees.',
      },
      {
        source: 'total-amount',
        target: 'Debits / Credits',
        note: 'Compare with the calculated bank line. A positive deposit debits Checking.',
      },
    ],
    errors: [
      {
        error: 'Line Account invalid',
        cause: 'A mapped name differs from the QuickBooks chart.',
        fix: 'Copy the active account name including its parent for a subaccount.',
      },
      {
        error: 'Settlement total mismatch',
        cause: 'The export excludes reserve movements or refunds.',
        fix: 'Restore all detail for the settlement ID and compare the signed sum with total-amount.',
      },
      {
        error: 'Debits and credits do not balance',
        cause: 'A partial download stops before the bank line.',
        fix: 'Use the complete balanced entry and check both totals before posting.',
      },
    ],
    steps: [
      'Select a single settlement ID. Keep the total row so you can compare the expected deposit with the sum of the individual amounts.',
      'Compare Refund tax and Refund shipping against their order IDs. Check claim recoveries for the opposite sign.',
      'Map each category to the exact account name in QuickBooks. Check Journal No and Journal Date across every line before importing the CSV.',
    ],
    faq: [
      [
        'Why is the deposit smaller than sales?',
        'Commission, fulfillment costs and reserves can reduce a payout. Compare the journal debit to Checking with the bank deposit, then tie each deduction to its detail rows.',
      ],
      [
        'Is ShippingChargeback always a card dispute?',
        'On a refund it can represent returned shipping. Check transaction-type for a separate chargeback event.',
      ],
      [
        'How do I match a liquidation payment?',
        'Tie proceeds and brokerage fees separately to the liquidation detail, then include their net effect in the deposit.',
      ],
    ],
  },
  {
    slug: 'amazon-settlement-to-xero',
    title: 'Amazon Settlement to Xero Manual Journal CSV',
    description:
      'Map Amazon settlement categories to Xero account codes. Review signed amounts, separate selling and FBA fees and reconcile the net transfer in one journal.',
    summary:
      'Use a Xero Manual Journal to post Amazon activity to ledger codes. Clear the transfer through Bank Clearing when the bank statement arrives.',
    headers: [
      {
        source: 'settlement-id',
        target: '*Narration',
        note: 'Identify the settlement on every line of the journal.',
      },
      {
        source: 'deposit-date',
        target: '*Date',
        note: 'Read as DD/MM/YYYY. Check 04/05 against the original month.',
      },
      {
        source: 'amount-description',
        target: 'Description',
        note: 'Review the grouped category label against its detail.',
      },
      {
        source: 'amount-type / transaction-type',
        target: '*AccountCode',
        note: 'Use your chart codes. The bank leg defaults to Bank Clearing 1090.',
      },
      {
        source: 'Tax / MarketplaceFacilitatorTax',
        target: '*TaxRate',
        note: 'The export uses No Tax on every line. Review tax amounts separately.',
      },
      {
        source: 'amount',
        target: 'Amount',
        note: 'Positive means debit and negative means credit. Each part must sum to zero.',
      },
    ],
    errors: [
      {
        error: 'Invalid account code',
        cause: '1090 is missing or points to a bank account.',
        fix: 'Select an active clearing ledger code that accepts manual journals.',
      },
      {
        error: 'Invalid tax rate',
        cause: 'A spreadsheet replaced No Tax with a numeric rate.',
        fix: "Check the organisation's tax names and restore the matching text.",
      },
      {
        error: 'Clearing account has a residual',
        cause: 'Only one numbered file was posted.',
        fix: 'Check every part and verify that Journal split clearing pairs cancel.',
      },
    ],
    steps: [
      'Start with the tab-separated report and identify the settlement end and deposit dates. Look for withheld amounts under Reserve.',
      'Sum Amount in each export part and check that the combined clearing movement equals the reported payout.',
      'Enter your Xero codes as text to keep any leading zeros. The Amount column uses positive debits and negative credits. Check the No Tax setting before posting.',
    ],
    faq: [
      [
        'What should the Amount column total?',
        'It should sum to zero. For example, a 100 sale with 15 in fees produces -100 for sales, 15 for fees and 85 for the deposit.',
      ],
      [
        'What happens above 300 rows?',
        'LocalLedger splits large Xero journals into balanced files of up to 300 lines. Oversized groups use offsetting clearing lines between parts.',
      ],
      [
        'How do I clear a positive payout?',
        'Allocate the bank receipt to the clearing code used in the journal. The receipt credit should offset the journal debit.',
      ],
    ],
  },
  {
    slug: 'amazon-new-settlement-report-format',
    title: 'Amazon Flat File V2 Settlement Report Guide',
    description:
      'Read the Amazon Flat File V2 settlement layout. Learn what amount-type, amount-description and posted-date mean and how to spot a duplicated deposit total.',
    summary:
      'Read a Flat File V2 report as a settlement header followed by amount components. Reconstruct one order from its principal, tax and fees before checking the entire transfer.',
    headers: [
      {
        source: 'settlement-id / currency',
        target: 'Journal No / currency check',
        note: 'Isolate one transfer and one currency.',
      },
      {
        source: 'posted-date',
        target: 'Detail date',
        note: 'Use for order research. The journal prefers deposit-date.',
      },
      {
        source: 'order-id / order-item-code',
        target: 'Duplicate check',
        note: 'A repeated order ID alone does not identify a duplicate.',
      },
      {
        source: 'amount-type / amount-description',
        target: 'Account',
        note: 'ItemPrice and Principal identify the sale component on an Order.',
      },
      {
        source: 'amount / total-amount',
        target: 'Detail sum / deposit check',
        note: 'Sum the former once and compare with the latter.',
      },
    ],
    errors: [
      {
        error: 'Expected Amazon Flat File V2 or Stripe balance headers',
        cause: 'An order listing lacks settlement fields.',
        fix: 'Download the tab-delimited V2 settlement with amount-type intact.',
      },
      {
        error: 'Use one settlement ID at a time',
        cause: 'Two report periods were appended.',
        fix: 'Split at the settlement boundaries and retain each summary.',
      },
      {
        error: 'Unmapped Amazon category',
        cause: 'An unfamiliar component falls into Other.',
        fix: 'Trace the amount to seller detail and resolve its classification before posting manually.',
      },
    ],
    steps: [
      'Open the raw export without converting it in a spreadsheet. Find the settlement-id and check whether tabs or commas separate the fields.',
      'Group by order-id and order-item-code, then subtotal the signed amount for each component.',
      'A single order can span several rows. Pair amount-type with amount-description to distinguish ItemPrice Principal from ItemPrice Tax. Keep posted-date for detail checks.',
    ],
    faq: [
      [
        'Does the total row count as a sale?',
        'No. The settlement-level total is a control value. Adding it to the detail rows would count the transfer twice.',
      ],
      [
        'Why does one SKU have several amounts?',
        'V2 records components on separate rows. Match the item code and compare their descriptions before grouping.',
      ],
      [
        'Which date wins if deposit-date is empty?',
        'The converter looks for settlement-end-date before falling back to posting dates. Verify the chosen period in the journal.',
      ],
    ],
  },
  {
    slug: 'stripe-payouts-to-quickbooks',
    title: 'Stripe Payouts to QuickBooks Online',
    description:
      'Convert Stripe balance activity into a QuickBooks journal. Trace gross payments through Stripe clearing, separate processing fees and match the bank payout.',
    summary:
      'Reconcile a Stripe balance export to QuickBooks through Stripe clearing. Follow the gross charge, fee and net receipt through to the payout or its reversal.',
    headers: [
      {
        source: 'balance_transaction_id',
        target: 'Duplicate check',
        note: 'Trace each balance movement separately from the customer charge.',
      },
      {
        source: 'type / reporting_category',
        target: 'Account',
        note: 'A charge maps to Sales and a payout moves funds to Bank.',
      },
      {
        source: 'gross / fee',
        target: 'Credits / Debits',
        note: 'Credit gross sales and debit processing expense for a normal charge.',
      },
      {
        source: 'net',
        target: 'Stripe clearing',
        note: 'Debit the net receipt and credit a successful payout.',
      },
      {
        source: 'payout_failure',
        target: 'Debits / Credits',
        note: 'Debit clearing and reverse the bank movement.',
      },
      {
        source: 'currency',
        target: 'Currency',
        note: 'Split currencies before export. SaasAnt uses one signed Amount with positive debits.',
      },
    ],
    errors: [
      {
        error: 'Duplicate transaction ID',
        cause: 'Overlapping balance reports contain the same txn_ record.',
        fix: 'Reconcile by balance_transaction_id and keep one copy of each movement.',
      },
      {
        error: 'Net mismatch',
        cause: 'A fee was deducted from an already net amount.',
        fix: 'Restore gross, fee and net from the same balance row.',
      },
      {
        error: 'Bank deposit appears twice',
        cause: 'The feed receipt was added after importing the payout journal.',
        fix: 'Match the feed item to the existing transfer and review any duplicate before closing.',
      },
    ],
    steps: [
      'Export balance transactions for one currency and payout window. Include Type, Amount, Fee and Net. Check whether the payout is present in the export.',
      'Locate the payout debit to Bank and credit to Stripe clearing. Pair any payout_failure with the original transfer.',
      'A charge increases clearing by its net amount. A payout moves that balance into the bank. Compare any remainder with activity still awaiting transfer.',
    ],
    faq: [
      [
        'Can I use just a payout total?',
        'A payout alone shows the transfer but cannot explain the gross sales or processing costs. Include the underlying balance activity for that breakdown.',
      ],
      [
        'What if the transfer fails after month end?',
        'Retain both dated movements. Check the return to clearing in the later period and trace the replacement payout separately.',
      ],
      [
        'Can I combine EUR and USD payouts?',
        'Export each currency separately and match it to its own receiving account. The journal does not convert exchange rates.',
      ],
    ],
  },
  {
    slug: 'stripe-fees-refunds-journal-entry',
    title: 'Stripe Fees and Refunds Journal Entry Guide',
    description:
      'Separate Stripe refunds, processing fees and disputes in a journal entry. Learn how to read gross, fee and net columns and check the effect on clearing.',
    summary:
      'Trace a Stripe refund from the balance transaction to the ledger. Compare gross and net to determine whether the processor retained a fee or returned it.',
    headers: [
      {
        source: 'balance_transaction_id',
        target: 'JournalNo / source check',
        note: 'Keep the individual txn_ IDs for review even when the journal shares one number.',
      },
      {
        source: 'type / reporting_category',
        target: 'AccountName',
        note: 'Separate Refunds, Chargebacks and Processing fees.',
      },
      {
        source: 'gross',
        target: 'Amount',
        note: 'A refund debits returns. SaasAnt and Transaction Pro use a single signed Amount.',
      },
      {
        source: 'fee / net',
        target: 'Amount',
        note: 'A returned fee is a negative expense line. Compare net with gross to confirm direction.',
      },
      {
        source: 'payout_failure',
        target: 'AccountName',
        note: 'Reverse Bank against Stripe clearing outside customer refunds.',
      },
      {
        source: 'currency',
        target: 'Currency',
        note: 'Check the code on each group before mapping to QuickBooks.',
      },
    ],
    errors: [
      {
        error: 'Invalid fee',
        cause:
          'The fee cell contains a label or a currency code without a value.',
        fix: 'Restore the numeric fee from the balance report.',
      },
      {
        error: 'Unmapped Stripe type',
        cause: 'A custom category replaced the original event type.',
        fix: 'Inspect the source event and restore its type or review the adjustment separately.',
      },
      {
        error: 'Refund entry credits returns',
        cause: 'Signed Amount was mapped to a credit-only field.',
        fix: 'Use signed import mapping or export QuickBooks Debits and Credits separately.',
      },
    ],
    steps: [
      'Locate each refund or dispute by its source reference. Check the signed net on the actual row before assuming any original fees were returned.',
      'For a gross refund of -50 with net -48, verify a 50 refund debit, a 2 fee credit and a 48 clearing credit.',
      'For a 50 charge with a 2 fee, the journal credits sales by 50 and debits fees by 2 and clearing by 48. A later refund gets a separate entry.',
    ],
    faq: [
      [
        'Why does a dispute have its own account?',
        'A chargeback may be reversed later. A separate account lets you follow disputed funds without grouping them with customer returns.',
      ],
      [
        'Should I copy the original charge fee onto the refund?',
        'Use the actual refund movement. If gross and net agree and no separate adjustment exists, no fee reversal is evidenced.',
      ],
      [
        'How can I spot a fee counted twice?',
        'Group by balance movement and compare the clearing change with net. Check for an extra expense copied from a summary.',
      ],
    ],
  },
  {
    slug: 'stripe-to-xero-quickbooks-fee-reconciliation',
    title:
      'Stripe to Xero and QuickBooks Processing Fee and Net Payout Reconciliation Guide',
    description:
      'Reconcile gross Stripe sales, processing fees, and net bank deposits in Xero and QuickBooks Online using a clearing account and balanced manual journals.',
    summary:
      'Matching a net bank-feed deposit directly to Sales understates gross revenue and hides Stripe fees. For a 100.00 sale with a 3.00 fee, credit Sales 100.00, debit Processing fees 3.00 and debit Stripe Clearing 97.00. A 97.00 bank deposit credits clearing back to zero for that settled charge. Keep unpaid activity separate.',
    headers: [
      {
        source: 'Gross charge (amount / gross)',
        target: 'Sales credit',
        note: 'Check the pre-fee amount. Separate tax and any sales already recorded through invoices.',
      },
      {
        source: 'Stripe fee (fee)',
        target: 'Processing fees debit',
        note: 'Use the charge fee once. Compare the expense total with the batch fee column.',
      },
      {
        source: 'Net balance movement (net)',
        target: 'Stripe clearing debit or credit',
        note: 'Debit increases to the Stripe balance and credit reductions. Check each signed net against gross less fees.',
      },
      {
        source: 'Payout row (type=payout)',
        target: 'Bank debit / Stripe clearing credit',
        note: 'Match a successful deposit once. In Xero, record the bank side through bank reconciliation against clearing.',
      },
      {
        source: 'Timestamp (created_utc / available_on_utc)',
        target: 'Journal Date',
        note: 'Check the creation date against the reporting cutoff. Availability can fall in a later period.',
      },
      {
        source: 'Currency (currency)',
        target: 'Single-currency batch check',
        note: 'Filter to one settlement currency and match the corresponding bank account.',
      },
    ],
    steps: [
      'Select one paid payout in Stripe. Save its ID, currency and bank reference, then export its balance transactions including fees.',
      'Match amount or gross, fee and net to the source columns. Check that gross less fees equals net for each ordinary charge and exclude duplicate IDs.',
      'Verify the Sales, Processing fees and Stripe Clearing accounts in the balanced preview. Use QuickBooks account names or Xero account codes. Exclude the payout row from a Xero manual journal when reconciling it through the bank.',
      'Match the bank deposit to the same payout once. Subtract the transfer from opening clearing plus signed activity and tie the remainder to unpaid Stripe items.',
    ],
    errors: [
      {
        error: 'The bank feed posted the net deposit to revenue',
        cause:
          'A Sales rule classified the transfer as income and lost the gross-to-net split.',
        fix: 'Undo the categorization. Record gross sales and fees once, then match the deposit to the clearing transfer.',
      },
      {
        error: 'Processing fees appear twice',
        cause: 'A feed rule deducted a fee already debited in the journal.',
        fix: 'Compare fee totals by payout ID. Remove the duplicate rule entry and match the actual net amount.',
      },
      {
        error: 'The journal falls on the wrong date',
        cause:
          'created_utc is missing or a local timezone moves a late charge across midnight.',
        fix: 'Restore the UTC creation field and check the cutoff in the reporting timezone. Verify the preview date before grouping. Use available_on_utc only when the availability date is intended.',
      },
      {
        error: 'A Xero file ends halfway through a charge',
        cause:
          'A manual cut at the 300-row limit separated the fee from its clearing line.',
        fix: 'Regenerate balanced parts with the Xero exporter. Confirm each signed Amount column sums to zero and compare all parts with the original totals.',
      },
    ],
    faq: [
      [
        'Should every Stripe Clearing balance be zero at month end?',
        'Only fully settled activity clears to zero. List pending charges, reserves and transfers in transit separately and reconcile them to the closing balance.',
      ],
      [
        'Can I post the Stripe deposit to a Xero bank account in a manual journal?',
        'Xero bank accounts cannot receive manual journal lines. Journal the sale and fee against clearing, then reconcile the bank receipt to that clearing account.',
      ],
      [
        'What if QuickBooks already contains the gross Stripe sale?',
        'Trace the invoice payment to its deposit account. If it already debits Stripe Clearing, reconcile the fee and transfer without crediting Sales again.',
      ],
    ],
  },
  {
    slug: 'stripe-refund-chargeback-payout-matching',
    title:
      'Reconciling Stripe Refunds, Disputes, and Partial Payouts in Xero and QuickBooks',
    description:
      'Troubleshoot negative-balance Stripe payouts, dispute debits and reversals, multi-day payout rollups, and CSV column mapping errors in Xero and QuickBooks.',
    summary:
      'Start with the opening Stripe Clearing balance and trace each refund, chargeback and dispute reversal by balance transaction ID. A multi-day payout can settle only part of that activity. Pair failed or reversed payouts with the original transfer so returned funds do not become a second deposit.',
    headers: [
      {
        source: 'Refund rows (type=refund)',
        target: 'Refunds debit and fee credit if reversed',
        note: 'Check the refunded portion against the original charge. Credit Processing fees only for an actual fee return.',
      },
      {
        source: 'Dispute or chargeback (type=adjustment / dispute)',
        target: 'Chargebacks debit or credit',
        note: 'Verify the dispute source before reclassifying an adjustment. Debit funds withdrawn and credit funds reinstated.',
      },
      {
        source:
          'Payout failure or cancellation (type=payout_failure / payout_cancel)',
        target: 'Bank / Stripe clearing reversal',
        note: 'Reverse the original transfer in the books if posted. Check the statement for actual cash movement.',
      },
      {
        source: 'Multi-day payout rollup (payout_id / available_on_utc)',
        target: 'Clearing balance bridge',
        note: 'Group by payout ID where supplied. Carry forward items available after the cutoff.',
      },
      {
        source: 'Balance transaction ID (id / balance_transaction_id)',
        target: 'Duplicate-row check',
        note: 'Compare overlapping CSVs by balance ID. One charge can have several distinct refund IDs.',
      },
      {
        source: 'Net formula check (amount - fee vs net)',
        target: 'Row-level net mismatch check',
        note: 'Use signed values in the same units. A negative fee can indicate a returned fee.',
      },
    ],
    steps: [
      'Export the opening balance and activity through the last payout date for one currency. Compare balance transaction IDs across overlapping days and retain each movement once.',
      'Map amount, fee and net separately. Recalculate each signed net and trace refund and dispute rows to the source charge before assigning accounts.',
      'Group settled rows by payout ID using the payout reconciliation report. Pair failures and cancellations with their original transfers and list any activity still pending.',
      'Add signed non-transfer activity to opening clearing, subtract successful deposits and add any withdrawals from checking. Compare the remainder to closing Stripe funds and investigate timing differences.',
    ],
    errors: [
      {
        error: 'A negative payout pulls funds from checking',
        cause:
          'Refunds exceed available funds and a bank debit was treated as an incoming payout.',
        fix: 'Confirm the withdrawal on the statement. Exclude it from ordinary deposit mapping and record a Bank credit and Stripe Clearing debit once.',
      },
      {
        error: 'A dispute won next month appears as new sales',
        cause: 'The later adjustment restores an earlier chargeback.',
        fix: 'Link the dispute ID across periods. Credit the original Chargebacks account and debit clearing on the reinstatement date. Check fee movements separately.',
      },
      {
        error: 'A partial refund leaves the processing fee unreversed',
        cause:
          'The worksheet assumed a proportional fee return that Stripe did not report.',
        fix: 'Debit Refunds for the actual refund and credit clearing for the net reduction. Keep the original fee expense unless the report shows a credit.',
      },
      {
        error: 'payout_failure appears as a second bank deposit',
        cause:
          'The positive balance movement returns funds to Stripe after a failed transfer.',
        fix: 'Pair the failure with the payout ID. Reverse any booked transfer and clear the pair without creating a bank receipt if neither reached the statement.',
      },
    ],
    faq: [
      [
        'How do I match a partial payout covering several sales days?',
        'Use the included balance transactions from the payout report. Sum their signed net values, compare with the transfer and carry unallocated items forward.',
      ],
      [
        'Can every Stripe adjustment be mapped to Chargebacks?',
        'No. Inspect the source object and dispute reference. LocalLedger groups generic adjustment rows under Adjustments, so review them before import.',
      ],
      [
        'Why do two refunds on one Stripe charge have different balance IDs?',
        'Each refund can move funds independently. Keep both distinct balance movements and compare their combined principal with the charge and refund history.',
      ],
    ],
  },
  {
    slug: 'shopify-payouts-to-quickbooks',
    title: 'Shopify Payouts to QuickBooks Online Journal CSV',
    description:
      'Map Shopify Payments transactions to QuickBooks Online. Reconcile payout fees, refunds and adjustments against the deposit in your bank CSV.',
    summary:
      'Generate a QuickBooks Online journal from the Shopify Payments payout transactions CSV. Tie one payout to its bank credit and preserve order references for partial refunds.',
    headers: [
      {
        source: 'Payout Date / Transaction Date',
        target: 'Journal Date',
        note: 'The journal prefers Payout Date. Check Transaction Date when the payout date is missing.',
      },
      {
        source: 'Type',
        target: 'Account',
        note: 'Split charges, refunds, adjustments and chargebacks.',
      },
      {
        source: 'Order',
        target: 'Description',
        note: 'Keep the order number with each sale and partial refund.',
      },
      {
        source: 'Amount / Fee',
        target: 'Credits / Debits',
        note: 'For a charge, credit the gross receipt account and debit the processing fee.',
      },
      {
        source: 'Net',
        target: 'Debits / Credits',
        note: 'Post net activity to Shopify clearing and clear it on transfer.',
      },
      {
        source: 'Currency',
        target: 'Currency',
        note: 'Use one SaasAnt journal per payout currency.',
      },
    ],
    errors: [
      {
        error: 'Order references are missing',
        cause: 'The payout summary was exported instead of transactions.',
        fix: 'Open the individual payout and export its transaction detail.',
      },
      {
        error: 'Payout total is too high',
        cause: 'Pending transactions or another gateway were included.',
        fix: 'Filter to the paid batch and reconcile adjustments separately.',
      },
      {
        error: 'Sales appear twice',
        cause: 'Shopify orders already posted revenue.',
        fix: 'Apply receipts to the existing receivable or clearing account after checking the order postings.',
      },
    ],
    steps: [
      'Group Shopify Payments activity by payout ID. Keep third-party gateway sales separate so they do not inflate this batch.',
      'Sum Net on activity rows only for the selected payout in its payment currency and check adjustments against the payout detail.',
      'Select QuickBooks Online and check the account names for receipts, refunds, adjustments and fees. Compare the remaining clearing balance with unsettled payments.',
    ],
    faq: [
      [
        'Can I parse Shopify payout transactions here?',
        'Yes. Open Settlement journals and load the Shopify Payments Payout Transactions CSV. Use the Summary CSV instead if you only need payout totals.',
      ],
      [
        'Why does Order repeat in the payout?',
        'One order can have multiple captures or a partial refund. Compare Type and Transaction Date before removing any row.',
      ],
      [
        'Which currency should match the deposit?',
        'Use the Currency next to Net and check the receiving account. Store prices may use a different currency.',
      ],
    ],
  },
  {
    slug: 'etsy-statement-to-quickbooks',
    title: 'Etsy Statement to QuickBooks | Journal Guide',
    description:
      'Prepare an Etsy statement for a QuickBooks journal. Identify listing charges, transaction fees and deposits and account for differences across statement periods.',
    summary:
      'Roll the Etsy Monthly Statement CSV forward from the opening payment account balance. Separate listing costs and customer refunds before matching each deposit to QuickBooks.',
    headers: [
      {
        source: 'Date / Type',
        target: 'Journal Date / Account',
        note: 'Distinguish sale, refund, fee and deposit events.',
      },
      {
        source: 'Title / Info',
        target: 'Description',
        note: 'Preserve listing and order references for fee research.',
      },
      {
        source: 'Currency',
        target: 'Currency',
        note: 'Keep the statement currency on the SaasAnt worksheet.',
      },
      {
        source: 'Amount',
        target: 'Debits / Credits',
        note: 'Check gross sale amounts against orders already recorded.',
      },
      {
        source: 'Fees & Taxes',
        target: 'Account',
        note: 'Separate processing fees from taxes using the row detail.',
      },
      {
        source: 'Net',
        target: 'Amount',
        note: 'Use signed net as a clearing check. Reverse the sign for the opposing journal line.',
      },
    ],
    errors: [
      {
        error: 'Listing fees disappear',
        cause: 'A filter retained only rows with gross sale amounts.',
        fix: 'Include fee-only rows and subtotal by Title.',
      },
      {
        error: 'Monthly net differs from deposits',
        cause: 'Unpaid activity crosses the statement boundary.',
        fix: 'Reconcile opening and closing balances and inspect the next deposit.',
      },
      {
        error: 'Fee expense is overstated',
        cause: 'The worksheet deducted Fees & Taxes again from Net.',
        fix: 'Rebuild from gross and fee components and use Net only as a check.',
      },
    ],
    steps: [
      'Start from the monthly statement. Mark sales and refunds separately from listing renewals, advertising and payment charges.',
      'Add signed activity to the opening balance, subtract payouts once and compare with the closing payment account balance.',
      'Group each fee type before matching deposits. A month can contain several payouts and a closing balance that moves into the next period.',
    ],
    faq: [
      [
        'Does the settlement tool classify Etsy titles?',
        'Classify titles in a worksheet. Bank Formats can convert the bank CSV containing the Etsy deposits.',
      ],
      [
        'Where should a listing renewal appear?',
        'Group it with listing costs using Title and Info. Check for a separate credit if Etsy reversed the fee.',
      ],
      [
        'Is an Etsy deposit another sale?',
        'A deposit moves funds out of the payment account. Match it to the bank credit after recording the underlying activity.',
      ],
    ],
    manual: true,
  },
  {
    slug: 'paypal-settlement-to-xero',
    title: 'PayPal Settlement to Xero Manual Journal CSV',
    description:
      'Convert PayPal activity into entries for Xero with a clearing account per currency. Separate transfers, service fees and refunds before checking the ending balance.',
    summary:
      'Reconcile a PayPal Activity Download CSV to Xero by wallet currency. Pair exchanges and withdrawals before matching the receiving bank statement.',
    headers: [
      {
        source: 'Date / Name',
        target: '*Date / Description',
        note: 'Check the journal date against the first included activity and look for the payer in Description.',
      },
      {
        source: 'Type / Status',
        target: '*AccountCode',
        note: 'Review completed sales, refunds and withdrawals separately from holds.',
      },
      {
        source: 'Currency',
        target: 'Clearing ledger',
        note: 'Reconcile each currency independently before preparing base currency journals.',
      },
      {
        source: 'Gross / Fee',
        target: 'Amount',
        note: 'For a receipt, credit the gross amount and debit the fee expense.',
      },
      {
        source: 'Net',
        target: 'Amount',
        note: 'Debit wallet clearing for the amount retained on a sale.',
      },
      {
        source: 'Transaction ID',
        target: 'Description',
        note: 'Find the PayPal reference alongside the activity type on each line.',
      },
    ],
    errors: [
      {
        error: 'Wallet balance is overstated',
        cause: 'Pending and completed activity were both counted.',
        fix: 'Follow status changes and include only balance-affecting movements.',
      },
      {
        error: 'Withdrawal recorded as revenue',
        cause: 'The bank credit was coded to sales.',
        fix: 'Allocate it to PayPal clearing and match the withdrawal reference.',
      },
      {
        error: 'Exchange totals do not cancel',
        cause: 'Two currency legs were summed at face value.',
        fix: 'Pair references and reconcile each currency using the actual conversion detail.',
      },
    ],
    steps: [
      'Load the Activity Download CSV in Settlement journals. Check the completed and settled movements. Pair any conversion legs by reference and separate balances by currency.',
      'Tie opening wallet balance plus signed Net movements to the closing balance before allocating any bank receipt.',
      'Choose Xero and verify the clearing code and No Tax on the exported lines. Match withdrawals to bank deposits and carry forward any amount left in the wallet.',
    ],
    faq: [
      [
        'Can I upload PayPal Activity as a Xero journal?',
        'Convert the Activity Download in Settlement journals first. Import the resulting Xero Manual Journal CSV after checking that Amount sums to zero.',
      ],
      [
        'What if one withdrawal covers several receipts?',
        'Reconcile the wallet first. Match the withdrawal total to the bank and retain the receipt IDs in the journal descriptions.',
      ],
      [
        'Where does the payer name go on a bank import?',
        'Use Payee when present on the bank record. A manual journal can carry the same name in Description.',
      ],
    ],
  },
  {
    slug: 'paypal-to-quickbooks-journal-csv',
    title: 'PayPal Activity to QuickBooks Online Journal CSV',
    description:
      'Convert PayPal Activity Download rows into QuickBooks journal entries. Check wallet movements, refund fee credits and currency conversions down to the cent.',
    summary:
      'A 100.00 payment with a -3.20 fee adds 96.80 to the PayPal wallet. In QuickBooks, look for a 100.00 sales credit against debits of 3.20 to fees and 96.80 to PayPal clearing.',
    headers: [
      {
        source: 'Date / Transaction ID',
        target: 'Journal Date / Description',
        note: 'Check the first included date for the batch. Trace individual lines by the ID in Description.',
      },
      {
        source: 'Type / Status',
        target: 'Account',
        note: 'Distinguish a completed payment from a refund or a withdrawal to your bank.',
      },
      {
        source: 'Balance Impact',
        target: 'Inclusion check',
        note: 'Memo rows do not move cash. Compare Debit and Credit rows with the wallet history.',
      },
      {
        source: 'Currency',
        target: 'Clearing currency',
        note: 'Reconcile each wallet in its own units before selecting the QuickBooks accounts.',
      },
      {
        source: 'Gross / Fee',
        target: 'Debits / Credits',
        note: 'Add the signed fee to gross. A positive fee on a refund credits processing expense.',
      },
      {
        source: 'Net',
        target: 'PayPal clearing',
        note: 'Positive Net debits the wallet. A negative movement credits it.',
      },
    ],
    steps: [
      'Export Activity Download for a closed period. Save opening and closing balances by currency and check for overlap with the last imported Transaction ID.',
      'Load the CSV and review skipped rows. Trace one payment from authorization to completion and verify Gross plus Fee equals Net.',
      'Compare opening balance plus signed Net with the closing wallet balance. Match withdrawals to bank receipts separately.',
      'Choose QuickBooks Online, map the accounts and compare total Debits with total Credits for each Journal No before importing the Journal Entry CSV.',
    ],
    errors: [
      {
        error: 'Gross sales exceed completed payments',
        cause:
          'An Authorization with Memo balance impact or Pending status was counted alongside its capture.',
        fix: 'Follow the reference to the balance-changing payment. Exclude non-posting events from the sales subtotal.',
      },
      {
        error: 'A foreign sale appears twice',
        cause: 'General Currency Conversion was counted as another receipt.',
        fix: 'Pair the two exchange legs by reference. Check that the foreign wallet offsets before using the home currency leg.',
      },
      {
        error: 'A refund increases fee expense',
        cause: 'A returned fee lost its positive sign.',
        fix: 'For Gross -40.00 and Fee +1.20, check for a 40.00 refund debit, 1.20 fee credit and 38.80 clearing credit.',
      },
      {
        error: 'QBO rejects an unbalanced journal',
        cause:
          'Editing rounded amounts or dropping a clearing line left a cent difference.',
        fix: 'Sum both columns in cents by journal number. Restore the original precision and export the complete entry again.',
      },
    ],
    faq: [
      [
        'Does a PayPal withdrawal reduce gross sales?',
        'No. It moves value from the wallet to the bank. Match the transfer with the bank deposit using its reference.',
      ],
      [
        'Why is the PayPal ID missing from Journal No?',
        'The batch shares one journal number. Search Description for the individual Transaction ID.',
      ],
      [
        'How do I verify a refund with no fee credit?',
        'Compare Gross with Net on the refund row. If they agree and Fee is zero, leave the original processing cost in place.',
      ],
    ],
  },
  {
    slug: 'shopify-payouts-to-xero-csv',
    title: 'Shopify Payments Payouts to Xero Manual Journal CSV',
    description:
      'Reconcile Shopify Payments detail or summary exports to Xero. Check reserves, failed transfers, No Tax and the balance of each journal file.',
    summary:
      'Choose the Payout Transactions CSV to investigate individual orders or the Payouts Summary CSV to post batch totals. Use the other report as a cross-check so each payout enters Xero once.',
    headers: [
      {
        source: 'Transaction Date / Type / Order',
        target: 'Description and order audit',
        note: 'Match a charge and a later refund by Order. Use Transaction Date to explain the gap between sale and payout.',
      },
      {
        source: 'Amount / Fee / Net',
        target: 'Amount',
        note: 'A charge of 80 with a fee of 2 gives -80 for sales, +2 for fees and +78 for Shopify clearing.',
      },
      {
        source: 'Payout Date / Currency',
        target: '*Date and currency check',
        note: 'Keep Currency in either file. Load one payout at a time and verify the date in DD/MM/YYYY.',
      },
      {
        source: 'Status / Total',
        target: 'Deposit check',
        note: 'Match the paid summary Total to the bank and the sum of eligible transaction Net values.',
      },
      {
        source: 'Charges / Refunds / Adjustments',
        target: '*AccountCode',
        note: 'Use separate ledger codes for gross receipts, returns and adjustments. Subtract refunds once.',
      },
      {
        source: 'Reserved Funds / Fees',
        target: 'Reserve and fee codes',
        note: 'Track withheld amounts and releases against a reserve ledger. Keep processing costs separate.',
      },
    ],
    steps: [
      'Select a paid payout and record its ID, date and currency. For detail, subtotal charge and refund rows with adjustments and fees.',
      'Check the summary arithmetic. Charges of 200 less refunds of 30, fees of 5 and a reserve hold of 10 leave 155 to clear if adjustments are zero.',
      'Select Xero Manual Journal and verify the Shopify clearing code. Check each numbered CSV for a zero Amount sum and No Tax on every line.',
      'Import each part once. Allocate the bank receipt to the same clearing account and investigate any remainder by payout ID.',
    ],
    errors: [
      {
        error: 'Payout activity cancels out or doubles',
        cause: 'A payout row was added to the charge and refund detail.',
        fix: 'Use the transfer as a control total. LocalLedger posts the activity and flags a mismatch with the transfer magnitude.',
      },
      {
        error: 'Xero rejects a blank *TaxRate',
        cause: 'A spreadsheet cleared the text value on one or more rows.',
        fix: 'Restore No Tax in every *TaxRate cell, including clearing lines.',
      },
      {
        error: 'The import exceeds 300 rows',
        cause: 'Several numbered exports were joined together.',
        fix: 'LocalLedger splits the journal into balanced files of at most 300 rows. Import them separately and check that split clearing lines cancel.',
      },
      {
        error: 'The expected deposit is missing or short',
        cause:
          'A failed or canceled payout was included in the forecast, or Reserved Funds reduced the transfer.',
        fix: 'Check skipped statuses and trace any replacement payout. Compare holds with later reserve releases.',
      },
    ],
    faq: [
      [
        'Which Shopify export retains order numbers in Xero?',
        'Payout Transactions carries Order into the line description. Summary groups the payout components without order references.',
      ],
      [
        'Can a reserve release make a payout larger than current charges?',
        'Yes. Trace the positive Reserved Funds movement to a prior hold and reconcile the change in the reserve ledger.',
      ],
      [
        'Why does a Friday order appear in a Monday journal?',
        'The journal uses Payout Date when present. Check the order activity date in the detail report for the sales cutoff.',
      ],
    ],
  },
]
const bank: Guide[] = [
  {
    slug: 'csv-to-qbo',
    title: 'CSV to QBO Web Connect Converter',
    description:
      'Convert a bank CSV to a QBO Web Connect file locally. Map date, description and amount columns, check withdrawal signs and review IDs before importing.',
    summary:
      'Turn a checking CSV into QuickBooks Web Connect transactions. Verify the bank layout before creating IDs so a balance or a debit flag cannot become the imported amount.',
    headers: [
      {
        source: 'Chase Details, Posting Date, Amount',
        target: '<TRNTYPE> / <DTPOSTED> / <TRNAMT>',
        note: 'Check DEBIT against a negative Amount. Use Description for the merchant.',
      },
      {
        source: 'Wells Fargo headerless 5-column',
        target: '<DTPOSTED> / <TRNAMT> / <MEMO>',
        note: 'Read Date, Amount, Status, Check Number, Description in order.',
      },
      {
        source: 'BofA Running Bal.',
        target: '<LEDGERBAL>',
        note: 'Use the last balance for reconciliation. Map Amount to the transaction.',
      },
      {
        source: 'Description / FITID',
        target: '<MEMO> / <FITID>',
        note: 'Check the narrative and generated ID for repeat purchases.',
      },
      {
        source: 'Bank ID / Account ID',
        target: '<INTU.BID> / <ACCTID>',
        note: "Replace example identifiers with the receiving profile's values.",
      },
    ],
    errors: [
      {
        error: 'Amount sign conflicts with Chase Details',
        cause: 'A DEBIT has a positive signed amount.',
        fix: 'Compare the original Amount with the balance change and correct the mapping.',
      },
      {
        error: 'First payment missing',
        cause: 'A headerless file was treated as column names.',
        fix: 'Verify all five Wells Fargo fields or supply explicit headers.',
      },
      {
        error: 'QuickBooks cannot verify the financial institution',
        cause: 'The institution identifier is a placeholder or unsupported.',
        fix: "Check the supported Web Connect profile and use the bank's own download if necessary.",
      },
    ],
    steps: [
      'Select the date column and choose month first or day first for ambiguous dates. Assign either a signed amount or separate debit and credit fields.',
      'Compare the first and last actual payments with the source after any bank summary lines are skipped.',
      'Choose QBO. Verify account and institution identifiers with the receiving software. A generated file cannot guarantee acceptance by every bank profile.',
    ],
    faq: [
      [
        'How can I avoid repeated transactions?',
        'Keep source references stable. Generated FITIDs include a fingerprint of date, amount, payee, description and currency. Check overlaps before importing a partial period.',
      ],
      [
        'Can I use my Chase card CSV for a checking import?',
        'Check the account type first. The generated Web Connect statement uses CHECKING, so a card account may require a native card download.',
      ],
      [
        'Why is the BofA beginning balance absent?',
        'It describes the starting position. Compare it with total activity and the ending balance separately.',
      ],
    ],
  },
  {
    slug: 'csv-to-ofx',
    title: 'CSV to OFX Bank Statement Converter',
    description:
      'Turn a delimited bank export into OFX locally. Check the date order, combine debit and credit fields and inspect the statement period and closing balance.',
    summary:
      'Build an OFX statement from delimited transactions. Reconcile the signed movement and confirm the ledger balance belongs to the latest posted date.',
    headers: [
      {
        source: 'Date / Posting Date',
        target: '<DTPOSTED>',
        note: 'Verify the first eight digits as YYYYMMDD.',
      },
      {
        source: 'Debit / Credit',
        target: '<TRNAMT>',
        note: 'A withdrawal of 12.50 produces -12.50.',
      },
      {
        source: 'Payee / Description',
        target: '<NAME> / <MEMO>',
        note: 'Check quoted commas remain inside the narrative.',
      },
      {
        source: 'FITID',
        target: '<FITID>',
        note: 'A usable reference prefixes the generated identifier.',
      },
      {
        source: 'Balance',
        target: '<BALAMT>',
        note: 'The final dated row supplies the closing value when available.',
      },
    ],
    errors: [
      {
        error: 'Transactions land in the wrong month',
        cause: 'A slash date was read month first.',
        fix: 'Use a day above 12 to choose date order and recheck the range.',
      },
      {
        error: 'Amount column is empty',
        cause: 'The file split at decimal commas.',
        fix: 'Check the separator and quote amounts that contain the delimiter.',
      },
      {
        error: 'Closing balance is missing',
        cause: 'The last dated row has no mapped balance.',
        fix: 'Map the actual running balance or reconcile against the statement separately.',
      },
    ],
    steps: [
      'Check the detected delimiter against the preview. In a semicolon file, a comma can still be the decimal separator inside the amount.',
      "Subtract total withdrawals from deposits and compare with the change between the bank's opening and closing balances.",
      'Choose OFX and inspect DTSTART and DTEND. LEDGERBAL is included only when a closing balance is known.',
    ],
    faq: [
      [
        'Why are withdrawals positive in my CSV?',
        'Some banks put unsigned amounts in a debit column. Select separate columns and clear the signed amount mapping to subtract those values.',
      ],
      [
        'Does OFX require a payee in every exported row?',
        'LocalLedger omits NAME when Payee is blank. Check MEMO for the transaction narrative.',
      ],
      [
        'How are OFX period boundaries chosen?',
        'The exporter sorts by date and uses the earliest and latest transactions. A quiet month end can fall outside that range.',
      ],
    ],
  },
  {
    slug: 'ofx-to-csv',
    title: 'OFX to CSV Bank Transaction Converter',
    description:
      'Extract OFX bank transactions to a spreadsheet CSV. Keep posted dates, signed amounts, names, memos and transaction identifiers together for reconciliation.',
    summary:
      'Flatten each OFX statement transaction into a spreadsheet row. Check the posted date and signed value before using the payee or memo to group spending.',
    headers: [
      {
        source: '<DTPOSTED>',
        target: 'Date',
        note: 'Keep the calendar date from the first eight digits.',
      },
      {
        source: '<TRNAMT>',
        target: 'Amount',
        note: 'Retain the signed value even if TRNTYPE is generic.',
      },
      {
        source: '<NAME>',
        target: 'Payee',
        note: "Keep the bank's short name for grouping.",
      },
      {
        source: '<MEMO>',
        target: 'Description',
        note: 'Use NAME when the memo tag is absent.',
      },
      {
        source: '<FITID> / <BALAMT>',
        target: 'FITID / Balance',
        note: 'Keep the ID as text. The closing balance appears on the last row.',
      },
    ],
    errors: [
      {
        error: 'No transaction rows found',
        cause: 'The download contains balances without STMTTRN detail.',
        fix: 'Request account activity for a period with posted movements.',
      },
      {
        error: 'Payee repeats in Description',
        cause: 'MEMO is absent and NAME supplies both fields.',
        fix: 'Group on Payee and retain the original for narrative checks.',
      },
      {
        error: 'FITID ends in zeros',
        cause: 'A spreadsheet converted a long identifier to a number.',
        fix: 'Reimport the untouched CSV with FITID typed as text.',
      },
    ],
    steps: [
      'Find a familiar payment in the OFX preview. Compare its posted date and value with DTPOSTED and TRNAMT in the original statement.',
      'Count STMTTRN blocks and compare that count with CSV data rows excluding the header.',
      'Choose CSV and import FITID as text in your spreadsheet. NAME supplies the payee and MEMO supplies the description when available.',
    ],
    faq: [
      [
        'Why are most balance cells empty?',
        'OFX frequently gives one ledger balance for a whole statement. That closing figure does not supply a running balance for every transaction.',
      ],
      [
        'Does the CSV preserve OFX timestamps?',
        'Date contains the posted calendar day. Retain DTPOSTED from the source for time zone or time-of-day analysis.',
      ],
      [
        'How do I keep check numbers?',
        'Choose Xero Bank CSV for its Check Number column when CHECKNUM is present. The general CSV has six other fields.',
      ],
    ],
  },
  {
    slug: 'qbo-to-csv',
    title: 'QBO to CSV for Spreadsheet Review',
    description:
      'Open a QBO Web Connect statement as CSV without uploading it. Review bank transactions by date and payee and compare identifiers across repeated downloads.',
    summary:
      'Audit a QuickBooks Web Connect download in a worksheet. Use transaction identifiers and amounts to distinguish overlapping downloads from legitimate repeated charges.',
    headers: [
      {
        source: '<BANKTRANLIST> / <STMTTRN>',
        target: 'CSV data rows',
        note: 'Count transactions inside the statement period.',
      },
      {
        source: '<DTPOSTED> / <TRNAMT>',
        target: 'Date / Amount',
        note: 'Check the posted date and retain cents.',
      },
      {
        source: '<NAME> / <MEMO>',
        target: 'Payee / Description',
        note: 'Compare the merchant label with the full narrative.',
      },
      {
        source: '<FITID>',
        target: 'FITID',
        note: 'Use the source ID within the same bank account.',
      },
      {
        source: '<INTU.BID> / <ACCTID>',
        target: 'Archive metadata',
        note: 'Keep these identifiers with the source file outside the CSV.',
      },
    ],
    errors: [
      {
        error: 'No rows in a QBO file',
        cause: 'A downloaded login page has a .qbo extension.',
        fix: 'Inspect the file for OFX and STMTTRN and download Web Connect activity again.',
      },
      {
        error: 'Duplicate payment flagged by amount',
        cause: 'Two purchases have equal totals on the same date.',
        fix: 'Compare FITID and receipt references before marking a duplicate.',
      },
      {
        error: 'Accounts are mixed in one worksheet',
        cause: 'The six-column CSV omits account metadata.',
        fix: 'Export one account at a time and label each worksheet with its account suffix.',
      },
    ],
    steps: [
      'Select a Web Connect file containing BANKTRANLIST. Check the first and last posted transactions to confirm the period.',
      'Compare the overlap by account, posted day and signed amount before grouping on the original FITID.',
      'Export CSV and keep an untouched copy. Sort a second copy by FITID to investigate duplicate downloads before removing any rows.',
    ],
    faq: [
      [
        'Will a QuickBooks company backup work?',
        'No. A Web Connect statement is a transaction exchange file. It does not contain the full company chart, invoices or journal history.',
      ],
      [
        'Will the worksheet include QuickBooks expense categories?',
        'Web Connect supplies bank activity. Export a ledger report from QuickBooks for assigned categories.',
      ],
      [
        'Can I match two banks using FITID alone?',
        'IDs can overlap between institutions. Keep a separate account key when combining the tables.',
      ],
    ],
  },
  {
    slug: 'mt940-to-csv',
    title: 'MT940 to CSV Statement Converter',
    description:
      'Read SWIFT MT940 entries in a spreadsheet. Convert value dates, debit and credit marks, references and statement details into searchable CSV columns.',
    summary:
      'Reconstruct MT940 movements from the opening balance and consecutive statement lines. Check the calculated close independently before using the CSV for cash analysis.',
    headers: [
      {
        source: ':60F:',
        target: 'Opening balance',
        note: 'Read C as positive and D as negative before the first movement.',
      },
      {
        source: ':61: value date',
        target: 'Date',
        note: 'Read YYMMDD ahead of the optional entry date.',
      },
      {
        source: ':61: amount / reference',
        target: 'Amount / FITID',
        note: 'Convert decimal commas and inspect the customer reference before the slash.',
      },
      {
        source: ':86:',
        target: 'Description',
        note: 'Review continuation lines for remittance details.',
      },
      {
        source: ':62F:',
        target: 'Balance',
        note: 'The reported close supplies the final row balance.',
      },
    ],
    errors: [
      {
        error: 'Malformed MT940 :61: transaction',
        cause: 'A wrapped export split the date or transaction code.',
        fix: 'Retrieve the original tagged text and check the flagged line.',
      },
      {
        error: 'Narrative is blank',
        cause: 'No :86: follows the transaction.',
        fix: 'Cross-check the :61: reference against the bank advice.',
      },
      {
        error: 'Final Balance jumps unexpectedly',
        cause: 'The reported close replaced the calculated running figure.',
        fix: 'Check for omitted statement sequences and recompute from :60F:.',
      },
    ],
    steps: [
      'Locate the opening balance at :60F: and the first transaction at :61:. Use the value date to match the first row in the preview.',
      'Add signed :61: amounts to the opening figure and compare with :62F: before accepting the last Balance cell.',
      'Choose CSV. Inspect :86: narratives for bank-specific subfields and keep the original statement if you need the raw structured codes.',
    ],
    faq: [
      [
        'Which date is used when two dates appear?',
        'The converter uses the six-digit value date at the start of :61:. A four-digit entry date may follow it and is skipped.',
      ],
      [
        'Does NONREF identify a unique transfer?',
        'It is a placeholder. Use the amount, value date and remittance advice to find the matching transfer.',
      ],
      [
        'Where are intermediate opening balances read?',
        'The parser also recognises :60M:. Check the previous :62M: for continuity across statement sections.',
      ],
    ],
  },
  {
    slug: 'mt940-to-qbo',
    title: 'MT940 to QBO Web Connect Converter',
    description:
      'Translate MT940 statement lines into QBO Web Connect transactions. Check reversal marks, bank references and account details before saving the local file.',
    summary:
      'Prepare a Web Connect import from one MT940 account. Follow a reversed payment through its debit or credit mark and verify the QBO transaction direction.',
    headers: [
      {
        source: ':25:',
        target: '<ACCTID>',
        note: 'Compare the source account with the account entered for export.',
      },
      {
        source: ':60F: / :62F:',
        target: '<CURDEF> / <BALAMT>',
        note: 'Confirm currency and closing balance sign.',
      },
      {
        source: ':61: YYMMDD',
        target: '<DTPOSTED>',
        note: 'Check value date around a month boundary.',
      },
      {
        source: ':61: D / C / RD / RC',
        target: '<TRNAMT>',
        note: 'D and RC reduce cash. C and RD increase it.',
      },
      {
        source: ':61: reference / :86:',
        target: '<FITID> / <MEMO>',
        note: 'Review the generated reference and the bank narrative together.',
      },
    ],
    errors: [
      {
        error: 'Reversal doubles a withdrawal',
        cause: 'An RD mark was edited to D.',
        fix: 'Restore the original reversal mark and check for a positive QBO value.',
      },
      {
        error: 'Split the report by currency',
        cause: 'Opening and closing tags span different currency accounts.',
        fix: 'Separate complete statement blocks before converting.',
      },
      {
        error: 'Web Connect targets the wrong account',
        cause: 'The export retained an example account number.',
        fix: 'Compare :25: with the destination and set the correct account and institution IDs.',
      },
    ],
    steps: [
      'Check the account in :25: and the sequence in :28C:. Work with a single account and statement period at a time.',
      'Read the currency from :60F: and check it against the output currency. Pair each reversal with its original reference.',
      'Choose QBO. Compare the sign of a debit and a reversal in the preview, then check the final amount against :62F: before import.',
    ],
    faq: [
      [
        'How are reversal marks interpreted?',
        'RC reverses a credit and reduces the balance. RD reverses a debit and increases it. Ordinary C and D lines keep their usual signs.',
      ],
      [
        'Does :28C: become a transaction ID?',
        'It identifies the statement sequence. Use it to detect missing files before comparing individual FITIDs.',
      ],
      [
        'What happens to NONREF in QBO?',
        'The exporter uses a generated ID with an ll prefix for placeholder references. Review repeated same-day amounts before import.',
      ],
    ],
  },
  {
    slug: 'camt-053-to-csv',
    title: 'CAMT.053 XML to CSV Converter',
    description:
      'Flatten CAMT.053 bank statement XML into CSV. Read booking dates, signed entry amounts and remittance details without sending the XML to an online service.',
    summary:
      'Extract posted CAMT.053 entries to CSV while retaining their bank references. Count booked entries separately from nested payment details and pending items.',
    headers: [
      {
        source: '<Ntry> / <Sts><Cd>BOOK</Cd></Sts>',
        target: 'One CSV row',
        note: 'Only booked entries qualify. PDNG is skipped.',
      },
      {
        source: '<BookgDt> / <Dt>',
        target: 'Date',
        note: 'A booking timestamp under DtTm also supplies a date.',
      },
      {
        source: '<Amt> / <CdtDbtInd>',
        target: 'Amount',
        note: 'Apply DBIT as negative and CRDT as positive.',
      },
      {
        source: '<RmtInf> / <Ustrd>',
        target: 'Description',
        note: 'Use the first unstructured message or fall back to AddtlNtryInf.',
      },
      {
        source: '<NtryRef> / <AcctSvcrRef>',
        target: 'FITID',
        note: 'Prefer the entry reference when both exist.',
      },
      {
        source: '<Bal> / CLBD',
        target: 'Balance',
        note: 'Check the booked closing balance on the last row of the statement.',
      },
    ],
    errors: [
      {
        error: 'Invalid statement XML',
        cause:
          'The file was truncated or contains a document type declaration.',
        fix: 'Obtain a complete bank XML export without a DTD.',
      },
      {
        error: 'Missing or invalid CdtDbtInd for amount direction',
        cause: 'An entry has no recognised debit or credit indicator.',
        fix: 'Check the entry-level indicator with the bank before assigning a sign.',
      },
      {
        error: 'Pending entries skipped',
        cause: 'The bank included PDNG alongside booked items.',
        fix: 'Track pending items separately and reconcile them when booked.',
      },
    ],
    steps: [
      'Use a statement containing Stmt and Ntry records. Look for a booking date under BookgDt and check the currency attribute on Amt.',
      'Count BOOK entries and compare their signed total with the movement between opening and closing booked balances.',
      'Choose CSV and compare the number of rows with the number of entries. A batch can contain several transaction details under one booked total.',
    ],
    faq: [
      [
        'Are individual batch payments split?',
        'Each booked Ntry creates one row. The first available unstructured remittance text is used, so retain the XML for complete batch detail.',
      ],
      [
        'Can a booking date differ from the value date?',
        'Yes. The CSV uses BookgDt, so compare ValDt separately for interest calculations.',
      ],
      [
        'Why is the party name missing?',
        'The first transaction detail may lack a debtor or creditor name. Inspect the original related parties and remittance fields.',
      ],
    ],
  },
  {
    slug: 'camt-053-to-qbo',
    title: 'CAMT.053 to QBO Web Connect Converter',
    description:
      'Move booked CAMT.053 entries into QBO Web Connect. Review credit indicators, remittance text and entry references before preparing a QuickBooks bank import.',
    summary:
      'Convert CAMT.053 booked movements to QuickBooks Web Connect. Check the account, direction and reference of each bank entry before matching it to the feed.',
    headers: [
      {
        source: '<Ntry> / <Sts><Cd>BOOK</Cd></Sts>',
        target: '<STMTTRN>',
        note: 'One booked entry creates one bank movement.',
      },
      {
        source: '<BookgDt>',
        target: '<DTPOSTED>',
        note: 'Verify the statement cutoff using the booking day.',
      },
      {
        source: '<Amt> / <CdtDbtInd>',
        target: '<TRNAMT> / <TRNTYPE>',
        note: 'A DBIT becomes a negative DEBIT.',
      },
      {
        source: '<NtryRef> / <AcctSvcrRef>',
        target: '<FITID>',
        note: 'Look for a cleaned reference prefix and a generated suffix.',
      },
      {
        source: '<Ustrd> / <AddtlNtryInf>',
        target: '<MEMO>',
        note: 'Check the first available remittance message.',
      },
      {
        source: '<Acct> / <Ccy>',
        target: '<ACCTID> / <CURDEF>',
        note: 'Confirm the export settings against the statement.',
      },
    ],
    errors: [
      {
        error: 'Empty transaction list',
        cause: 'All entries are pending or lack BOOK status.',
        fix: 'Request a booked statement and check the status element inside Ntry.',
      },
      {
        error: 'Payment appears in two imports',
        cause:
          'The bank changed a reference or remittance text between downloads.',
        fix: 'Match amount and booking date to the existing feed before adding the new ID.',
      },
      {
        error: 'Batch cannot match individual invoices',
        cause: 'Several TxDtls share one booked total.',
        fix: 'Reconcile the batch total to a separate payment schedule.',
      },
    ],
    steps: [
      'Check for a single account and currency in the XML. Confirm that a DBIT entry reduces the balance and a CRDT entry increases it.',
      'Compare the booked closing balance with opening cash plus the signed BOOK entries. Exclude pending debits from this check.',
      'Choose QBO and verify the destination account. Compare the generated FITID with NtryRef or AcctSvcrRef when your bank supplies one.',
    ],
    faq: [
      [
        'Does the output keep all XML fields?',
        'QBO holds a smaller transaction record. Archive the original XML for party addresses, structured references and additional remittance information.',
      ],
      [
        'Can a pending card hold become a QBO transaction?',
        'PDNG entries are skipped. Use a later booked statement for the final amount.',
      ],
      [
        'Does the XML supply INTU.BID?',
        'A CAMT account identifier serves a different purpose. Enter the institution value required by the Web Connect profile.',
      ],
    ],
  },
  {
    slug: 'ofx-to-qbo',
    title: 'OFX to QBO Web Connect Converter',
    description:
      'Convert an OFX bank download to QBO Web Connect. Preserve posted transactions and review the sign-on block and financial institution fields before import.',
    summary:
      'Rebuild an OFX checking statement for QuickBooks Web Connect. Compare the transaction list separately from the institution data added to the sign-on response.',
    headers: [
      {
        source: '<DTPOSTED> / <TRNAMT>',
        target: '<DTPOSTED> / <TRNAMT>',
        note: 'Preserve posted day and cents. Export timestamps are rebuilt.',
      },
      {
        source: '<FITID>',
        target: '<FITID>',
        note: 'Check the source reference prefix and generated fingerprint.',
      },
      {
        source: '<NAME> / <MEMO>',
        target: '<NAME> / <MEMO>',
        note: 'Verify escaped characters in payee and narrative text.',
      },
      {
        source: 'Bank ID setting',
        target: '<FID> / <INTU.BID>',
        note: 'Both use the entered bank identifier.',
      },
      {
        source: '<ACCTID> / <CURDEF>',
        target: '<ACCTID> / <CURDEF>',
        note: 'Set account and currency explicitly before saving.',
      },
    ],
    errors: [
      {
        error: 'QuickBooks cannot verify financial institution information',
        cause:
          'The chosen ID does not match a supported Web Connect institution.',
        fix: 'Confirm the profile with the bank or use its native QBO file.',
      },
      {
        error: 'Card statement linked as checking',
        cause: 'The generated ACCTTYPE is CHECKING.',
        fix: 'Use a card-specific bank download for credit card activity.',
      },
      {
        error: 'Previously imported entries reappear',
        cause: 'Generated FITIDs differ from the original OFX IDs.',
        fix: 'Limit the next import to new activity and reconcile overlaps manually.',
      },
    ],
    steps: [
      'Open the OFX file and check its transaction list. Verify that each row has an amount and that original IDs are present where expected.',
      'Compare total TRNAMT, earliest posted day and closing balance before and after conversion.',
      'Choose QBO and set the institution ID. The output adds FI and INTU.BID data under the sign-on response while keeping bank activity in STMTRS.',
    ],
    faq: [
      [
        'Can I just rename the extension?',
        'Renaming leaves the original sign-on data unchanged. A Web Connect reader can expect extra institution fields and may check their values.',
      ],
      [
        "Will my bank's sign-on response survive unchanged?",
        'LocalLedger builds a new response with LocalLedger as ORG. Retain the OFX file for the original sign-on details.',
      ],
      [
        'What if BANKID and INTU.BID need different values?',
        'The converter uses one bank setting for both. Request a native Web Connect file if the profile requires distinct values.',
      ],
    ],
  },
  {
    slug: 'bank-statement-format-comparison',
    title: 'Bank Formats Compared | CSV, OFX, QBO, MT940 and CAMT',
    description:
      'Compare five bank statement formats for spreadsheet review, Web Connect imports and structured archives. Choose a format based on the fields you need to retain.',
    summary:
      'Choose a statement format by testing one payment from download to reconciliation. Compare what survives the transfer, especially bank IDs, check numbers and batch detail.',
    headers: [
      {
        source: 'CSV Date, Description, Amount',
        target: 'Spreadsheet',
        note: 'Map signed amounts or separate withdrawal and deposit columns.',
      },
      {
        source: 'OFX <FITID> / <TRNAMT>',
        target: 'QBO <INTU.BID>',
        note: 'Both carry transactions. QBO adds institution identification for Web Connect.',
      },
      {
        source: 'MT940 :61: / :86:',
        target: 'Date / Description',
        note: 'Keep the original for compact transaction codes.',
      },
      {
        source: 'CAMT.053 <Ntry> / <TxDtls>',
        target: 'Booked transaction',
        note: 'Check batch detail before reducing an entry to one row.',
      },
      {
        source: 'Xero Bank CSV',
        target: '*Date,*Amount,Payee,Description,Reference,Check Number',
        note: 'Use the bank template for statement matching.',
      },
      {
        source: 'SaasAnt CSV',
        target: 'Date,Description,Amount,Payee,Reference',
        note: 'Use the signed bank layout for Transaction Pro mapping too.',
      },
    ],
    errors: [
      {
        error: 'Required Xero columns missing',
        cause: 'A general CSV was mapped as a manual journal.',
        fix: 'Select Xero Bank CSV for bank lines and verify *Date and *Amount.',
      },
      {
        error: 'Check numbers lost in transfer',
        cause: 'The SaasAnt bank layout has no dedicated check number column.',
        fix: 'Use the Xero bank layout or retain a separate check register.',
      },
      {
        error: 'Fewer records after flattening',
        cause: 'A CAMT batch contains multiple payment details.',
        fix: 'Compare booked entry counts and preserve the XML for allocation.',
      },
    ],
    steps: [
      'Start with the destination. CSV fits spreadsheet review, OFX carries bank transactions and QBO adds Web Connect identifiers.',
      'Trace a check number through the destination template and confirm that the reference and signed amount remain separate.',
      'MT940 uses compact tagged lines. CAMT.053 uses nested XML that can hold multiple details per entry. Test a sample before flattening either into a table.',
    ],
    faq: [
      [
        'Which format should I keep as an archive?',
        'Keep the original download. A converted table makes comparison easier but can omit details unique to the original bank format.',
      ],
      [
        'Which output carries the full bank narrative?',
        'Inspect MEMO in OFX or Description in CSV. Structured MT940 and CAMT details may require the original statement.',
      ],
      [
        'How do large Xero statement exports work?',
        'LocalLedger divides bank rows into files of up to 300 transactions in source order. Record which parts you imported.',
      ],
    ],
    comparison: true,
  },
  {
    slug: 'citi-statement-to-csv',
    title: 'Citi Credit Card Statement to CSV | Credits and Purchases',
    description:
      'Map Citi card CSV columns or extract a selectable PDF. Check negative credits, authorized user details and sale dates against the statement.',
    summary:
      'Start with a known Citi card payment. A Credit of -200.00 should appear as +200.00 in the signed bank CSV, while a purchase in Debit should reduce the signed total.',
    headers: [
      {
        source: 'Status / Date',
        target: 'Period check / Date',
        note: 'Select cleared rows for the billing cycle. Review pending items separately.',
      },
      {
        source: 'Description / Member Name',
        target: 'Description',
        note: 'Use the optional Member Name to trace authorized user spending in the source. Keep the merchant as Description.',
      },
      {
        source: 'Debit / Credit',
        target: 'Amount',
        note: 'Use the negative magnitude of Debit and positive magnitude of Credit, even when the source already includes a minus sign.',
      },
      {
        source: 'Sale Date / Post Date',
        target: 'PDF transaction date',
        note: 'The first date identifies the purchase. The posting date explains which billing cycle includes it.',
      },
      {
        source: 'Payments, Credits and Adjustments',
        target: 'Payments and returns',
        note: 'Check unsigned payments as positive amounts and inspect explicit signs on corrections.',
      },
      {
        source: 'Standard Purchases / Fees Charged',
        target: 'Spending and costs',
        note: 'Compare purchases and fees separately. Look for a CR marker on a merchant return.',
      },
    ],
    steps: [
      'Open the card CSV in Bank Formats. For a statement with selectable text, use PDF statements and locate each section heading before comparing the preview.',
      'Find one payment and one purchase for each cardholder. Compare the merchant, date and amount against the original column labels.',
      'Reconcile the balance owed. Subtract the signed CSV sum from the previous balance and compare with the new balance, including any interest charged.',
    ],
    errors: [
      {
        error: 'A payment appears as more debt',
        cause:
          'A generic conversion negated a negative Credit a second time during the balance calculation.',
        fix: 'Normalize Credit to a positive amount once. A 45 purchase and a 200 payment should sum to +155.',
      },
      {
        error: 'A cardholder name appears in a money column',
        cause:
          'An Authorized User export added Member Name and shifted columns in a fixed-position template.',
        fix: 'Keep the header row and match Debit and Credit by name. Check the first row for each member.',
      },
      {
        error: 'The last purchase seems missing',
        cause:
          'Sale Date falls inside the period but Post Date falls in the next cycle.',
        fix: 'Search the next PDF by merchant and amount before adding a missing transaction.',
      },
    ],
    faq: [
      [
        'Should I filter Citi payments by Member Name?',
        'Check account-level payments first. A blank member field can still represent a payment against the shared balance.',
      ],
      [
        'How do I separate a Citi fee from a purchase at the same amount?',
        'Check Fees Charged for the fee and Standard Purchases for the merchant. Compare dates and labels before deleting either row.',
      ],
      [
        'What does CR beside a Citi merchant amount mean?',
        'It identifies a credit. Confirm the return increases the signed CSV total even if printed among purchases.',
      ],
    ],
  },
  {
    slug: 'capital-one-statement-to-csv',
    title: 'Capital One Statement to CSV | Credit Card and 360',
    description:
      'Convert Capital One card and 360 Checking or Savings activity to signed CSV. Verify transaction types, posted dates and December purchases on January PDFs.',
    summary:
      'Identify the Capital One layout by its money columns. Card exports separate Debit and Credit. A 360 account can put both directions in Transaction Amount and leave the sign to Transaction Type.',
    headers: [
      {
        source: 'Transaction Date / Posted Date',
        target: 'Date',
        note: 'Card CSV uses Transaction Date first and falls back to Posted Date when blank. Compare posting dates at the cutoff.',
      },
      {
        source: 'Card No. / Description / Category',
        target: 'Merchant and card check',
        note: 'Keep Description as the merchant. Use Card No. and Category in the original file to investigate similar purchases.',
      },
      {
        source: 'Debit / Credit',
        target: 'Card Amount',
        note: 'Check a purchase as negative and a card payment as positive.',
      },
      {
        source: 'Account Number / Transaction Description / Transaction Date',
        target: '360 account, Description and Date',
        note: 'Separate Checking from Savings by Account Number before comparing the two sides of a transfer.',
      },
      {
        source: 'Transaction Type / Transaction Amount / Balance',
        target: '360 Amount and Balance',
        note: 'For unsigned amounts, Debit subtracts and Credit adds. Compare the result with the running Balance.',
      },
      {
        source: 'PDF Transactions / Payments, Credits and Adjustments / Fees',
        target: 'Date, Description and Amount',
        note: 'Check paired month names and day numbers. A return printed as $3.99CR should read +3.99.',
      },
    ],
    steps: [
      'Choose one account and statement period. Load its CSV in Bank Formats or open PDF statements for a text-layer statement.',
      'For 360, read rows in posting order. From 100.00, a Debit of 22.19 leaves 77.81. A Credit of 500.00 then brings the balance to 577.81.',
      'For cards, check the last December purchase against its January posting date. Compare payments, transactions and fees to their printed subtotals.',
      'Before combining months, check overlapping exports using the account, merchant, amount and both dates.',
    ],
    errors: [
      {
        error: 'Every 360 transaction increases cash',
        cause:
          'The amount column contains unsigned values and the direction was lost.',
        fix: 'Retain Transaction Type and confirm that a Debit reduces the previous balance by the displayed amount.',
      },
      {
        error: 'One card charge appears on two dates',
        cause:
          'An earlier import used Posted Date and the new file uses Transaction Date.',
        fix: 'Match Card No., Description and amount across both dates and keep one copy of the charge.',
      },
      {
        error: 'A December purchase lands eleven months ahead',
        cause:
          'The January closing year was applied to every short date on the PDF.',
        fix: 'Keep the statement period visible. On a Dec 2025 to Jan 2026 statement, verify Dec 31 Jan 2 as a 2025 purchase posted in 2026.',
      },
    ],
    faq: [
      [
        'How do I check a transfer between two 360 accounts?',
        'Match the checking Debit to the savings Credit of the same magnitude. Reconcile each account against its own balance.',
      ],
      [
        'Is Capital One Category the merchant name?',
        'Category groups purchases such as dining. Use Description to distinguish individual merchants within that group.',
      ],
      [
        'Should Minimum Payment Due become a CSV debit?',
        'It is a statement summary figure. Look for the actual payment under payments and credits once it posts.',
      ],
    ],
  },
  {
    slug: 'qbo-web-connect-vs-quickbooks-journal-csv',
    title:
      'QBO Web Connect vs QuickBooks Journal Entry CSV: Which File Do You Need?',
    description:
      'Compare QBO Web Connect bank files with QuickBooks Online journal entry CSVs. See which format fits bank feeds versus Stripe, Amazon, PayPal and Shopify settlements.',
    summary:
      'A QBO Web Connect file carries bank or card transactions for a bank feed style import. A journal entry CSV carries debit and credit lines that post one balanced journal, which suits settlement reports where sales, fees and refunds need separate accounts. LocalLedger prepares both file types locally in your browser so you can review the preview before importing.',
    headers: [
      {
        source: 'What it holds',
        target: 'QBO Web Connect: Bank or card transactions',
        note: 'QuickBooks Online journal CSV: Debit and credit lines of one balanced journal.',
      },
      {
        source: 'LocalLedger source',
        target:
          'QBO Web Connect: Bank CSVs, OFX, QBO, MT940, CAMT.053, text-layer PDF statements',
        note: 'QuickBooks Online journal CSV: Amazon Flat File V2, Stripe, PayPal Activity, Shopify Payments payouts (Etsy needs manual mapping).',
      },
      {
        source: 'Typical use',
        target: 'QBO Web Connect: Bring statement activity into a bank register',
        note: 'QuickBooks Online journal CSV: Record gross sales, fees, refunds and the net payout in clearing.',
      },
      {
        source: 'Check before import',
        target:
          'QBO Web Connect: Dates, signs and duplicates against an existing feed',
        note: 'QuickBooks Online journal CSV: Debits equal credits for each journal before posting.',
      },
    ],
    errors: [
      {
        error: 'Settlement lines appear as uncategorized bank feed items',
        cause:
          'A payout export was converted to QBO Web Connect instead of a balanced journal entry CSV.',
        fix: 'Load the settlement report in Settlement Journals and export the QuickBooks Online journal CSV so sales, fees and refunds post to separate accounts.',
      },
      {
        error: 'Journal entry CSV rejected as out of balance',
        cause:
          'A fee, refund or clearing offset line was removed or edited after export.',
        fix: 'Verify that total debits equal total credits in the preview before downloading, and confirm every account name matches your chart of accounts.',
      },
      {
        error: 'Duplicate bank transactions appear after QBO import',
        cause:
          'The QBO date range overlaps transactions already downloaded by an active bank feed.',
        fix: 'Check the earliest and latest dates in the preview and compare them with your existing bank register before uploading the QBO file.',
      },
      {
        error: 'Debits and credits import with reversed signs',
        cause:
          'The source CSV used opposite sign conventions or separate inflow and outflow columns.',
        fix: 'Review one known deposit and one known expense in the LocalLedger preview and verify signs before exporting.',
      },
    ],
    steps: [
      'Decide whether the source file is a bank or card statement (use QBO Web Connect) or a multi-line marketplace payout report (use a QuickBooks Online journal entry CSV).',
      'Load your statement or settlement file in the matching LocalLedger module locally in your browser with 0 bytes of file content uploaded.',
      'Inspect dates, signs, account mappings and totals in the preview, confirming debits equal credits for every journal.',
      'Download the QBO or journal CSV file and import it manually into QuickBooks Online, then match the net payout against the bank deposit.',
    ],
    faq: [
      [
        'What is the difference between a QBO Web Connect file and a QuickBooks journal entry CSV?',
        'A QBO Web Connect file carries bank or card transactions for import into a bank account register. A journal entry CSV carries debit and credit lines for one balanced journal, which suits settlement reports that split sales, fees and refunds. LocalLedger prepares both kinds of file in your browser, and you review the preview before importing.',
      ],
      [
        'Which settlement reports can LocalLedger turn into journal entries?',
        'LocalLedger accepts Amazon Flat File V2 settlements, Stripe balance and payout exports, PayPal Activity Download CSVs and Shopify Payments payout transaction CSVs. Etsy statements need manual mapping before export. The journal can be written for QuickBooks Online, Xero, or as a single signed Amount column for SaasAnt or Transaction Pro.',
      ],
      [
        'Does LocalLedger post entries into my accounting software?',
        'LocalLedger prepares import files and does not post anything to your books. You download the journal CSV, QBO or OFX file and import it into the accounting system you use. Compare the preview with the source report first, including dates, signs and totals.',
      ],
      [
        'How does LocalLedger prepare Xero manual journals?',
        'LocalLedger writes Xero Manual Journal CSV files with TaxRate set to No Tax. When a journal goes above 300 rows, it splits the journal into balanced files, so each file keeps equal debits and credits.',
      ],
      [
        'Does local conversion mean the page makes no network requests?',
        'The site still loads its application files, and analytics can report the module, format and row count. The conversion itself reads the file in browser memory and creates the download on your device, with 0 bytes of file content uploaded.',
      ],
    ],
    comparison: true,
    relatedSlugs: [
      'csv-to-qbo',
      'stripe-payouts-to-quickbooks',
      'bank-statement-format-comparison',
    ],
    sampleCta: {
      href: '/#bank',
      label: 'Try the sample bank and settlement converters on the homepage',
      note: 'Load a built-in sample statement or your own file locally in browser memory with 0 bytes uploaded.',
    },
  },
]

const pdf: Guide[] = [
  {
    slug: 'bank-statement-pdf-to-csv',
    title: 'Bank Statement PDF to CSV Converter',
    description:
      'Extract dates, descriptions, signed amounts and balances from a text bank statement PDF. Preview each transaction locally before downloading a spreadsheet CSV.',
    summary:
      'Extract positioned text from a bank PDF into dated CSV rows. Inspect continuation lines and use the running balance to catch a missed amount or a reversed sign.',
    headers: [
      {
        source: 'Left date column',
        target: 'Date',
        note: 'Check DD/MM/YYYY against an unambiguous day. DD.MM.YYYY reads day first.',
      },
      {
        source: 'Merchant / CARD 4821 / REF #',
        target: 'Description',
        note: 'Up to three eligible continuation lines can join the dated row on the same page.',
      },
      {
        source: 'Withdrawals / Deposits',
        target: 'Amount',
        note: 'Inspect the horizontal position of unsigned figures under each heading.',
      },
      {
        source: 'Running Balance',
        target: 'Balance',
        note: 'Previous balance plus signed movement should equal this figure.',
      },
    ],
    errors: [
      {
        error: 'Running balance mismatch',
        cause: 'A debit was read as a deposit or a row was missed.',
        fix: 'Compare the first failing row and the preceding balance with the PDF.',
      },
      {
        error: 'Transaction date missing or unreadable',
        cause: 'An amount sits on a separate undated line.',
        fix: 'Find the full transaction in the bank activity CSV and use that source.',
      },
      {
        error: 'Mixed date order',
        cause: 'The PDF combines conflicting slash date conventions.',
        fix: 'Separate statements by date convention and inspect an unambiguous day in each.',
      },
    ],
    steps: [
      'Select a transaction in your PDF viewer and try copying it as text. A searchable statement is the best starting point.',
      'Locate a wrapped merchant name and verify that CARD 4821 and REF # text stayed with the preceding payment.',
      'Review the first row after each page break. The reader groups words by height and looks for dates at the left, so wrapped details may need manual edits.',
    ],
    faq: [
      [
        'Why is a transaction missing?',
        'Rows starting with a reference can be missed. Dates without a year need a statement period or header year. Compare the row count and balance movement with the source pages.',
      ],
      [
        'Will a reference on the next page be merged?',
        'A page boundary ends the continuation. Check the last merchant on each page for missing reference text.',
      ],
      [
        'How is 05/12/2026 interpreted?',
        'Slash dates use other dates and regional cues such as IBAN. Verify the preview against the statement period when both numbers are possible months.',
      ],
    ],
  },
  {
    slug: 'bank-statement-pdf-to-qbo',
    title: 'Bank Statement PDF to QBO Web Connect',
    description:
      'Create a QBO Web Connect file from a selectable bank statement PDF. Verify debit columns, statement dates and account identifiers in a private local preview.',
    summary:
      'Build Web Connect transactions from a selectable PDF after validating the printed cash movement. Review the extracted narrative before generating IDs for QuickBooks.',
    headers: [
      {
        source: 'Printed Date',
        target: '<DTPOSTED>',
        note: 'Check December to January rollover when dates omit the year.',
      },
      {
        source: 'Description / REF #',
        target: '<MEMO>',
        note: 'Check same-page continuation text before export.',
      },
      {
        source: 'Debit / Credit',
        target: '<TRNAMT> / <TRNTYPE>',
        note: 'A payment reducing cash should export as a negative DEBIT.',
      },
      {
        source: 'Ending Balance',
        target: '<BALAMT>',
        note: 'Compare the last dated row with the printed close.',
      },
      {
        source: 'Account number / bank setting',
        target: '<ACCTID> / <INTU.BID>',
        note: 'Confirm the full identifiers separately if the PDF masks digits.',
      },
    ],
    errors: [
      {
        error: 'Missing running balance or amount',
        cause: 'The rightmost figure was separated from its payment.',
        fix: 'Check column alignment and obtain a bank CSV if values cannot be paired.',
      },
      {
        error: 'Duplicate Web Connect payment',
        cause: 'A revised PDF changed a wrapped memo and its generated ID.',
        fix: 'Compare receipts by date and cents across the overlapping period.',
      },
      {
        error: 'Wrong posting year',
        cause: 'Short dates lack a readable statement period.',
        fix: 'Use the complete PDF with the period header and verify both boundary dates.',
      },
    ],
    steps: [
      'Identify one known withdrawal and one deposit. Compare their signs with the movement in the printed running balance.',
      'Recompute closing cash from the opening figure and extracted movements. Check the first payment after each page break.',
      'Choose QBO and set your institution and account fields. Inspect the generated date range and check for overlap with earlier downloads.',
    ],
    faq: [
      [
        'Where do transaction IDs come from?',
        'LocalLedger builds FITIDs from transaction details and currency, adding a suffix for repeats. A changed memo can produce a new ID for an old purchase.',
      ],
      [
        'Can the account suffix identify my Web Connect profile?',
        'A masked suffix helps check the account. Confirm the full account and institution settings before download.',
      ],
      [
        'Is the first ten-line download a full statement?',
        'Only if all transactions fit. Compare the exported count with the full preview before attempting reconciliation.',
      ],
    ],
  },
  {
    slug: 'bank-statement-pdf-to-excel',
    title: 'Bank Statement PDF to Excel via CSV',
    description:
      'Bring a text bank statement PDF into Excel using a local CSV download. Keep dates consistent and check that amounts and balances are recognized as numbers.',
    summary:
      'Bring positioned PDF text into Excel through CSV. Preserve the row order long enough to verify the running balance and confirm that Excel reads each amount as a number.',
    headers: [
      {
        source: 'DD/MM/YYYY or DD.MM.YYYY',
        target: 'Date in column A',
        note: 'Import the converted YYYY-MM-DD field as a date.',
      },
      {
        source: 'Description / CARD 4821 / REF #',
        target: 'Description in B',
        note: 'Keep merged reference text in a single cell.',
      },
      {
        source: 'Debit / Credit',
        target: 'Amount in C',
        note: 'Expect signed decimal values. Check with ISNUMBER.',
      },
      {
        source: 'Running Balance',
        target: 'Balance in D',
        note: 'For adjacent balances, test =ROUND(D2+C3-D3,2) in a spare column.',
      },
    ],
    errors: [
      {
        error: 'SUM ignores transactions',
        cause: 'Excel imported dot decimals as text.',
        fix: 'Choose a decimal-point locale for Amount and Balance in the import dialog.',
      },
      {
        error: 'All fields appear in column A',
        cause: 'Excel expected a semicolon delimiter.',
        fix: 'Use From Text/CSV and explicitly select comma.',
      },
      {
        error: 'Balance check fails after sorting',
        cause: 'Rows no longer follow the printed sequence.',
        fix: 'Restore the original order and recalculate before sorting a copy.',
      },
    ],
    steps: [
      'Load the PDF and inspect the extracted table. Export CSV, then use the spreadsheet import dialog to select comma as the delimiter.',
      'Inspect a decimal comma amount and a DD.MM.YYYY date before import. Compare the preview with the printed values.',
      'Set Date to year-month-day and Amount to a decimal number. Sum the signed column before sorting and compare it with the change in balance.',
    ],
    faq: [
      [
        'Is this an XLSX workbook?',
        'The download is CSV. Open it in Excel and save a workbook copy if you need formulas, formatting or multiple sheets.',
      ],
      [
        'How do I count numeric amounts?',
        'Compare COUNT on the Amount column with the number of extracted payments. Investigate blanks and text values.',
      ],
      [
        'Why does a December date display as May?',
        'Compare the ISO date in CSV with the PDF first. Correct the source date interpretation before changing Excel formatting.',
      ],
    ],
  },
  {
    slug: 'chase-bank-of-america-wells-fargo-pdf-to-csv',
    title: 'Chase, Bank of America and Wells Fargo PDF to CSV',
    description:
      'Check Chase, Bank of America and Wells Fargo PDFs for readable transaction rows. Learn when to use CSV instead and how to review separate deposit sections.',
    summary:
      'Review Chase, Bank of America and Wells Fargo PDF sections before combining transactions into CSV. Use section totals for grouped statements and running balances for chronological activity.',
    headers: [
      {
        source: 'Chase Deposits and Additions',
        target: 'Amount',
        note: 'Tie positive rows to the section total.',
      },
      {
        source: 'Chase ATM & Debit Card Withdrawals',
        target: 'Description / Amount',
        note: 'Verify card details and negative signs when amounts print unsigned.',
      },
      {
        source: 'BofA Deposits and other additions',
        target: 'Date / Amount',
        note: 'Compare deposit dates with the bank activity file.',
      },
      {
        source: 'BofA Withdrawals and other subtractions',
        target: 'Amount',
        note: 'Check fees and checks separately if listed outside this section.',
      },
      {
        source: 'Wells Fargo Transaction history',
        target: 'Date / Description',
        note: 'Check multi-line payee text before the next dated row.',
      },
      {
        source: 'Wells Fargo Ending daily balance',
        target: 'Balance',
        note: 'Compare the last movement of the day with the daily close.',
      },
    ],
    errors: [
      {
        error: 'Chase withdrawals appear positive',
        cause: 'Only the heading indicates direction.',
        fix: 'Use the Chase CSV and check Details against signed Amount.',
      },
      {
        error: 'BofA deposit total is inflated',
        cause: 'A summary figure was included with activity.',
        fix: 'Compare dated additions only or use the CSV table below Summary Amt.',
      },
      {
        error: 'Wells Fargo balance appears incomplete',
        cause: 'Only the final transaction of each day shows a balance.',
        fix: 'Reconcile daily totals or use the five-column bank CSV for activity.',
      },
    ],
    steps: [
      'Check the specific statement layout. Look for full dates with years and see whether withdrawals and deposits appear in separate sections.',
      'Check one debit in each section, including checks and card withdrawals. Inspect wrapped CARD 4821 or REF # lines for an accidental row break.',
      'Compare each section subtotal against the extracted rows. If section headings are the only sign clue, prefer a bank-provided activity file.',
    ],
    faq: [
      [
        'Are these bank-specific templates?',
        'No. The reader uses text position and date patterns. Layouts vary by account type and period, so try a short statement first.',
      ],
      [
        'Can I merge Chase checks with card spending immediately?',
        'Check each section subtotal first. Preserve check numbers separately if the printed layout puts them before dates.',
      ],
      [
        'Which BofA figure should match the final CSV balance?',
        'Use the ending statement balance for the same account and period. Available funds may include pending items.',
      ],
    ],
  },
  {
    slug: 'bank-of-america-pdf-to-csv',
    title: 'Bank of America PDF to CSV | Checking and Credit Cards',
    description:
      'Extract Bank of America checking and card PDFs to CSV. Verify unsigned withdrawals, wrapped merchant names and dates on statements spanning two years.',
    summary:
      'Reconcile Bank of America checking statements section by section. On a credit card statement, follow the two dates across each line before deciding where the merchant name starts.',
    headers: [
      {
        source: 'Deposits and other additions',
        target: 'Positive Amount',
        note: 'Sum dated receipts and compare with the printed additions total.',
      },
      {
        source: 'Withdrawals and other subtractions',
        target: 'Negative Amount',
        note: 'An unsigned 45.00 withdrawal belongs in the CSV as -45.00.',
      },
      {
        source: 'Checks / Service fees',
        target: 'Description and Amount',
        note: 'Retain check numbers and deduct each separately listed check or fee once.',
      },
      {
        source: 'Trans Date / Post Date',
        target: 'Card Date',
        note: 'Use the first date for the purchase. Check the second for posting delays across month end.',
      },
      {
        source: 'Merchant and continuation lines',
        target: 'Description',
        note: 'Read the city, card suffix or reference under the merchant as part of the same transaction.',
      },
      {
        source: 'CSV Date / Description / Amount / Running Bal.',
        target: 'Bank Formats cross-check',
        note: 'Skip the BofA Summary Amt. block above the transaction header. Compare the final running balance with the statement close.',
      },
    ],
    steps: [
      'Select and copy one dated row to confirm the PDF has a text layer. Load the complete statement with its period and section headings intact.',
      'For Dec 18, 2025 through Jan 17, 2026, verify that 12/31 resolves to 2025 and 01/02 to 2026. Check the first entry after each page break.',
      'Compare the count and sum of dated rows with each section subtotal. For checking, add signed movements to the opening balance and compare with the closing balance.',
      'For a card, check a payment and a purchase against the two date columns. Inspect wrapped descriptions before exporting the CSV.',
    ],
    errors: [
      {
        error: 'No rows appear in the preview',
        cause: 'The scanned image PDF has no selectable text layer.',
        fix: 'Download the original electronic statement or open the bank activity CSV in Bank Formats.',
      },
      {
        error: 'Withdrawals increase the balance',
        cause:
          'Copying unsigned amounts removed the section heading that supplied the sign.',
        fix: 'Reload the original PDF and compare the first withdrawal with the signed bank CSV.',
      },
      {
        error: 'A section sum is exactly doubled',
        cause: 'A page summary or total was imported as another transaction.',
        fix: 'Count dated entries only. Exclude totals and carried balances before checking the section again.',
      },
      {
        error: 'The merchant name loses its first characters',
        cause: 'A date reader treated 24/7 or 1/15 as another date.',
        fix: 'Compare the line with the printed column positions. Keep 24/7 FITNESS and 1/15 MARKET together with their continuation lines.',
      },
    ],
    faq: [
      [
        'Why are Bank of America checking dates out of order?',
        'The statement can group additions, withdrawals and checks separately. Verify each group before sorting the combined CSV.',
      ],
      [
        'Where should a CARD reference on the next line go?',
        'Append it to the preceding merchant description when it has no separate date and amount. Check that the row count stays unchanged.',
      ],
      [
        'Where does the BofA activity table begin in a CSV?',
        'Look below the opening and closing summary for Date, Description, Amount and Running Bal. Start the transaction review there.',
      ],
    ],
  },
  {
    slug: 'client-side-financial-converters',
    title: 'How Client-Side Financial Converters Protect Privacy',
    description:
      'Understand how browser-based conversion handles statements, what remains on your device and how to check network activity with a synthetic PDF sample.',
    summary:
      'Audit a file conversion in the browser with a sample statement. Distinguish the requests that load the application from the local work that reads rows and creates a download.',
    headers: [
      {
        source: 'File selection',
        target: 'Browser memory vs server upload',
        note: 'The local reader consumes selected bytes in the tab. An upload service sends a copy to its endpoint.',
      },
      {
        source: 'FITID generation',
        target: 'Local export vs cloud connector sync',
        note: 'The browser derives identifiers from transaction fields. A connected feed may use provider IDs.',
      },
      {
        source: 'Journal mapping',
        target: 'Local CSV vs remote posting',
        note: 'Review downloaded debit and credit lines before choosing where to import them.',
      },
      {
        source: 'Conversion event',
        target: 'Telemetry vs file contents',
        note: 'Events can report module, format and row count. Inspect payloads separately from asset requests.',
      },
      {
        source: 'Download',
        target: 'Device storage',
        note: 'Closing the tab leaves saved CSV and QBO files on disk.',
      },
    ],
    errors: [
      {
        error: 'PDF worker fails to load',
        cause: 'A network filter blocked a static asset.',
        fix: 'Identify the failed worker request and test the sample with approved asset access.',
      },
      {
        error: 'Imported file exposes client details',
        cause: 'A memo or payee remained in the exported CSV.',
        fix: 'Review Description and Payee before sharing a working copy.',
      },
      {
        error: 'Duplicate rows after a local import',
        cause: 'A cloud feed already synced the same period.',
        fix: 'Compare the feed cutoff with local transaction dates and import only missing activity.',
      },
    ],
    steps: [
      'Open the Network panel in browser developer tools and clear the log. Load the sample PDF and identify the static PDF and worker downloads.',
      'Inspect request payloads for a distinctive sample memo. Check that analytics reports only permitted event data and no transaction text.',
      'Select a local file and review requests during extraction. File bytes stay in memory. Downloads remain on disk and the pass is stored in this browser.',
    ],
    faq: [
      [
        'Does local conversion mean no network traffic?',
        'The site still loads application assets. Optional analytics can report format and row counts. Conversion itself requires no remote processing.',
      ],
      [
        'Does closing the tab remove downloaded statements?',
        'Saved files remain in the download folder. Check whether the folder syncs to another device.',
      ],
      [
        'Can a local journal update my books automatically?',
        'The converter prepares a file. Posting happens when you import it into your chosen accounting system.',
      ],
    ],
    comparison: true,
  },
  {
    slug: 'one-time-vs-subscription-bookkeeping-tools',
    title: 'One-Time vs Subscription Bookkeeping Tools',
    description:
      'Compare a one-time conversion pass with monthly bookkeeping tools. Estimate the cost for occasional statement work and consider browser-based license storage.',
    summary:
      'Compare the cost of a recurring connector with the exports you actually need. Count PDF rows and journal lines separately, then decide whether scheduled syncing is part of the job.',
    headers: [
      {
        source: 'Bank Formats',
        target: '$0',
        note: 'Full bank exports include all rows regardless of statement length.',
      },
      {
        source: 'Settlement journals / PDF statements',
        target: 'Free preview',
        note: 'Each free download includes the first 10 lines. Check journal balance before import.',
      },
      {
        source: 'Single Module Pass',
        target: '$29 one-time',
        note: 'Choose settlement journals or PDF statements for full exports.',
      },
      {
        source: 'All-Access Lifetime Pass',
        target: '$49 one-time',
        note: 'Compare with two single passes if both workflows need full files.',
      },
      {
        source: 'Recurring subscription',
        target: 'Monthly price x billed months',
        note: 'Include minimum terms and check whether automated feeds are included.',
      },
    ],
    errors: [
      {
        error: 'Journal import fails to balance',
        cause: 'The first ten lines omit an offsetting entry.',
        fix: 'Check the complete preview and use a full balanced journal.',
      },
      {
        error: 'PDF download stops at ten rows',
        cause: 'The active single pass covers settlements.',
        fix: 'Check Manage license for the PDF module in this browser.',
      },
      {
        error: 'Pass appears missing on another device',
        cause: 'Access is stored in the original browser profile.',
        fix: 'Check the original profile and its license status before comparing purchase options.',
      },
    ],
    steps: [
      'Count the months in which you actually export long journals or PDF tables. Multiply those months by the monthly fee you are comparing.',
      'List the modules that exceed ten lines and check whether the same browser will handle each close.',
      'Compare that total with $29 for one module or $49 for both. Factor in any need for shared accounts, synced history or automatic bank feeds.',
    ],
    faq: [
      [
        'When is the free option enough?',
        'All bank format exports are free. For PDF and journal work the first ten rows are included, so check the preview length before choosing a pass.',
      ],
      [
        'Does a pass include scheduled bank syncing?',
        'LocalLedger converts files on demand. Price a connected feed separately if scheduled retrieval is required.',
      ],
      [
        'What does Early Access Preview mean here?',
        'The preview unlock records access in the current browser. Treat the displayed pass prices as comparison figures when using that option.',
      ],
    ],
    comparison: true,
  },
  {
    slug: 'scanned-bank-statement-pdf-text-layer',
    title: 'Can You Convert a Scanned Bank Statement PDF to CSV?',
    description:
      'Check whether a bank statement PDF has selectable text before converting to CSV or Excel. Learn why image scans need text recognition first and how to verify totals.',
    summary:
      'LocalLedger reads text-layer bank statement PDFs, where the text can be selected. Scans and photos are images without a text layer, so they need a separate text recognition step before conversion. Test any statement by highlighting one transaction line first, or download a text-layer PDF directly from your bank before loading it locally.',
    headers: [
      {
        source: 'Text-layer bank PDF',
        target: 'Text highlights cleanly in a PDF viewer',
        note: 'Supported directly in LocalLedger PDF Statements for browser-local extraction to CSV, Excel or QBO.',
      },
      {
        source: 'Scanned paper statement',
        target: 'Whole page selects as one image',
        note: 'No embedded text layer. Download a digital PDF from online banking or run separate text recognition first.',
      },
      {
        source: 'Phone photo converted to PDF',
        target: 'Nothing highlights when dragging across rows',
        note: 'Image-only file. Requires separate text recognition and manual verification of dates, signs and totals.',
      },
      {
        source: 'Mixed digital and scanned pages',
        target: 'Some pages highlight while others do not',
        note: 'Only text-layer pages yield extracted rows. Compare extracted row count against every page of the statement.',
      },
    ],
    errors: [
      {
        error: 'No rows extracted',
        cause:
          'The PDF is an image-only scan or photo without an embedded text layer.',
        fix: 'Run the selectable text test in your PDF viewer, then obtain a text-layer statement from your bank or run text recognition before converting.',
      },
      {
        error: 'Running balance mismatch',
        cause:
          'A debit was read as a deposit, or a transaction row was missed during extraction.',
        fix: 'Inspect the first failing row and the preceding balance in the LocalLedger preview against the original statement.',
      },
      {
        error: 'Wrapped reference missing',
        cause:
          'A long merchant description or reference continued onto the next page.',
        fix: 'Check the last merchant line on each page and verify that memo text matches the PDF.',
      },
      {
        error: 'Mixed date order',
        cause:
          'Conflicting slash date conventions between month-first and day-first formats.',
        fix: 'Verify an unambiguous day after the 12th in each statement to confirm the parsed date order.',
      },
    ],
    steps: [
      'Open the bank statement PDF in a viewer and try to select one transaction line with your cursor.',
      'If the text highlights character by character, the file has a text layer and can be loaded into LocalLedger PDF Statements.',
      'If nothing highlights, the page is an image. Download a text-layer PDF from online banking, or run separate text recognition first and verify the recognized text.',
      'After conversion, compare the extracted row count and the running balance against the source statement before importing.',
    ],
    faq: [
      [
        'Can LocalLedger convert a scanned bank statement PDF?',
        'LocalLedger reads text-layer bank statement PDFs with selectable text. Scans and photos are images without a text layer, so they need a separate text recognition step before conversion. To check a file, open it and try to select one transaction line.',
      ],
      [
        'How do I know if my bank statement PDF has a text layer?',
        'Open the PDF and drag your mouse across one transaction date and amount. If individual characters highlight and copy as plain text, the file has a text layer. If the cursor selects nothing or selects the whole page as a picture, the file is an image scan.',
      ],
      [
        'What should I check after extracting a text-layer bank PDF?',
        'Compare the extracted row count, opening balance, closing balance and running balance against the statement. Pay special attention to the first row where any balance differs, wrapped descriptions at page breaks and slash date ordering.',
      ],
      [
        'Does LocalLedger upload my bank statement PDF during conversion?',
        'No. The conversion reads the PDF in browser memory and creates the download on your device, with 0 bytes of file content uploaded. Saved CSV and QBO files stay in your download folder after you close the tab, so check whether that folder syncs elsewhere.',
      ],
    ],
    comparison: true,
    relatedSlugs: [
      'bank-statement-pdf-to-csv',
      'bank-statement-pdf-to-excel',
      'chase-bank-of-america-wells-fargo-pdf-to-csv',
    ],
    sampleCta: {
      href: '/#pdf',
      label: 'Try the sample bank statement PDF converter on the homepage',
      note: 'Test with the built-in sample text-layer PDF or your own bank statement locally in browser memory.',
    },
  },
]


export const guides = [settlement, bank, pdf].flatMap((group, index) =>
  group.map((guide) => ({
    ...guide,
    index,
    module: ['settlement', 'bank', 'pdf'][index],
  })),
)
export const urls = [
  base + '/',
  base + '/privacy/',
  ...guides.map((g) => base + '/' + g.slug + '/'),
]
export function meta(title: string, description: string, slug = '') {
  const url = base + '/' + (slug ? slug + '/' : ''),
    images = [base + '/og-localledger.png']
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images, type: 'website' as const },
    twitter: {
      card: 'summary_large_image' as const,
      title,
      description,
      images,
    },
  }
}
