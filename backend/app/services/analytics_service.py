import math
import uuid
from pathlib import Path

import git
import networkx as nx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db_context
from app.models.code import CodeFile, CodeImport
from app.models.repo import Repo


class AnalyticsService:

    async def compute(self, repo_id: uuid.UUID) -> dict:
        async with get_db_context() as db:
            repo = await db.get(Repo, repo_id)
            if not repo or not repo.parsed_at:
                return {}

            files   = await _fetch_files(db, repo_id)
            imports = await _fetch_imports(db, repo_id)

        if not files:
            return {}

        files_by_path = {f.path: str(f.id) for f in files}
        G = _build_graph(files, imports, files_by_path)

        cycles      = _detect_cycles(G)
        complexity  = _compute_complexity(files, G)
        hotspots    = _compute_hotspots(repo, files, files_by_path, G)
        communities = _detect_communities(G)
        layers      = _compute_layers(G)

        return {
            "cycles": cycles, "complexity": complexity,
            "hotspots": hotspots, "communities": communities,
            "layers": layers,
        }


# ── Graph helpers ──────────────────────────────────────────────────────────────

def _build_graph(files, imports, files_by_path) -> nx.DiGraph:
    G = nx.DiGraph()
    for f in files:
        G.add_node(str(f.id))
    for imp in imports:
        target = _resolve(imp.module, files_by_path)
        src = str(imp.file_id)
        if target and target != src:
            G.add_edge(src, target)
    return G


def _resolve(module: str, files_by_path: dict) -> str | None:
    if not module or module.startswith("."):
        return None
    path = module.replace(".", "/") + ".py"
    if path in files_by_path:
        return files_by_path[path]
    init = module.replace(".", "/") + "/__init__.py"
    return files_by_path.get(init)


# ── Cyclic dependency detection ────────────────────────────────────────────────

def _detect_cycles(G: nx.DiGraph) -> list[str]:
    """Возвращает ID файлов, участвующих в циклических зависимостях."""
    cyclic: set[str] = set()
    for cycle in nx.simple_cycles(G):
        cyclic.update(cycle)
    return list(cyclic)


# ── Complexity ─────────────────────────────────────────────────────────────────

def _compute_complexity(files, G: nx.DiGraph) -> dict:
    """
    Скор сложности = fan_in * 2.5 + fan_out * 1.5 + log(LOC)
    Нормализован к 0–1 по всему репо.
    """
    raw: dict[str, dict] = {}
    for f in files:
        fid    = str(f.id)
        fan_in = G.in_degree(fid)  if fid in G else 0
        fan_out = G.out_degree(fid) if fid in G else 0
        loc    = f.line_count or 1
        score  = fan_in * 2.5 + fan_out * 1.5 + math.log1p(loc) * 0.5
        raw[fid] = {"fan_in": fan_in, "fan_out": fan_out, "loc": loc, "raw": score}

    if not raw:
        return {}

    max_score = max(v["raw"] for v in raw.values()) or 1
    return {
        fid: {**v, "score": round(v["raw"] / max_score, 3)}
        for fid, v in raw.items()
    }


# ── Hotspot analysis ───────────────────────────────────────────────────────────

def _compute_hotspots(repo: Repo, files, files_by_path: dict, G: nx.DiGraph) -> dict:
    """
    Hotspot = частота коммитов * 0.6 + (fan_in + fan_out) * 0.4
    Нормализован к 0–1.
    """
    # Частота изменений из git history
    commit_freq: dict[str, int] = {}
    if repo.local_path:
        try:
            git_repo = git.Repo(repo.local_path)
            for commit in git_repo.iter_commits(max_count=200):
                for file_path in commit.stats.files:
                    commit_freq[file_path] = commit_freq.get(file_path, 0) + 1
        except Exception:
            pass

    max_freq = max(commit_freq.values(), default=1)

    raw: dict[str, float] = {}
    for f in files:
        fid  = str(f.id)
        freq = commit_freq.get(f.path, 0) / max_freq
        deg  = (G.in_degree(fid) + G.out_degree(fid)) if fid in G else 0
        raw[fid] = freq * 0.6 + min(deg / 10, 1.0) * 0.4

    max_raw = max(raw.values(), default=1) or 1
    return {fid: round(v / max_raw, 3) for fid, v in raw.items()}


# ── Community detection ────────────────────────────────────────────────────────

def _detect_communities(G: nx.DiGraph) -> dict[str, int]:
    """
    Louvain community detection on the undirected projection of the imports graph.
    Returns {node_id: community_index}.
    """
    if G.number_of_nodes() < 2:
        return {}

    # Louvain works on undirected graphs
    UG = G.to_undirected()

    # Remove isolated nodes — they get their own singleton communities later
    non_isolated = [n for n in UG.nodes if UG.degree(n) > 0]
    if not non_isolated:
        return {n: i for i, n in enumerate(G.nodes)}

    sub = UG.subgraph(non_isolated)
    try:
        communities = nx.community.louvain_communities(sub, seed=42)
    except Exception:
        # Fallback: each connected component is a community
        communities = list(nx.connected_components(sub))

    result: dict[str, int] = {}
    for i, community in enumerate(communities):
        for node_id in community:
            result[node_id] = i

    # Isolated nodes each get a unique community id
    next_id = len(communities)
    for node in G.nodes:
        if node not in result:
            result[node] = next_id
            next_id += 1

    return result


# ── Architectural layers ───────────────────────────────────────────────────────

def _compute_layers(G: nx.DiGraph) -> dict[str, int]:
    """
    Depth layer per node.
    Layer 0 = foundation (no incoming imports).
    Layer N = max distance from any root — high-level application code.
    Normalized to 0–1 range.
    """
    if not G.nodes:
        return {}

    layers: dict[str, int] = {n: 0 for n in G.nodes}

    try:
        # Works for DAGs — assign each node the longest path from any root
        for node in nx.topological_sort(G):
            for succ in G.successors(node):
                if layers[succ] < layers[node] + 1:
                    layers[succ] = layers[node] + 1
    except nx.NetworkXUnfeasible:
        # Cyclic graph — BFS from roots
        from collections import deque
        roots = [n for n in G.nodes if G.in_degree(n) == 0] or list(G.nodes)[:1]
        queue: deque = deque((r, 0) for r in roots)
        visited = set(roots)
        while queue:
            node, depth = queue.popleft()
            layers[node] = max(layers[node], depth)
            for succ in G.successors(node):
                if succ not in visited:
                    visited.add(succ)
                    queue.append((succ, depth + 1))

    max_layer = max(layers.values(), default=1) or 1
    return {nid: round(v / max_layer, 3) for nid, v in layers.items()}


# ── DB helpers ─────────────────────────────────────────────────────────────────

async def _fetch_files(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeFile]:
    r = await db.execute(select(CodeFile).where(CodeFile.repo_id == repo_id))
    return list(r.scalars().all())


async def _fetch_imports(db: AsyncSession, repo_id: uuid.UUID) -> list[CodeImport]:
    r = await db.execute(select(CodeImport).where(CodeImport.repo_id == repo_id))
    return list(r.scalars().all())


analytics_service = AnalyticsService()
