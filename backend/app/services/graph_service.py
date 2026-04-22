import uuid
from pathlib import PurePosixPath

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db_context
from app.graph.client import neo4j_client
from app.models.code import CodeCall, CodeFile, CodeImport, CodeSymbol
from app.models.repo import Repo, RepoStatus


class GraphService:

    async def build_graph(self, repo_id: uuid.UUID) -> None:
        """Background task — reads PostgreSQL data and writes graph to Neo4j."""
        async with get_db_context() as db:
            repo = await db.get(Repo, repo_id)
            if not repo or not repo.parsed_at:
                return

            files   = await _fetch_files(db, repo_id)
            symbols = await _fetch_symbols(db, repo_id)
            imports = await _fetch_imports(db, repo_id)
            calls   = await _fetch_calls(db, repo_id)

        files_by_id = {f.id: f for f in files}
        files_by_path = {f.path: f for f in files}

        async with neo4j_client.session() as s:
            # Чистим старый граф репо
            await s.run(
                "MATCH (n {repo_id: $rid}) DETACH DELETE n",
                rid=str(repo_id),
            )

            # Project node
            await s.run(
                "MERGE (:Project {id: $id, repo_id: $rid, name: $name, _type: 'project'})",
                id=str(repo_id), rid=str(repo_id), name=repo.name,
            )

            # Folder nodes + Project→Folder и Folder→Folder связи
            folders = _collect_folders(files)
            if folders:
                await s.run(
                    """
                    UNWIND $folders AS f
                    MERGE (:Folder {id: f.id, repo_id: f.repo_id, path: f.path, name: f.name, _type: 'folder'})
                    """,
                    folders=folders,
                )
                await s.run(
                    """
                    UNWIND $folders AS f
                    MATCH (parent {repo_id: f.repo_id})
                    WHERE (parent:Project OR parent:Folder)
                      AND (
                        (parent:Project AND f.parent_path IS NULL) OR
                        (parent:Folder  AND parent.path = f.parent_path)
                      )
                    MATCH (child:Folder {id: f.id})
                    MERGE (parent)-[:CONTAINS]->(child)
                    """,
                    folders=folders,
                )

            # File nodes
            file_rows = [
                {
                    "id": str(f.id),
                    "rid": str(repo_id),
                    "path": f.path,
                    "name": PurePosixPath(f.path).name,
                    "language": f.language,
                    "line_count": f.line_count,
                    "folder_path": str(PurePosixPath(f.path).parent) if "/" in f.path else None,
                }
                for f in files
            ]
            if file_rows:
                await s.run(
                    """
                    UNWIND $files AS f
                    MERGE (:File {id: f.id, repo_id: f.rid, path: f.path,
                                  name: f.name, language: f.language, line_count: f.line_count, _type: 'file'})
                    """,
                    files=file_rows,
                )
                await s.run(
                    """
                    UNWIND $files AS f
                    MATCH (parent {repo_id: f.rid})
                    WHERE (parent:Project OR parent:Folder)
                      AND (
                        (parent:Project AND f.folder_path IS NULL) OR
                        (parent:Folder  AND parent.path = f.folder_path)
                      )
                    MATCH (child:File {id: f.id})
                    MERGE (parent)-[:CONTAINS]->(child)
                    """,
                    files=file_rows,
                )

            # Symbol nodes (Class / Function / Method)
            symbol_rows = [
                {
                    "id": str(sym.id),
                    "rid": str(repo_id),
                    "file_id": str(sym.file_id),
                    "kind": sym.kind.value,
                    "name": sym.name,
                    "parent_name": sym.parent_name,
                    "start_line": sym.start_line,
                    "end_line": sym.end_line,
                }
                for sym in symbols
            ]
            if symbol_rows:
                await s.run(
                    """
                    UNWIND $syms AS s
                    CALL apoc.merge.node([s.kind], {id: s.id},
                      {repo_id: s.rid, file_id: s.file_id, name: s.name,
                       parent_name: s.parent_name, start_line: s.start_line,
                       end_line: s.end_line}) YIELD node
                    RETURN count(node)
                    """,
                    syms=symbol_rows,
                ) if False else None  # APOC не гарантирован — используем обычный MERGE ниже

                await s.run(
                    """
                    UNWIND $syms AS s
                    MERGE (n {id: s.id})
                    ON CREATE SET n.repo_id = s.rid, n.file_id = s.file_id,
                                  n.name = s.name, n.parent_name = s.parent_name,
                                  n.start_line = s.start_line, n.end_line = s.end_line,
                                  n.kind = s.kind
                    """,
                    syms=symbol_rows,
                )

                # CONTAINS: File→Symbol и Class→Method
                await s.run(
                    """
                    UNWIND $syms AS s
                    MATCH (sym {id: s.id})
                    MATCH (file:File {id: s.file_id})
                    MERGE (file)-[:CONTAINS]->(sym)
                    """,
                    syms=symbol_rows,
                )
                # Для методов: Class→Method
                methods = [s for s in symbol_rows if s["kind"] == "method"]
                if methods:
                    await s.run(
                        """
                        UNWIND $methods AS m
                        MATCH (cls {file_id: m.file_id, name: m.parent_name, kind: 'class'})
                        MATCH (method {id: m.id})
                        MERGE (cls)-[:CONTAINS]->(method)
                        """,
                        methods=methods,
                    )

            # IMPORTS edges между файлами
            import_edges = _resolve_imports(imports, files_by_id, files_by_path)
            if import_edges:
                await s.run(
                    """
                    UNWIND $edges AS e
                    MATCH (a:File {id: e.source})
                    MATCH (b:File {id: e.target})
                    MERGE (a)-[:IMPORTS]->(b)
                    """,
                    edges=import_edges,
                )

            # CALLS edges между Symbol нодами
            call_edges = _resolve_calls(calls, symbols)
            if call_edges:
                await s.run(
                    """
                    UNWIND $edges AS e
                    MATCH (a {id: e.source, repo_id: $rid})
                    MATCH (b {id: e.target, repo_id: $rid})
                    MERGE (a)-[:CALLS]->(b)
                    """,
                    edges=call_edges,
                    rid=str(repo_id),
                )

    async def get_graph(self, repo_id: uuid.UUID) -> dict:
        """Возвращает полный граф для фронтенда (nodes + edges)."""
        async with neo4j_client.session() as s:
            nodes_result = await s.run(
                "MATCH (n {repo_id: $rid}) RETURN n",
                rid=str(repo_id),
            )
            edges_result = await s.run(
                """
                MATCH (a {repo_id: $rid})-[r]->(b {repo_id: $rid})
                RETURN a.id AS source, b.id AS target, type(r) AS type
                """,
                rid=str(repo_id),
            )

            nodes = []
            async for record in nodes_result:
                n = dict(record["n"])
                nodes.append({
                    "id": n.get("id"),
                    "type": _node_type(n),
                    "label": n.get("name") or n.get("path", ""),
                    **{k: v for k, v in n.items() if k not in ("id", "repo_id")},
                })

            edges = []
            async for record in edges_result:
                edges.append({
                    "source": record["source"],
                    "target": record["target"],
                    "type": record["type"].lower(),
                })

        return {"nodes": nodes, "edges": edges, "stats": {"nodes": len(nodes), "edges": len(edges)}}


# ── Helpers ────────────────────────────────────────────────────────────────────

async def _fetch_files(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeFile]:
    r = await db.execute(select(CodeFile).where(CodeFile.repo_id == repo_id))
    return list(r.scalars().all())


async def _fetch_symbols(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeSymbol]:
    r = await db.execute(select(CodeSymbol).where(CodeSymbol.repo_id == repo_id))
    return list(r.scalars().all())


async def _fetch_imports(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeImport]:
    r = await db.execute(select(CodeImport).where(CodeImport.repo_id == repo_id))
    return list(r.scalars().all())


async def _fetch_calls(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeCall]:
    r = await db.execute(select(CodeCall).where(CodeCall.repo_id == repo_id))
    return list(r.scalars().all())


def _collect_folders(files: list[CodeFile]) -> list[dict]:
    seen: set[str] = set()
    result = []
    for f in files:
        parts = PurePosixPath(f.path).parts[:-1]  # без имени файла
        for depth in range(len(parts)):
            path = "/".join(parts[: depth + 1])
            if path in seen:
                continue
            seen.add(path)
            parent_path = "/".join(parts[:depth]) if depth > 0 else None
            result.append({
                "id": f"folder:{f.repo_id}:{path}",
                "repo_id": str(f.repo_id),
                "path": path,
                "name": parts[depth],
                "parent_path": parent_path,
            })
    return result


def _resolve_imports(
    imports: list[CodeImport],
    files_by_id: dict,
    files_by_path: dict[str, CodeFile],
) -> list[dict]:
    edges = []
    for imp in imports:
        source_file = files_by_id.get(imp.file_id)
        if not source_file:
            continue
        target_id = _find_file_for_module(imp.module, files_by_path)
        if target_id and target_id != str(imp.file_id):
            edges.append({"source": str(imp.file_id), "target": target_id})
    return edges


def _find_file_for_module(module: str, files_by_path: dict[str, CodeFile]) -> str | None:
    if not module or module.startswith("."):
        return None
    # app.services.repo_service → app/services/repo_service.py
    as_path = module.replace(".", "/") + ".py"
    if as_path in files_by_path:
        return str(files_by_path[as_path].id)
    # app.services → app/services/__init__.py
    as_init = module.replace(".", "/") + "/__init__.py"
    if as_init in files_by_path:
        return str(files_by_path[as_init].id)
    return None


def _resolve_calls(calls: list[CodeCall], symbols: list[CodeSymbol]) -> list[dict]:
    """Match CodeCall records to Symbol node IDs to create CALLS edges."""
    # Build lookup: (file_id, name, parent_name) → symbol_id  for callers
    caller_lookup: dict[tuple, str] = {}
    # Build lookup: name → [symbol_id, ...]  for callees (repo-wide name match)
    callee_lookup: dict[str, list[str]] = {}

    for sym in symbols:
        key = (str(sym.file_id), sym.name, sym.parent_name)
        caller_lookup[key] = str(sym.id)
        callee_lookup.setdefault(sym.name, []).append(str(sym.id))

    edges = []
    seen: set[tuple[str, str]] = set()

    for call in calls:
        # Find the caller symbol in the same file
        caller_key = (str(call.file_id), call.caller_name, call.caller_parent)
        caller_id = caller_lookup.get(caller_key)
        if not caller_id:
            continue

        # Find callee symbols anywhere in the repo by name
        callee_ids = callee_lookup.get(call.callee_name, [])
        for callee_id in callee_ids:
            if callee_id == caller_id:
                continue
            pair = (caller_id, callee_id)
            if pair not in seen:
                seen.add(pair)
                edges.append({"source": caller_id, "target": callee_id})

    return edges


def _node_type(props: dict) -> str:
    if "_type" in props:
        return props["_type"]
    if "kind" in props:
        return props["kind"]
    return "unknown"


graph_service = GraphService()
