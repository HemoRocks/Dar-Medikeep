"""Saved viewer measurements, one row per user and series, with optimistic revisions."""

from typing import Any, List, Optional, Tuple

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.imaging import ImagingSeriesMeasurements


def get_measurements(
    db: Session, *, user_id: int, series_id: int
) -> Tuple[int, List[Any]]:
    """(revision, measurements); a series never saved is revision 0 with none."""
    row = (
        db.query(ImagingSeriesMeasurements)
        .filter(
            ImagingSeriesMeasurements.user_id == user_id,
            ImagingSeriesMeasurements.series_id == series_id,
        )
        .one_or_none()
    )
    if row is None:
        return 0, []
    return row.revision, list(row.measurements or [])


def save_measurements(
    db: Session,
    *,
    user_id: int,
    series_id: int,
    revision: int,
    measurements: List[Any],
) -> Optional[int]:
    """Replace the saved set if revision is still current; the new revision, or None if stale."""
    new_revision = revision + 1
    if revision == 0:
        db.add(
            ImagingSeriesMeasurements(
                user_id=user_id,
                series_id=series_id,
                revision=new_revision,
                measurements=measurements,
            )
        )
        try:
            db.commit()
        except IntegrityError:
            # Another save created the row first
            db.rollback()
            return None
        return new_revision

    # Compare-and-set in one statement, so two concurrent saves cannot both win
    result = db.execute(
        update(ImagingSeriesMeasurements)
        .where(
            ImagingSeriesMeasurements.user_id == user_id,
            ImagingSeriesMeasurements.series_id == series_id,
            ImagingSeriesMeasurements.revision == revision,
        )
        .values(revision=new_revision, measurements=measurements)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        db.rollback()
        return None
    db.commit()
    return new_revision
