import * as XLSX from 'xlsx'
import type {
  DocCategory,
  DocValidationStatus,
  GstService,
  UploadedDoc,
} from '../types'
import { formatBytes } from './storage'

const SUPPORTED_EXTENSIONS = new Set([
  'csv',
  'xlsx',
  'xls',
  'pdf',
  'json',
])

const NON_GST_FILENAME_TERMS = [
  'resume',
  'curriculum',
  'cover_letter',
  'coverletter',
  'assignment',
  'homework',
  'syllabus',
  'exam',
  'ticket',
  'boarding',
  'passport',
  'aadhaar',
  'aadhar',
  'selfie',
  'wallpaper',
  'screenshot',
  'song',
  'music',
  'movie',
  'readme',
  'license',
  'package-lock',
  'tsconfig',
  'eslint',
]

const CSV_GST_TERMS = [
  'gstin',
  'gst',
  'cgst',
  'sgst',
  'igst',
  'hsn',
  'sac',
  'taxable',
  'invoice',
  'inv_no',
  'bill',
  'rate',
  'tax',
  'sales',
  'sale',
  'purchase',
  'vendor',
  'supplier',
  'buyer',
  'customer',
  'outward',
  'inward',
  'gstr',
  'itc',
  'voucher',
  'ledger',
  'debit',
  'credit',
  'amount',
  'total',
  'register',
  'registery',
  'registry',
]

const JSON_GST_TERMS = [
  'gstin',
  'b2b',
  'b2cs',
  'b2cl',
  'fp',
  'itc',
  'docdata',
  'ctin',
  'inv',
  'gstr2b',
  'gstr1',
  'gstr3b',
  'supprd',
  'txval',
  'camt',
  'samt',
  'iamt',
  'hsn',
]

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.')
  return parts.length > 1 ? parts[parts.length - 1] : ''
}

function inferCategoryFromText(text: string): DocCategory {
  const lower = text.toLowerCase()
  if (
    lower.includes('gstr2b') ||
    lower.includes('gstr-2b') ||
    lower.includes('gstr_2b') ||
    lower.includes('gstr 2b') ||
    /\b2b\b/.test(lower) ||
    lower.includes('docdata')
  ) {
    return 'GSTR-2B JSON/Excel'
  }
  if (
    lower.includes('purchase') ||
    lower.includes('vendor') ||
    lower.includes('supplier') ||
    lower.includes('inward') ||
    lower.includes('expense')
  ) {
    return 'Purchase Invoices'
  }
  if (
    lower.includes('sale') ||
    lower.includes('outward') ||
    lower.includes('gstr1') ||
    lower.includes('gstr-1') ||
    lower.includes('gstr 1') ||
    lower.includes('buyer') ||
    lower.includes('customer')
  ) {
    return 'Sales Register'
  }
  if (
    lower.includes('bank') ||
    lower.includes('statement') ||
    lower.includes('passbook') ||
    lower.includes('ifsc') ||
    lower.includes('utr')
  ) {
    return 'Bank Statement'
  }
  return 'Other'
}

function inspectSheetCategory(sheetName: string, headerCsv: string): DocCategory {
  const normalizedName = sheetName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

  // Prefer explicit sheet name first (e.g., "Sales Registery", "Purchase Registery", "GSTR - 1 summary")
  if (
    normalizedName.includes('2b') ||
    normalizedName.includes('gstr 2b') ||
    normalizedName.includes('gstr2b')
  ) {
    return 'GSTR-2B JSON/Excel'
  }
  if (
    normalizedName.includes('purchase') ||
    normalizedName.includes('inward') ||
    normalizedName.includes('vendor') ||
    normalizedName.includes('supplier')
  ) {
    return 'Purchase Invoices'
  }
  if (
    normalizedName.includes('sale') ||
    normalizedName.includes('outward') ||
    normalizedName.includes('gstr 1') ||
    normalizedName.includes('gstr1')
  ) {
    return 'Sales Register'
  }
  if (normalizedName.includes('bank')) {
    return 'Bank Statement'
  }

  // Summary / readme tabs do not override register detection; only inspect headers for generic Sheet1/Data names
  const isSupportTab =
    normalizedName.includes('readme') ||
    normalizedName.includes('gstr 3b') ||
    normalizedName.includes('gstr3b') ||
    normalizedName.includes('summary')
  if (isSupportTab) {
    return 'Other'
  }

  return inferCategoryFromText(headerCsv.slice(0, 1200))
}

async function inspectExcelWorkbook(
  file: File,
  service: GstService,
  baseDoc: Omit<UploadedDoc, 'docCategory'>,
): Promise<UploadedDoc> {
  try {
    const buffer = await file.arrayBuffer()
    const workbook = XLSX.read(buffer, { type: 'array', sheetRows: 12 })
    const sheetNames = workbook.SheetNames

    if (sheetNames.length === 0) {
      return {
        ...baseDoc,
        docCategory: 'Other',
        validationStatus: 'invalid',
        validationMessage: 'This Excel workbook has no sheets.',
      }
    }

    const coveredSet = new Set<DocCategory>()
    let hasAnyGstSignal = false

    for (const sheetName of sheetNames) {
      const sheet = workbook.Sheets[sheetName]
      const headerCsv = sheet ? XLSX.utils.sheet_to_csv(sheet) : ''
      const combined = `${sheetName} ${headerCsv}`.toLowerCase()

      if (CSV_GST_TERMS.some((term) => combined.includes(term))) {
        hasAnyGstSignal = true
      }

      const detected = inspectSheetCategory(sheetName, headerCsv)
      if (detected !== 'Other') {
        coveredSet.add(detected)
        hasAnyGstSignal = true
      }
    }

    if (!hasAnyGstSignal) {
      return {
        ...baseDoc,
        docCategory: 'Other',
        detectedSheets: sheetNames,
        validationStatus: 'invalid',
        validationMessage: `Wrong Excel file: sheets (${sheetNames.join(', ')}) do not contain Sales, Purchase, or GST data.`,
      }
    }

    const coveredCategories = Array.from(coveredSet)
    if (coveredCategories.length === 0) {
      return {
        ...baseDoc,
        docCategory: 'Other',
        detectedSheets: sheetNames,
        validationStatus: 'needs_classification',
        validationMessage: `Found tabs (${sheetNames.join(', ')}), but no Sales or Purchase register sheet was detected. Required: ${service.requiredCategories.join(' and ')}.`,
      }
    }

    const primaryCategory = coveredCategories[0]
    const anyNeeded = coveredCategories.some(
      (cat) =>
        service.requiredCategories.includes(cat) ||
        Boolean(service.recommendedCategories?.includes(cat)),
    )

    return {
      ...baseDoc,
      docCategory: primaryCategory,
      coveredCategories,
      detectedSheets: sheetNames,
      validationStatus: anyNeeded ? 'valid' : 'needs_classification',
      validationMessage: anyNeeded
        ? undefined
        : `Workbook covers ${coveredCategories.join(', ')}, which is not required for ${service.shortCode}. Needed: ${service.requiredCategories.join(', ')}.`,
    }
  } catch {
    return {
      ...baseDoc,
      docCategory: 'Other',
      validationStatus: 'invalid',
      validationMessage:
        'Could not open Excel file. Please ensure it is a valid .xlsx or .xls workbook.',
    }
  }
}

export async function inspectUploadedFile(
  file: File,
  service: GstService,
): Promise<UploadedDoc> {
  const now = new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })
  const baseDoc = {
    id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    sizeLabel: formatBytes(file.size),
    fileType: file.type || 'application/octet-stream',
    uploadedAt: now,
  }

  if (file.size === 0) {
    return {
      ...baseDoc,
      docCategory: 'Other',
      validationStatus: 'invalid',
      validationMessage:
        'This file is empty (0 bytes). Please upload a valid GST document.',
    }
  }

  const ext = getExtension(file.name)
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    return {
      ...baseDoc,
      docCategory: 'Other',
      validationStatus: 'invalid',
      validationMessage: `Unsupported format (.${ext || 'unknown'}). Upload CSV, Excel (.xlsx/.xls), PDF, or JSON files.`,
    }
  }

  const lowerName = file.name.toLowerCase()
  const matchedNonGst = NON_GST_FILENAME_TERMS.find((term) =>
    lowerName.includes(term),
  )
  if (matchedNonGst) {
    return {
      ...baseDoc,
      docCategory: 'Other',
      validationStatus: 'invalid',
      validationMessage: `Wrong file: "${file.name}" looks like a non-GST file, not a ${service.requiredCategories.join(' or ')}.`,
    }
  }

  // Inspect multi-sheet Excel workbooks (.xlsx / .xls)
  if (ext === 'xlsx' || ext === 'xls') {
    return inspectExcelWorkbook(file, service, baseDoc)
  }

  // Inspect CSV headers/content
  if (ext === 'csv') {
    const snippet = (await file.slice(0, 4096).text()).toLowerCase()
    const hasGstTerms = CSV_GST_TERMS.some((term) => snippet.includes(term))
    if (!hasGstTerms) {
      return {
        ...baseDoc,
        docCategory: 'Other',
        validationStatus: 'invalid',
        validationMessage:
          'Wrong CSV: no GST, invoice, tax, or ledger columns found in this file.',
      }
    }
    const category = inferCategoryFromText(`${lowerName} ${snippet.slice(0, 600)}`)
    const status: DocValidationStatus =
      category === 'Other' ? 'needs_classification' : 'valid'
    return {
      ...baseDoc,
      docCategory: category,
      coveredCategories: category === 'Other' ? undefined : [category],
      validationStatus: status,
      validationMessage:
        status === 'needs_classification'
          ? 'Could not auto-detect whether this is Sales or Purchase data. Please select its document type.'
          : undefined,
    }
  }

  // Inspect JSON structure
  if (ext === 'json') {
    const snippet = (await file.slice(0, 8192).text()).toLowerCase()
    const hasGstJson = JSON_GST_TERMS.some((term) =>
      snippet.includes(`"${term}"`),
    )
    if (!hasGstJson) {
      return {
        ...baseDoc,
        docCategory: 'Other',
        validationStatus: 'invalid',
        validationMessage:
          'Wrong JSON: this file does not match a GSTN / GSTR-2B / GSTR-1 export.',
      }
    }
    const inferred = inferCategoryFromText(`${lowerName} ${snippet.slice(0, 800)}`)
    const finalCat = inferred === 'Other' ? 'GSTR-2B JSON/Excel' : inferred
    return {
      ...baseDoc,
      docCategory: finalCat,
      coveredCategories: [finalCat],
      validationStatus: 'valid',
    }
  }

  // PDF
  const category = inferCategoryFromText(lowerName)
  const isNeeded =
    service.requiredCategories.includes(category) ||
    Boolean(service.recommendedCategories?.includes(category))

  if (category === 'Other') {
    return {
      ...baseDoc,
      docCategory: 'Other',
      validationStatus: 'needs_classification',
      validationMessage: `Unrecognized filename. Confirm if this is ${service.requiredCategories.join(' or ')}, or replace it.`,
    }
  }

  return {
    ...baseDoc,
    docCategory: category,
    coveredCategories: [category],
    validationStatus: isNeeded ? 'valid' : 'needs_classification',
    validationMessage: isNeeded
      ? undefined
      : `${category} is not required for ${service.shortCode}. Required: ${service.requiredCategories.join(', ')}.`,
  }
}

export function getDocCoveredCategories(doc: UploadedDoc): DocCategory[] {
  if (doc.validationStatus === 'invalid') return []
  if (doc.coveredCategories && doc.coveredCategories.length > 0) {
    return doc.coveredCategories.filter((c) => c !== 'Other')
  }
  return doc.docCategory === 'Other' ? [] : [doc.docCategory]
}

export interface ReadinessSummary {
  isReady: boolean
  invalidDocs: UploadedDoc[]
  unclassifiedDocs: UploadedDoc[]
  irrelevantDocs: UploadedDoc[]
  satisfiedCategories: DocCategory[]
  missingCategories: DocCategory[]
}

export function evaluateServiceReadiness(
  docs: UploadedDoc[],
  service: GstService,
): ReadinessSummary {
  const invalidDocs = docs.filter((d) => d.validationStatus === 'invalid')
  const unclassifiedDocs = docs.filter(
    (d) =>
      d.validationStatus !== 'invalid' && getDocCoveredCategories(d).length === 0,
  )

  const allowedSet = new Set<DocCategory>([
    ...service.requiredCategories,
    ...(service.recommendedCategories ?? []),
  ])

  const irrelevantDocs = docs.filter((d) => {
    const cats = getDocCoveredCategories(d)
    return cats.length > 0 && !cats.some((c) => allowedSet.has(c))
  })

  const validCategories = new Set<DocCategory>()
  for (const doc of docs) {
    for (const cat of getDocCoveredCategories(doc)) {
      validCategories.add(cat)
    }
  }

  const satisfiedCategories = service.requiredCategories.filter((cat) =>
    validCategories.has(cat),
  )
  const missingCategories = service.requiredCategories.filter(
    (cat) => !validCategories.has(cat),
  )

  const isReady =
    invalidDocs.length === 0 &&
    unclassifiedDocs.length === 0 &&
    missingCategories.length === 0 &&
    docs.length > 0

  return {
    isReady,
    invalidDocs,
    unclassifiedDocs,
    irrelevantDocs,
    satisfiedCategories,
    missingCategories,
  }
}
