export interface OcrPageText {
  pageNumber: number
  text: string
  confidence: number | null
}

export interface OcrProvider {
  extractText(data: Uint8Array): Promise<OcrPageText[]>
}
