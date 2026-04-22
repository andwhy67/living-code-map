import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.analytics_service import analytics_service
from app.services.repo_service import repo_service

router = APIRouter(prefix="/repos/{repo_id}/analytics", tags=["analytics"])

# Кэш результатов в памяти (для MVP достаточно, в проде — Redis)
_cache: dict[str, dict] = {}


@router.post("/compute", status_code=202)
async def compute_analytics(
    repo_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    repo = await repo_service.get_repo(db, repo_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repo not found")
    if not repo.parsed_at:
        raise HTTPException(status_code=409, detail="Parse the repo first")

    async def _run():
        result = await analytics_service.compute(repo_id)
        _cache[str(repo_id)] = result

    background_tasks.add_task(_run)
    return {"status": "analytics started", "repo_id": repo_id}


@router.get("")
async def get_analytics(repo_id: uuid.UUID):
    data = _cache.get(str(repo_id))
    if data is None:
        return {"cycles": [], "complexity": {}, "hotspots": {}, "communities": {}, "layers": {}, "ready": False}
    return {**data, "ready": True}
