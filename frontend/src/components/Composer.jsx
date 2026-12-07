import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Plus } from './Icons.jsx';

const ACCEPT = '.pdf,.md,.txt,.docx,.yaml,.yml,.json,.zip,.proto';
const IDLE = 'Add multiple files or .zip file';
const ROTATING = ['Ask Quely to Solve Query', 'Ask Quely to Solve Query...', 'Ask Quely to Solve Query'];

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Composer({ busy, onSubmit, selected, onClearSelected }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [tick, setTick] = useState(0);
  const inputRef = useRef(null);

  // Same placeholder rotation as the design: only while files are attached and the field is empty.
  const rotating = files.length > 0 && text === '';
  useEffect(() => {
    if (!rotating) {
      setTick(0);
      return undefined;
    }
    const timer = setInterval(() => setTick((n) => (n + 1) % ROTATING.length), 2600);
    return () => clearInterval(timer);
  }, [rotating]);

  const addFiles = (event) => {
    const added = Array.from(event.target.files || []);
    event.target.value = '';
    setFiles((current) => [...current, ...added]);
  };

  async function submit() {
    const query = text.trim();
    if (busy || (!query && files.length === 0)) return;
    const draft = { text, files };
    setText('');
    setFiles([]);
    const sent = await onSubmit(query, draft.files);
    if (!sent) {
      setText((current) => current || draft.text);
      setFiles((current) => (current.length ? current : draft.files));
    }
  }

  let placeholder = IDLE;
  if (text) placeholder = '';
  else if (selected) placeholder = `Ask about ${selected.name}...`;
  else if (files.length) placeholder = ROTATING[tick];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-t from-[#F5F5F7] via-[#F5F5F7]/95 to-transparent pt-6 pb-5 px-6">
      <div className="max-w-[1160px] mx-auto">
        {selected && (
          <div className="mb-2 inline-flex items-center gap-2 rounded-[4px] border border-[#E8E8ED] bg-[#FFFFFF] px-2 py-1 font-mono text-[12px]">
            <span className="text-[#86868B]">Scope</span>
            <span className="text-[#F36C21]">{selected.name}</span>
            <button type="button" onClick={onClearSelected} aria-label="Stop asking about this component" className="text-[#86868B] hover:text-[#1D1D1F] transition-colors">
              ×
            </button>
          </div>
        )}
        <div className="bg-[#FFFFFF] border border-[#E5E5EA] focus-within:border-[#F36C21] rounded-[6px] shadow-sm transition-colors">
          {files.length > 0 && (
            <div className="px-3.5 pt-3 pb-2.5 border-b border-[#E8E8ED] bg-[#FAFAFA] rounded-t-[6px]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[12px] font-medium text-[#1D1D1F]">
                  Attachments · {files.length === 1 ? '1 file' : `${files.length} files`}
                </span>
                <button type="button" onClick={() => setFiles([])} className="text-[12px] font-medium text-[#86868B] hover:text-[#1D1D1F] transition-colors">
                  Clear all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-[30vh] overflow-y-auto">
                {files.map((file, index) => (
                  <div key={`${file.name}-${index}`} className="relative rounded-[4px] border border-[#E8E8ED] bg-[#FFFFFF] px-3 py-2 pr-7 flex flex-col justify-center">
                    <button
                      type="button"
                      onClick={() => setFiles((all) => all.filter((_, i) => i !== index))}
                      aria-label={`Remove ${file.name}`}
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-[4px] flex items-center justify-center text-[#86868B] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors text-[14px] leading-none"
                    >
                      ×
                    </button>
                    <div className="text-[12px] font-medium text-[#1D1D1F] truncate">{file.name}</div>
                    <div className="text-[11px] font-mono text-[#86868B] mt-0.5">
                      {file.name.includes('.') ? file.name.split('.').pop().toUpperCase() : 'FILE'} · {formatSize(file.size)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => inputRef.current.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#E8E8ED] bg-[#FFFFFF] hover:bg-[#F5F5F7] text-[12px] font-medium text-[#1D1D1F] transition-colors"
                >
                  <Plus className="text-[15px]" />
                  <span>Add files</span>
                </button>
              </div>
            </div>
          )}
          <div className="p-2 flex items-center gap-2">
            <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={addFiles} />
            <button
              type="button"
              onClick={() => inputRef.current.click()}
              title="Attach files"
              aria-label="Attach files"
              className="w-9 h-9 rounded-[4px] border border-[#E8E8ED] bg-[#F5F5F7] hover:bg-[#EAEAEA] text-[#1D1D1F] flex items-center justify-center flex-shrink-0 transition-colors"
            >
              <Plus className="text-[18px]" />
            </button>
            <input
              type="text"
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={placeholder}
              aria-label="Ask Quely"
              className="flex-1 bg-transparent border-0 text-[14px] text-[#1D1D1F] placeholder:text-[#86868B] outline-none focus:outline-none focus:ring-0 px-2 py-2 min-w-0"
            />
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              title="Send"
              aria-label="Send"
              className="w-9 h-9 rounded-[4px] bg-[#F36C21] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 text-white flex items-center justify-center flex-shrink-0 transition-all shadow-sm"
            >
              <ArrowUp className="text-[18px]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
