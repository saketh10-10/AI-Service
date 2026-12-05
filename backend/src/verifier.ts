import { createRequire } from 'node:module'
import * as XLSX from 'xlsx'
import type { DocCategory, FileVerificationReport } from './types.js'

const require = createRequire(import.meta.url)
// Import internal implementation directly so pdf-parse does not attempt to read test fixtures in ESM
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  dataBuffer: Buffer,
) => Promise<{ text: string; numpages: number }>

export interface ServiceRule {
  id: string
  name: string
  shortCode: string
  priceInr: number
  requiredCategories: DocCategory[]
  recommendedCategories: DocCategory[]
}

export const SERVICE_RULES: Record<string, ServiceRule> = {
  'gst-monthly-1-3b': {
    id: 'gst-monthly-1-3b',
    name: 'Monthly GST Return (GSTR-1 + GSTR-3B)',
    shortCode: 'GSTR-1 & 3B',
    priceInr: 1499,
    requiredCategories: ['Sales Register', 'Purchase Invoices'],
    recommendedCategories: ['GSTR-2B JSON/Excel'],
  },
  'gst-2b-reconciliation': {
    id: 'gst-2b-reconciliation',
    name: 'GSTR-2B ITC Reconciliation & Filing',
    shortCode: 'ITC Recon',
    priceInr: 1999,
    requiredCategories: ['Purchase Invoices', 'GSTR-2B JSON/Excel'],
    recommendedCategories: [],
  },
  'gst-qrmp': {
    id: 'gst-qrmp',
    name: 'Quarterly QRMP Filing (IFF + GSTR-3B)',
    shortCode: 'QRMP',
    priceInr: 1299,
    requiredCategories: ['Sales Register', 'Purchase Invoices'],
    recommendedCategories: [],
  },
  'gst-annual-9': {
    id: 'gst-annual-9',
    name: 'Annual GST Return (GSTR-9)',
    shortCode: 'GSTR-9',
    priceInr: 4999,
    requiredCategories: [
      'Sales Register',
      'Purchase Invoices',
      'GSTR-2B JSON/Excel',
    ],
    recommendedCategories: ['Bank Statement'],
  },
}

const SUPPORTED_EXTENSIONS = new Set(['csv', 'xlsx', 'xls', 'pdf', 'json'])

const GSTIN_REGEX = /[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}/g
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.')
  return parts.length > 1 ? parts[parts.length - 1] : ''
}

function classifyFromText(text: string): DocCategory | null {
  const lower = text.toLowerCase()
  if (
    lower.includes('gstr-2b') ||
    lower.includes('gstr2b') ||
    lower.includes('gstr 2b') ||
    lower.includes('docdata')
  ) {
    return 'GSTR-2B JSON/Excel'
  }
  if (
    lower.includes('purchase') ||
    lower.includes('inward') ||
    lower.includes('vendor') ||
    lower.includes('supplier')
  ) {
    return 'Purchase Invoices'
  }
  if (
    lower.includes('sales') ||
    lower.includes('sale register') ||
    lower.includes('outward') ||
    lower.includes('gstr-1') ||
    lower.includes('gstr1') ||
    lower.includes('gstr 1') ||
    lower.includes('buyer')
  ) {
    return 'Sales Register'
  }
  if (lower.includes('bank') && lower.includes('statement')) {
    return 'Bank Statement'
  }
  return null
}

function classifySheetName(sheetName: string, headerText: string): DocCategory | null {
  const normalized = sheetName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

  if (isSupportSheet(normalized)) return null

  if (
    normalized.includes('2b') ||
    normalized.includes('gstr 2b') ||
    normalized.includes('gstr2b')
  ) {
    return 'GSTR-2B JSON/Excel'
  }
  if (
    normalized.includes('purchase') ||
    normalized.includes('inward') ||
    normalized.includes('vendor') ||
    normalized.includes('supplier')
  ) {
    return 'Purchase Invoices'
  }
  if (
    normalized.includes('sale') ||
    normalized.includes('outward') ||
    normalized.includes('gstr 1') ||
    normalized.includes('gstr1')
  ) {
    return 'Sales Register'
  }
  if (normalized.includes('bank')) {
    return 'Bank Statement'
  }
  return classifyFromText(headerText)
}

function isSupportSheet(sheetName: string): boolean {
  const normalized = sheetName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return (
    normalized.includes('read me') ||
    normalized.includes('readme') ||
    normalized.includes('summary') ||
    normalized.includes('gstr 3b') ||
    normalized.includes('gstr3b')
  )
}

function cellText(value: unknown): string {
  return String(value ?? '').trim()
}

function parseAmount(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  const text = cellText(value)
    .replace(/[₹,\s]/g, '')
    .replace(/^(?:INR|Rs\.?)/i, '')
  if (!text || !/^-?\d+(?:\.\d+)?$/.test(text)) return null
  const amount = Number(text)
  return Number.isFinite(amount) ? amount : null
}

function inspectBankStatementTable(rows: unknown[][]): {
  rowCount: number
  reason?: string
} {
  let dateIndex = -1
  let amountIndexes: number[] = []
  let headerIndex = -1

  for (let index = 0; index < Math.min(rows.length, 12); index += 1) {
    const headers = rows[index].map(cellText)
    const candidateDate = headers.findIndex((header) => /\b(date|dt)\b/i.test(header))
    const candidateAmounts = headers.flatMap((header, columnIndex) =>
      /\b(amount|debit|credit|withdrawal|deposit|balance)\b/i.test(header)
        ? [columnIndex]
        : [],
    )
    if (candidateDate >= 0 && candidateAmounts.length > 0) {
      headerIndex = index
      dateIndex = candidateDate
      amountIndexes = candidateAmounts
      break
    }
  }

  if (headerIndex < 0) {
    return {
      rowCount: 0,
      reason: 'Could not find transaction date and amount columns in the bank statement.',
    }
  }

  let rowCount = 0
  let invalidRowCount = 0
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => cellText(cell))) continue
    const hasAmount = amountIndexes.some((columnIndex) => {
      const amount = parseAmount(row[columnIndex])
      return amount !== null
    })
    if (!cellText(row[dateIndex]) || !hasAmount) {
      invalidRowCount += 1
    } else {
      rowCount += 1
    }
  }

  if (rowCount === 0 || invalidRowCount > 0) {
    return {
      rowCount,
      reason:
        rowCount === 0
          ? 'No bank transactions with a date and numeric amount were found.'
          : `${invalidRowCount} bank transaction row(s) are missing a date or numeric amount.`,
    }
  }
  return { rowCount }
}

function inspectRegisterTable(rows: unknown[][], category: DocCategory): {
  rowCount: number
  reason?: string
} {
  if (category === 'Bank Statement') return inspectBankStatementTable(rows)

  const invoiceHeader = /\b(invoice|inv|bill|voucher|document|doc)\b/i
  const dateHeader = /\b(date|dt)\b/i
  const taxableHeader = /\b(taxable|txval)\b/i
  const taxHeader = /\b(cgst|sgst|igst|cess|tax|gst)\b/i
  let headerIndex = -1
  let invoiceIndex = -1
  let dateIndex = -1
  let taxableIndex = -1
  let taxIndexes: number[] = []

  for (let index = 0; index < Math.min(rows.length, 12); index += 1) {
    const headers = rows[index].map(cellText)
    const candidateInvoice = headers.findIndex(
      (header) =>
        invoiceHeader.test(header) &&
        !/\b(date|value|amount|tax|rate)\b/i.test(header),
    )
    const candidateDate = headers.findIndex((header) => dateHeader.test(header))
    const candidateTaxable = headers.findIndex((header) =>
      taxableHeader.test(header),
    )
    const candidateTaxes = headers.flatMap((header, columnIndex) =>
      taxHeader.test(header) && !/\b(rate|percent|pct)\b/i.test(header)
        ? [columnIndex]
        : [],
    )

    if (
      candidateInvoice >= 0 &&
      candidateDate >= 0 &&
      candidateTaxable >= 0 &&
      candidateTaxes.length > 0
    ) {
      headerIndex = index
      invoiceIndex = candidateInvoice
      dateIndex = candidateDate
      taxableIndex = candidateTaxable
      taxIndexes = candidateTaxes
      break
    }
  }

  if (headerIndex < 0) {
    return {
      rowCount: 0,
      reason:
        'Could not find invoice number, date, taxable value, and GST tax amount columns.',
    }
  }

  const headers = rows[headerIndex].map((cell) => cellText(cell).toLowerCase())
  const gstinIndex = headers.findIndex((header) => /\bgstin\b/i.test(header))
  const taxRateIndex = headers.findIndex((header) =>
    /\b(?:gst|tax)\s*rate\b/i.test(header),
  )
  const docTypeIndex = headers.findIndex((header) =>
    /\b(doc(?:ument)?|invoice|note)\s*type\b/i.test(header),
  )
  let previousInvoice = ''
  let previousDate = ''
  let rowCount = 0
  let invalidRowCount = 0

  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => cellText(cell))) continue
    if (row.map(cellText).join(' ').toLowerCase() === headers.join(' ')) continue
    const rowValues = row.map(cellText).filter(Boolean)
    const rowText = rowValues.join(' ')
    const noDocumentReference =
      !cellText(row[invoiceIndex]) && !cellText(row[dateIndex])
    if (
      !cellText(row[dateIndex]) &&
      rowValues.some((value) => /^note\s*:/i.test(value))
    ) {
      continue
    }
    if (
      noDocumentReference &&
      (/\b(total|subtotal|grand total|summary)\b/i.test(rowText) ||
        rowValues.every(
          (value) =>
            parseAmount(value) !== null || /^[-–—]$/.test(value),
        ))
    ) {
      continue
    }

    const invoice = cellText(row[invoiceIndex]) || previousInvoice
    const date = cellText(row[dateIndex]) || previousDate
    if (cellText(row[invoiceIndex])) previousInvoice = cellText(row[invoiceIndex])
    if (cellText(row[dateIndex])) previousDate = cellText(row[dateIndex])

    const taxableValue = parseAmount(row[taxableIndex])
    const isCreditNote =
      /\bcredit\s*note\b/i.test(cellText(row[docTypeIndex])) ||
      /^(?:CN|CRN)[-/]/i.test(invoice)
    const hasReportedTaxAmount = taxIndexes.some((columnIndex) => {
      const amount = parseAmount(row[columnIndex])
      return amount !== null && (amount >= 0 || isCreditNote)
    })
    const taxRate = cellText(row[taxRateIndex]).replace(/%/g, '')
    const isZeroTaxRate = /^(?:0(?:\.0+)?|nil|exempt|zero(?:[- ]rated)?)$/i.test(
      taxRate,
    )
    const hasTaxAmount = hasReportedTaxAmount || isZeroTaxRate
    const gstin = gstinIndex >= 0 ? cellText(row[gstinIndex]).toUpperCase() : ''
    const gstinIsValid = !gstin || GSTIN_PATTERN.test(gstin)

    if (
      !invoice ||
      !date ||
      taxableValue === null ||
      (isCreditNote ? taxableValue === 0 : taxableValue <= 0) ||
      !hasTaxAmount ||
      !gstinIsValid
    ) {
      invalidRowCount += 1
      continue
    }

    rowCount += 1
  }

  if (rowCount === 0) {
    return {
      rowCount: 0,
      reason:
        'No complete invoice rows found. Rows must include an invoice number, date, positive taxable value, and GST tax amount.',
    }
  }
  if (invalidRowCount > 0) {
    return {
      rowCount,
      reason: `${invalidRowCount} row(s) are incomplete or contain invalid invoice, date, taxable value, tax amount, or GSTIN data.`,
    }
  }

  return { rowCount }
}

async function verifyExcelBuffer(
  file: Express.Multer.File,
  categoryHint: DocCategory,
): Promise<FileVerificationReport> {
  const base = {
    fileName: file.originalname,
    sizeLabel: formatBytes(file.size),
    mimeType: file.mimetype,
  }

  try {
    const workbook = XLSX.read(file.buffer, { type: 'buffer' })
    const sheetNames = workbook.SheetNames
    if (sheetNames.length === 0) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason: 'Excel workbook contains no sheets.',
      }
    }

    const covered = new Set<DocCategory>()
    const invalidSheets: string[] = []
    let totalDataRows = 0

    for (const sheetName of sheetNames) {
      const sheet = workbook.Sheets[sheetName]
      if (!sheet) continue
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
      })
      const headerSlice = rows
        .slice(0, 12)
        .map((r) => r.join(' '))
        .join(' ')

      const detectedCategory = classifySheetName(sheetName, headerSlice)
      const category =
        detectedCategory ??
        (!isSupportSheet(sheetName) &&
        categoryHint !== 'Other'
          ? categoryHint
          : null)
      if (category) {
        const table = inspectRegisterTable(rows, category)
        if (table.reason) {
          invalidSheets.push(`${sheetName}: ${table.reason}`)
        } else {
          covered.add(category)
          totalDataRows += table.rowCount
        }
      }
    }

    if (covered.size === 0) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        detectedSheets: sheetNames,
        reason:
          invalidSheets.join(' ') ||
          `No sheet contained recognizable invoice data. Tabs seen: ${sheetNames.join(', ')}.`,
      }
    }

    if (invalidSheets.length > 0) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: Array.from(covered),
        detectedSheets: sheetNames,
        rowCount: totalDataRows,
        reason: invalidSheets.join(' '),
      }
    }

    return {
      ...base,
      status: 'valid',
      coveredCategories: Array.from(covered),
      detectedSheets: sheetNames,
      rowCount: totalDataRows,
    }
  } catch {
    return {
      ...base,
      status: 'invalid',
      coveredCategories: [],
      reason: 'Could not parse Excel workbook (.xlsx/.xls). File may be corrupted.',
    }
  }
}

function verifyCsvBuffer(
  file: Express.Multer.File,
  categoryHint: DocCategory,
): FileVerificationReport {
  const base = {
    fileName: file.originalname,
    sizeLabel: formatBytes(file.size),
    mimeType: file.mimetype,
  }
  try {
    const workbook = XLSX.read(file.buffer, { type: 'buffer', raw: true })
    const sheetName = workbook.SheetNames[0]
    const sheet = sheetName ? workbook.Sheets[sheetName] : undefined
    const rows = sheet
      ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })
      : []
    const headerText = rows
      .slice(0, 12)
      .map((row) => row.join(' '))
      .join(' ')
    const category =
      classifyFromText(`${file.originalname} ${headerText}`) ?? categoryHint
    if (category === 'Other') {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason:
          'Could not identify this CSV as a Sales Register, Purchase Register, or GSTR-2B export.',
      }
    }

    const table = inspectRegisterTable(rows, category)
    if (table.reason) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason: table.reason,
      }
    }

    return {
      ...base,
      status: 'valid',
      coveredCategories: [category],
      rowCount: table.rowCount,
    }
  } catch {
    return {
      ...base,
      status: 'invalid',
      coveredCategories: [],
      reason: 'Could not parse CSV data. Confirm it is a valid, delimited register export.',
    }
  }
}

function verifyJsonBuffer(
  file: Express.Multer.File,
  categoryHint: DocCategory,
): FileVerificationReport {
  const base = {
    fileName: file.originalname,
    sizeLabel: formatBytes(file.size),
    mimeType: file.mimetype,
  }

  try {
    const raw = file.buffer.toString('utf-8')
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason: 'JSON file is not a structured GSTN object.',
      }
    }

    const fields = collectJsonFields(parsed)
    const validGstin = (raw.match(GSTIN_REGEX) ?? []).some((gstin) =>
      GSTIN_PATTERN.test(gstin),
    )
    const hasPeriod = hasNonEmptyString(fields, [
      'fp',
      'rtnprd',
      'filingperiod',
      'taxperiod',
    ])
    const completeInvoiceCount = countCompleteJsonInvoices(parsed)
    const missingFields = [
      !validGstin && 'a valid GSTIN',
      !hasPeriod && 'a filing period',
      completeInvoiceCount === 0 &&
        'an invoice number with taxable value and GST tax amount',
    ].filter((field): field is string => Boolean(field))

    if (missingFields.length > 0) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason: `GST JSON is missing ${missingFields.join(', ')} in its invoice data.`,
      }
    }

    const lower = raw.slice(0, 12000).toLowerCase()
    const category =
      classifyFromText(`${file.originalname} ${lower.slice(0, 1500)}`) ??
      (categoryHint !== 'Other' ? categoryHint : 'GSTR-2B JSON/Excel')

    return {
      ...base,
      status: 'valid',
      coveredCategories: [category],
      rowCount: completeInvoiceCount,
    }
  } catch {
    return {
      ...base,
      status: 'invalid',
      coveredCategories: [],
      reason: 'Malformed JSON file.',
    }
  }
}

function collectJsonFields(
  value: unknown,
  collected: Map<string, unknown[]> = new Map(),
): Map<string, unknown[]> {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonFields(item, collected)
    return collected
  }
  if (!value || typeof value !== 'object') return collected

  for (const [key, nestedValue] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    const values = collected.get(normalizedKey) ?? []
    values.push(nestedValue)
    collected.set(normalizedKey, values)
    collectJsonFields(nestedValue, collected)
  }
  return collected
}

function getJsonValues(
  fields: Map<string, unknown[]>,
  keys: string[],
): unknown[] {
  return keys.flatMap((key) => fields.get(key) ?? [])
}

function hasNonEmptyString(
  fields: Map<string, unknown[]>,
  keys: string[],
): boolean {
  return getJsonValues(fields, keys).some(
    (value) => typeof value === 'string' && value.trim().length > 0,
  )
}

function countCompleteJsonInvoices(value: unknown): number {
  if (Array.isArray(value)) {
    return value.reduce(
      (count, item) => count + countCompleteJsonInvoices(item),
      0,
    )
  }
  if (!value || typeof value !== 'object') return 0

  const invoiceKeys = [
    'inum',
    'invoiceno',
    'invoicenumber',
    'documentno',
    'docnum',
  ]
  const taxKeys = [
    'camt',
    'samt',
    'iamt',
    'cess',
    'cgst',
    'sgst',
    'igst',
    'taxamount',
    'totaltax',
  ]
  const hasInvoiceNumber = Object.entries(value).some(
    ([key, fieldValue]) =>
      invoiceKeys.includes(key.toLowerCase().replace(/[^a-z0-9]/g, '')) &&
      typeof fieldValue === 'string' &&
      fieldValue.trim().length > 0,
  )

  let count = 0
  if (hasInvoiceNumber) {
    const invoiceFields = collectJsonFields(value)
    if (
      hasPositiveAmount(invoiceFields, [
        'txval',
        'taxablevalue',
        'taxableamount',
      ]) &&
      hasNonNegativeAmount(invoiceFields, taxKeys)
    ) {
      count += 1
    }
  }

  return (
    count +
    Object.values(value).reduce(
      (nestedCount, nestedValue) =>
        nestedCount + countCompleteJsonInvoices(nestedValue),
      0,
    )
  )
}

function hasPositiveAmount(
  fields: Map<string, unknown[]>,
  keys: string[],
): boolean {
  return getJsonValues(fields, keys).some((value) => {
    const amount = parseAmount(value)
    return amount !== null && amount > 0
  })
}

function hasNonNegativeAmount(
  fields: Map<string, unknown[]>,
  keys: string[],
): boolean {
  return getJsonValues(fields, keys).some((value) => {
    const amount = parseAmount(value)
    return amount !== null && amount >= 0
  })
}

function amountsAfterLabels(text: string, label: RegExp): number[] {
  const globalLabel = new RegExp(label.source, 'gim')
  const amounts: number[] = []

  for (const match of text.matchAll(globalLabel)) {
    const start = (match.index ?? 0) + match[0].length
    const followingLines = text.slice(start).split(/\r?\n/).slice(0, 2).join(' ')
    const values = followingLines.match(/\d[\d,]*(?:\.\d{1,2})?/g) ?? []
    for (const value of values) {
      const amount = parseAmount(value)
      if (amount !== null) amounts.push(amount)
    }
  }

  return amounts
}

async function verifyPdfBuffer(
  file: Express.Multer.File,
  categoryHint: DocCategory,
): Promise<FileVerificationReport> {
  const base = {
    fileName: file.originalname,
    sizeLabel: formatBytes(file.size),
    mimeType: file.mimetype,
  }

  try {
    const parsed = await pdfParse(file.buffer)
    const text = parsed.text.trim()

    if (text.length < 30) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason:
          'PDF has no readable text (blank or scanned image PDF). Upload a digital GST PDF, CSV, or Excel workbook.',
      }
    }

    const lower = text.toLowerCase()
    const validGstin = (text.match(GSTIN_REGEX) ?? []).some((gstin) =>
      GSTIN_PATTERN.test(gstin),
    )
    const hasInvoiceNumber =
      /\b(?:invoice|inv|bill|document|voucher)\s*(?:no\.?|number|#|id)\s*[:#-]?\s*[A-Z0-9][A-Z0-9/-]{1,}/i.test(
        text,
      )
    const hasDateLabel = /\b(?:invoice\s+)?date\b/i.test(text)
    const hasDateValue =
      /\b(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i.test(
        text,
      )
    const taxableAmounts = amountsAfterLabels(
      text,
      /\b(?:taxable\s+(?:value|amount)|assessable\s+value)\b/i,
    )
    const taxAmounts = amountsAfterLabels(
      text,
      /\b(?:cgst|sgst|igst|cess|total\s+tax|tax\s+amount)\b/i,
    )

    const missingFields = [
      !validGstin && 'a valid GSTIN',
      !hasInvoiceNumber && 'an invoice number',
      !(hasDateLabel && hasDateValue) && 'an invoice date',
      !taxableAmounts.some((amount) => amount > 0) && 'a positive taxable value',
      !taxAmounts.some((amount) => amount >= 0) && 'a GST tax amount',
    ].filter((field): field is string => Boolean(field))

    if (missingFields.length > 0) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason: `PDF is missing recognizable invoice data: ${missingFields.join(', ')}.`,
      }
    }

    const category =
      classifyFromText(`${file.originalname} ${lower.slice(0, 3000)}`) ??
      (categoryHint !== 'Other' ? categoryHint : null)
    if (!category) {
      return {
        ...base,
        status: 'invalid',
        coveredCategories: [],
        reason:
          'PDF has GST text, but could not verify whether it is Sales Register or Purchase Invoices. Please label or export as a Sales/Purchase register.',
      }
    }

    return {
      ...base,
      status: 'valid',
      coveredCategories: [category],
      rowCount: 1,
    }
  } catch {
    return {
      ...base,
      status: 'invalid',
      coveredCategories: [],
      reason: 'Could not read PDF document. Ensure it is not password-protected or corrupted.',
    }
  }
}

export interface FullVerificationResult {
  accepted: boolean
  serviceRule: ServiceRule
  fileReports: FileVerificationReport[]
  coveredCategories: DocCategory[]
  missingCategories: DocCategory[]
  errors: string[]
}

export async function verifySubmissionPayload(
  serviceId: string,
  files: Express.Multer.File[],
  categoryHints: DocCategory[] = [],
): Promise<FullVerificationResult> {
  const serviceRule = SERVICE_RULES[serviceId] ?? SERVICE_RULES['gst-monthly-1-3b']

  if (files.length === 0) {
    return {
      accepted: false,
      serviceRule,
      fileReports: [],
      coveredCategories: [],
      missingCategories: serviceRule.requiredCategories,
      errors: [
        `No files uploaded. Required for ${serviceRule.name}: ${serviceRule.requiredCategories.join(' and ')}.`,
      ],
    }
  }

  const fileReports: FileVerificationReport[] = []

  for (const [index, file] of files.entries()) {
    const categoryHint = categoryHints[index] ?? 'Other'
    if (file.size === 0) {
      fileReports.push({
        fileName: file.originalname,
        sizeLabel: '0 B',
        mimeType: file.mimetype,
        status: 'invalid',
        coveredCategories: [],
        reason: 'File is empty (0 bytes).',
      })
      continue
    }

    const ext = getExtension(file.originalname)
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      fileReports.push({
        fileName: file.originalname,
        sizeLabel: formatBytes(file.size),
        mimeType: file.mimetype,
        status: 'invalid',
        coveredCategories: [],
        reason: `Unsupported format (.${ext || 'unknown'}). Upload Excel (.xlsx/.xls), CSV, PDF, or JSON GST records.`,
      })
      continue
    }

    if (ext === 'xlsx' || ext === 'xls') {
      fileReports.push(await verifyExcelBuffer(file, categoryHint))
    } else if (ext === 'csv') {
      fileReports.push(verifyCsvBuffer(file, categoryHint))
    } else if (ext === 'json') {
      fileReports.push(verifyJsonBuffer(file, categoryHint))
    } else if (ext === 'pdf') {
      fileReports.push(await verifyPdfBuffer(file, categoryHint))
    }
  }

  const invalidReports = fileReports.filter((r) => r.status === 'invalid')
  const coveredSet = new Set<DocCategory>()
  for (const report of fileReports) {
    if (report.status === 'valid') {
      for (const cat of report.coveredCategories) {
        coveredSet.add(cat)
      }
    }
  }

  const missingCategories = serviceRule.requiredCategories.filter(
    (reqCat) => !coveredSet.has(reqCat),
  )

  const errors: string[] = []
  for (const inv of invalidReports) {
    errors.push(`${inv.fileName}: ${inv.reason}`)
  }
  if (missingCategories.length > 0) {
    errors.push(
      `Missing required data for ${serviceRule.name}: ${missingCategories.join(' and ')}.`,
    )
  }

  return {
    accepted: invalidReports.length === 0 && missingCategories.length === 0,
    serviceRule,
    fileReports,
    coveredCategories: Array.from(coveredSet),
    missingCategories,
    errors,
  }
}
