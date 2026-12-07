import { useState } from 'react';
import { Check, Copy } from './Icons.jsx';

const KEYWORDS = new Set(
  ('import from export default const let var function return if else elif for while async await class ' +
    'interface type new try catch finally throw raise def self lambda with as in not and or is null None ' +
    'true false True False public private static void enum message service rpc package struct func').split(' '),
);
const TOKEN =
  /((?<![:\w])\/\/[^\n]*|(?<![\w&])#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b([A-Za-z_]\w*)\b(?=\s*\()|\b([A-Za-z_]\w*)\b/g;

function highlight(code) {
  const out = [];
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const [text, comment, string, call, word] = m;
    if (comment) out.push(<span key={m.index} className="text-[#86868B]">{text}</span>);
    else if (string) out.push(<span key={m.index} className="text-[#E5C07B]">{text}</span>);
    else if (word && KEYWORDS.has(word)) out.push(<span key={m.index} className="text-[#C678DD]">{text}</span>);
    else if (call && !KEYWORDS.has(call)) out.push(<span key={m.index} className="text-[#61AFEF]">{text}</span>);
    else out.push(text);
    last = m.index + text.length;
  }
  out.push(code.slice(last));
  return out;
}

export default function CodeBlock({ language, filepath, code }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: leave the label unchanged */
    }
  }

  return (
    <div className="code-block rounded-[6px] overflow-hidden border border-[#27272A] bg-[#18181B] shadow-sm">
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#141416] border-b border-[#27272A]">
        <div className="flex items-center gap-2.5 font-mono text-[12px] min-w-0">
          <span className="text-[#FFFFFF] font-medium tracking-wide uppercase">{language}</span>
          <span className="text-[#86868B] truncate">{filepath}</span>
        </div>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#27272A] hover:bg-[#323236] text-[#FFFFFF] text-[12px] font-medium transition-colors flex-shrink-0"
        >
          {copied ? <Check className="text-[14px]" /> : <Copy className="text-[14px]" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div className="p-4 overflow-x-auto font-mono text-[13px] leading-relaxed">
        <pre className="m-0 text-[#F4F4F5]">{highlight(code)}</pre>
      </div>
    </div>
  );
}
