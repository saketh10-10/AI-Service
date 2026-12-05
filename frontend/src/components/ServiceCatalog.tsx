import { ArrowRight } from 'lucide-react'
import { INDUSTRIES } from '../data/catalog'
import type { GstService, Industry } from '../types'
import { formatInr } from '../utils/storage'

interface ServiceCatalogProps {
  selectedIndustryId: string
  onSelectIndustry: (id: string) => void
  onSelectService: (service: GstService) => void
}

export function ServiceCatalog({
  selectedIndustryId,
  onSelectIndustry,
  onSelectService,
}: ServiceCatalogProps) {
  const activeIndustry: Industry =
    INDUSTRIES.find((ind) => ind.id === selectedIndustryId) ?? INDUSTRIES[0]
  const activeCategory =
    activeIndustry.categories.find((c) => c.status === 'active') ??
    activeIndustry.categories[0]

  return (
    <div className="space-y-10 animate-enter">
      {/* Page Header + Industry Navigation */}
      <div className="border-b border-zinc-800/80 pb-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-400">
              Service Directory
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F0]">
              Select a GST filing service
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-zinc-400">
              Upload your source records once. Our AI system prepares the
              reconciliation and a Chartered Accountant signs off before
              delivery.
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-500">
            CA-verified · 24–48h SLA
          </span>
        </div>

        {/* Clean Horizontal Industry Tabs */}
        <div className="mt-8 flex flex-wrap gap-2">
          {INDUSTRIES.map((industry) => {
            const isSelected = industry.id === activeIndustry.id
            const isComingSoon = industry.status === 'coming_soon'

            return (
              <button
                key={industry.id}
                type="button"
                disabled={isComingSoon}
                onClick={() => onSelectIndustry(industry.id)}
                className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
                  isComingSoon
                    ? 'border-zinc-800/70 bg-zinc-950/40 text-zinc-600 cursor-not-allowed'
                    : isSelected
                      ? 'border-zinc-700 bg-zinc-900 text-white cursor-pointer'
                      : 'border-zinc-800 bg-transparent text-zinc-400 hover:border-zinc-700 hover:text-zinc-200 cursor-pointer'
                }`}
              >
                {isSelected && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#D2FF00]" />
                )}
                <span>{industry.name}</span>
                {isComingSoon && (
                  <span className="text-[10px] text-zinc-600">Soon</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-5 border-b border-zinc-800/80 pb-3">
          {activeIndustry.categories.map((cat) => (
            <span
              key={cat.id}
              className={`relative pb-3 -mb-3 text-sm font-medium ${
                cat.status === 'active'
                  ? 'text-white border-b-2 border-[#D2FF00]'
                  : 'text-zinc-600'
              }`}
            >
              {cat.name}
              {cat.status === 'coming_soon' && (
                <span className="ml-1.5 text-[11px] font-normal text-zinc-600">
                  (Soon)
                </span>
              )}
            </span>
          ))}
        </div>

        {/* GST Services Grid */}
        {activeCategory && (
          <div className="grid gap-4 md:grid-cols-2">
            {activeCategory.services.map((service, idx) => (
              <div
                key={service.id}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="group animate-enter flex flex-col justify-between rounded-lg border border-zinc-800/90 bg-[#0E0E11] p-6 transition-colors duration-200 hover:border-zinc-600"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-medium text-zinc-400">
                        {service.shortCode}
                      </span>
                      {service.badge && (
                        <span className="rounded-sm bg-zinc-800/90 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                          {service.badge}
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-base font-semibold text-[#F5F5F0]">
                        {formatInr(service.priceInr)}
                      </span>
                      <span className="ml-1 text-xs text-zinc-500">
                        / filing
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-3.5 text-lg font-semibold tracking-tight text-white">
                    {service.name}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                    {service.description}
                  </p>

                  <div className="mt-5 border-t border-zinc-800/70 pt-4">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Documents needed
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {service.requiredDocs.map((doc) => (
                        <li
                          key={doc}
                          className="flex items-center gap-2 text-xs text-zinc-300"
                        >
                          <span className="h-1 w-1 rounded-full bg-zinc-500 shrink-0" />
                          <span>{doc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-zinc-800/70 pt-4">
                  <span className="font-mono text-xs text-zinc-500">
                    SLA: {service.turnaround}
                  </span>

                  <button
                    type="button"
                    onClick={() => onSelectService(service)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#F5F5F0] px-3.5 py-2 text-xs font-medium text-zinc-950 transition-colors duration-200 hover:bg-[#D2FF00] cursor-pointer"
                  >
                    <span>Upload data</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
