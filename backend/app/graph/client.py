from neo4j import AsyncGraphDatabase, AsyncDriver


class Neo4jClient:
    def __init__(self) -> None:
        self._driver: AsyncDriver | None = None

    async def connect(self, uri: str, user: str, password: str) -> None:
        self._driver = AsyncGraphDatabase.driver(uri, auth=(user, password))
        await self._driver.verify_connectivity()

    async def close(self) -> None:
        if self._driver:
            await self._driver.close()

    def session(self):
        if not self._driver:
            raise RuntimeError("Neo4j driver not connected")
        return self._driver.session()


neo4j_client = Neo4jClient()
