import logging
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import psycopg
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import db
from .api import architecture, chat, documents

log = logging.getLogger("quely")
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init()

    def purge_loop():
        while True:
            try:
                db.purge_old(6)
            except Exception:
                log.exception("purge failed")
            time.sleep(3600)

    threading.Thread(target=purge_loop, daemon=True).start()
    yield
    db.close()


app = FastAPI(title="Quely", lifespan=lifespan)
for router in (documents.router, chat.router, architecture.router):
    app.include_router(router, prefix="/api")


@app.exception_handler(psycopg.Error)
async def db_error(_: Request, exc: psycopg.Error):
    log.exception("database error")
    return JSONResponse({"detail": "Can't reach the database right now. Please try again in a moment."}, 503)


@app.exception_handler(Exception)
async def server_error(_: Request, exc: Exception):
    log.exception("unhandled error")
    return JSONResponse({"detail": "Something went wrong on the server. Please try again."}, 500)


@app.post("/api/workspace/end", status_code=204)
def end_workspace(workspace_id: str):
    """Called when the tab closes, so the session's data is not kept."""
    db.delete_workspace(workspace_id)


@app.get("/api/health")
def health():
    return {"status": "ok"}


# Production: the same service serves the built React app.
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404)
        return FileResponse(DIST / "index.html")
