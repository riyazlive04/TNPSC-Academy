import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import AdminQuestionRow from '../components/Admin/AdminQuestionRow'
import QuestionEditor from '../components/Admin/QuestionEditor'
import ConfirmDialog from '../components/UI/ConfirmDialog'
import ErrorState from '../components/UI/ErrorState'
import { SkeletonCards } from '../components/UI/Skeleton'
import { api, type AdminQuestionSearch } from '../lib/api'
import { deleteAdminQuestion, setAdminQuestionActive } from '../lib/fetchQuestions'
import { useT } from '../lib/i18n'
import type { Question } from '../types'

const EXAM: Record<string, string> = { pyq: 'Group 1', pyq2: 'Group 2 / 2A', pyq4: 'Group 4 / VAO' }

/**
 * Admin keyword search across the three PYQ banks, hidden rows included
 * (build-docs/features/question-search.md). Results are grouped by year with
 * per-year counts; each row has the same edit / show-hide / delete controls as
 * the bank list. The query lives in ?q= so refresh and back keep it.
 */
export default function AdminQuestionSearchPage() {
  const { lang, t } = useT()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [draft, setDraft] = useState(q)
  const [result, setResult] = useState<AdminQuestionSearch | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [editing, setEditing] = useState<Question | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Question | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')

  const run = useCallback(async (query: string) => {
    setLoading(true)
    setError(null)
    try {
      setResult(await api.adminSearchQuestions(query))
    } catch (e) {
      setError(e)
      setResult(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setDraft(q)
    if (q.trim().length >= 2) void run(q)
    else setResult(null)
  }, [q, run])

  const patch = (id: string, next: Question | null) =>
    setResult((r) => r && {
      ...r,
      questions: next ? r.questions.map((x) => (x.id === id ? next : x)) : r.questions.filter((x) => x.id !== id),
    })

  const handleToggleActive = useCallback(async (row: Question) => {
    setTogglingId(row.id)
    setActionError('')
    try {
      const updated = await setAdminQuestionActive(row.id, !(row.active ?? true))
      patch(row.id, { ...row, active: updated.active })
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update the question.')
    } finally {
      setTogglingId(null)
    }
  }, [])

  const handleDelete = async () => {
    const row = pendingDelete
    if (!row) return
    setDeletingId(row.id)
    setActionError('')
    try {
      await deleteAdminQuestion(row.id)
      patch(row.id, null)
      setPendingDelete(null)
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not delete the question.')
    } finally {
      setDeletingId(null)
    }
  }

  const years = result ? Object.keys(result.counts).map(Number).sort((a, b) => b - a) : []
  let lastYear: number | null = null

  return (
    <>
      <div className="mx-auto max-w-3xl px-4 py-6 lg:py-8">
        <header className="mb-5 flex items-center gap-3 animate-slideDown">
          <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl bg-tint-violet text-primary">
            <Search size={22} />
          </span>
          <div>
            <h1 className="font-heading text-xl font-semibold tracking-tight text-ink">{t('questionSearch')}</h1>
            <p className="font-body text-sm text-ink2">{t('questionSearchSub')}</p>
          </div>
        </header>

        <form
          role="search"
          className="mb-5 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const next = draft.trim()
            if (next) setParams({ q: next })
          }}
        >
          <label className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-full border border-line bg-card px-4 py-2.5 shadow-pill">
            <Search size={18} className="text-ink2/60" aria-hidden="true" />
            <span className="sr-only">{t('questionSearch')}</span>
            <input
              type="search"
              value={draft}
              maxLength={200}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Vaikom, Article 356, வைக்கம், Group 2 2019…"
              className="tamil w-full bg-transparent font-body text-sm text-ink outline-none placeholder:text-ink2/50"
            />
          </label>
          <button
            type="submit"
            disabled={loading || draft.trim().length < 2}
            className="btn-wrap btn-brand press inline-flex flex-shrink-0 items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
          >
            {t('searchAction')}
          </button>
        </form>

        {actionError && (
          <p role="alert" className="mb-4 rounded-xl bg-coralsoft px-4 py-3 font-body text-sm text-coral">{actionError}</p>
        )}

        <div aria-live="polite">
          {loading ? (
            <SkeletonCards count={3} />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void run(q)} />
          ) : result && result.total === 0 ? (
            <p className="font-body text-sm text-ink2">{t('questionSearchNone')}</p>
          ) : result ? (
            <>
              <p className="mb-2 font-heading text-sm font-semibold text-ink">
                {result.total} {t('questionsWord')} · {years.length} {t('yearsWord')}
              </p>
              <ul className="mb-4 flex flex-wrap gap-1.5" aria-label="Questions per year">
                {years.map((y) => (
                  <li key={y}>
                    <a href={`#y${y}`} className="inline-block rounded-full bg-tint-violet px-3 py-1 font-heading text-xs font-bold tabular-nums text-primary">
                      {y || '?'} · {result.counts[y]}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col gap-3">
                {result.questions.map((row, i) => {
                  const y = row.year ?? 0
                  const heading = y !== lastYear
                  lastYear = y
                  return (
                    <div key={row.id}>
                      {heading && (
                        <h2 id={`y${y}`} className="mb-2 mt-3 scroll-mt-24 font-heading text-base font-bold text-ink">
                          {y || '?'} <span className="font-normal text-ink2">({result.counts[y]})</span>
                        </h2>
                      )}
                      <p className="mb-1 font-heading text-2xs font-bold uppercase tracking-wide text-ink2">
                        TNPSC {EXAM[row.category] ?? row.category} · {y || '?'}
                      </p>
                      <AdminQuestionRow
                        question={row}
                        index={i}
                        lang={lang}
                        toggling={togglingId === row.id}
                        deleting={deletingId === row.id}
                        onToggleActive={handleToggleActive}
                        onEdit={setEditing}
                        onDelete={setPendingDelete}
                      />
                    </div>
                  )
                })}
              </div>
              {result.total > result.questions.length && (
                <p className="mt-4 font-body text-sm text-ink2">
                  {t('questionSearchCapped').replace('{shown}', String(result.questions.length)).replace('{total}', String(result.total))}
                </p>
              )}
            </>
          ) : null}
        </div>
      </div>

      {editing && (
        <QuestionEditor
          initial={editing}
          config={null}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            patch(saved.id, saved)
            setEditing(null)
          }}
        />
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        title={t('deleteQuestionTitle')}
        message={t('deleteQuestionMsg')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        tone="danger"
        busy={!!deletingId}
        onConfirm={handleDelete}
        onCancel={() => !deletingId && setPendingDelete(null)}
      />
    </>
  )
}
