import asyncio
import uuid
from datetime import datetime, timezone
from pathlib import Path

import tree_sitter_python as tspython
import tree_sitter_javascript as tsjavascript
from tree_sitter import Language, Parser, Node
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db_context
from app.models.repo import Repo, RepoStatus
from app.models.code import CodeCall, CodeFile, CodeImport, CodeSymbol, SymbolKind

PY_LANGUAGE = Language(tspython.language())
JS_LANGUAGE = Language(tsjavascript.language())

# Directories to skip during traversal
SKIP_DIRS = {
    "__pycache__", ".git", ".venv", "venv", "env",
    "node_modules", ".mypy_cache", ".pytest_cache", "dist", "build",
}

MAX_FILE_SIZE = 1 * 1024 * 1024  # 1 MB


class ParserService:

    async def parse_repo(self, repo_id: uuid.UUID) -> None:
        """Background task — parses all files in a cloned repo."""
        async with get_db_context() as db:
            repo = await db.get(Repo, repo_id)
            if not repo or repo.status != RepoStatus.DONE:
                return
            if not repo.local_path:
                return

            repo.parse_error = None
            await db.flush()

            try:
                await self._parse_all_files(db, repo)
                repo.parsed_at = datetime.now(timezone.utc)
            except Exception as exc:
                repo.parse_error = str(exc)[:2048]

    async def _parse_all_files(self, db: AsyncSession, repo: Repo) -> None:
        repo_path = Path(repo.local_path)

        # Clear previous parse results
        await db.execute(delete(CodeFile).where(CodeFile.repo_id == repo.id))
        await db.flush()

        all_files = _collect_source_files(repo_path)

        for file_path, language in all_files:
            rel_path = str(file_path.relative_to(repo_path))

            if file_path.stat().st_size > MAX_FILE_SIZE:
                continue

            source = file_path.read_bytes()
            line_count = source.count(b"\n") + 1

            code_file = CodeFile(
                repo_id=repo.id,
                path=rel_path,
                language=language,
                line_count=line_count,
            )
            db.add(code_file)
            await db.flush()

            # Парсинг в thread pool — blocking операция
            if language == "python":
                parsed = await asyncio.to_thread(_parse_python, source)
            else:
                parsed = await asyncio.to_thread(_parse_javascript, source)

            for sym in parsed["symbols"]:
                db.add(CodeSymbol(file_id=code_file.id, repo_id=repo.id, **sym))

            for imp in parsed["imports"]:
                db.add(CodeImport(file_id=code_file.id, repo_id=repo.id, **imp))

            for call in parsed["calls"]:
                db.add(CodeCall(file_id=code_file.id, repo_id=repo.id, **call))

        await db.flush()

    async def get_files(self, db: AsyncSession, repo_id: uuid.UUID) -> list[CodeFile]:
        from sqlalchemy import select
        result = await db.execute(
            select(CodeFile).where(CodeFile.repo_id == repo_id).order_by(CodeFile.path)
        )
        return list(result.scalars().all())

    async def get_symbols(
        self,
        db: AsyncSession,
        repo_id: uuid.UUID,
        file_id: uuid.UUID | None = None,
    ) -> list[CodeSymbol]:
        from sqlalchemy import select
        q = select(CodeSymbol).where(CodeSymbol.repo_id == repo_id)
        if file_id:
            q = q.where(CodeSymbol.file_id == file_id)
        result = await db.execute(q.order_by(CodeSymbol.start_line))
        return list(result.scalars().all())

    async def get_imports(
        self, db: AsyncSession, repo_id: uuid.UUID, file_id: uuid.UUID | None = None
    ) -> list[CodeImport]:
        from sqlalchemy import select
        q = select(CodeImport).where(CodeImport.repo_id == repo_id)
        if file_id:
            q = q.where(CodeImport.file_id == file_id)
        result = await db.execute(q)
        return list(result.scalars().all())


# ── Pure functions (no async, run in thread pool) ──────────────────────────────

JS_EXTENSIONS = {".js", ".jsx", ".ts", ".tsx", ".mjs"}

def _collect_source_files(root: Path) -> list[tuple[Path, str]]:
    """Return (path, language) pairs for all parseable source files."""
    files = []
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        if path.suffix == ".py":
            files.append((path, "python"))
        elif path.suffix in JS_EXTENSIONS:
            files.append((path, "javascript"))
    return files


# Common builtins/noise to skip when recording calls
_PY_BUILTINS = {
    "print", "len", "range", "enumerate", "zip", "map", "filter", "sorted",
    "list", "dict", "set", "tuple", "str", "int", "float", "bool",
    "isinstance", "issubclass", "type", "super", "getattr", "setattr",
    "hasattr", "delattr", "callable", "repr", "format", "open", "next",
    "iter", "reversed", "max", "min", "sum", "abs", "round", "all", "any",
    "staticmethod", "classmethod", "property", "append", "extend", "update",
    "get", "items", "keys", "values", "strip", "split", "join", "replace",
    "encode", "decode", "lower", "upper", "count", "index", "raise",
    "Exception", "ValueError", "TypeError", "RuntimeError", "StopIteration",
}


def _parse_python(source: bytes) -> dict:
    parser = Parser(PY_LANGUAGE)
    tree = parser.parse(source)
    root = tree.root_node
    return {
        "symbols": _extract_symbols(root),
        "imports": _extract_imports(root),
        "calls":   _extract_py_calls(root),
    }


def _extract_py_calls(root: Node) -> list[dict]:
    calls: list[dict] = []
    _py_walk(root, calls, None, None)
    return calls


def _py_walk(node: Node, calls: list, func: str | None, parent: str | None) -> None:
    """Walk Python AST, tracking function context, collecting call nodes."""
    if node.type == "class_definition":
        name_node = node.child_by_field_name("name")
        class_name = _text(name_node) if name_node else None
        body = node.child_by_field_name("body")
        if body:
            for child in body.children:
                _py_walk(child, calls, func, class_name)
        return

    if node.type == "function_definition":
        name_node = node.child_by_field_name("name")
        func_name = _text(name_node) if name_node else None
        body = node.child_by_field_name("body")
        if body and func_name:
            _py_collect_calls(body, calls, func_name, parent)
        return

    for child in node.children:
        _py_walk(child, calls, func, parent)


def _py_collect_calls(node: Node, calls: list, func: str, parent: str | None) -> None:
    """Recursively collect call expressions inside a function body."""
    if node.type == "call":
        fn = node.child_by_field_name("function")
        if fn:
            if fn.type == "identifier":
                callee = _text(fn)
                if callee and callee not in _PY_BUILTINS and not callee[0].isupper():
                    calls.append({"caller_name": func, "caller_parent": parent, "callee_name": callee})
            elif fn.type == "attribute":
                attr = fn.child_by_field_name("attribute")
                if attr:
                    callee = _text(attr)
                    if callee and callee not in _PY_BUILTINS and not callee.startswith("_"):
                        calls.append({"caller_name": func, "caller_parent": parent, "callee_name": callee})
    for child in node.children:
        _py_collect_calls(child, calls, func, parent)


def _parse_javascript(source: bytes) -> dict:
    parser = Parser(JS_LANGUAGE)
    tree = parser.parse(source)
    root = tree.root_node
    return {
        "symbols": _extract_js_symbols(root),
        "imports": _extract_js_imports(root),
        "calls":   [],  # TODO: JS call extraction
    }


def _extract_js_symbols(root: Node) -> list[dict]:
    symbols = []
    _walk_js_symbols(root, symbols, parent_class=None)
    return symbols


def _walk_js_symbols(node: Node, symbols: list, parent_class: str | None) -> None:
    """Recursively walk the JS AST collecting functions, classes, methods."""
    for child in node.children:
        # export statement — descend into its declaration
        if child.type in ("export_statement", "export_default_declaration"):
            _walk_js_symbols(child, symbols, parent_class)
            continue

        if child.type == "function_declaration":
            name_node = child.child_by_field_name("name")
            if name_node:
                symbols.append({
                    "kind": SymbolKind.FUNCTION,
                    "name": _text(name_node),
                    "parent_name": parent_class,
                    "start_line": child.start_point[0] + 1,
                    "end_line": child.end_point[0] + 1,
                })

        elif child.type in ("lexical_declaration", "variable_declaration"):
            # const foo = () => ...  /  const foo = function() {}
            for decl in child.children:
                if decl.type != "variable_declarator":
                    continue
                name_node = decl.child_by_field_name("name")
                value_node = decl.child_by_field_name("value")
                if name_node and value_node and value_node.type in ("arrow_function", "function"):
                    symbols.append({
                        "kind": SymbolKind.FUNCTION,
                        "name": _text(name_node),
                        "parent_name": parent_class,
                        "start_line": child.start_point[0] + 1,
                        "end_line": child.end_point[0] + 1,
                    })

        elif child.type == "class_declaration":
            name_node = child.child_by_field_name("name")
            if not name_node:
                continue
            class_name = _text(name_node)
            symbols.append({
                "kind": SymbolKind.CLASS,
                "name": class_name,
                "parent_name": None,
                "start_line": child.start_point[0] + 1,
                "end_line": child.end_point[0] + 1,
            })
            body = child.child_by_field_name("body")
            if body:
                for member in body.children:
                    if member.type == "method_definition":
                        m_name = member.child_by_field_name("name")
                        if m_name:
                            symbols.append({
                                "kind": SymbolKind.METHOD,
                                "name": _text(m_name),
                                "parent_name": class_name,
                                "start_line": member.start_point[0] + 1,
                                "end_line": member.end_point[0] + 1,
                            })


def _extract_js_imports(root: Node) -> list[dict]:
    imports = []
    for node in root.children:
        if node.type != "import_statement":
            continue
        # source is the string at the end: import ... from 'source'
        source_node = node.child_by_field_name("source")
        if not source_node:
            continue
        module = _text(source_node).strip("'\"")
        names: list[str] = []
        clause = node.child_by_field_name("import")
        if clause:
            if clause.type == "import_clause":
                for c in clause.children:
                    if c.type == "identifier":
                        names.append(_text(c))
                    elif c.type == "named_imports":
                        for spec in c.children:
                            if spec.type == "import_specifier":
                                n = spec.child_by_field_name("name") or spec.child_by_field_name("alias")
                                if n:
                                    names.append(_text(n))
                    elif c.type == "namespace_import":
                        names.append("*")
        imports.append({
            "module": module,
            "imported_names": ",".join(names),
            "is_from_import": True,
        })
    return imports


def _extract_symbols(root: Node) -> list[dict]:
    symbols = []
    for node in root.children:
        if node.type == "function_definition":
            name_node = node.child_by_field_name("name")
            if name_node:
                symbols.append({
                    "kind": SymbolKind.FUNCTION,
                    "name": _text(name_node),
                    "parent_name": None,
                    "start_line": node.start_point[0] + 1,
                    "end_line": node.end_point[0] + 1,
                })

        elif node.type == "class_definition":
            name_node = node.child_by_field_name("name")
            if not name_node:
                continue
            class_name = _text(name_node)
            symbols.append({
                "kind": SymbolKind.CLASS,
                "name": class_name,
                "parent_name": None,
                "start_line": node.start_point[0] + 1,
                "end_line": node.end_point[0] + 1,
            })
            body = node.child_by_field_name("body")
            if body:
                for child in body.children:
                    if child.type == "function_definition":
                        m_name = child.child_by_field_name("name")
                        if m_name:
                            symbols.append({
                                "kind": SymbolKind.METHOD,
                                "name": _text(m_name),
                                "parent_name": class_name,
                                "start_line": child.start_point[0] + 1,
                                "end_line": child.end_point[0] + 1,
                            })
    return symbols


def _extract_imports(root: Node) -> list[dict]:
    imports = []
    for node in root.children:
        if node.type == "import_statement":
            # import os  /  import os, sys  /  import os as operating_system
            for child in node.named_children:
                raw = _text(child)
                module = raw.split(" as ")[0].strip()
                imports.append({"module": module, "imported_names": "", "is_from_import": False})

        elif node.type == "import_from_statement":
            # from os import path  /  from . import x  /  from os import *
            module = ""
            names: list[str] = []
            for child in node.named_children:
                if child.type in ("dotted_name", "relative_import"):
                    if not module:
                        module = _text(child)
                    else:
                        names.append(_text(child).split(" as ")[0].strip())
                elif child.type == "aliased_import":
                    name_node = child.child_by_field_name("name")
                    if name_node:
                        names.append(_text(name_node))
                elif child.type == "wildcard_import":
                    names.append("*")
            imports.append({
                "module": module,
                "imported_names": ",".join(names),
                "is_from_import": True,
            })
    return imports


def _text(node: Node) -> str:
    return node.text.decode("utf-8", errors="ignore")


parser_service = ParserService()
