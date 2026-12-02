import { memo } from 'react'
import { Eye, EyeOff, Loader2, Pencil, Trash2 } from 'lucide-react'
import QuestionFigures from '../Quiz/QuestionFigures'
import MathText from '../UI/MathText'
import { optionLetters, displayOption, displayQuestion, displayExplanation } from '../../types'
import type { DisplayLang, Question } from '../../types'
import { useT } from '../../lib/i18n'

/** One question row in the admin bank list. Extracted out of `filtered.map()`
 * above and wrapped in `React.memo` so a search keystroke (which re-renders
 * this page on every character, even though `filtered` itself is debounced)
 * doesn't force up to 500 rows - each doing 2-6 unmemoised-before-this KaTeX
 * calls via MathText - to re-render along with it. Props are either
 * primitive/stable data (question, index, lang, toggling, deleting) or
 * `useCallback`-memoised handlers from the parent, so a row only re-renders
 * when something about THAT row actually changes. `t` is looked up via
 * `useT()` internally (matching QuestionCard/ResultCard/OmrQuestionRow)
 * rather than taken as a prop, since `useT()` hands back a fresh closure
 * every render. */
const AdminQuestionRow = memo(function AdminQuestionRow({
  question: q,
  index: i,
  lang,
  toggling,
  deleting,
  onToggleActive,
  onEdit,
  onDelete,
}: {
  question: Question
  index: number
  lang: DisplayLang
  toggling: boolean
  deleting: boolean
  onToggleActive: (q: Question) => void
  onEdit: (q: Question) => void
  onDelete: (q: Question) => void
}) {
  const { t } = useT()
  const isActive = q.active ?? true
  return (
    <article
      className={[
        'rounded-2xl border bg-card p-4 shadow-card sm:p-5',
        isActive ? 'border-line' : 'border-coral/40 bg-coralsoft/30',
      ].join(' ')}
    >
      {/* Controls float top-right so the question text flows the FULL
          width and only wraps beside the buttons on the first line(s),
          reclaiming the space below them (was a flex row that boxed the
          text into `width − buttons` on every line). Float must precede
          the text in the DOM; the clearfix contains it. */}
      <div className="mb-3 after:clear-both after:block after:content-['']">
        <div className="float-right ml-3 flex flex-shrink-0 gap-1">
          <button
            onClick={() => onToggleActive(q)}
            disabled={toggling}
            className={[
              'grid h-8 w-8 place-items-center rounded-lg transition active:scale-90 focus-ring disabled:opacity-50',
              isActive
                ? 'text-mint hover:bg-mintsoft'
                : 'text-ink2/50 hover:bg-ink/5 hover:text-ink2',
            ].join(' ')}
            aria-label={isActive ? 'Disable (hide from students)' : 'Enable (show to students)'}
            title={isActive ? 'Shown to students - click to hide' : 'Hidden from students - click to show'}
          >
            {toggling ? (
              <Loader2 size={16} className="animate-spin" />
            ) : isActive ? (
              <Eye size={16} />
            ) : (
              <EyeOff size={16} />
            )}
          </button>
          <button
            onClick={() => onEdit(q)}
            className="icon-btn h-8 w-8"
            aria-label="Edit question"
          >
            <Pencil size={16} />
          </button>
          <button
            onClick={() => onDelete(q)}
            disabled={deleting}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink2 transition hover:bg-coralsoft hover:text-coral active:scale-90 focus-ring disabled:opacity-50"
            aria-label="Delete question"
          >
            {deleting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Trash2 size={16} />
            )}
          </button>
        </div>
        <p className="tamil whitespace-pre-line font-heading text-base font-bold leading-snug text-navytext">
          <span className="mr-1 text-secondary">{i + 1}.</span>
          {!isActive && (
            <span className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-coral/15 px-2 py-0.5 align-middle font-heading text-2xs font-bold uppercase tracking-wide text-coral">
              <EyeOff size={11} /> Hidden
            </span>
          )}
          <MathText text={displayQuestion(q, lang)} />
        </p>
      </div>
      <QuestionFigures images={q.images} className="mb-3" />
      <div className="flex flex-col gap-1.5">
        {optionLetters(q).map((letter) => {
          const isCorrect = q.correct_answer != null && q.correct_answer === letter
          return (
            <div
              key={letter}
              className={[
                'tamil flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm',
                isCorrect
                  ? 'bg-correct/10 font-semibold text-correct'
                  : 'text-navytext/75',
              ].join(' ')}
            >
              <span
                className={[
                  'flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  isCorrect ? 'bg-correct text-white' : 'bg-primary/10 text-primary',
                ].join(' ')}
              >
                {letter}
              </span>
              <MathText text={displayOption(q, letter, lang)} />
              {isCorrect && (
                <span className="ml-auto text-xs font-bold">✓ {t('correctMark')}</span>
              )}
            </div>
          )
        })}
      </div>
      {displayExplanation(q, lang) && (
        <div className="mt-3 rounded-lg border-l-4 border-secondary bg-secondary/5 p-3">
          <p className="tamil whitespace-pre-line text-xs leading-loose text-navytext/80">
            <span className="font-heading font-bold text-secondary">Explanation: </span>
            <MathText text={displayExplanation(q, lang)} />
          </p>
        </div>
      )}
      {(q.difficulty || q.topic || q.year || q.source_tag) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {q.difficulty && <Tag>{q.difficulty}</Tag>}
          {q.topic && <Tag>{q.topic}</Tag>}
          {q.year && <Tag>{q.year}</Tag>}
          {/* Provenance marker - admin/superadmin only (never sent to students). */}
          {q.source_tag && (
            <span className="inline-flex items-center rounded-full bg-tint-violet px-2.5 py-1 font-heading text-2xs font-semibold text-primary">
              {q.source_tag}
            </span>
          )}
        </div>
      )}
    </article>
  )
})
function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-primary/10 px-2.5 py-1 font-heading text-2xs font-semibold uppercase tracking-wide text-primary">
      {children}
    </span>
  )
}

export default AdminQuestionRow
