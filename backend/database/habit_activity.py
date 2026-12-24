"""Prospective day-level history of when a habit was in the user's schedule."""
from datetime import date

from sqlalchemy import Boolean, Date, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.db import Base


class HabitActivityEvent(Base):
    __tablename__ = 'habit_activity_events'

    habit_id: Mapped[int] = mapped_column(ForeignKey('habits.id', ondelete='CASCADE'), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    active: Mapped[bool] = mapped_column(Boolean)
