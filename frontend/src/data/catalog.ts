import type { CustomerUser, Industry } from '../types'

export const DEMO_CUSTOMERS: CustomerUser[] = [
  {
    id: 'cust-mehta',
    name: 'Aarav Mehta',
    email: 'aarav@mehtaprecision.in',
    phone: '+91 98204 51290',
    businessName: 'Mehta Precision Components Pvt. Ltd.',
    gstin: '27AABCM4821K1Z5',
    stateName: 'Maharashtra (27)',
  },
  {
    id: 'cust-kaveri',
    name: 'Divya Krishnan',
    email: 'accounts@kaveritraders.co.in',
    phone: '+91 98451 30218',
    businessName: 'Kaveri Wholesale & Packaging LLP',
    gstin: '29AADFK9012M1Z8',
    stateName: 'Karnataka (29)',
  },
]

export const INDUSTRIES: Industry[] = [
  {
    id: 'accounting',
    name: 'Accounting',
    tagline: 'AI-prepared, CA-verified tax & financial filings',
    description:
      'Upload your invoices, registers, and statements once. Our AI engine and Chartered Accountants deliver filing-ready returns.',
    status: 'active',
    categories: [
      {
        id: 'gst-tax',
        name: 'Tax & GST',
        description: 'End-to-end GST return preparation, ITC reconciliation, and CA sign-off for Indian SMBs.',
        status: 'active',
        services: [
          {
            id: 'gst-monthly-1-3b',
            name: 'Monthly GST Return (GSTR-1 + GSTR-3B)',
            shortCode: 'GSTR-1 & 3B',
            priceInr: 1499,
            turnaround: '24 hours',
            badge: 'Most Popular',
            description:
              'Complete monthly outward sales filing (GSTR-1) and summary tax liability + ITC offset return (GSTR-3B).',
            deliverables: [
              'GSTR-1 B2B/B2C & HSN summary JSON/working sheet',
              'GSTR-3B liability & Input Tax Credit computation',
              'Challan PMT-06 payable summary',
              'CA-signed compliance review note',
            ],
            requiredDocs: [
              'Sales Register / Invoices (Excel, CSV, or PDF)',
              'Purchase Register / Vendor Bills',
              'GSTR-2B statement (if downloaded)',
            ],
            requiredCategories: ['Sales Register', 'Purchase Invoices'],
            recommendedCategories: ['GSTR-2B JSON/Excel'],
          },
          {
            id: 'gst-2b-reconciliation',
            name: 'GSTR-2B ITC Reconciliation & Filing',
            shortCode: 'ITC Recon',
            priceInr: 1999,
            turnaround: '24 hours',
            badge: 'Saves ITC',
            description:
              'Line-by-line matching of your purchase register against GSTR-2B to catch missing supplier filings before claiming credit.',
            deliverables: [
              'Matched vs. mismatched vendor invoice report',
              'Ineligible & blocked credit (Sec 17(5)) flags',
              'Vendor follow-up summary list',
              'CA-verified GSTR-3B claim sheet',
            ],
            requiredDocs: [
              'Purchase Register (Excel / Tally / Zoho export)',
              'GSTR-2B JSON or Excel file',
              'Credit / Debit notes (if any)',
            ],
            requiredCategories: ['Purchase Invoices', 'GSTR-2B JSON/Excel'],
          },
          {
            id: 'gst-qrmp',
            name: 'Quarterly QRMP Filing (IFF + GSTR-3B)',
            shortCode: 'QRMP',
            priceInr: 1299,
            turnaround: '24 hours',
            description:
              'Designed for small businesses under ₹5 Cr turnover opted into the Quarterly Return Monthly Payment scheme.',
            deliverables: [
              'Invoice Furnishing Facility (IFF) B2B summary',
              'Monthly PMT-06 challan calculation',
              'Quarterly GSTR-3B filing working paper',
            ],
            requiredDocs: [
              'Quarterly Sales & B2B Invoices',
              'Purchase Bills / Expenses',
            ],
            requiredCategories: ['Sales Register', 'Purchase Invoices'],
          },
          {
            id: 'gst-annual-9',
            name: 'Annual GST Return (GSTR-9)',
            shortCode: 'GSTR-9',
            priceInr: 4999,
            turnaround: '48 hours',
            description:
              'Full-year consolidation of GSTR-1, GSTR-3B, and books of accounts with turnover and ITC reconciliation.',
            deliverables: [
              '12-month GSTR-1 vs GSTR-3B vs Books reconciliation',
              'HSN-wise outward & inward summary',
              'CA-reviewed GSTR-9 draft & tax differential sheet',
            ],
            requiredDocs: [
              'Annual Sales & Purchase Registers',
              'Audited / Provisional P&L & Balance Sheet',
              'Filed monthly GSTR-1 & 3B summaries',
            ],
            requiredCategories: [
              'Sales Register',
              'Purchase Invoices',
              'GSTR-2B JSON/Excel',
            ],
            recommendedCategories: ['Bank Statement'],
          },
        ],
      },
      {
        id: 'income-tax',
        name: 'Income Tax & TDS',
        description: 'ITR-3/4/6 filings, Form 26AS reconciliation, and quarterly TDS returns.',
        status: 'coming_soon',
        services: [],
      },
      {
        id: 'bookkeeping-audit',
        name: 'Bookkeeping & Audit',
        description: 'Monthly ledger closing, bank reconciliation, and statutory audit prep.',
        status: 'coming_soon',
        services: [],
      },
    ],
  },
  {
    id: 'insurance',
    name: 'Insurance Brokerage',
    tagline: 'Commercial policy placement & claims handling',
    description: 'Automated risk intake, policy comparison, and broker-verified placement.',
    status: 'coming_soon',
    categories: [],
  },
  {
    id: 'compliance',
    name: 'Compliance',
    tagline: 'ROC filings, MSME & labour compliance',
    description: 'Annual MCA/ROC returns and regulatory filings validated by Company Secretaries.',
    status: 'coming_soon',
    categories: [],
  },
  {
    id: 'healthcare',
    name: 'Healthcare Admin',
    tagline: 'Medical billing, prior auth & claims ops',
    description: 'End-to-end clinical coding, claim scrubbing, and denial recovery.',
    status: 'coming_soon',
    categories: [],
  },
]

export const FILING_PERIODS = [
  'Nov 2026',
  'Oct 2026',
  'Sep 2026',
  'Q2 (Jul–Sep 2026)',
  'FY 2025–26 (Annual)',
]
