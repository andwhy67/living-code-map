import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, HttpUrl
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.repo import RepoStatus
from app.services.repo_service import repo_service

router = APIRouter(prefix="/repos", tags=["repos"])


class RepoCreate(BaseModel):
    url: HttpUrl


class RepoResponse(BaseModel):
    id: uuid.UUID
    url: str
    name: str
    status: RepoStatus
    local_path: str | None
    error_message: str | None
    parsed_at: datetime | None
    parse_error: str | None

    model_config = {"from_attributes": True}


@router.post("/", response_model=RepoResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_repo(
    body: RepoCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    repo = await repo_service.create_repo(db, str(body.url))
    if repo.status == RepoStatus.PENDING:
        background_tasks.add_task(repo_service.clone_in_background, repo.id)
    return repo


@router.get("/", response_model=list[RepoResponse])
async def list_repos(db: AsyncSession = Depends(get_db)):
    return await repo_service.list_repos(db)


@router.get("/{repo_id}", response_model=RepoResponse)
async def get_repo(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    repo = await repo_service.get_repo(db, repo_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repo not found")
    return repo
