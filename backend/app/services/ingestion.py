"""Upload -> extract text -> chunk -> embed -> store -> build graph."""
import io
import logging
import re
import threading
import uuid
import zipfile
from dataclasses import dataclass
from pathlib import PurePosixPath
from xml.etree import ElementTree

from .. import config, db
from . import graph, llm

log = logging.getLogger("quely.ingestion")

SUPPORTED = {".pdf", ".md", ".txt", ".yaml", ".yml", ".json", ".docx", ".proto"}
CHUNK_CHARS = 1400
_one_at_a_time = threading.Lock()  # keeps free-tier rate limits manageable


class UploadError(ValueError):
    pass


@dataclass
class Page:
    number: int | None
    text: str


@dataclass
class Chunk:
    page: int | None
    section: str | None
    line_start: int
    line_end: int
    content: str


# ---------- upload expansion ----------
def expand_upload(name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Return [(filename, bytes)]. Zip members are read in memory, never written to disk."""
    suffix = PurePosixPath(name).suffix.lower()
    if suffix != ".zip":
        if suffix not in SUPPORTED:
            raise UploadError(f"{name}: unsupported file type")
        if not data:
            raise UploadError(f"{name}: file is empty")
        if len(data) > config.MAX_FILE_BYTES:
            raise UploadError(f"{name}: larger than {config.MAX_FILE_BYTES // 1024 // 1024} MB")
        return [(name, data)]

    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise UploadError(f"{name}: not a valid zip file") from exc

    files: list[tuple[str, bytes]] = []
    total = 0
    with archive:
        for info in archive.infolist():
            path = PurePosixPath(info.filename)
            hidden = any(p.startswith(".") or p in ("__MACOSX", "node_modules") for p in path.parts)
            if info.is_dir() or hidden or path.suffix.lower() not in SUPPORTED:
                continue
            if info.flag_bits & 0x1:
                raise UploadError(f"{name}: password-protected zips are not supported")
            with archive.open(info) as member:
                # Bounded read: the size declared in a zip header cannot be trusted.
                content = member.read(config.MAX_FILE_BYTES + 1)
            if len(content) > config.MAX_FILE_BYTES:
                raise UploadError(f"{path.name}: too large")
            total += len(content)
            if total > config.MAX_UPLOAD_BYTES * 2 or len(files) >= config.MAX_FILES_PER_UPLOAD:
                raise UploadError(f"{name}: too much content in one archive")
            if content:
                files.append((str(path), content))
    if not files:
        raise UploadError(f"{name}: no supported documents inside")
    return files


# ---------- text extraction ----------
def extract_pages(name: str, data: bytes) -> list[Page]:
    suffix = PurePosixPath(name).suffix.lower()
    if suffix == ".pdf":
        import fitz  # PyMuPDF

        with fitz.open(stream=data, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise UploadError("PDF is password protected")
            return [Page(i + 1, page.get_text("text", sort=True)) for i, page in enumerate(pdf)]
    if suffix == ".docx":
        return [Page(None, _docx_text(data))]
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")
    return [Page(None, text)]


def _docx_text(data: bytes) -> str:
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        with archive.open("word/document.xml") as handle:
            xml = handle.read(20 * 1024 * 1024 + 1)
    if len(xml) > 20 * 1024 * 1024 or b"<!DOCTYPE" in xml:
        raise UploadError("DOCX content is too large or unsafe")
    lines = []
    for paragraph in ElementTree.fromstring(xml).iter(f"{ns}p"):
        text = "".join(node.text or "" for node in paragraph.iter(f"{ns}t")).strip()
        style = paragraph.find(f"{ns}pPr/{ns}pStyle")
        if text and style is not None and style.get(f"{ns}val", "").lower().startswith("heading"):
            text = f"# {text}"
        lines.extend([text, ""])
    return "\n".join(lines)


# ---------- chunking ----------
def _heading(line: str, suffix: str) -> str | None:
    stripped = line.strip()
    if suffix in (".md", ".docx", ".txt", ".pdf"):
        match = re.match(r"^#{1,6}\s+(.+)", stripped)
        if match:
            return match.group(1).strip()
    if suffix in (".txt", ".pdf") and 3 < len(stripped) <= 70 and not stripped.endswith((".", ",", ":", ";")):
        if re.match(r"^\d+(\.\d+)*\.?\s+[A-Z]", stripped) or (stripped.isupper() and " " in stripped):
            return stripped
    if suffix == ".proto":
        match = re.match(r"^(service|message|enum)\s+(\w+)", stripped)
        if match:
            return f"{match.group(1)} {match.group(2)}"
    return None


def chunk_pages(name: str, pages: list[Page]) -> list[Chunk]:
    """Chunks follow headings and paragraphs, and never cross a heading or page."""
    suffix = PurePosixPath(name).suffix.lower()
    chunks: list[Chunk] = []
    section: str | None = None

    for page in pages:
        buffer: list[tuple[int, str]] = []

        def flush() -> None:
            while buffer and not buffer[0][1].strip():
                buffer.pop(0)
            while buffer and not buffer[-1][1].strip():
                buffer.pop()
            text = "\n".join(line for _, line in buffer)
            if text.strip():
                chunks.append(Chunk(page.number, section, buffer[0][0], buffer[-1][0], text))
            buffer.clear()

        in_fence = False
        for number, line in enumerate(page.text.replace("\x00", "").splitlines(), start=1):
            if line.strip().startswith("```"):
                in_fence = not in_fence
            heading = None if in_fence else _heading(line, suffix)
            if heading:
                flush()
                section = heading

            size = sum(len(text) + 1 for _, text in buffer)
            if buffer and size + len(line) > CHUNK_CHARS:
                # Prefer to cut at the last paragraph break.
                breaks = [i for i, (_, text) in enumerate(buffer) if not text.strip() and i > 0]
                carry = buffer[breaks[-1] + 1:] if breaks else []
                if breaks:
                    del buffer[breaks[-1]:]
                flush()
                buffer.extend(carry)
                if sum(len(text) + 1 for _, text in buffer) + len(line) > CHUNK_CHARS:
                    flush()

            if len(line) > CHUNK_CHARS:  # e.g. minified JSON
                flush()
                for i in range(0, len(line), CHUNK_CHARS):
                    chunks.append(Chunk(page.number, section, number, number, line[i:i + CHUNK_CHARS]))
                continue
            buffer.append((number, line))
        flush()
    return chunks


# ---------- pipeline ----------
def process_documents(document_ids: list[uuid.UUID]) -> None:
    for document_id in document_ids:
        with _one_at_a_time:
            try:
                _process(document_id)
            except Exception as exc:  # surface the failure on the document
                log.exception("ingestion failed for %s", document_id)
                known = isinstance(exc, (UploadError, llm.LLMError))
                message = str(exc) if known else "Could not process this file."
                with db.connection() as conn:
                    conn.execute(
                        "UPDATE documents SET status = 'failed', error = %s WHERE id = %s",
                        (message, document_id),
                    )


def _process(document_id: uuid.UUID) -> None:
    with db.connection() as conn:
        doc = conn.execute(
            "UPDATE documents SET status = 'processing' WHERE id = %s "
            "RETURNING workspace_id, name, content",
            (document_id,),
        ).fetchone()
    if not doc:
        return

    chunks = chunk_pages(doc["name"], extract_pages(doc["name"], bytes(doc["content"])))
    if not chunks:
        raise UploadError("No readable text found (scanned PDFs need OCR).")
    if len(chunks) > config.MAX_CHUNKS_PER_DOC:
        raise UploadError("Document is too long for this deployment. Split it into smaller files.")

    provider = llm.get_provider()
    vectors = provider.embed(
        [f"{doc['name']} | {c.section or ''}\n{c.content}" for c in chunks]
    )
    ids = [uuid.uuid4() for _ in chunks]

    # Slow model calls happen before the write transaction.
    warning = None
    try:
        extraction = graph.extract(provider, doc["name"], chunks)
    except llm.LLMError as exc:
        extraction = graph.GraphData()
        warning = f"Searchable, but the architecture map was not built: {exc}"

    workspace_id = doc["workspace_id"]
    with db.connection() as conn:
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO chunks (id, document_id, workspace_id, position, page, section, "
                "line_start, line_end, content, embedding) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::vector)",
                [
                    (ids[i], document_id, workspace_id, i, c.page, c.section,
                     c.line_start, c.line_end, c.content, llm.to_pgvector(vectors[i]))
                    for i, c in enumerate(chunks)
                ],
            )
        graph.store(conn, workspace_id, ids, extraction)
        # A newer upload of the same file replaces the old version only after success.
        conn.execute(
            "DELETE FROM documents WHERE workspace_id = %s AND name = %s AND id <> %s "
            "AND created_at <= (SELECT created_at FROM documents WHERE id = %s)",
            (workspace_id, doc["name"], document_id, document_id),
        )
        graph.remove_orphans(conn, workspace_id)
        conn.execute(
            "UPDATE documents SET status = 'ready', error = %s WHERE id = %s",
            (warning, document_id),
        )
