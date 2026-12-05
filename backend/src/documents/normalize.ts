import type {
  GstInvoiceRecord,
  InvoiceRecordInput,
  InvoiceValues,
  RawInvoiceValue,
  RawInvoiceValues,
} from './types.js'

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

const VALUE_FIELDS: (keyof InvoiceValues)[] = [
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

function rawText(value: RawInvoiceValue): string | null {
  if (value === null || value === '') return null
  return String(value).trim() || null
}

function normalizeText(value: RawInvoiceValue): string | null {
  return rawText(value)
}

export function normalizeInvoiceNumber(value: RawInvoiceValue): string | null {
  const text = rawText(value)
  return text?.toUpperCase().replace(/\s+/g, ' ') ?? null
}

function normalizeGstin(value: RawInvoiceValue): string | null {
  return rawText(value)?.toUpperCase() ?? null
}

function isValidGstin(value: string): boolean {
  return GSTIN_PATTERN.test(value)
}

function normalizeDate(value: RawInvoiceValue): string | null {
  const text = rawText(value)
  if (!text) return null

  if (typeof value === 'number' && Number.isFinite(value)) {
    const serialDay = Math.floor(value)
    if (serialDay < 1 || serialDay > 2958465) return null
    const date = new Date(Date.UTC(1899, 11, 30) + serialDay * 86400000)
    return date.toISOString().slice(0, 10)
  }

  const isoDate = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/.exec(
    text,
  )
  if (isoDate) {
    return validDate(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]))
  }

  const compactDate = /^(\d{4})(\d{2})(\d{2})$/.exec(text)
  if (compactDate) {
    return validDate(
      Number(compactDate[1]),
      Number(compactDate[2]),
      Number(compactDate[3]),
    )
  }

  const localDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(text)
  if (localDate) {
    const day = Number(localDate[1])
    const month = Number(localDate[2])
    const shortYear = Number(localDate[3])
    const year = localDate[3].length === 2 ? 2000 + shortYear : shortYear
    return validDate(year, month, day)
  }

  const dayFirstDate =
    /^(\d{1,2})\s+([A-Za-z]{3,})[,]?\s+(\d{4})$/.exec(text)
  const monthFirstDate =
    /^([A-Za-z]{3,})\s+(\d{1,2})[,]?\s+(\d{4})$/.exec(text)
  if (dayFirstDate || monthFirstDate) {
    const monthName = dayFirstDate ? dayFirstDate[2] : monthFirstDate?.[1]
    const monthIndex = [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ].findIndex((month) => (monthName ?? '').toLowerCase().startsWith(month))
    if (monthIndex >= 0) {
      return validDate(
        Number(dayFirstDate ? dayFirstDate[3] : monthFirstDate?.[3]),
        monthIndex + 1,
        Number(dayFirstDate ? dayFirstDate[1] : monthFirstDate?.[2]),
      )
    }
  }

  return null
}

function validDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return date.toISOString().slice(0, 10)
}

export function normalizeMoney(value: RawInvoiceValue): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? roundToPaise(value) : null
  }
  const text = rawText(value)
  if (!text) return null

  const accountingNegative = /^\(.*\)$/.test(text)
  const cleaned = text
    .replace(/[₹,\s]/g, '')
    .replace(/^(?:INR|Rs\.?)/i, '')
    .replace(/(?:INR|Rs\.?)$/i, '')
  const numberText = accountingNegative
    ? cleaned.slice(1, -1)
    : cleaned
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(numberText)) return null

  const numeric = Number(numberText)
  if (!Number.isFinite(numeric)) return null
  return roundToPaise(accountingNegative ? -Math.abs(numeric) : numeric)
}

function roundToPaise(value: number): number {
  const sign = value < 0 ? -1 : 1
  const absolute = Math.abs(value)
  return sign * Math.round((absolute + Number.EPSILON) * 100) / 100
}

export function normalizeInvoiceRecord(
  input: InvoiceRecordInput,
): GstInvoiceRecord {
  const normalized: InvoiceValues = {
    supplierGstin: normalizeGstin(input.values.supplierGstin),
    recipientGstin: normalizeGstin(input.values.recipientGstin),
    invoiceNumber: normalizeInvoiceNumber(input.values.invoiceNumber),
    invoiceDate: normalizeDate(input.values.invoiceDate),
    documentType: normalizeText(input.values.documentType),
    taxableValue: normalizeMoney(input.values.taxableValue),
    cgst: normalizeMoney(input.values.cgst),
    sgst: normalizeMoney(input.values.sgst),
    igst: normalizeMoney(input.values.igst),
    cess: normalizeMoney(input.values.cess),
    totalTax: normalizeMoney(input.values.totalTax),
    invoiceValue: normalizeMoney(input.values.invoiceValue),
  }
  Object.assign(normalized, input.normalizedOverrides)
  const validationIssues: string[] = []

  for (const field of VALUE_FIELDS) {
    const rawValue = input.values[field]
    if (rawValue !== null && normalized[field] === null) {
      validationIssues.push(`unparseable:${field}`)
    }
  }

  for (const field of [
    'invoiceNumber',
    'invoiceDate',
    'supplierGstin',
    'taxableValue',
  ] as const) {
    if (normalized[field] === null) {
      validationIssues.push(`missing:${field}`)
    }
  }

  const hasTaxAmount = [
    normalized.cgst,
    normalized.sgst,
    normalized.igst,
    normalized.cess,
    normalized.totalTax,
  ].some((amount) => amount !== null)
  if (!hasTaxAmount) validationIssues.push('missing:taxAmount')

  for (const field of ['supplierGstin', 'recipientGstin'] as const) {
    const gstin = normalized[field]
    if (gstin && !isValidGstin(gstin)) {
      validationIssues.push(`invalid:${field}`)
    }
  }

  return {
    ...normalized,
    ...input.source,
    extractionMethod: input.extractionMethod,
    confidence: null,
    validationIssues,
    originalValues: { ...input.values } satisfies RawInvoiceValues,
    derivedFields: [...new Set(input.derivedFields ?? [])],
  }
}
