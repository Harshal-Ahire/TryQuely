import { useCallback, useEffect, useRef, useState } from 'react';
import { askQuely, endSession, getArchitecture, listDocuments, uploadDocuments, uuid, waitForDocuments } from './api/client.js';
import ArchitectureMap from './components/ArchitectureMap.jsx';
import Composer from './components/Composer.jsx';
import ConversationStream from './components/ConversationStream.jsx';
import Wordmark from './components/Wordmark.jsx';

const STEPS = [
  ['Add documents', 'Upload PDFs, Markdown, API specs or a .zip of your technical docs.'],
  ['Explore the map', 'Quely extracts services, APIs and databases, and how they depend on each other.'],
  ['Ask questions', 'Select a component or ask about the whole system. Every answer links to its sources.'],
];

export default function App() {
  const [turns, setTurns] = useState([]);
  const [graph, setGraph] = useState({ nodes: [], edges: [] });
  const [documentCount, setDocumentCount] = useState(0);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const endRef = useRef(null);

  const refresh = useCallback(async () => {
    const [architecture, { documents }] = await Promise.all([getArchitecture(), listDocuments()]);
    setGraph(architecture);
    setDocumentCount(documents.filter((d) => d.status === 'ready').length);
    setSelected((current) => architecture.nodes.find((n) => n.id === current?.id) ?? null);
    setLoadError('');
  }, []);

  // Tell the server to forget this session when the tab closes.
  useEffect(() => {
    window.addEventListener('pagehide', endSession);
    return () => window.removeEventListener('pagehide', endSession);
  }, []);

  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length]);

  const updateTurn = (id, patch) =>
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  // Returns false when the upload itself fails, so the composer keeps the draft.
  async function handleSubmit(text, files, retryOf) {
    setBusy(true);
    if (retryOf) setTurns((all) => all.filter((t) => t.id !== retryOf));
    const history = turns
      .filter((t) => t.response)
      .flatMap((t) => [
        { role: 'user', content: t.query.slice(0, 4000) },
        { role: 'assistant', content: (t.response.plain || t.response.summary.text).slice(0, 4000) },
      ])
      .slice(-8);
    const id = uuid();
    const scope = selected;
    setTurns((all) => [
      ...all,
      { id, query: text, fileCount: files.length, status: files.length ? 'Uploading…' : 'Searching your documents…' },
    ]);

    let uploaded = false;
    try {
      let notes = [];
      if (files.length) {
        const result = await uploadDocuments(files);
        uploaded = true;
        const ids = result.documents.map((d) => d.id);
        const finished = await waitForDocuments(ids, (done, total) =>
          updateTurn(id, { status: `Reading documents… ${done}/${total}` }),
        );
        await refresh();
        notes = [
          ...result.rejected,
          ...finished.filter((d) => d.error).map((d) => `${d.name}: ${d.error}`),
        ];
        const ready = finished.filter((d) => d.status === 'ready').length;
        if (!ready) throw new Error(notes.join(' ') || 'No document could be processed.');
        if (!text) {
          const answer = `Indexed ${ready} ${ready === 1 ? 'document' : 'documents'}. Explore the architecture map above, or ask a question about your system.`;
          updateTurn(id, { status: null, notes, message: answer });
          return true;
        }
        updateTurn(id, { status: 'Searching your documents…', notes });
      }
      const response = await askQuely({ query: text, selectedComponentId: scope?.id ?? null, history });
      updateTurn(id, { status: null, response });
      return true;
    } catch (error) {
      updateTurn(id, { status: null, error: error.message, canRetry: Boolean(text) && (!files.length || uploaded) });
      // Keep the draft only if nothing reached the server (upload or question).
      return files.length > 0 && uploaded;
    } finally {
      setBusy(false);
    }
  }

  const empty = turns.length === 0 && graph.nodes.length === 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      <header
        className="sticky top-0 z-40 border-b border-[#E8E8ED]"
        style={{ backgroundColor: 'rgba(245, 245, 247, 0.8)', backdropFilter: 'blur(16px)', borderBottom: '1px solid rgba(0, 0, 0, 0.08)' }}
      >
        <div className="max-w-[1160px] mx-auto px-6 flex items-center justify-between py-2.5">
          <Wordmark href="/" />
          <span className="text-[13px] font-medium text-[#1D1D1F]">
            Made By{' '}
            <a
              href="https://www.linkedin.com/in/harsha-ahire/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0066cc] hover:opacity-80 transition-opacity"
            >
              Harshal
            </a>
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1160px] mx-auto px-6 pt-10 pb-44 flex flex-col gap-10">
        {loadError && <p role="alert" className="text-[13px] text-[#B42318]">{loadError}</p>}

        {empty && (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-10">
            <div>
              <h1 className="text-[28px] md:text-[36px] font-bold tracking-tight text-[#1D1D1F]">
                Understand how your software works.
              </h1>
              <p className="mt-2 text-[17px] font-medium text-[#1D1D1F]">
                Beyond documentation. Into your architecture.
              </p>
              <p className="mt-3 mx-auto max-w-[600px] text-[15px] leading-relaxed text-[#86868B]">
                Quely turns your technical documents into an interactive guide to your software. Explore connections,
                understand dependencies and get answers backed by your original documents.
              </p>
            </div>
            <section className="grid gap-4 md:grid-cols-3 w-full text-left">
              {STEPS.map(([title, body], i) => (
                <div key={title} className="rounded-[6px] border border-[#E8E8ED] bg-[#FFFFFF] p-4">
                  <div className="font-mono text-[11px] text-[#F36C21] mb-2">0{i + 1}</div>
                  <div className="text-[14px] font-semibold mb-1">{title}</div>
                  <p className="text-[13px] leading-relaxed text-[#86868B]">{body}</p>
                </div>
              ))}
            </section>
          </div>
        )}

        {graph.nodes.length > 0 && (
          <ArchitectureMap graph={graph} selected={selected} onSelect={setSelected} documentCount={documentCount} />
        )}

        <ConversationStream
          turns={turns}
          onRetry={(turn) => !busy && handleSubmit(turn.query, [], turn.id)}
          onSelectComponent={(id) => setSelected(graph.nodes.find((n) => n.id === id) ?? null)}
        />
        <div ref={endRef} />
      </main>

      <Composer busy={busy} onSubmit={handleSubmit} selected={selected} onClearSelected={() => setSelected(null)} />
    </div>
  );
}
