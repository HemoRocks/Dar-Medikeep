"""Tests for saved DICOM viewer measurements on an imaging series."""

from datetime import date

import pytest
from sqlalchemy.orm import Session

from app.crud.patient import patient as patient_crud
from app.models.imaging import ImagingSeries, ImagingSeriesMeasurements, ImagingStudy
from app.schemas.imaging_study import MAX_MEASUREMENTS_PER_SERIES
from app.services.user_deletion_service import UserDeletionService
from tests.utils.imaging import add_stored_series
from tests.utils.user import (
    create_test_user_with_patient,
    create_user_token_headers,
    share_patient,
)

LENGTH = {"imageIndex": 0, "tool": "Length", "points": [[0, 0, 0], [1.5, 2, -3]]}
ANGLE = {"imageIndex": 1, "tool": "Angle", "points": [[0, 0, 0], [1, 0, 0], [1, 1, 0]]}
RECT = {
    "imageIndex": 2,
    "tool": "RectangleROI",
    "points": [[0, 0, 0], [4, 0, 0], [0, 3, 0], [4, 3, 0]],
}


def _make_study(db: Session, patient_id: int, uid: str = "9.1") -> ImagingStudy:
    study = ImagingStudy(
        patient_id=patient_id,
        study_instance_uid=uid,
        study_date=date(2026, 5, 1),
        modalities=["CT"],
    )
    db.add(study)
    db.flush()
    add_stored_series(db, study, ((1, 3), (2, 1)))
    db.commit()
    db.refresh(study)
    return study


def _url(study_id: int, series_id: int) -> str:
    return f"/api/v1/imaging-studies/{study_id}/series/{series_id}/measurements"


@pytest.fixture
def owner(user_with_patient):
    return user_with_patient["user"]


@pytest.fixture
def study(db_session, user_with_patient):
    return _make_study(db_session, user_with_patient["patient"].id)


@pytest.fixture
def url(study):
    return _url(study.id, study.series[0].id)


def _put(client, url, headers, revision, measurements):
    return client.put(
        url,
        json={"revision": revision, "measurements": measurements},
        headers=headers,
    )


class TestReadAndSave:
    def test_unsaved_series_is_revision_zero(self, client, url, authenticated_headers):
        response = client.get(url, headers=authenticated_headers)

        assert response.status_code == 200
        assert response.json() == {"revision": 0, "measurements": []}

    def test_save_then_read_round_trips(self, client, url, authenticated_headers):
        saved = _put(client, url, authenticated_headers, 0, [LENGTH, ANGLE, RECT])

        assert saved.status_code == 200
        expected = {
            "revision": 1,
            "measurements": [
                {**LENGTH, "points": [[0.0, 0.0, 0.0], [1.5, 2.0, -3.0]]},
                ANGLE,
                RECT,
            ],
        }
        assert saved.json() == expected
        assert client.get(url, headers=authenticated_headers).json() == expected

    def test_each_save_increments_revision(self, client, url, authenticated_headers):
        assert _put(client, url, authenticated_headers, 0, [LENGTH]).json()["revision"] == 1
        second = _put(client, url, authenticated_headers, 1, [])

        assert second.json() == {"revision": 2, "measurements": []}
        assert client.get(url, headers=authenticated_headers).json()["revision"] == 2

    @pytest.mark.parametrize("stale", [0, 2, 5])
    def test_stale_revision_is_rejected(self, client, url, authenticated_headers, stale):
        _put(client, url, authenticated_headers, 0, [LENGTH])

        response = _put(client, url, authenticated_headers, stale, [ANGLE])

        assert response.status_code == 409
        assert client.get(url, headers=authenticated_headers).json()["measurements"] == [
            {**LENGTH, "points": [[0.0, 0.0, 0.0], [1.5, 2.0, -3.0]]}
        ]

    def test_first_save_with_nonzero_revision_is_rejected(
        self, client, url, authenticated_headers
    ):
        assert _put(client, url, authenticated_headers, 1, [LENGTH]).status_code == 409

    def test_series_are_independent(self, client, study, authenticated_headers):
        first = _url(study.id, study.series[0].id)
        second = _url(study.id, study.series[1].id)
        _put(client, first, authenticated_headers, 0, [LENGTH])

        assert client.get(second, headers=authenticated_headers).json() == {
            "revision": 0,
            "measurements": [],
        }


class TestValidation:
    @pytest.mark.parametrize(
        "measurement",
        [
            {**LENGTH, "points": [[0, 0, 0]]},
            {**LENGTH, "points": ANGLE["points"]},
            {**ANGLE, "points": LENGTH["points"]},
            {**RECT, "points": ANGLE["points"]},
            {**LENGTH, "points": [[0, 0], [1, 1]]},
            {**LENGTH, "points": [[0, 0, 0, 0], [1, 1, 1, 1]]},
            {**LENGTH, "points": [[0, 0, "1"], [1, 1, 1]]},
            {**LENGTH, "points": [[0, 0, 1e12], [1, 1, 1]]},
            {**LENGTH, "tool": "Ellipse"},
            {**LENGTH, "imageIndex": -1},
            {**LENGTH, "imageIndex": 3},
            {**LENGTH, "imageIndex": 1.5},
            {**LENGTH, "label": "extra"},
            {"tool": "Length", "points": LENGTH["points"]},
        ],
    )
    def test_invalid_measurement_is_rejected(
        self, client, url, authenticated_headers, measurement
    ):
        assert _put(client, url, authenticated_headers, 0, [measurement]).status_code == 422

    @pytest.mark.parametrize("bad", ["NaN", "Infinity", "-Infinity"])
    def test_non_finite_point_is_rejected(self, client, url, authenticated_headers, bad):
        body = (
            '{"revision":0,"measurements":[{"imageIndex":0,"tool":"Length",'
            f'"points":[[0,0,{bad}],[1,1,1]]}}]}}'
        )
        response = client.put(
            url,
            content=body,
            headers={**authenticated_headers, "Content-Type": "application/json"},
        )
        assert response.status_code == 422

    def test_too_many_measurements_is_rejected(self, client, url, authenticated_headers):
        many = [LENGTH] * (MAX_MEASUREMENTS_PER_SERIES + 1)
        assert _put(client, url, authenticated_headers, 0, many).status_code == 422

    def test_limit_is_accepted(self, client, url, authenticated_headers):
        many = [LENGTH] * MAX_MEASUREMENTS_PER_SERIES
        assert _put(client, url, authenticated_headers, 0, many).status_code == 200

    @pytest.mark.parametrize("revision", [-1, "1", 1.5, None])
    def test_invalid_revision_is_rejected(
        self, client, url, authenticated_headers, revision
    ):
        assert _put(client, url, authenticated_headers, revision, []).status_code == 422


class TestAccess:
    def test_requires_authentication(self, client, url):
        assert client.get(url).status_code == 401
        assert _put(client, url, {}, 0, []).status_code == 401

    def test_series_of_another_study_is_not_found(
        self, client, db_session, study, user_with_patient, authenticated_headers
    ):
        other = _make_study(db_session, user_with_patient["patient"].id, "9.2")
        wrong = _url(study.id, other.series[0].id)

        assert client.get(wrong, headers=authenticated_headers).status_code == 404
        assert _put(client, wrong, authenticated_headers, 0, [LENGTH]).status_code == 404

    def test_unknown_series_and_study_are_not_found(
        self, client, study, authenticated_headers
    ):
        assert client.get(_url(study.id, 999999), headers=authenticated_headers).status_code == 404
        assert (
            client.get(_url(999999, study.series[0].id), headers=authenticated_headers).status_code
            == 404
        )

    def test_unrelated_user_is_denied(self, client, db_session, url):
        data = create_test_user_with_patient(db_session)
        headers = create_user_token_headers(data["user"].username)

        assert client.get(url, headers=headers).status_code in (403, 404)
        assert _put(client, url, headers, 0, [LENGTH]).status_code in (403, 404)

    def test_each_user_has_their_own_measurements(
        self, client, db_session, owner, study, url, authenticated_headers
    ):
        _, viewer_headers = share_patient(db_session, owner, study.patient_id, "view")
        _put(client, url, authenticated_headers, 0, [LENGTH])

        assert client.get(url, headers=viewer_headers).json() == {
            "revision": 0,
            "measurements": [],
        }
        saved = _put(client, url, viewer_headers, 0, [ANGLE])
        assert saved.status_code == 200
        assert client.get(url, headers=authenticated_headers).json()["measurements"][0][
            "tool"
        ] == "Length"


class TestCleanup:
    def _save(self, db_session, user_id, series_id):
        db_session.add(
            ImagingSeriesMeasurements(
                user_id=user_id, series_id=series_id, revision=1, measurements=[LENGTH]
            )
        )
        db_session.commit()

    def test_deleting_study_removes_measurements(self, db_session, owner, study):
        self._save(db_session, owner.id, study.series[0].id)

        db_session.delete(study)
        db_session.commit()

        assert db_session.query(ImagingSeriesMeasurements).count() == 0

    def test_deleting_patient_removes_measurements(
        self, db_session, owner, study, user_with_patient
    ):
        self._save(db_session, owner.id, study.series[0].id)

        db_session.delete(patient_crud.get(db_session, id=user_with_patient["patient"].id))
        db_session.commit()

        assert db_session.query(ImagingSeries).count() == 0
        assert db_session.query(ImagingSeriesMeasurements).count() == 0

    def test_deleting_user_removes_their_measurements(self, db_session, owner, study):
        viewer, _ = share_patient(db_session, owner, study.patient_id, "view")
        self._save(db_session, viewer.id, study.series[0].id)
        self._save(db_session, owner.id, study.series[1].id)

        UserDeletionService().delete_user_account(db_session, viewer.id)

        remaining = db_session.query(ImagingSeriesMeasurements).all()
        assert [(m.user_id, m.series_id) for m in remaining] == [
            (owner.id, study.series[1].id)
        ]
