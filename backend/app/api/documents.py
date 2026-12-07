import uuid
from pathlib import PurePosixPath

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, UploadFile

from .. import config, db
from ..services import ingestion

router = APIRouter(prefix="/documents", tags=["documents"])


def workspace(x_workspace_id: uuid.UUID = Header()) -> uuid.UUID:
    """Anonymous isolation: each browser keeps a random ID. Not a replacement for login."""
    return x_workspace_id


@router.get("")
def list_documents(workspace_id: uuid.UUID = Depends(workspace)):
    with db.connection() as conn:
        rows = conn.execute(
            "SELECT id, name, size_bytes, status, error, created_at FROM documents "
            "WHERE workspace_id = %s ORDER BY created_at DESC",
            (workspace_id,),
        ).fetchall()
    return {"documents": rows}


@router.post("/upload", status_code=202)
def upload(
    background: BackgroundTasks,
    files: list[UploadFile] = File(),
    workspace_id: uuid.UUID = Depends(workspace),
):
    accepted: list[tuple[str, bytes]] = []
    rejected: list[str] = []
    total = 0
    for item in files:
        name = PurePosixPath((item.filename or "file").replace("\\", "/")).name
        data = item.file.read(config.MAX_UPLOAD_BYTES - total + 1)
        total += len(data)
        if total > config.MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Upload is too large")
        try:
            accepted.extend(ingestion.expand_upload(name, data))
        except ingestion.UploadError as exc:
            rejected.append(str(exc))

    if not accepted:
        raise HTTPException(400, "; ".join(rejected) or "No files received")
    if len(accepted) > config.MAX_FILES_PER_UPLOAD:
        raise HTTPException(400, f"Upload at most {config.MAX_FILES_PER_UPLOAD} documents at once")

    created = []
    with db.connection() as conn:
        count = conn.execute(
            "SELECT count(*) AS n FROM documents WHERE workspace_id = %s", (workspace_id,)
        ).fetchone()["n"]
        if count + len(accepted) > config.MAX_DOCS_PER_WORKSPACE:
            raise HTTPException(400, "This workspace has reached its document limit")
        for name, data in accepted:
            document_id = uuid.uuid4()
            conn.execute(
                "INSERT INTO documents (id, workspace_id, name, size_bytes, content) "
                "VALUES (%s, %s, %s, %s, %s)",
                (document_id, workspace_id, name, len(data), data),
            )
            created.append({"id": document_id, "name": name, "status": "queued"})

    background.add_task(ingestion.process_documents, [d["id"] for d in created])
    return {"documents": created, "rejected": rejected}
