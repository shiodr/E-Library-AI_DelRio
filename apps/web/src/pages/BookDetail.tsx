import { ArrowLeft, ArrowRight, BookOpen, ExternalLink, Heart, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { api, post } from '../lib/api'
import { originalPrice, priceLabel } from '../lib/prices'
import { saveBookFile } from '../lib/bookDownload'
import { useResource } from '../hooks/useCatalog'
import type { Book, BookPage } from '../types'
import { BookCard, BookSkeletons, Cover, ErrorState, LoadingPage } from '../components/ui'

export function BookDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: book, error, loading, retry } = useResource<Book>(`/books/${id}`)
  const related = useResource<BookPage>(book ? `/books?category=${encodeURIComponent(book.category)}&limit=5` : null)
  const { profile, refresh } = useAuth()
  const favorite = useResource<{ is_favorite: boolean }>(profile?.session_type === 'user' && id ? `/favorites/${id}/status` : null)
  const [pending, setPending] = useState('')
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [lastAction, setLastAction] = useState<'favorite' | 'download' | 'read'>('download')
  async function action(kind: 'favorite' | 'download' | 'read') {
    if (!id) return
    setLastAction(kind)
    setPending(kind); setNotice(''); setActionError('')
    try {
      if (kind === 'favorite') {
        if (!favorite.data) return
        if (favorite.data.is_favorite) {
          await api(`/favorites/${id}`, { method: 'DELETE' })
          setNotice('Removed from your favorites.')
        } else {
          await post('/favorites', { book_id: id })
          setNotice('Saved to your favorites.')
        }
        favorite.retry()
      }
      else if (kind === 'read') {
        navigate(`/app/books/${id}/read`)
      } else if (book?.download_filename) {
        try {
          const saved = await saveBookFile(id, book.download_filename)
          setNotice(saved ? 'PDF download ready.' : 'Save cancelled. You can download this title again without using another slot.')
        } finally {
          await refresh(true)
        }
      }
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Unable to complete this action.') }
    finally { setPending('') }
  }
  if (loading) return <LoadingPage />
  if (error) return <ErrorState message={error} retry={retry} />
  if (!book) return null
  const paid = book.access_type === 'paid'
  return <>
    <Link to="/app/explore" className="back-link"><ArrowLeft size={17} />Back to collection</Link>
    <article className="book-detail">
      <div className="detail-presentation"><div className="detail-cover"><Cover book={book} /></div><span className="detail-format">{paid ? 'Official publisher listing' : 'Authorized online edition'}</span></div>
      <div className="detail-information">
        <span className="pill">{book.category}</span>
        <h1>{book.title}</h1><p className="detail-author">by {book.author}</p>
        <span className="eyebrow">{paid ? 'PAID PUBLISHER LISTING' : 'FREE ONLINE EDITION'}</span>
        <p className="detail-description">{book.description}</p>
        {paid && <div className="license-info publisher-price"><div>
          {book.price ? <>
            <strong>{priceLabel(book.price)} · {book.price.offer_format}</strong>
            {book.price.rate_date && <p>Publisher price {originalPrice(book.price)}. Peso estimate uses the <a className="text-link" href="https://www.bsp.gov.ph/SitePages/Statistics/ExchangeRate.aspx" target="_blank" rel="noopener noreferrer">BSP rate</a> dated {book.price.rate_date}.</p>}
            <p>Checked {book.price.checked_on}. Final price, taxes, and shipping are shown by the seller.</p>
            <a className="text-link" href={book.price.source_url} target="_blank" rel="noopener noreferrer">View price source <ExternalLink size={14} /></a>
          </> : <strong>Check price at publisher</strong>}
        </div></div>}
        <dl className="detail-metadata"><div><dt>Written by</dt><dd>{book.author}</dd></div><div><dt>Category</dt><dd>{book.category}</dd></div><div><dt>Access</dt><dd>{paid ? 'Purchase through publisher' : 'Free to read at source'}</dd></div></dl>
        <div className="license-info"><ShieldCheck size={21} /><div>
          <strong>Source & access terms</strong><p>{book.license_type}</p>
          <a href={book.source_url} target="_blank" rel="noopener noreferrer" className="text-link">
            {paid ? 'View publisher listing' : 'Read at the authorized source'} <ExternalLink size={14} />
          </a>
        </div></div>
        <div className="book-actions">{profile?.session_type === 'user' ? <button className="button primary" aria-pressed={favorite.data?.is_favorite === true} disabled={!!pending || favorite.loading || !!favorite.error} onClick={() => void action('favorite')}><Heart size={17} />{favorite.loading ? 'Checking favorite…' : favorite.data?.is_favorite ? 'Remove from favorites' : 'Save to favorites'}</button> : <Link className="button primary" to="/register" state={{ from: `/app/books/${id}` }}><Heart size={17} />Register to save favorites</Link>}
          {!paid && book.download_filename && <>
            <button className="button secondary" disabled={!!pending} onClick={() => void action('download')}>{pending === 'download' ? 'Preparing PDF…' : 'Download PDF'}</button>
            <Link className="button secondary" to={`/app/books/${id}/read`}><BookOpen size={17} />Read in app</Link>
          </>}
          {!paid && !book.download_filename && <button className="button secondary" disabled={!!pending} onClick={() => void action('read')}><BookOpen size={17} />{pending === 'read' ? 'Opening reader…' : 'Read online in app'}</button>}</div>
        {profile?.session_type === 'user' && favorite.error && <ErrorState message={favorite.error} retry={favorite.retry} />}
        {notice && <p className="success-notice" role="status">{notice} <Link to={lastAction === 'favorite' ? '/app/favorites' : '/app/library'}>{lastAction === 'favorite' ? 'View favorites' : 'View My Library'}</Link>{lastAction === 'download' && <> · <Link to={`/app/books/${id}/read`}>Read in app</Link></>}</p>}
        {actionError && <ErrorState message={actionError} retry={() => void action(lastAction)} />}
        <p className="muted detail-note">{paid ? 'The linked publisher controls purchasing and access to this book.' : book.download_filename ? 'Downloads use one slot per distinct title. You can reopen or retry the same title without using another slot.' : 'Online reading is available without a download slot.'}</p>
      </div>
    </article>
    <section className="related-books" aria-label="Related books"><div className="section-heading"><div><span className="eyebrow">KEEP YOUR CURIOSITY GOING</span><h2>More in {book.category}</h2></div><Link className="text-link" to={`/app/explore?category=${encodeURIComponent(book.category)}`}>Explore category <ArrowRight size={16} /></Link></div>
      {related.loading ? <BookSkeletons /> : related.error ? <ErrorState message={related.error} retry={related.retry} /> : related.data?.items.some(item => item.id !== book.id) ? <div className="book-grid">{related.data.items.filter(item => item.id !== book.id).slice(0, 4).map(item => <BookCard key={item.id} book={item} />)}</div> : <p className="muted">Explore the collection for more programming books.</p>}
    </section>
  </>
}
