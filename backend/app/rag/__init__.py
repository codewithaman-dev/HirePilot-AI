"""RAG chunking, embeddings, ingestion, retrieval, and grounded QA assistant."""

from app.rag.base import (
    ChunkerProtocol,
    EmbeddingProviderProtocol,
    ResumeRetrieverProtocol,
    RetrievedChunk,
    SimpleTextChunker,
    TextChunk,
    build_safe_rag_context,
)
from app.rag.chunker import (
    StructureAwareResumeChunker,
    clean_resume_text,
    compute_content_hash,
    estimate_token_count,
)
from app.rag.embeddings import (
    DEFAULT_EMBEDDING_DIMENSIONS,
    DEFAULT_EMBEDDING_MODEL,
    EmbeddingError,
    GeminiEmbeddingProvider,
    format_pgvector,
    l2_normalize,
)
from app.rag.grounded_qa import (
    GroundedAssistantError,
    GroundedResumeAssistant,
    build_citations_from_chunks,
)
from app.rag.ingestion import ResumeRagIngestionService
from app.rag.retriever import PgVectorResumeRetriever, build_chunk_excerpt

__all__ = [
    "ChunkerProtocol",
    "DEFAULT_EMBEDDING_DIMENSIONS",
    "DEFAULT_EMBEDDING_MODEL",
    "EmbeddingError",
    "EmbeddingProviderProtocol",
    "GeminiEmbeddingProvider",
    "GroundedAssistantError",
    "GroundedResumeAssistant",
    "PgVectorResumeRetriever",
    "ResumeRagIngestionService",
    "ResumeRetrieverProtocol",
    "RetrievedChunk",
    "SimpleTextChunker",
    "StructureAwareResumeChunker",
    "TextChunk",
    "build_chunk_excerpt",
    "build_citations_from_chunks",
    "build_safe_rag_context",
    "clean_resume_text",
    "compute_content_hash",
    "estimate_token_count",
    "format_pgvector",
    "l2_normalize",
]
