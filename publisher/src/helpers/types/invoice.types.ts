// Types for the Invoice List page (/app/invoice-list) and its backing API:
//   POST {apiBaseUrl}/core/inflow/invoicemanagement/{customer}/{profile}
// Field names mirror the response body captured on dev-karger.

/** A tag chip attached to an invoice row. */
export interface InvoiceTag {
  tagName: string
  pkid: number
}

/** One invoice as returned in the `invoices[]` array of the list response. */
export interface InvoiceAPIItem {
  statusId: number
  statusLabel: string
  title: string
  publicationId: string
  invoiceId: number
  orderNo: string | null
  invoiceRef: string | null
  invoiceReference: string
  journalTitle: string
  publisherName: string
  profileType: string
  author: string
  authorId: string
  authorOrcidId: string
  publisherReferenceId: string
  currency: string
  invoicePrice: number
  paymentName: string | null
  publicationComments: number
  invoiceStatus: number
  invoiceFile: string | null
  paymentFile: string | null
  dateSubmitted: string | null
  dateCreated: string | null
  invoiceCreated: string | null
  dateTransferred: string | null
  dateReadyForPayment: string | null
  datePaymentCompleted: string | null
  invoiceDueDate: string | null
  transferredBy: string | null
  createdBy: string | null
  preparedBy: string | null
  paymentCompletedBy: string | null
  /** '' | 'warning' (Due soon) | 'danger' (Overdue) — drives the due-date badge. */
  dateWarning: string
  tags: InvoiceTag[]
}

/** Per-currency money total shown in the summary panel above the list. */
export interface InvoiceCurrencyTotal {
  currency: string
  amount: number
}

/** Per-status invoice count (drives the tab badges). */
export interface InvoiceStatusCount {
  statusId: number
  count: number
}

/** Full body of the invoice-list POST response. */
export interface InvoiceListResponse {
  total: number
  totalInvoiceAmount: InvoiceCurrencyTotal[]
  countByStatus: InvoiceStatusCount[]
  statusUniverse: number[]
  showOtherTab?: boolean
  /** 'Publisher' | institution/funder — drives the card sub-status vocabulary (see expectedCardSubStatus). */
  viewerProfileType: string
  invoices: InvoiceAPIItem[]
}

/**
 * The values rendered on a single invoice card, as scraped from the DOM and,
 * separately, as derived from the API for comparison.
 */
export interface InvoiceCardDetails {
  status: string        // statusLabel (e.g. "Payment completed")
  title: string         // article title
  date: string          // card date ("Log" / dateCreated), e.g. "Jul 8, 2025"
  author: string        // corresponding author
  manuscriptId: string  // publisherReferenceId, e.g. "BPU-2025-4-2.R2"
  invoiceId: string     // invoiceReference when an invoice exists, else a dash
  invoiceTotal: string  // "USD 5,400.00" when an invoice exists, else a dash
  invoiceDueDate: string // "Oct 15, 2025" when set, else a dash
  journal: string       // journalTitle
  tags: string[]        // tag chip labels
}
