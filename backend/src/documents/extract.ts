import { createRequire } from 'node:module'
import * as XLSX from 'xlsx'
import type {
  DocumentExtractionResult,
  DocumentFormat,
  GstInvoiceRecord,
  InvoiceValues,
  RawInvoiceValue,
  RawInvoiceValues,
} from './types.js'
import { normalizeInvoiceRecord, normalizeMoney } from './normalize.js'

const require = createRequire(import.meta.url)
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer,
) => Promise<{ text: string; numpages: number }>

const HEADER_ALIASES: Record<keyof RawInvoiceValues, string[]> = {
  supplierGstin: [
    'suppliergstin',
    'suppliergstinno',
    'suppliergstnumber',
    'gstinofsupplier',
    'vendorgstin',
    'gstinofvendor',
    'ctin',
  ],
  recipientGstin: [
    'recipientgstin',
    'gstinofrecipient',
    'customergstin',
    'gstinofcustomer',
    'buyergstin',
    'gstinofbuyer',
  ],
  invoiceNumber: [
    'invoiceno',
    'invoicenumber',
    'invoice',
    'invoiceid',
    'invoiceref',
    'invoicereference',
    'invno',
    'billno',
    'billnumber',
    'documentno',
    'documentnumber',
    'docno',
    'docnum',
    'voucherno',
    'inum',
  ],
  invoiceDate: [
    'invoicedate',
    'dateofinvoice',
    'billdate',
    'documentdate',
    'docdate',
    'date',
    'idt',
  ],
  documentType: [
    'documenttype',
    'doctype',
    'notetype',
    'invoicetype',
    'invtype',
  ],
  taxableValue: [
    'taxablevalue',
    'totaltaxablevalue',
    'taxableamt',
    'taxableamount',
    'assessablevalue',
    'txval',
  ],
  cgst: ['cgst', 'cgstamount', 'cgstamt', 'centraltax', 'camt'],
  sgst: ['sgst', 'sgstamount', 'sgstamt', 'statetax', 'stateuttax', 'samt'],
  igst: ['igst', 'igstamount', 'igstamt', 'integratedtax', 'iamt'],
  cess: ['cess', 'cessamount', 'cessamt', 'csamt'],
  totalTax: ['totaltax', 'totaltaxamount', 'gstamount', 'taxamount'],
  invoiceValue: [
    'invoicevalue',
    'totalinvoicevalue',
    'invoiceamount',
    'totalamount',
    'totalvalue',
    'val',
  ],
}

const RAW_FIELDS: (keyof RawInvoiceValues)[] = [
  'supplierGstin',
  'recipientGstin',
  'invoiceNumber',
  'invoiceDate',
  'documentType',
  'taxableValue',
  'cgst',
  'sgst',
  'igst',
  'cess',
  'totalTax',
  'invoiceValue',
]

interface HeaderMatch {
  rowIndex: number
  columns: Partial<Record<keyof RawInvoiceValues, number>>
}

interface JsonContext {
  supplierGstin: RawInvoiceValue
  recipientGstin: RawInvoiceValue
}

function emptyValues(): RawInvoiceValues {
  return {
    supplierGstin: null,
    recipientGstin: null,
    invoiceNumber: null,
    invoiceDate: null,
    documentType: null,
    taxableValue: null,
    cgst: null,
    sgst: null,
    igst: null,
    cess: null,
    totalTax: null,
    invoiceValue: null,
  }
}

function asRawValue(value: unknown): RawInvoiceValue {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (typeof value === 'boolean') return value
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString()
  }
  return null
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function findHeader(rows: unknown[][]): HeaderMatch | null {
  let best: HeaderMatch | null = null
  let bestScore = 0

  for (let rowIndex = 0; rowIndex < Math.min(rows.length, 20); rowIndex += 1) {
    const columns: HeaderMatch['columns'] = {}
    rows[rowIndex].forEach((value, columnIndex) => {
      const header = normalizeHeader(value)
      const field = RAW_FIELDS.find((candidate) =>
        HEADER_ALIASES[candidate].includes(header),
      )
      if (field && columns[field] === undefined) {
        columns[field] = columnIndex
      }
    })

    const score = Object.keys(columns).length
    const hasInvoice = columns.invoiceNumber !== undefined
    const hasDate = columns.invoiceDate !== undefined
    const hasTaxable = columns.taxableValue !== undefined
    if (hasInvoice && hasDate && hasTaxable && score > bestScore) {
      best = { rowIndex, columns }
      bestScore = score
    }
  }
  return best
}

function isSupportSheet(name: string): boolean {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
  return (
    normalized.includes('read me') ||
    normalized.includes('readme') ||
    normalized.includes('summary') ||
    normalized.includes('gstr 3b') ||
    normalized.includes('gstr3b')
  )
}

function rowValues(
  row: unknown[],
  columns: HeaderMatch['columns'],
): RawInvoiceValues {
  const values = emptyValues()
  for (const field of RAW_FIELDS) {
    const column = columns[field]
    if (column !== undefined) values[field] = asRawValue(row[column])
  }
  return values
}

function extractSpreadsheet(
  fileName: string,
  buffer: Buffer,
  format: 'csv' | 'xls' | 'xlsx',
): DocumentExtractionResult {
  const invoices: GstInvoiceRecord[] = []
  const warnings: string[] = []
  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    raw: true,
    cellDates: false,
  })

  for (const sheetName of workbook.SheetNames) {
    if (isSupportSheet(sheetName)) {
      warnings.push(`Skipped support sheet "${sheetName}".`)
      continue
    }

    const sheet = workbook.Sheets[sheetName]
    if (!sheet) {
      warnings.push(`Could not read sheet "${sheetName}".`)
      continue
    }

    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      raw: true,
    })
    const header = findHeader(rows)
    if (!header) {
      warnings.push(
        `No invoice-number, date, and taxable-value header was found in "${sheetName}".`,
      )
      continue
    }

    const previousValues = emptyValues()
    for (let rowIndex = header.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex]
      const values = rowValues(row, header.columns)
      if (Object.values(values).every((value) => value === null || value === '')) {
        continue
      }

      const continuedFields: (keyof RawInvoiceValues)[] = []
      for (const field of [
        'supplierGstin',
        'recipientGstin',
        'invoiceNumber',
        'invoiceDate',
        'documentType',
      ] as const) {
        if (
          values[field] === null &&
          previousValues[field] !== null &&
          rowHasFinancialValue(values)
        ) {
          values[field] = previousValues[field]
          continuedFields.push(field)
        }
        if (values[field] !== null) previousValues[field] = values[field]
      }

      if (!RAW_FIELDS.some((field) => values[field] !== null)) continue
      const invoice = normalizeInvoiceRecord({
        values,
        source: {
          sourceFile: fileName,
          sourceSheet: sheetName,
          sourceRow: rowIndex + 1,
          sourcePage: null,
          sourcePath: null,
        },
        extractionMethod: format,
      })
      for (const field of continuedFields) {
        invoice.validationIssues.push(`carriedForward:${field}`)
      }
      invoices.push(invoice)
    }
  }

  return {
    fileName,
    format,
    invoices,
    errors:
      invoices.length === 0
        ? ['No invoice records could be extracted from the document.']
        : [],
    warnings,
  }
}

function rowHasFinancialValue(values: RawInvoiceValues): boolean {
  return [
    values.taxableValue,
    values.cgst,
    values.sgst,
    values.igst,
    values.cess,
    values.totalTax,
    values.invoiceValue,
  ].some((value) => value !== null && value !== '')
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function directValue(
  record: Record<string, unknown>,
  aliases: string[],
): RawInvoiceValue {
  for (const [key, value] of Object.entries(record)) {
    if (
      aliases.includes(normalizedKey(key)) &&
      (typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean')
    ) {
      return value
    }
  }
  return null
}

function directUnknownValue(
  record: Record<string, unknown>,
  aliases: string[],
): unknown {
  for (const [key, value] of Object.entries(record)) {
    if (aliases.includes(normalizedKey(key))) return value
  }
  return null
}

function invoiceNumberFromJson(
  record: Record<string, unknown>,
): RawInvoiceValue {
  return directValue(record, HEADER_ALIASES.invoiceNumber)
}

function collectItemTotals(value: unknown): Partial<Record<
  'taxableValue' | 'cgst' | 'sgst' | 'igst' | 'cess',
  number
>> {
  const result: Partial<Record<
    'taxableValue' | 'cgst' | 'sgst' | 'igst' | 'cess',
    number
  >> = {}
  if (!Array.isArray(value)) return result

  const aliases = {
    taxableValue: HEADER_ALIASES.taxableValue,
    cgst: HEADER_ALIASES.cgst,
    sgst: HEADER_ALIASES.sgst,
    igst: HEADER_ALIASES.igst,
    cess: HEADER_ALIASES.cess,
  } as const

  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const itemRecord = item as Record<string, unknown>
    const details = directUnknownValue(itemRecord, ['itmdet'])
    const detailRecord =
      details && typeof details === 'object' && !Array.isArray(details)
        ? (details as Record<string, unknown>)
        : itemRecord

    for (const field of Object.keys(aliases) as (keyof typeof aliases)[]) {
      const rawValue = directValue(detailRecord, aliases[field])
      const amount = normalizeMoney(rawValue)
      if (amount === null) continue
      result[field] = (result[field] ?? 0) + amount
    }
  }
  return result
}

function invoiceValuesFromJson(
  record: Record<string, unknown>,
  context: JsonContext,
): {
  values: RawInvoiceValues
  normalizedOverrides: Partial<InvoiceValues>
  derivedFields: (keyof InvoiceValues)[]
} {
  const values = emptyValues()
  values.supplierGstin =
    directValue(record, HEADER_ALIASES.supplierGstin) ?? context.supplierGstin
  values.recipientGstin =
    directValue(record, HEADER_ALIASES.recipientGstin) ??
    directValue(record, ['gstin']) ??
    context.recipientGstin

  for (const field of [
    'invoiceNumber',
    'invoiceDate',
    'documentType',
    'taxableValue',
    'cgst',
    'sgst',
    'igst',
    'cess',
    'totalTax',
    'invoiceValue',
  ] as const) {
    values[field] = directValue(record, HEADER_ALIASES[field])
  }

  const itemRows = Object.entries(record).find(
    ([key]) => normalizedKey(key) === 'itms',
  )?.[1]
  const itemTotals = collectItemTotals(itemRows)
  const normalizedOverrides: Partial<InvoiceValues> = {}
  const derivedFields: (keyof InvoiceValues)[] = []

  for (const field of [
    'taxableValue',
    'cgst',
    'sgst',
    'igst',
    'cess',
  ] as const) {
    if (values[field] === null && itemTotals[field] !== undefined) {
      normalizedOverrides[field] = itemTotals[field]
      derivedFields.push(field)
    }
  }

  return { values, normalizedOverrides, derivedFields }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function extractJson(
  fileName: string,
  buffer: Buffer,
): DocumentExtractionResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(buffer.toString('utf8')) as unknown
  } catch (error) {
    return {
      fileName,
      format: 'json',
      invoices: [],
      errors: [
        `Malformed JSON: ${error instanceof Error ? error.message : 'unknown parse error'}`,
      ],
      warnings: [],
    }
  }

  const invoices: GstInvoiceRecord[] = []
  const visit = (
    value: unknown,
    path: string,
    inherited: JsonContext,
  ): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`, inherited))
      return
    }
    if (!isRecord(value)) return

    const context: JsonContext = {
      supplierGstin:
        directValue(value, HEADER_ALIASES.supplierGstin) ??
        inherited.supplierGstin,
      recipientGstin:
        directValue(value, HEADER_ALIASES.recipientGstin) ??
        directValue(value, ['gstin']) ??
        inherited.recipientGstin,
    }
    const invoiceNumber = invoiceNumberFromJson(value)
    if (invoiceNumber !== null) {
      const extracted = invoiceValuesFromJson(value, context)
      invoices.push(
        normalizeInvoiceRecord({
          values: extracted.values,
          normalizedOverrides: extracted.normalizedOverrides,
          derivedFields: extracted.derivedFields,
          source: {
            sourceFile: fileName,
            sourceSheet: null,
            sourceRow: null,
            sourcePage: null,
            sourcePath: path,
          },
          extractionMethod: 'json',
        }),
      )
    }

    for (const [key, child] of Object.entries(value)) {
      if (['itms', 'items', 'itmdet'].includes(normalizedKey(key))) continue
      visit(child, `${path}.${key}`, context)
    }
  }

  visit(parsed, '$', { supplierGstin: null, recipientGstin: null })
  return {
    fileName,
    format: 'json',
    invoices,
    errors:
      invoices.length === 0
        ? ['No invoice records with an invoice number were found in the JSON document.']
        : [],
    warnings: [],
  }
}

function extractLabeledText(
  text: string,
  labelPattern: string,
): string | null {
  const match = new RegExp(
    `(?:^|[\\r\\n])\\s*(?:${labelPattern})\\s*[:#-]?\\s*([^\\r\\n]+)`,
    'i',
  ).exec(text)
  return match?.[1]?.trim() || null
}

function extractLabeledAmount(
  text: string,
  labelPattern: string,
): RawInvoiceValue {
  const value = extractLabeledText(text, labelPattern)
  if (!value) return null
  const amountMatch = /-?\(?\d[\d,]*(?:\.\d+)?\)?/.exec(value)
  return amountMatch?.[0] ?? null
}

function extractPdfPage(
  fileName: string,
  text: string,
  sourcePage: number | null,
): GstInvoiceRecord | null {
  const invoiceNumberMatch =
    /\b(?:invoice|inv|bill|document|voucher)\s*(?:no\.?|number|#|id)\s*[:#-]?\s*([A-Z0-9][A-Z0-9./-]*)/i.exec(
      text,
    )
  if (!invoiceNumberMatch) return null

  const values = emptyValues()
  values.invoiceNumber = invoiceNumberMatch[1]
  values.supplierGstin = extractLabeledText(
    text,
    '(?:supplier|vendor|seller)\\s*(?:gstin|gst\\s*(?:no\\.?|number))',
  )
  values.recipientGstin = extractLabeledText(
    text,
    '(?:recipient|customer|buyer)\\s*(?:gstin|gst\\s*(?:no\\.?|number))',
  )
  values.invoiceDate = extractLabeledText(
    text,
    '(?:invoice\\s+)?date',
  )
  values.documentType = extractLabeledText(text, 'document\\s+type|invoice\\s+type')
  values.taxableValue = extractLabeledAmount(
    text,
    'taxable\\s+(?:value|amount)|assessable\\s+value',
  )
  values.cgst = extractLabeledAmount(text, 'cgst(?:\\s+amount)?|central\\s+tax')
  values.sgst = extractLabeledAmount(text, 'sgst(?:\\s+amount)?|state\\s+tax')
  values.igst = extractLabeledAmount(
    text,
    'igst(?:\\s+amount)?|integrated\\s+tax',
  )
  values.cess = extractLabeledAmount(text, 'cess(?:\\s+amount)?')
  values.totalTax = extractLabeledAmount(
    text,
    'total\\s+(?:gst\\s+)?tax|tax\\s+amount',
  )
  values.invoiceValue = extractLabeledAmount(
    text,
    'total\\s+invoice\\s+value|invoice\\s+value|grand\\s+total',
  )

  return normalizeInvoiceRecord({
    values,
    source: {
      sourceFile: fileName,
      sourceSheet: null,
      sourceRow: null,
      sourcePage,
      sourcePath: null,
    },
    extractionMethod: 'pdf-text',
  })
}

export function extractInvoicesFromPdfText(
  fileName: string,
  extractedText: string,
  pageCount: number,
): DocumentExtractionResult {
  const text = extractedText.trim()
  if (text.length < 30) {
    return {
      fileName,
      format: 'pdf',
      invoices: [],
      errors: ['PDF has no readable text; scanned PDFs require a future OCR integration.'],
      warnings: [],
    }
  }

  const pageTexts = text.split(/\f/).map((page) => page.trim()).filter(Boolean)
  const invoicePages =
    pageTexts.length > 1
      ? pageTexts
          .map((page, index) => ({ page, pageNumber: index + 1 }))
          .filter(({ page }) =>
            /\b(?:invoice|inv|bill|document|voucher)\s*(?:no\.?|number|#|id)\s*[:#-]?\s*[A-Z0-9]/i.test(
              page,
            ),
          )
      : []

  if (invoicePages.length > 1) {
    const invoices = invoicePages
      .map(({ page, pageNumber }) =>
        extractPdfPage(fileName, page, pageNumber),
      )
      .filter((invoice): invoice is GstInvoiceRecord => invoice !== null)
    return {
      fileName,
      format: 'pdf',
      invoices,
      errors:
        invoices.length === 0
          ? ['No invoice records could be extracted from the PDF.']
          : [],
      warnings: [],
    }
  }

  const invoicePage = invoicePages[0]?.pageNumber ?? null
  const sourcePage =
    pageCount <= 1
      ? 1
      : invoicePage
  const invoice = extractPdfPage(fileName, text, sourcePage)
  const warnings =
    pageCount > 1 && sourcePage === null
      ? ['Could not determine the source page for the extracted invoice.']
      : []

  return {
    fileName,
    format: 'pdf',
    invoices: invoice ? [invoice] : [],
    errors: invoice
      ? []
      : ['No recognizable invoice number was found in the PDF text.'],
    warnings,
  }
}

async function extractPdf(
  fileName: string,
  buffer: Buffer,
): Promise<DocumentExtractionResult> {
  try {
    const parsed = await pdfParse(buffer)
    return extractInvoicesFromPdfText(fileName, parsed.text, parsed.numpages)
  } catch (error) {
    return {
      fileName,
      format: 'pdf',
      invoices: [],
      errors: [
        `Could not extract PDF text: ${error instanceof Error ? error.message : 'unknown parser error'}`,
      ],
      warnings: [],
    }
  }
}

function detectFormat(fileName: string): DocumentFormat | null {
  const extension = fileName.toLowerCase().split('.').pop()
  if (
    extension === 'csv' ||
    extension === 'xls' ||
    extension === 'xlsx' ||
    extension === 'json' ||
    extension === 'pdf'
  ) {
    return extension
  }
  return null
}

export async function extractInvoicesFromDocument(
  fileName: string,
  data: Uint8Array,
): Promise<DocumentExtractionResult> {
  const format = detectFormat(fileName)
  if (!format) {
    return {
      fileName,
      format: null,
      invoices: [],
      errors: [`Unsupported document format for "${fileName}".`],
      warnings: [],
    }
  }

  const buffer = Buffer.from(data)
  try {
    if (format === 'csv' || format === 'xls' || format === 'xlsx') {
      return extractSpreadsheet(fileName, buffer, format)
    }
    if (format === 'json') return extractJson(fileName, buffer)
    return await extractPdf(fileName, buffer)
  } catch (error) {
    return {
      fileName,
      format,
      invoices: [],
      errors: [
        `Document extraction failed: ${error instanceof Error ? error.message : 'unknown extraction error'}`,
      ],
      warnings: [],
    }
  }
}
