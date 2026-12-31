"""Actual logged lower-body cardio evidence. No automatic adaptation or fatigue scores."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database.models import ActivitySession

# Locomotion and leg-dominant modalities; swimming/rowing and mobility are excluded.
LEG_DOMINANT = frozenset({
    'walking_outdoor', 'running_outdoor', 'walking_treadmill', 'running_treadmill',
    'cycling_outdoor', 'cycling_indoor', 'elliptical', 'stairs_machine', 'stepper',
    'jump_rope', 'trail',
})


async def recent_hard_leg_cardio(session: AsyncSession, user_id: int, as_of: datetime,
                               window_hours: int = 72) -> dict:
    """Relative effort ≥7/10, not calorie-derived physiological load.

    Caller must already enforce current consent and owner scope. This is a raw
    evidence signal only; missing data is not evidence that the athlete is rested.
    """
    if as_of.tzinfo is None or not 1 <= window_hours <= 168:
        raise ValueError('Invalid activity evidence window')
    as_of = as_of.astimezone(timezone.utc)  # absolute hours across DST transitions
    since = as_of - timedelta(hours=window_hours)
    rows = (await session.scalars(select(ActivitySession).where(
        ActivitySession.user_id == user_id,
        ActivitySession.session_type == 'cardio',
        ActivitySession.activity_id.in_(LEG_DOMINANT),
        ActivitySession.rpe >= 7,
        ActivitySession.ended_at > since,
        ActivitySession.ended_at <= as_of,
    ).order_by(ActivitySession.ended_at.desc()))).all()
    return {'window_hours': window_hours, 'source': 'manual_activity_sessions', 'rpe_threshold': 7,
            'events': [{'activity_id': row.activity_id, 'ended_at': row.ended_at.isoformat(),
                        'duration_seconds': row.duration_seconds, 'rpe': row.rpe}
                       for row in rows],
            'duration_seconds': sum(row.duration_seconds for row in rows),
            'absence_means_no_logged_evidence': True}
