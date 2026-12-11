import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState, LoadingPage, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useResource } from '../hooks/useCatalog'
import { downloadBookFile, native, post } from '../lib/api'
import { closeNativePdfReader, openNativePdfReader, renderNativePdfPage, saveBookFile } from '../lib/bookDownload'
import type { Book } from '../types'

interface DownloadReceipt {
  already_downloaded: boolean
  allowance: { limit: number; used: number; remaining: number }
}

const CATEGORY_TOPICS: Record<string, string[]> = {
  Rust: ['Ownership, borrowing, and lifetimes', 'Structs, enums, pattern matching, and Result/Option', 'Traits, generics, iterators, and fearless concurrency'],
  Python: ['Core data structures, functions, and idiomatic control flow', 'Modules, virtual environments, testing, and error handling', 'Practical automation, data analysis, or application architecture'],
  'JavaScript / TypeScript': ['Values, closures, prototypes, and asynchronous promises', 'DOM/runtime APIs, modules, and structured error handling', 'Type safety, interfaces, and maintainable program design'],
  Swift: ['Value types, optionals, protocols, and generics', 'Error handling, concurrency with async/await, and memory safety', 'Apple platform frameworks and clean API design'],
  'Software Engineering': ['Abstraction boundaries, modularity, and composable design', 'Testing, refactoring, and managing complexity over time', 'Tradeoffs in performance, reliability, and maintainability'],
}

export function BookReader() {
  const { id } = useParams()
  const { data: book, error, loading, retry } = useResource<Book>(`/books/${id}`)
  const { refresh } = useAuth()
  const [fontSize, setFontSize] = useState(17)
  const [viewMode, setViewMode] = useState<'pdf' | 'notes'>('pdf')
  const [receipt, setReceipt] = useState<DownloadReceipt | null>(null)
  const [downloadError, setDownloadError] = useState('')
  const [preparingPdf, setPreparingPdf] = useState(false)
  const [pdfUrl, setPdfUrl] = useState('')
  const [pageCount, setPageCount] = useState(0)
  const [pageIndex, setPageIndex] = useState(0)
  const [pageImage, setPageImage] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveNotice, setSaveNotice] = useState('')
  const pdfBlobRef = useRef<Blob | null>(null)

  useEffect(() => {
    if (!book || book.access_type !== 'free_to_read') return
    let active = true
    let objectUrl = ''
    setDownloadError('')
    setReceipt(null)
    setPdfUrl('')
    setPageCount(0)
    setPageIndex(0)
    setPageImage('')
    pdfBlobRef.current = null
    setViewMode(book.download_filename ? 'pdf' : 'notes')

    async function loadReadable() {
      if (!book) return
      if (!book.download_filename) return
      try {
        const result = await post<DownloadReceipt>('/downloads', { book_id: book.id })
        if (!active) return
        setReceipt(result)
        await refresh(true)
        if (!active) return
        setPreparingPdf(true)
        const blob = await downloadBookFile(book.id)
        if (!active) return
        pdfBlobRef.current = blob
        if (native) {
          const total = await openNativePdfReader(book.id, blob)
          if (!active) return
          setPageCount(total)
          if (total > 0) {
            const firstPage = await renderNativePdfPage(book.id, 0)
            if (active) setPageImage(firstPage)
          }
        } else {
          objectUrl = URL.createObjectURL(blob)
          setPdfUrl(objectUrl)
        }
      } catch (reason) {
        if (active) setDownloadError(reason instanceof Error ? reason.message : 'Unable to prepare this book for reading.')
      } finally {
        if (active) setPreparingPdf(false)
      }
    }

    void loadReadable()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      if (book.download_filename) void closeNativePdfReader(book.id)
    }
  }, [book, refresh])

  async function turnPage(nextIndex: number) {
    if (!book || nextIndex < 0 || nextIndex >= pageCount) return
    setPreparingPdf(true)
    try {
      const rendered = await renderNativePdfPage(book.id, nextIndex)
      setPageIndex(nextIndex)
      setPageImage(rendered)
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Unable to render this page.')
    } finally {
      setPreparingPdf(false)
    }
  }

  async function saveCopy() {
    if (!book?.download_filename) return
    setSaving(true); setSaveNotice(''); setDownloadError('')
    try {
      const saved = await saveBookFile(book.id, book.download_filename, pdfBlobRef.current ?? undefined)
      setSaveNotice(saved ? 'PDF saved to your device.' : 'Save cancelled.')
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Unable to save this PDF.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingPage />
  if (error) return <ErrorState message={error} retry={retry} />
  if (!book) return null

  const paid = book.access_type === 'paid'
  const hasPdf = !paid && Boolean(book.download_filename)
  const topics = CATEGORY_TOPICS[book.category] ?? [
    `Core ${book.category} concepts and mental models`,
    'Worked examples and hands-on coding exercises',
    'Best practices for real-world software projects',
  ]

  return <div className="book-reader">
    <div className="reader-header">
      <Link to={`/app/books/${book.id}`} className="back-link"><ArrowLeft size={17} />Back to book details</Link>
      <div className="reader-toolbar" role="toolbar" aria-label="Reader controls">
        {hasPdf && <>
          <button type="button" className={`button small ${viewMode === 'pdf' ? 'primary' : 'secondary'}`} onClick={() => setViewMode('pdf')}>
            <FileText size={15} />PDF reader
          </button>
          <button type="button" className={`button small ${viewMode === 'notes' ? 'primary' : 'secondary'}`} onClick={() => setViewMode('notes')}>
            <BookOpen size={15} />Reading notes
          </button>
          <button type="button" className="button secondary small" disabled={saving || preparingPdf} onClick={() => void saveCopy()}>
            <Download size={15} />{saving ? 'Saving…' : 'Save PDF'}
          </button>
        </>}
        {(!hasPdf || viewMode === 'notes') && <div className="reader-font-controls" aria-label="Text size">
          <button type="button" className="button secondary small" aria-label="Decrease text size" onClick={() => setFontSize(size => Math.max(14, size - 2))}><Minus size={14} /></button>
          <span>{fontSize}px</span>
          <button type="button" className="button secondary small" aria-label="Increase text size" onClick={() => setFontSize(size => Math.min(24, size + 2))}><Plus size={14} /></button>
        </div>}
      </div>
    </div>

    {saveNotice && <p className="success-notice" role="status">{saveNotice}</p>}
    {downloadError && <div className="library-chat-error" role="alert"><p>{downloadError}</p></div>}

    {!paid && receipt && <div className="library-disclosure reader-status" role="status">
      <strong>{receipt.already_downloaded ? 'Ready in My Library' : 'Downloaded to My Library'}</strong>
      <p>{receipt.allowance.used} of {receipt.allowance.limit} download slots used · {receipt.allowance.remaining} remaining. <Link className="text-link" to="/app/library">View My Library</Link></p>
    </div>}

    {hasPdf && viewMode === 'pdf' && <section className="reader-pdf-surface" aria-label="In-app PDF reader">
      {preparingPdf && !pdfUrl && !pageImage && <div className="reader-loading"><Spinner /><span>Preparing your in-app book reader…</span></div>}
      {!native && pdfUrl && <iframe className="reader-pdf-frame" src={pdfUrl} title={`${book.title} PDF reader`} />}
      {native && pageImage && <div className="reader-native-pdf">
        <div className="reader-page-bar">
          <button type="button" className="button secondary small" disabled={preparingPdf || pageIndex <= 0} onClick={() => void turnPage(pageIndex - 1)}><ChevronLeft size={16} />Previous</button>
          <span role="status">Page {pageIndex + 1} of {pageCount}</span>
          <button type="button" className="button secondary small" disabled={preparingPdf || pageIndex >= pageCount - 1} onClick={() => void turnPage(pageIndex + 1)}>Next<ChevronRight size={16} /></button>
        </div>
        <img className="reader-page-image" src={pageImage} alt={`${book.title} page ${pageIndex + 1}`} />
      </div>}
    </section>}

    {!hasPdf && !paid && <section className="reader-pdf-surface" aria-label="Authorized online book reader">
      <iframe className="reader-pdf-frame" src={book.source_url} title={`${book.title} online reader`} />
    </section>}

    {(!hasPdf || viewMode === 'notes') && <article className="reader-sheet" style={{ fontSize: `${fontSize}px` }}>
      <header className="reader-sheet-header">
        <span className="pill">{book.category}</span>
        <span className="eyebrow">{paid ? 'PUBLISHER PREVIEW' : hasPdf ? 'READING NOTES' : 'AUTHORIZED ONLINE EDITION'}</span>
        <h1>{book.title}</h1>
        <p className="detail-author">by {book.author}</p>
      </header>

      <section className="reader-section">
        <h2>Book Overview</h2>
        <p>{book.description}</p>
      </section>

      <section className="reader-section">
        <h2>{paid ? 'Publisher Access' : 'Reading Guide & Key Focus Areas'}</h2>
        {paid ? <p>This title is a paid publisher listing. Full chapters and downloads are provided directly by the publisher.</p>
          : <ul>{topics.map(topic => <li key={topic}>{topic}</li>)}</ul>}
      </section>

      <section className="reader-section reader-source-box">
        <h2>Edition &amp; License</h2>
        <p>{book.license_type}</p>
        <p className="muted">
          {hasPdf
            ? 'This title includes an authorized offline PDF packaged in the app. Switch to PDF reader above to read every page.'
            : paid
              ? 'Purchase or access the complete book on the publisher page.'
              : 'This free online edition is shown above when its source allows embedded reading. If the publisher blocks embedding, open the authorized source below.'}
        </p>
        <a href={book.source_url} target="_blank" rel="noopener noreferrer" className="button primary">
          {paid ? 'View publisher listing' : 'Open full online edition'} <ExternalLink size={16} />
        </a>
      </section>
    </article>}
  </div>
}
