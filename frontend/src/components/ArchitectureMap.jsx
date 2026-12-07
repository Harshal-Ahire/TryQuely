import { useEffect, useMemo, useState } from 'react';
import { getComponent } from '../api/client.js';

const W = 150;
const H = 54;
const GAP_X = 72;
const GAP_Y = 26;
const PAD = 28;
const ORANGE = '#F36C21';

const label = (kind) => kind.replaceAll('_', ' ');

// Callers sit left of what they depend on. Back edges of cycles are ignored for ranking.
export function layout(nodes, edges) {
  const out = new Map(nodes.map((n) => [n.id, []]));
  edges.forEach((e) => out.get(e.source)?.push(e.target));
  const incoming = new Set(edges.map((e) => e.target));
  const state = new Map();
  const forward = [];
  const order = [];
  const visit = (id) => {
    state.set(id, 'open');
    for (const next of out.get(id) ?? []) {
      if (state.get(next) === 'open' || !out.has(next)) continue;
      forward.push([id, next]);
      if (!state.has(next)) visit(next);
    }
    state.set(id, 'done');
    order.unshift(id);
  };
  [...nodes.filter((n) => !incoming.has(n.id)), ...nodes].forEach((n) => !state.has(n.id) && visit(n.id));

  const rank = new Map(nodes.map((n) => [n.id, 0]));
  order.forEach((id) =>
    forward.filter(([a]) => a === id).forEach(([, b]) => rank.set(b, Math.max(rank.get(b), rank.get(id) + 1))),
  );

  const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
  const columns = [];
  nodes.filter((n) => linked.has(n.id)).forEach((n) => (columns[rank.get(n.id)] ??= []).push(n));
  const loose = nodes.filter((n) => !linked.has(n.id));
  const filled = columns.filter(Boolean);
  for (let i = 0; i < loose.length; i += 8) filled.push(loose.slice(i, i + 8));

  const rows = Math.max(1, ...filled.map((c) => c.length));
  const height = PAD * 2 + rows * H + (rows - 1) * GAP_Y;
  const positions = new Map();
  filled.forEach((column, x) => {
    const top = (height - (column.length * H + (column.length - 1) * GAP_Y)) / 2;
    column.forEach((node, y) => positions.set(node.id, { x: PAD + x * (W + GAP_X), y: top + y * (H + GAP_Y) }));
  });
  const width = PAD * 2 + filled.length * W + Math.max(0, filled.length - 1) * GAP_X;
  return { positions, width, height };
}

function route(a, b) {
  if (b.x > a.x) {
    const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
    const bend = (x2 - x1) / 2;
    return { d: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  }
  // Same column or backwards: loop underneath.
  const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2 + 16, y2 = b.y + H;
  const low = Math.max(y1, y2) + 40;
  return { d: `M${x1},${y1} C${x1},${low} ${x2},${low} ${x2},${y2}`, x: (x1 + x2) / 2, y: low - 12 };
}

function Dependencies({ title, items, nameOf, side, onSelect }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-medium uppercase tracking-wider text-[#86868B] mb-2">{title}</div>
      {items.length === 0 && <p className="text-[13px] text-[#86868B]">None documented.</p>}
      <ul className="space-y-2">
        {items.map((edge) => (
          <li key={edge.id} className="rounded-[4px] border border-[#E8E8ED] bg-[#FFFFFF] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => onSelect(edge[side])} className="text-[13px] font-medium text-[#1D1D1F] hover:text-[#F36C21] text-left transition-colors">
                {nameOf(edge[side])}
              </button>
              <span className="font-mono text-[11px] text-[#F36C21] flex-shrink-0">{label(edge.relationship)}</span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-[#86868B]">“{edge.evidence}”</p>
            <p className="mt-1 font-mono text-[11px] text-[#86868B] break-all">{edge.source_document} · {edge.lines}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ArchitectureMap({ graph, selected, onSelect, documentCount }) {
  const [filter, setFilter] = useState('all');
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');

  const types = useMemo(() => [...new Set(graph.nodes.map((n) => n.type))].sort(), [graph.nodes]);
  const active = filter === 'all' || types.includes(filter) ? filter : 'all';
  const nodes = useMemo(
    () => (active === 'all' ? graph.nodes : graph.nodes.filter((n) => n.type === active)),
    [graph.nodes, active],
  );
  const edges = useMemo(() => {
    const ids = new Set(nodes.map((n) => n.id));
    return graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  }, [graph.edges, nodes]);
  const { positions, width, height } = useMemo(() => layout(nodes, edges), [nodes, edges]);

  useEffect(() => {
    setDetails(null);
    setError('');
    if (!selected) return undefined;
    let current = true;
    getComponent(selected.id)
      .then((data) => current && setDetails(data))
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [selected, graph]);

  const nameOf = (id) => graph.nodes.find((n) => n.id === id)?.name ?? 'Unknown';
  const select = (id) => onSelect(graph.nodes.find((n) => n.id === id) ?? null);
  const isActive = (e) => selected && (e.source === selected.id || e.target === selected.id);
  const neighbours = new Set(edges.filter(isActive).flatMap((e) => [e.source, e.target]));

  return (
    <section aria-label="Architecture map" className="rounded-[6px] border border-[#E8E8ED] bg-[#FFFFFF] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 border-b border-[#E8E8ED]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[13px] font-semibold text-[#1D1D1F]">Architecture map</span>
          <span className="font-mono text-[11px] text-[#86868B]">
            {documentCount} docs · {graph.nodes.length} components · {graph.edges.length} relationships
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by type">
          {['all', ...types].map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFilter(type)}
              aria-pressed={active === type}
              className={`px-2 py-1 rounded-[4px] border font-mono text-[11px] uppercase transition-colors ${
                active === type
                  ? 'border-[#F36C21] text-[#F36C21] bg-[#FFFFFF]'
                  : 'border-[#E8E8ED] text-[#86868B] hover:text-[#1D1D1F] bg-[#FFFFFF]'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 min-w-0 bg-[#FAFAFA]">
          <div className="overflow-auto max-h-[480px]">
            <svg width={width} height={height + 30} className="block mx-auto">
              <defs>
                {[['arrow', '#C7C7CC'], ['arrow-active', ORANGE]].map(([id, color]) => (
                  <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L10,5 L0,10 z" fill={color} />
                  </marker>
                ))}
              </defs>
              {[...edges].sort((a, b) => Boolean(isActive(a)) - Boolean(isActive(b))).map((edge) => {
                const a = positions.get(edge.source);
                const b = positions.get(edge.target);
                if (!a || !b) return null;
                const path = route(a, b);
                const on = isActive(edge);
                return (
                  <g key={edge.id} opacity={selected && !on ? 0.3 : 1}>
                    <path d={path.d} fill="none" stroke={on ? ORANGE : '#C7C7CC'} strokeWidth={on ? 1.5 : 1} markerEnd={`url(#${on ? 'arrow-active' : 'arrow'})`}>
                      <title>{`${nameOf(edge.source)} ${label(edge.relationship)} ${nameOf(edge.target)}`}</title>
                    </path>
                    {(on || (!selected && edges.length <= 18)) && (
                      <text x={path.x} y={path.y - 5} textAnchor="middle" fontSize="10.5" fill={on ? ORANGE : '#86868B'} stroke="#FAFAFA" strokeWidth="4" paintOrder="stroke" className="font-mono">
                        {label(edge.relationship)}
                      </text>
                    )}
                  </g>
                );
              })}
              {nodes.map((node) => {
                const p = positions.get(node.id);
                const chosen = selected?.id === node.id;
                const near = neighbours.has(node.id);
                return (
                  <foreignObject key={node.id} x={p.x} y={p.y} width={W} height={H} opacity={selected && !chosen && !near ? 0.45 : 1}>
                    <button
                      type="button"
                      onClick={() => onSelect(chosen ? null : node)}
                      aria-pressed={chosen}
                      title={node.name}
                      className={`w-full h-full rounded-[6px] border bg-[#FFFFFF] px-3 text-left transition-colors ${
                        chosen ? 'border-[#F36C21]' : near ? 'border-[#F36C21]/60' : 'border-[#E8E8ED] hover:border-[#86868B]'
                      }`}
                    >
                      <span className="block truncate text-[13px] font-medium leading-5 text-[#1D1D1F]">{node.name}</span>
                      <span className="block font-mono text-[10px] uppercase text-[#86868B]">{node.type}</span>
                    </button>
                  </foreignObject>
                );
              })}
            </svg>
          </div>
          <div className="px-4 py-2 border-t border-[#E8E8ED] text-[12px] text-[#86868B]">
            Click any node to inspect what uses it and what it uses.
          </div>
        </div>

        <aside className="lg:col-span-5 min-w-0 border-t lg:border-t-0 lg:border-l border-[#E8E8ED] p-4 space-y-4">
          {!selected && (
            <p className="text-[13px] leading-relaxed text-[#86868B]">
              Select a component to see its dependencies, the evidence behind each link, and to ask questions scoped to it.
            </p>
          )}
          {selected && (
            <>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F]">{selected.name}</h2>
                  <span className="font-mono text-[10px] uppercase rounded-[4px] border border-[#E8E8ED] px-1.5 py-0.5 text-[#86868B]">{selected.type}</span>
                </div>
                {selected.description && <p className="mt-1 text-[13px] leading-relaxed text-[#86868B]">{selected.description}</p>}
              </div>
              {error && <p role="alert" className="text-[13px] text-[#B42318]">{error}</p>}
              {!details && !error && <p className="text-[13px] text-[#86868B]">Loading details…</p>}
              {details && (
                <>
                  {details.impacted_if_down.length > 0 && (
                    <div className="rounded-[4px] border border-[#E8E8ED] bg-[#FAFAFA] p-3">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[#F36C21] mb-1">Failure impact · inferred</div>
                      <p className="text-[13px] leading-snug text-[#1D1D1F]">
                        If {selected.name} fails, these may be affected: {details.impacted_if_down.map((c) => c.name).join(', ')}.
                      </p>
                    </div>
                  )}
                  <Dependencies title="Upstream · uses this" items={details.incoming} side="source" nameOf={nameOf} onSelect={select} />
                  <Dependencies title="Downstream · this uses" items={details.outgoing} side="target" nameOf={nameOf} onSelect={select} />
                  {details.references.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[#86868B] mb-2">Source references</div>
                      <div className="space-y-1.5">
                        {details.references.map((r) => (
                          <details key={r.chunk_id} className="rounded-[4px] border border-[#E8E8ED] bg-[#FFFFFF] text-[12px]">
                            <summary className="cursor-pointer select-none px-2.5 py-2 font-mono text-[#1D1D1F] break-all">
                              {r.document} · {r.page ? `p. ${r.page}` : `L${r.line_start}–L${r.line_end}`}
                            </summary>
                            <pre className="m-0 mx-2.5 mb-2.5 p-2.5 whitespace-pre-wrap break-words rounded-[4px] bg-[#FAFAFA] border border-[#E8E8ED] font-mono text-[12px] leading-relaxed text-[#1D1D1F]">{r.snippet}</pre>
                          </details>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
