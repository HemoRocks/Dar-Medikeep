"""The viewer measurements migration: one row per user and series, gone with either."""

import pytest
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import IntegrityError

from tests.utils.migrations import run_migration

MIGRATION = "20261220_1200_e2f4a9c71b36_add_imaging_series_measurements.py"
INSERT = (
    "INSERT INTO imaging_series_measurements "
    "(user_id, series_id, measurements, created_at, updated_at) "
    "VALUES ({user}, {series}, '[]', '2026-12-20', '2026-12-20')"
)


def _engine():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        conn.exec_driver_sql("CREATE TABLE imaging_series (id INTEGER PRIMARY KEY)")
        conn.exec_driver_sql("INSERT INTO users VALUES (1), (2)")
        conn.exec_driver_sql("INSERT INTO imaging_series VALUES (10), (11)")
    return engine


def _count(conn) -> int:
    return conn.exec_driver_sql(
        "SELECT COUNT(*) FROM imaging_series_measurements"
    ).scalar()


def test_upgrade_creates_unique_rows_that_cascade():
    engine = _engine()

    run_migration(engine, MIGRATION, "upgrade")

    assert "idx_imaging_series_measurements_series_id" in {
        i["name"] for i in inspect(engine).get_indexes("imaging_series_measurements")
    }
    with engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA foreign_keys=ON")
        conn.exec_driver_sql(INSERT.format(user=1, series=10))
        conn.exec_driver_sql(INSERT.format(user=2, series=10))
        conn.exec_driver_sql(INSERT.format(user=1, series=11))
        assert (
            conn.exec_driver_sql(
                "SELECT revision FROM imaging_series_measurements LIMIT 1"
            ).scalar()
            == 0
        )
        with pytest.raises(IntegrityError):
            conn.exec_driver_sql(INSERT.format(user=1, series=10))
    with engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA foreign_keys=ON")
        conn.exec_driver_sql("DELETE FROM imaging_series WHERE id = 10")
        assert _count(conn) == 1
        conn.exec_driver_sql("DELETE FROM users WHERE id = 1")
        assert _count(conn) == 0
    engine.dispose()


def test_downgrade_drops_the_table():
    engine = _engine()
    run_migration(engine, MIGRATION, "upgrade")

    run_migration(engine, MIGRATION, "downgrade")

    assert "imaging_series_measurements" not in inspect(engine).get_table_names()
    engine.dispose()
