import enum
import uuid

from sqlalchemy import Boolean, Enum as SAEnum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SymbolKind(str, enum.Enum):
    FUNCTION = "function"
    METHOD = "method"
    CLASS = "class"


class CodeFile(Base):
    __tablename__ = "code_files"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    repo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    path: Mapped[str] = mapped_column(String(4096), nullable=False)
    language: Mapped[str] = mapped_column(String(32), nullable=False)
    line_count: Mapped[int] = mapped_column(Integer, default=0)


class CodeSymbol(Base):
    __tablename__ = "code_symbols"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    file_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("code_files.id", ondelete="CASCADE"), index=True)
    repo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    kind: Mapped[SymbolKind] = mapped_column(SAEnum(SymbolKind), nullable=False)
    name: Mapped[str] = mapped_column(String(512), nullable=False)
    parent_name: Mapped[str | None] = mapped_column(String(512), nullable=True)
    start_line: Mapped[int] = mapped_column(Integer, nullable=False)
    end_line: Mapped[int] = mapped_column(Integer, nullable=False)


class CodeImport(Base):
    __tablename__ = "code_imports"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    file_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("code_files.id", ondelete="CASCADE"), index=True)
    repo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    module: Mapped[str] = mapped_column(String(1024), nullable=False)
    imported_names: Mapped[str] = mapped_column(String(2048), default="")  # comma-separated
    is_from_import: Mapped[bool] = mapped_column(Boolean, default=False)


class CodeCall(Base):
    """Represents a function/method call extracted from source code."""
    __tablename__ = "code_calls"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    file_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("code_files.id", ondelete="CASCADE"), index=True)
    repo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("repos.id", ondelete="CASCADE"), index=True)
    caller_name: Mapped[str] = mapped_column(String(512), nullable=False)
    caller_parent: Mapped[str | None] = mapped_column(String(512), nullable=True)  # class name if method
    callee_name: Mapped[str] = mapped_column(String(512), nullable=False)
