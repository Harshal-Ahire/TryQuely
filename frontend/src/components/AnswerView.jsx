import { inline } from './Markdown.jsx';

function Chips({ cites, onCite, show }) {
  if (!show || !cites?.length) return null;
  return (
    <span className="whitespace-nowrap">
      {cites.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onCite(n)}
          aria-label={`Show source ${n}`}
          className="inline-flex items-center justify-center bg-[#F36C21]/10 text-[#F36C21] hover:bg-[#F36C21] hover:text-white px-1.5 py-0.5 ml-1 rounded-[4px] font-mono text-[12px] font-medium transition-colors"
        >
          {n}
        </button>
      ))}
    </span>
  );
}

function Section({ section, onCite, many }) {
  const { style, items } = section;
  return (
    <section className="space-y-3">
      {section.title && <h3 className="text-[15px] font-semibold text-[#1D1D1F]">{section.title}</h3>}
      {style === 'steps' ? (
        <ol className="space-y-3">
          {items.map((item, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-[4px] bg-[#F36C21]/10 text-[#F36C21] font-mono text-[12px] font-medium flex items-center justify-center mt-px">
                {i + 1}
              </span>
              <p className="text-[15px] leading-relaxed text-[#1D1D1F] min-w-0 break-words">
                {inline(item.text, onCite)}
                <Chips cites={item.cites} onCite={onCite} show={many} />
              </p>
            </li>
          ))}
        </ol>
      ) : style === 'bullets' ? (
        <ul className="space-y-2">
          {items.map((item, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-[#1D1D1F]">
              <span className="shrink-0 w-1.5 h-1.5 mt-[9px] bg-[#F36C21]" />
              <p className="min-w-0 break-words">
                {inline(item.text, onCite)}
                <Chips cites={item.cites} onCite={onCite} show={many} />
              </p>
            </li>
          ))}
        </ul>
      ) : (
        items.map((item, i) => (
          <p key={i} className="text-[15px] leading-relaxed text-[#1D1D1F] break-words">
            {inline(item.text, onCite)}
            <Chips cites={item.cites} onCite={onCite} show={many} />
          </p>
        ))
      )}
    </section>
  );
}

export default function AnswerView({ response, onCite }) {
  const many = response.sources.length > 1;
  return (
    <div className="space-y-6">
      <p className="text-[16px] leading-relaxed font-medium text-[#1D1D1F] break-words">
        {inline(response.summary.text, onCite)}
        <Chips cites={response.summary.cites} onCite={onCite} show={many} />
      </p>
      {response.sections.map((s, i) => (
        <Section key={i} section={s} onCite={onCite} many={many} />
      ))}
      {response.tables.map((t, i) => (
        <div key={i} className="space-y-2">
          {t.title && <h3 className="text-[15px] font-semibold">{t.title}</h3>}
          <div className="overflow-x-auto rounded-[6px] border border-[#E8E8ED] bg-white">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E8E8ED]">
                  {t.columns.map((c) => (
                    <th key={c} className="px-3 py-2 font-semibold text-[#1D1D1F]">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row, r) => (
                  <tr key={r} className="border-b border-[#E8E8ED] last:border-0">
                    {row.map((cell, k) => (
                      <td key={k} className="px-3 py-2 align-top text-[#1D1D1F]">{inline(cell, onCite)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {response.unverified && (
        <p className="text-[13px] text-[#86868B]">No supporting source was cited for this answer. Treat it with care.</p>
      )}
    </div>
  );
}
