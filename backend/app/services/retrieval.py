"""Hybrid retrieval (vector + full text + graph), rank fusion and reranking."""
import re
import uuid

from .. import config
from . import graph, llm

STOPWORDS = set(
    "a an and are as at be by can do does for from how i if in is it its of on or that the this to "
    "what when where which who why with happens explain tell me about work works".split()
)

SELECT = (
    "SELECT ch.id, ch.content, ch.section, ch.page, ch.line_start, ch.line_end, d.name AS document "
    "FROM chunks ch JOIN documents d ON d.id = ch.document_id "
)


def terms(query: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", query.lower())
    return list(dict.fromkeys(w for w in words if len(w) > 1 and w not in STOPWORDS))[:24]


def fuse(rankings: list[list], k: int = 60) -> dict:
    """Reciprocal rank fusion: combines lists whose raw scores are not comparable."""
    scores: dict = {}
    for ranking in rankings:
        for rank, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank)
    return scores


def rerank(query: str, rows: dict, scores: dict, names: list[str], limit: int) -> list[dict]:
    """Lightweight lexical reranker: fused rank, query term coverage and component names."""
    wanted = terms(query)
    keys = [graph.name_key(n) for n in names]

    def score(chunk_id) -> float:
        row = rows[chunk_id]
        text = f"{row['section'] or ''} {row['content']}".lower()
        words = set(re.findall(r"[a-z0-9]+", text))
        coverage = sum(t in words for t in wanted) / len(wanted) if wanted else 0
        compact = graph.name_key(text)
        named = sum(k in compact for k in keys) / len(keys) if keys else 0
        return scores[chunk_id] * 20 + coverage * 0.6 + named * 0.4

    ranked = sorted((c for c in scores if c in rows), key=score, reverse=True)
    return [rows[c] for c in ranked[:limit]]


def mentioned_components(query: str, nodes: list[dict]) -> list[dict]:
    padded = f" {' '.join(re.findall(r'[a-z0-9]+', query.lower()))} "
    found = []
    for node in nodes:
        spaced = " ".join(re.findall(r"[a-z0-9]+", node["name"].lower()))
        compact = graph.name_key(node["name"])
        if spaced and (f" {spaced} " in padded or f" {compact} " in padded):
            found.append(node)
    return found


def retrieve(conn, workspace_id: uuid.UUID, query: str, selected_id: uuid.UUID | None) -> dict:
    nodes, edges = graph.load(conn, workspace_id)
    by_id = {n["id"]: n for n in nodes}

    focus = [by_id[selected_id]] if selected_id in by_id else []
    focus += [n for n in mentioned_components(query, nodes) if n not in focus]
    focus = focus[:4]
    focus_ids = {n["id"] for n in focus}
    names = [n["name"] for n in focus]

    related_edges = [e for e in edges if e["source_id"] in focus_ids or e["target_id"] in focus_ids][:30]
    impact = {n["id"]: graph.impacted(n["id"], edges) for n in focus}
    # Failure questions need the evidence for indirect dependents as well.
    if re.search(r"\b(fail\w*|down|outage|impact\w*|affect\w*|break\w*|blast)\b", query.lower()):
        reach = focus_ids | {i for ids in impact.values() for i in ids}
        related_edges += [e for e in edges if e["target_id"] in reach and e not in related_edges][:20]

    search_text = f"{query} {' '.join(names)}"
    vector = llm.to_pgvector(llm.get_provider().embed([search_text], is_query=True)[0])
    semantic = conn.execute(
        SELECT + "WHERE ch.workspace_id = %s ORDER BY ch.embedding <=> %s::vector LIMIT 20",
        (workspace_id, vector),
    ).fetchall()

    keyword = []
    tsquery = " | ".join(terms(search_text))
    if tsquery:
        keyword = conn.execute(
            SELECT + ", to_tsquery('english', %s) q WHERE ch.workspace_id = %s AND ch.tsv @@ q "
            "ORDER BY ts_rank_cd(ch.tsv, q) DESC LIMIT 20",
            (tsquery, workspace_id),
        ).fetchall()

    graph_ids = list(dict.fromkeys(e["chunk_id"] for e in related_edges))
    if focus_ids:
        mention_rows = conn.execute(
            "SELECT chunk_id FROM mentions WHERE component_id = ANY(%s) "
            "ORDER BY (description <> '') DESC LIMIT 20",
            (list(focus_ids),),
        ).fetchall()
        graph_ids = list(dict.fromkeys(graph_ids + [r["chunk_id"] for r in mention_rows]))

    rows = {r["id"]: r for r in semantic + keyword}
    missing = [i for i in graph_ids if i not in rows]
    if missing:
        for row in conn.execute(SELECT + "WHERE ch.id = ANY(%s)", (missing,)).fetchall():
            rows[row["id"]] = row

    scores = fuse([[r["id"] for r in semantic], [r["id"] for r in keyword], graph_ids])
    chunks = rerank(query, rows, scores, names, config.EVIDENCE_LIMIT)

    # Reserve a few slots for the chunks that prove the graph relationships.
    have = {c["id"] for c in chunks}
    proof = [rows[i] for i in dict.fromkeys(e["chunk_id"] for e in related_edges)
             if i in rows and i not in have][:4]
    return {
        "chunks": chunks + proof,
        "nodes": nodes,
        "focus": focus,
        "edges": related_edges,
        "impact": {by_id[k]["name"]: [by_id[i]["name"] for i in v] for k, v in impact.items()},
    }
