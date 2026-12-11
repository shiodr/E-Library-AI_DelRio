import { registerPlugin } from '@capacitor/core'
import { downloadBookFile, native } from './api'

const bookFiles = registerPlugin<{
  savePdf(options: { filename: string; base64: string }): Promise<{ saved: boolean }>
  openPdfReader(options: { bookId: string; base64: string }): Promise<{ pageCount: number }>
  renderPdfPage(options: { bookId: string; pageIndex: number; width?: number }): Promise<{ dataUrl: string; pageCount: number; pageIndex: number }>
  closePdfReader(options: { bookId: string }): Promise<void>
}>('BookFiles')

async function blobToBase64(file: Blob): Promise<string> {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Unable to read the book file.'))
    reader.readAsDataURL(file)
  })
  return data.split(',')[1]
}

export async function saveBookFile(bookId: string, filename: string, existing?: Blob): Promise<boolean> {
  const file = existing ?? await downloadBookFile(bookId)
  if (native) {
    const { saved } = await bookFiles.savePdf({ filename, base64: await blobToBase64(file) })
    return saved
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return true
}

export async function openNativePdfReader(bookId: string, file: Blob): Promise<number> {
  const { pageCount } = await bookFiles.openPdfReader({ bookId, base64: await blobToBase64(file) })
  return pageCount
}

export async function renderNativePdfPage(bookId: string, pageIndex: number, width = 960): Promise<string> {
  const { dataUrl } = await bookFiles.renderPdfPage({ bookId, pageIndex, width })
  return dataUrl
}

export async function closeNativePdfReader(bookId: string): Promise<void> {
  if (!native) return
  await bookFiles.closePdfReader({ bookId }).catch(() => {})
}
