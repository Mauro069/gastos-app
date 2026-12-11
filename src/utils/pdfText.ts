import type { PdfItem } from './resumenUala'

/** Extrae los textos de un PDF con su posición. Todo ocurre en el navegador: el archivo no se sube a ningún lado. */
export async function extraerItems(file: File): Promise<PdfItem[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.js?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data }).promise
  const items: PdfItem[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue
      items.push({ str: it.str, x: it.transform[4], y: vp.height - it.transform[5], page: p - 1 })
    }
  }
  return items
}
