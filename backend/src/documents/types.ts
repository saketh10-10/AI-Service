export type DocumentFormat = 'csv' | 'xls' | 'xlsx' | 'json' | 'pdf'

export type ExtractionMethod =
  | 'csv'
  | 'xls'
  | 'xlsx'
  | 'json'
  | 'pdf-text'

export type RawInvoiceValue = string | number | boolean | null

export interface InvoiceValues {
  supplierGstin: string | null
  recipientGstin: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  documentType: string | null
  taxableValue: number | null
  cgst: number | null
  sgst: number | null
  igst: number | null
  cess: number | null
  totalTax: number | null
  invoiceValue: number | null
}

export type RawInvoiceValues = {
  [K in keyof InvoiceValues]: RawInvoiceValue
}

export interface InvoiceSourceReference {
  sourceFile: string
  sourceSheet: string | null
  sourceRow: number | null
  sourcePage: number | null
  sourcePath: string | null
}

export interface GstInvoiceRecord extends InvoiceValues, InvoiceSourceReference {
  extractionMethod: ExtractionMethod
  confidence: number | null
  validationIssues: string[]
  originalValues: RawInvoiceValues
  derivedFields: (keyof InvoiceValues)[]
}

export interface DocumentExtractionResult {
  fileName: string
  format: DocumentFormat | null
  invoices: GstInvoiceRecord[]
  errors: string[]
  warnings: string[]
}

export interface InvoiceRecordInput {
  values: RawInvoiceValues
  normalizedOverrides?: Partial<InvoiceValues>
  source: InvoiceSourceReference
  extractionMethod: ExtractionMethod
  derivedFields?: (keyof InvoiceValues)[]
}
