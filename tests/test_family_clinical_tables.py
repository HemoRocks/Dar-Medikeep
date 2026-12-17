"""FAMILY: synthetic clinic and ambulatory-monitor reports, no patient data."""

from io import BytesIO

from reportlab.pdfgen.canvas import Canvas

from app.family.clinical_tables import abpm_report
from app.family.lab_import import normalize
from app.family.lab_reader import read_report
from app.models.labs import LabResult


def clinic_pdf(*pages):
    buffer = BytesIO()
    pdf = Canvas(buffer)
    for date, rows in pages:
        pdf.setFont("Helvetica", 9)
        pdf.drawString(20, 780, "GMCClinics")
        for line, cells in enumerate(rows):
            for x, value in cells:
                pdf.drawString(x, 715 - line * 15, value)
        pdf.drawString(20, 120, "Collected on : " + date)
        pdf.drawString(20, 100, "Printed on : 27-11-2025")
        pdf.showPage()
    pdf.save()
    return buffer.getvalue()


HEADER = [(20, "Lab Test Name"), (190, "Test Result"), (280, "Units"),
          (375, "Reference Range"), (510, "Method")]


def test_collection_dates_flags_units_and_wrapped_reference():
    data = clinic_pdf(
        ("04-03-2025", [
            HEADER,
            [(20, "Ferrittin"), (190, "7.2"), (218, "L"), (280, "ng/mL"),
             (375, "Low <10"), (510, "CLIA")],
            [(375, "Typical: 10 - 90"), (510, "Assay")],
            [(375, ".5")],
            [(20, "Sample Type : Serum")],
        ]),
        ("06-03-2025", [
            HEADER,
            [(20, "Enzyme"), (190, "42"), (218, "H"), (280, "U/g Hb"), (375, "<35")],
            [(20, "(XYZ)")],
        ]),
    )
    report = read_report(data, use_ocr=False)
    assert report["report_date"] is None
    first, second = report["results"]
    assert (first.test_name, first.test_date, first.flag) == ("Ferritin", "2025-03-04", "low")
    assert first.reference_range == "Low <10 Typical: 10 - 90.5"
    assert (second.test_name, second.test_date) == ("Enzyme (XYZ)", "2025-03-06")
    assert (second.unit, second.flag, second.value) == ("U/g Hb", "high", 42)


def test_smear_keeps_prose_and_differential_but_excludes_headings():
    data = clinic_pdf(("15-01-2025", [
        [(20, "Test Name"), (250, "Result")],
        [(20, "BLOOD SMEAR"), (250, "DIFFERENTIAL COUNT")],
        [(20, "Red Cell Morphology"), (250, "First observation.")],
        [(250, "Second observation.")],
        [(20, "WBCs"), (250, "Neutrophils 60%, Lymphocytes 40%")],
        [(20, "Impression"), (250, "Impression Impression See comment")],
        [(20, "Sample Type : Blood")],
    ]))
    rows = read_report(data, use_ocr=False)["results"]
    assert len(rows) == 5
    assert normalize(rows[0])["textual_value"] == "First observation. Second observation."
    assert [(r.test_name, r.value, r.unit) for r in rows[1:3]] == [
        ("Neutrophils", 60, "%"), ("Lymphocytes", 40, "%"),
    ]
    assert rows[-1].qualitative_value == "See comment"


def test_abpm_requires_named_columns_and_complete_values():
    data = abpm_report([
        "ABPM REPORT Created 03/03/2025\nStart: 01/03/2025 15:00",
        "Mean 12 34 56 78 90 99\nStatistics\nAll Systole Diastole MAP PP Pulse Double\n"
        "Mean 99 66 77 33 80 7920\nMax 100 90\nHypertension 130 80",
    ])
    assert data["report_date"] == "2025-03-01"
    assert len(data["results"]) == 6
    assert data["results"][4].value == 80
    assert data["results"][4].unit == "bpm"
    assert abpm_report(["Mean 12 34 56 78 90 99"]) is None


def test_abpm_preview_and_save_as_unclassified_cardiology(
    client, user_token_headers, test_patient, db_session
):
    data = clinic_pdf(("03-02-2025", [
        [(20, "ABPM REPORT")],
        [(20, "Start: 01/02/2025 09:00")],
        [(20, "Statistics")],
        [(20, "Active period Systole Diastole MAP PP Pulse Double")],
        [(20, "Mean 120 80 93 40 60 7200")],
    ]))
    response = client.post(
        "/api/v1/family/lab-import/read", headers=user_token_headers,
        files={"file": ("example.pdf", data, "application/pdf")},
        data={"patient_id": test_patient.id},
    )
    assert response.status_code == 200
    report, = response.json()["reports"]
    assert report["summary"]["normal_count"] == 0
    assert report["summary"]["unclassified_count"] == 6
    assert report["date"] == "2025-02-01"
    saved = client.post(
        "/api/v1/family/lab-import/save", headers=user_token_headers,
        json={"patient_id": test_patient.id, "test_name": report["title"],
              "completed_date": report["date"], "components": report["components"]},
    )
    assert saved.status_code == 201
    assert saved.json()["saved"] == 6
    record = db_session.get(LabResult, saved.json()["lab_result_id"])
    assert record.test_category == "cardiology"
    assert record.labs_result is None
