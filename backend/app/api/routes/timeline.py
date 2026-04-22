import uuid

import git
from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.database import get_db_context
from app.models.code import CodeFile
from app.models.repo import Repo

router = APIRouter(prefix="/repos/{repo_id}/timeline", tags=["timeline"])


@router.get("")
async def get_timeline(repo_id: uuid.UUID):
    async with get_db_context() as db:
        repo = await db.get(Repo, repo_id)
        if not repo or not repo.local_path:
            raise HTTPException(status_code=404, detail="Repo not found or not cloned")

        result = await db.execute(select(CodeFile).where(CodeFile.repo_id == repo_id))
        files = list(result.scalars().all())

    files_by_path = {f.path: str(f.id) for f in files}

    try:
        git_repo = git.Repo(repo.local_path)
        raw_commits = list(reversed(list(git_repo.iter_commits(max_count=150))))
    except Exception as e:
        return {"commits": [], "error": str(e)}

    commits = []
    for commit in raw_commits:
        changes: dict[str, str] = {}

        if not commit.parents:
            # Первый коммит — обходим дерево
            for item in commit.tree.traverse():
                if hasattr(item, "path"):
                    changes[item.path] = "added"
        else:
            parent = commit.parents[0]
            try:
                for diff in parent.diff(commit):
                    if diff.new_file:
                        changes[diff.b_path] = "added"
                    elif diff.deleted_file:
                        changes[diff.a_path] = "deleted"
                    elif diff.renamed_file:
                        changes[diff.a_path] = "deleted"
                        changes[diff.b_path] = "added"
                    else:
                        changes[diff.b_path or diff.a_path] = "modified"
            except Exception:
                continue

        # Маппим пути файлов → id из нашей БД
        file_changes = {
            files_by_path[path]: status
            for path, status in changes.items()
            if path in files_by_path
        }

        commits.append({
            "hash":    commit.hexsha[:8],
            "date":    commit.committed_datetime.strftime("%Y-%m-%d"),
            "message": commit.message.strip()[:80],
            "author":  commit.author.name,
            "changes": file_changes,
        })

    return {"commits": commits, "total": len(commits)}
