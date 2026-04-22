import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.graph_service import graph_service
from app.services.repo_service import repo_service

router = APIRouter(prefix="/repos/{repo_id}/graph", tags=["graph"])


@router.post("/build", status_code=202)
async def build_graph(
    repo_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    repo = await repo_service.get_repo(db, repo_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repo not found")
    if not repo.parsed_at:
        raise HTTPException(status_code=409, detail="Repo not parsed yet — run /parse first")
    background_tasks.add_task(graph_service.build_graph, repo_id)
    return {"status": "graph build started", "repo_id": repo_id}


@router.get("")
async def get_graph(repo_id: uuid.UUID):
    return await graph_service.get_graph(repo_id)
