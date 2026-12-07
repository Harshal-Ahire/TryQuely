export default function SourceCards({ sources, turnId, highlighted }) {
  if (!sources.length) return null;
  return (
    <div className="pt-2">
      <div className="text-[12px] font-medium text-[#86868B] uppercase tracking-wider mb-3">Sources</div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sources.map((source) => (
          <div
            key={source.id}
            id={`source-${turnId}-${source.id}`}
            className={`min-w-0 rounded-[6px] border border-[#E8E8ED] bg-[#FFFFFF] p-4 transition-all ${highlighted === source.id ? 'source-highlight' : ''}`}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-[#F36C21] text-white font-mono text-[11px] font-semibold flex-shrink-0">{source.id}</span>
                <span className="font-mono text-[12px] font-medium text-[#1D1D1F] truncate" title={source.file}>{source.file}</span>
              </div>
              <span className="font-mono text-[11px] text-[#86868B] flex-shrink-0">{source.lines}</span>
            </div>
            <pre className="m-0 p-3 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-[4px] bg-[#FAFAFA] border border-[#E8E8ED] font-mono text-[12px] leading-relaxed text-[#1D1D1F]">{source.snippet}</pre>
          </div>
        ))}
      </div>
    </div>
  );
}
