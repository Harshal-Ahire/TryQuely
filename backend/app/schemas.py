from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

ComponentType = Literal["service", "api", "database", "queue", "external", "component"]
RelationKind = Literal[
    "calls", "reads_from", "writes_to", "authenticates_with",
    "publishes_to", "subscribes_to", "depends_on",
]


# ---- LLM structured output ----
class ExtractedComponent(BaseModel):
    name: str
    type: ComponentType
    description: str
    chunk: int


class ExtractedRelationship(BaseModel):
    source: str
    target: str
    relationship: RelationKind
    evidence: str
    chunk: int


class Extraction(BaseModel):
    components: list[ExtractedComponent]
    relationships: list[ExtractedRelationship]


class Cited(BaseModel):
    text: str
    cites: list[int]


class Section(BaseModel):
    title: str
    style: Literal["steps", "bullets", "text"]
    items: list[Cited]


class Table(BaseModel):
    title: str
    columns: list[str]
    rows: list[list[str]]
    cites: list[int]


class LLMAnswer(BaseModel):
    summary: Cited
    sections: list[Section]
    tables: list[Table]
    code: str
    code_language: str
    code_source: int
    related_components: list[str]


# ---- HTTP API ----
class HistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    selected_component_id: UUID | None = None
    history: list[HistoryTurn] = Field(default_factory=list, max_length=20)


class Source(BaseModel):
    id: int
    file: str
    lines: str
    page: int | None
    section: str | None
    chunk_id: str
    snippet: str


class CodeBlock(BaseModel):
    language: str
    filepath: str
    code: str


class RelatedComponent(BaseModel):
    id: str
    name: str


class ChatResponse(BaseModel):
    summary: Cited
    sections: list[Section] = []
    tables: list[Table] = []
    code_block: CodeBlock | None = None
    sources: list[Source] = []
    related_components: list[RelatedComponent] = []
    plain: str = ""  # plain-text copy used as conversation history
    unverified: bool = False
