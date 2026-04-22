import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.code import SymbolKind
from app.models.repo import RepoStatus
from app.services.parser_service import parser_service
from app.services.repo_service import repo_service

router = APIRouter(prefix="/repos/{repo_id}", tags=["parser"])


class FileResponse(BaseModel):
    id: uuid.UUID
    path: str
    language: str
    line_count: int
    model_config = {"from_attributes": True}


class SymbolResponse(BaseModel):
    id: uuid.UUID
    file_id: uuid.UUID
    kind: SymbolKind
    name: str
    parent_name: str | None
    start_line: int
    end_line: int
    model_config = {"from_attributes": True}


class ImportResponse(BaseModel):
    id: uuid.UUID
    file_id: uuid.UUID
    module: str
    imported_names: str
    is_from_import: bool
    model_config = {"from_attributes": True}


@router.post("/parse", status_code=202)
async def trigger_parse(
    repo_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    repo = await repo_service.get_repo(db, repo_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repo not found")
    if repo.status != RepoStatus.DONE:
        raise HTTPException(status_code=409, detail=f"Repo is not cloned yet (status: {repo.status})")
    background_tasks.add_task(parser_service.parse_repo, repo_id)
    return {"status": "parsing started", "repo_id": repo_id}


@router.get("/files", response_model=list[FileResponse])
async def list_files(repo_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    return await parser_service.get_files(db, repo_id)


@router.get("/symbols", response_model=list[SymbolResponse])
async def list_symbols(
    repo_id: uuid.UUID,
    file_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    return await parser_service.get_symbols(db, repo_id, file_id)


@router.get("/imports", response_model=list[ImportResponse])
async def list_imports(
    repo_id: uuid.UUID,
    file_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    return await parser_service.get_imports(db, repo_id, file_id)
