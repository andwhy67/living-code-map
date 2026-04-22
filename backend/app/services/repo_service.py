import asyncio
import shutil
import uuid
from pathlib import Path

import git
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db_context
from app.models.repo import Repo, RepoStatus


class RepoService:

    async def create_repo(self, db: AsyncSession, url: str) -> Repo:
        name = _url_to_name(url)
        repo = Repo(url=url, name=name, status=RepoStatus.PENDING)
        db.add(repo)
        try:
            await db.flush()
        except IntegrityError:
            await db.rollback()
            result = await db.execute(select(Repo).where(Repo.url == url))
            repo = result.scalar_one()
        return repo

    async def clone_in_background(self, repo_id: uuid.UUID) -> None:
        """Background task — owns its own DB session."""
        async with get_db_context() as db:
            repo = await db.get(Repo, repo_id)
            if not repo or repo.status not in (RepoStatus.PENDING,):
                return

            dest = Path(settings.repos_base_path) / str(repo_id)

            # Clean up partial clone from a previous failed attempt
            if dest.exists():
                shutil.rmtree(dest)

            repo.status = RepoStatus.CLONING
            repo.local_path = str(dest)
            await db.flush()

            try:
                # Run blocking git clone in thread pool so the event loop stays free
                await asyncio.to_thread(git.Repo.clone_from, repo.url, str(dest))
                repo.status = RepoStatus.DONE
            except git.GitCommandError as exc:
                repo.status = RepoStatus.ERROR
                repo.error_message = str(exc)[:2048]
            except Exception as exc:
                repo.status = RepoStatus.ERROR
                repo.error_message = f"Unexpected error: {str(exc)[:2000]}"

    async def get_repo(self, db: AsyncSession, repo_id: uuid.UUID) -> Repo | None:
        return await db.get(Repo, repo_id)

    async def list_repos(self, db: AsyncSession) -> list[Repo]:
        result = await db.execute(select(Repo).order_by(Repo.created_at.desc()))
        return list(result.scalars().all())

    async def reset_stuck_repos(self, db: AsyncSession) -> int:
        """On startup: reset any repos stuck in CLONING back to PENDING."""
        result = await db.execute(
            select(Repo).where(Repo.status == RepoStatus.CLONING)
        )
        stuck = result.scalars().all()
        for repo in stuck:
            repo.status = RepoStatus.PENDING
        await db.flush()
        return len(stuck)


def _url_to_name(url: str) -> str:
    """https://github.com/org/name.git → name"""
    return url.rstrip("/").removesuffix(".git").split("/")[-1]


repo_service = RepoService()
