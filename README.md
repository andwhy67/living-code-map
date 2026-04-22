# Living Code Map

Interactive 3D visualization of GitHub repository structure and code relationships. Explore your codebase as a navigable galaxy — nodes are files and functions, edges are imports, calls, and dependencies.

## What it does

- Clones a GitHub repo and parses its source code using Tree-sitter
- Builds a semantic graph (files, functions, classes, imports, call chains) stored in Neo4j
- Renders the graph as an interactive 3D force-directed universe in the browser
- Supports community detection, architectural layer analysis, and git timeline playback
- Simulates execution flow — select a node and watch call chains light up

## Stack

| Layer | Tech |
|---|---|
| Frontend | React, Three.js (WebGL), Vite |
| Backend | FastAPI, Python 3.12 |
| Graph DB | Neo4j 5 |
| Relational DB | PostgreSQL 16 |
| Cache | Redis 7 |
| Parser | Tree-sitter (Python, JavaScript) |
| Infra | Docker Compose |

## Quick start

```bash
cp .env.example .env   # fill in credentials
docker compose up --build
```

Frontend: http://localhost:5173  
Backend API: http://localhost:8000/docs  
Neo4j Browser: http://localhost:7474

## Usage

1. Open the app and paste a GitHub repository URL
2. The backend clones the repo, parses the code, and builds the graph
3. Navigate the 3D universe — click nodes to inspect files/functions
4. Use the sidebar to switch between **Deps** (what this imports) and **Impact** (what uses this) modes
5. Enable **Communities** to see auto-detected modules, or **Layers** for architectural tiers
6. Open the **Timeline** to scrub through git history and watch the codebase evolve

## Features

- **Semantic graph** — files, functions, classes with typed edges (`imports`, `calls`, `contains`)
- **Community detection** — automatic module clustering via graph algorithms
- **Architectural layers** — auto-detects UI / Application / Domain / Infrastructure tiers
- **Git timeline** — replay repo evolution commit by commit
- **Execution simulation** — BFS-based call chain animation from any node
- **Full-text search** — jump to any node by name
- **Edge styles** — lines, curves, or particles
