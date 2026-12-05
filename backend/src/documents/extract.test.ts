import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'
import * as XLSX from 'xlsx'
import {
  extractInvoicesFromDocument,
  extractInvoicesFromPdfText,
} from './extract.js'
import {
  normalizeInvoiceNumber,
  normalizeInvoiceRecord,
  normalizeMoney,
} from './normalize.js'
import type { RawInvoiceValues } from './types.js'

const supplierGstin = '29AADFK9012M1Z8'

function invoiceValues(
  overrides: Partial<RawInvoiceValues> = {},
): RawInvoiceValues {
  return {
    supplierGstin,
    recipientGstin: '27AABCM4821K1Z5',
    invoiceNumber: ' inv  001/A ',
    invoiceDate: '01/11/2026',
    documentType: 'Invoice',
    taxableValue: '1,000.00',
    cgst: '90.00',
    sgst: '90.00',
    igst: null,
    cess: null,
    totalTax: '180.00',
    invoiceValue: '1,180.00',
    ...overrides,
  }
}

test('invoice number normalization preserves punctuation and leading zeroes', () => {
  assert.equal(normalizeInvoiceNumber('  inv  001 / A-2  '), 'INV 001 / A-2')
})

test('money normalization parses Indian-formatted amounts to paise precision', () => {
  assert.equal(normalizeMoney('₹1,23,456.78'), 123456.78)
  assert.equal(normalizeMoney('(1,000.50)'), -1000.5)
  assert.equal(normalizeMoney('1.005'), 1.01)
  assert.equal(normalizeMoney('1.2.3'), null)
})

test('normalization preserves raw values and explicitly reports missing fields', () => {
  const record = normalizeInvoiceRecord({
    values: invoiceValues({ invoiceNumber: null, taxableValue: 'not-an-amount' }),
    source: {
      sourceFile: 'purchase.csv',
      sourceSheet: null,
      sourceRow: 2,
      sourcePage: null,
      sourcePath: null,
    },
    extractionMethod: 'csv',
  })

  assert.equal(record.invoiceNumber, null)
  assert.equal(record.taxableValue, null)
  assert.equal(record.originalValues.taxableValue, 'not-an-amount')
  assert.equal(record.confidence, null)
  assert.ok(record.validationIssues.includes('missing:invoiceNumber'))
  assert.ok(record.validationIssues.includes('unparseable:taxableValue'))
})

test('CSV extraction returns normalized invoices with row references', async () => {
  const csv = [
    'Supplier GSTIN,Recipient GSTIN,Invoice No,Invoice Date,Taxable Value,CGST,SGST,Invoice Value',
    `${supplierGstin},27AABCM4821K1Z5,001/A,01/11/2026,1000,90,90,1180`,
  ].join('\n')

  const result = await extractInvoicesFromDocument(
    'purchases.csv',
    Buffer.from(csv),
  )

  assert.deepEqual(result.errors, [])
  assert.equal(result.invoices.length, 1)
  assert.equal(result.invoices[0].invoiceNumber, '001/A')
  assert.equal(result.invoices[0].invoiceDate, '2026-11-01')
  assert.equal(result.invoices[0].supplierGstin, supplierGstin)
  assert.equal(result.invoices[0].sourceRow, 2)
})

test('XLS and XLSX extraction keeps sheet and row source references', async () => {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ['Supplier GSTIN', 'Invoice No', 'Date', 'Taxable Value', 'IGST'],
      [supplierGstin, 'EX-01', 46327, 2000, 360],
    ]),
    'Purchase Register',
  )
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([['Notes'], ['Summary only']]),
    'Summary',
  )
  for (const bookType of ['xls', 'xlsx'] as const) {
    const buffer = XLSX.write(workbook, {
      bookType,
      type: 'buffer',
    }) as Buffer
    const result = await extractInvoicesFromDocument(
      `purchases.${bookType}`,
      buffer,
    )

    assert.equal(result.invoices.length, 1)
    assert.equal(result.invoices[0].sourceSheet, 'Purchase Register')
    assert.equal(result.invoices[0].sourceRow, 2)
    assert.equal(result.invoices[0].invoiceDate, '2026-11-01')
    assert.equal(result.invoices[0].igst, 360)
    assert.ok(result.warnings.some((warning) => warning.includes('Summary')))
  }
})

test('JSON extraction inherits GSTIN context and preserves derived item totals', async () => {
  const payload = {
    gstin: '27AABCM4821K1Z5',
    fp: '112026',
    docdata: {
      b2b: [
        {
          ctin: supplierGstin,
          inv: [
            {
              inum: 'G2B-001',
              idt: '01-11-2026',
              val: 1180,
              itms: [
                { itm_det: { txval: 1000, camt: 90, samt: 90 } },
              ],
            },
          ],
        },
      ],
    },
  }

  const result = await extractInvoicesFromDocument(
    'gstr2b.json',
    Buffer.from(JSON.stringify(payload)),
  )
  const invoice = result.invoices[0]

  assert.equal(result.invoices.length, 1)
  assert.equal(invoice.supplierGstin, supplierGstin)
  assert.equal(invoice.recipientGstin, '27AABCM4821K1Z5')
  assert.equal(invoice.taxableValue, 1000)
  assert.equal(invoice.cgst, 90)
  assert.equal(invoice.sgst, 90)
  assert.ok(invoice.derivedFields.includes('taxableValue'))
  assert.equal(invoice.originalValues.taxableValue, null)
  assert.equal(invoice.sourcePath, '$.docdata.b2b[0].inv[0]')
})

test('readable PDF text extraction includes invoice fields and page reference', () => {
  const result = extractInvoicesFromPdfText(
    'invoice.pdf',
    [
      'Invoice No: PDF-001',
      'Supplier GSTIN: 29AADFK9012M1Z8',
      'Invoice Date: 01/11/2026',
      'Taxable Value: 1000.00',
      'CGST: 90.00',
      'SGST: 90.00',
      'Invoice Value: 1180.00',
    ].join('\n'),
    1,
  )

  assert.equal(result.invoices.length, 1)
  assert.equal(result.invoices[0].invoiceNumber, 'PDF-001')
  assert.equal(result.invoices[0].invoiceDate, '2026-11-01')
  assert.equal(result.invoices[0].taxableValue, 1000)
  assert.equal(result.invoices[0].sourcePage, 1)
})

test('unreadable PDF text, malformed JSON, and unsupported formats return explicit errors', async () => {
  const malformedJson = await extractInvoicesFromDocument(
    'records.json',
    Buffer.from('{'),
  )
  const unsupported = await extractInvoicesFromDocument(
    'records.docx',
    Buffer.from('not supported'),
  )
  const scannedPdf = extractInvoicesFromPdfText(
    'scan.pdf',
    '',
    1,
  )

  assert.ok(malformedJson.errors[0].startsWith('Malformed JSON:'))
  assert.equal(unsupported.format, null)
  assert.ok(unsupported.errors[0].includes('Unsupported'))
  assert.ok(scannedPdf.errors[0].includes('scanned PDFs'))
})
