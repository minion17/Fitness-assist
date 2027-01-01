"""Concurrent first sign-in on multiple app starts must resolve to one account without HTTP 500."""
import asyncio
import httpx
from sqlalchemy import select, func
from conftest import new_user_headers
from backend.api.main import app
from backend.database.db import SessionLocal
from backend.database.models import User

def test_parallel_first_auth_is_idempotent(client):
    async def burst():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),base_url="http://testserver") as http:
            for _ in range(3):
                headers = new_user_headers()
                responses = await asyncio.gather(*[http.post('/api/auth',headers=headers) for _ in range(12)])
                assert [r.status_code for r in responses] == [200]*12, [r.status_code for r in responses]
                ids={r.json()['id'] for r in responses}
                assert len(ids)==1
                async with SessionLocal() as s:
                    uid=ids.pop()
                    assert await s.scalar(select(func.count()).select_from(User).where(User.id==uid))==1
    client.portal.call(burst)
