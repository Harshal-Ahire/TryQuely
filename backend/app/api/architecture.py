import uuid

from fastapi import APIRouter, Depends, HTTPException

from .. import db
from ..services import graph
from .documents import workspace

router = APIRouter(prefix="/architecture", tags=["architecture"])


def _edge(e: dict) -> dict:
    lines = f"p. {e['page']}" if e["page"] else f"L{e['line_start']}–L{e['line_end']}"
    return {
        "id": e["id"], "source": e["source_id"], "target": e["target_id"],
        "relationship": e["kind"], "evidence": e["evidence"],
        "source_document": e["document"], "page": e["page"], "lines": lines,
        "chunk_id": e["chunk_id"],
    }


@router.get("")
def architecture(workspace_id: uuid.UUID = Depends(workspace)):
    with db.connection() as conn:
        nodes, edges = graph.load(conn, workspace_id)
    return {"nodes": nodes, "edges": [_edge(e) for e in edges]}


@router.get("/components/{component_id}")
def component(component_id: uuid.UUID, workspace_id: uuid.UUID = Depends(workspace)):
    with db.connection() as conn:
        nodes, edges = graph.load(conn, workspace_id)
        by_id = {n["id"]: n for n in nodes}
        if component_id not in by_id:
            raise HTTPException(404, "Component not found")
        references = conn.execute(
            "SELECT d.name AS document, ch.page, ch.line_start, ch.line_end, ch.id AS chunk_id, "
            "left(ch.content, 280) AS snippet FROM mentions m "
            "JOIN chunks ch ON ch.id = m.chunk_id JOIN documents d ON d.id = ch.document_id "
            "WHERE m.component_id = %s ORDER BY (m.description <> '') DESC, d.name, ch.position LIMIT 8",
            (component_id,),
        ).fetchall()
    incoming = [_edge(e) for e in edges if e["target_id"] == component_id]
    outgoing = [_edge(e) for e in edges if e["source_id"] == component_id]
    connected = {e["source"] for e in incoming} | {e["target"] for e in outgoing}
    return {
        "component": by_id[component_id],
        "incoming": incoming,
        "outgoing": outgoing,
        "connected": [by_id[i] for i in connected],
        "impacted_if_down": [by_id[i] for i in graph.impacted(component_id, edges)],
        "references": references,
    }
