// Small, dependency-free Markdown renderer for answers: headings, lists, tables,
// quotes, bold, code and [n] citation chips. It builds React elements, never raw HTML.
const INLINE = /(\[\d+\]|`[^`]+`|\*\*[^*]+\*\*|(?<![\w*])\*[^*\s][^*]*\*(?![\w*]))/g;

export function inline(text, onCite) {
  return text.split(INLINE).map((part, i) => {
    const cite = part.match(/^\[(\d+)\]$/);
    if (cite) {
      return (
        <button
          key={i}
          type="button"
          onClick={() => onCite(Number(cite[1]))}
          aria-label={`Show source ${cite[1]}`}
          className="inline-flex items-center justify-center bg-[#F36C21]/10 text-[#F36C21] hover:bg-[#F36C21] hover:text-white px-1.5 py-0.5 mx-px rounded-[4px] font-mono text-[12px] font-medium transition-colors align-baseline"
        >
          {part}
        </button>
      );
    }
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="font-mono text-[13px] bg-[#EEEEF0] border border-[#E0E0E5] px-1.5 py-0.5 rounded-[4px] text-[#1D1D1F]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

const BULLET = /^\s*[-*•]\s+(.*)/;
const NUMBER = /^\s*\d+[.)]\s+(.*)/;
const HEADING = /^(#{1,4})\s+(.*?)\s*#*\s*$/;
const isRow = (line) => line.trim().startsWith('|') && line.trim().length > 1;
const isDivider = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function parse(markdown) {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  const special = (line, next) =>
    HEADING.test(line) || BULLET.test(line) || NUMBER.test(line) || /^\s*>/.test(line) || (isRow(line) && next && isDivider(next));

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      i += 1;
    } else if (isRow(line) && lines[i + 1] && isDivider(lines[i + 1])) {
      const head = cells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push({ type: 'table', head, rows });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const ordered = NUMBER.test(line);
      const pattern = ordered ? NUMBER : BULLET;
      const items = [];
      while (i < lines.length && lines[i].trim()) {
        const m = lines[i].match(pattern);
        if (m) items.push(m[1]);
        else if (BULLET.test(lines[i]) || NUMBER.test(lines[i])) break;
        else if (items.length) items[items.length - 1] += ` ${lines[i].trim()}`; // wrapped line
        i += 1;
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items });
    } else if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push({ type: 'quote', text: quote.join(' ') });
    } else {
      const paragraph = [];
      while (i < lines.length && lines[i].trim() && !(paragraph.length && special(lines[i], lines[i + 1]))) {
        paragraph.push(lines[i++].trim());
      }
      blocks.push({ type: 'p', text: paragraph.join(' ') });
    }
  }
  return blocks;
}

export default function Markdown({ text, onCite = () => {} }) {
  const blocks = parse(text);
  return (
    <div className="text-[16px] leading-[1.65] text-[#1D1D1F] space-y-4">
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'heading':
            return block.level <= 2 ? (
              <h3 key={i} className="pt-2 text-[18px] leading-snug font-semibold tracking-tight text-[#1D1D1F]">{inline(block.text, onCite)}</h3>
            ) : (
              <h4 key={i} className="pt-1 text-[15px] font-semibold text-[#1D1D1F]">{inline(block.text, onCite)}</h4>
            );
          case 'ul':
            return (
              <ul key={i} className="list-disc pl-5 space-y-1.5 marker:text-[#86868B]">
                {block.items.map((item, j) => <li key={j}>{inline(item, onCite)}</li>)}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="list-decimal pl-6 space-y-2 marker:text-[#F36C21] marker:font-mono marker:text-[13px] marker:font-medium">
                {block.items.map((item, j) => <li key={j} className="pl-1">{inline(item, onCite)}</li>)}
              </ol>
            );
          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-[6px] border border-[#E8E8ED] bg-[#FFFFFF]">
                <table className="w-full border-collapse text-left text-[14px] leading-snug">
                  <thead>
                    <tr className="bg-[#FAFAFA] border-b border-[#E8E8ED]">
                      {block.head.map((cell, j) => (
                        <th key={j} className="px-3 py-2 text-[12px] font-medium uppercase tracking-wider text-[#86868B] whitespace-nowrap">{inline(cell, onCite)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className="border-b border-[#E8E8ED] last:border-b-0 align-top">
                        {row.map((cell, c) => <td key={c} className="px-3 py-2.5">{inline(cell, onCite)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'quote':
            return (
              <blockquote key={i} className="border-l-2 border-[#F36C21] pl-4 text-[15px] text-[#86868B]">{inline(block.text, onCite)}</blockquote>
            );
          default:
            return <p key={i} className="text-[#1D1D1F]">{inline(block.text, onCite)}</p>;
        }
      })}
    </div>
  );
}
