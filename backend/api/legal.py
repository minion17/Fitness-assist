"""The public legal documents: /legal/<name>, texts in content/legal. They name the operator from .env (this repository is public, and a
person's address doesn't belong in it), so nothing is published, and no new consent is asked, until those lines are filled in."""
import html
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from backend.core.config import settings
from backend.database.models import ConsentEvent, User

router = APIRouter()
DIR = Path(__file__).resolve().parents[2] / "content" / "legal"
# Old releases could stamp the published version before documents were available.
# Force a new explicit consent once for all existing accounts at rollout.
VERSION = "2026-12-27"
LEGACY_VERSION = "app-v1"
DOCS = {"privacy": "Политика обработки персональных данных", "consent": "Согласие на обработку персональных данных",
        "health": "Согласие на обработку данных о здоровье", "ai": "Согласие на передачу данных сервису ИИ за рубеж", "terms": "Пользовательское соглашение"}
PAGE = """<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · Nextly</title>
<style>:root{{color-scheme:light dark}}body{{max-width:44rem;margin:0 auto;padding:1.5rem 1.15rem 4rem;font:17px/1.6 system-ui,sans-serif}}h1{{font-size:1.6rem;line-height:1.25}}
h2{{font-size:1.15rem;margin-top:2rem}}table{{border-collapse:collapse;width:100%;font-size:.94rem}}td,th{{border:1px solid #8885;padding:.5rem;text-align:left;vertical-align:top}}
.wide{{overflow-x:auto}}@media(max-width:600px){{table,tbody,tr,td{{display:block}}tr:first-child{{display:none}}tr{{border:1px solid #8885;margin-bottom:.8rem;padding:.3rem .6rem}}td{{border:0;padding:.25rem 0}}td:nth-child(2)::before{{content:'Зачем: '}}td:nth-child(3)::before{{content:'Основание: '}}}}nav{{font-size:.94rem;margin-top:3rem;border-top:1px solid #8885;padding-top:1rem}}a{{color:inherit}}</style></head>
<body><h1>{title}</h1><p>Редакция от {date}</p>{body}<nav>{links}</nav></body></html>"""


def ready() -> bool:
    return all(v.strip() for v in (settings.operator_name, settings.operator_address,
                                    settings.operator_email, settings.hosting))


def check_startup() -> None:
    if settings.require_legal_documents and not ready():
        raise RuntimeError("required legal documents are not configured")


def version() -> str:
    return VERSION if ready() else LEGACY_VERSION


def ai_agreed(user: User) -> bool:
    # No external processing without published documents and current main + explicit AI consent.
    return ready() and agreed(user) and user.ai_consent_at is not None


def privacy_url() -> str | None:
    return settings.privacy_url or (settings.webapp_url.split("?")[0].rstrip("/") + "/legal/privacy" if ready() else None)


def agreed(user: User) -> bool:
    """Agreed to the texts that are published now; before there are any, the plain consent of the first version counts."""
    return user.consent_at is not None and (not ready() or user.consent_version == VERSION)


def note(session: AsyncSession, user: User, kind: str, granted: bool, version: str = VERSION) -> None:
    """The proof the law asks the operator for (152-ФЗ ст. 9 ч. 3): who agreed to what text and when, or took it back."""
    session.add(ConsentEvent(user_id=user.id, kind=kind, granted=granted, version=version if ready() or version != VERSION else LEGACY_VERSION))


def page(name: str) -> str:
    who = html.escape(settings.operator_name)
    inn = f", ИНН {html.escape(settings.operator_inn)}" if settings.operator_inn else ""
    mail = html.escape(settings.operator_email)
    body = (DIR / f"{name}.html").read_text(encoding="utf-8")
    for key, value in {"operator": who, "inn": inn, "address": html.escape(settings.operator_address), "hosting": html.escape(settings.hosting),
                       "email": f'<a href="mailto:{mail}">{mail}</a>'}.items():
        body = body.replace("{" + key + "}", value)
    y, m, d = VERSION.split("-")
    links = " · ".join(f'<a href="/legal/{k}">{v}</a>' for k, v in DOCS.items() if k != name)
    return PAGE.format(title=DOCS[name], date=f"{d}.{m}.{y}", body=body, links=links)


@router.get("/legal/{name}", response_class=HTMLResponse)
async def document(name: str):
    if name not in DOCS or not ready():
        raise HTTPException(404, "Документ ещё не опубликован")
    return page(name)
