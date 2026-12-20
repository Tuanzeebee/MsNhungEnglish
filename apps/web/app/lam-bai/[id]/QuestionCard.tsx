import { Icon } from '@/components/Icon';
import { LETTERS } from '@/lib/format';
import type { Question } from './screens';

// Parts 1-2 print no question: it is in the audio.
const NO_PROMPT: Record<number, string> = {
  1: 'Nghe và chọn câu mô tả đúng nhất bức ảnh.',
  2: 'Nghe câu hỏi và chọn câu trả lời phù hợp nhất.',
};

export const questionAnchor = (id: number) => `q-${id}`;

export function QuestionCard({
  question: q,
  part,
  chosen,
  flagged,
  onChoose,
  onFlag,
}: {
  question: Question;
  part: number | null;
  chosen: number | undefined; // option id
  flagged: boolean;
  onChoose: (optionId: number) => void;
  onFlag: () => void;
}) {
  // letter-only options (TOEIC Part 1-2)
  const lettersOnly = q.options.every((o, k) => o.content === LETTERS[k]);
  return (
    <div id={questionAnchor(q.id)} className="bg-white rounded-2xl p-6 shadow-sm scroll-mt-20">
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-bold text-brand">Câu {q.number}</p>
        <button
          onClick={onFlag}
          aria-pressed={flagged}
          className={`text-[13px] font-bold rounded-md px-3 py-1.5 border ${flagged ? 'bg-amber-400 border-amber-400 text-white' : 'border-gray-300 text-body'}`}
        >
          <span className="inline-flex items-center gap-1">
            <Icon name="flag" className="w-3.5 h-3.5" strokeWidth={1.9} />
            Đánh dấu
          </span>
        </button>
      </div>
      <h2 className="mt-3 text-[18px] font-bold text-brand-ink leading-snug whitespace-pre-line">
        {q.prompt || (part != null && NO_PROMPT[part]) || ''}
      </h2>
      <div
        role="radiogroup"
        aria-label={`Câu ${q.number}`}
        className={lettersOnly ? 'mt-5 grid grid-cols-4 gap-3' : 'mt-5 space-y-3'}
      >
        {q.options.map((o, k) => {
          const on = chosen === o.id;
          return (
            <button
              key={o.id}
              role="radio"
              aria-checked={on}
              onClick={() => onChoose(o.id)}
              className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-3 transition ${on ? 'border-brand bg-brand-soft' : 'border-gray-200 hover:border-brand/50'}`}
            >
              <span
                className={`w-8 h-8 shrink-0 rounded-full grid place-items-center font-extrabold text-[14px] ${on ? 'bg-brand text-white' : 'bg-gray-100 text-brand-ink'}`}
              >
                {LETTERS[k]}
              </span>
              {o.content !== LETTERS[k] && (
                <span className="text-[16px] text-brand-ink font-semibold">{o.content}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
