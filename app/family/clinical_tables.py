"""FAMILY: printed GMC laboratory tables and EasyABPM summary statistics."""

import re
from datetime import datetime

from app.services.lab_parsers.base_parser import LabTestResult


def _day(text, pattern):
    match = re.search(pattern, text, re.I)
    if match:
        try:
            return datetime.strptime(match[1].replace("/", "-"), "%d-%m-%Y").date().isoformat()
        except ValueError:
            pass
    return None


def _lines(words):
    # Result flags are slightly raised. Keep them with their own measurement,
    # without merging the closely spaced lines of microscopy notes.
    row = []
    for word in sorted(words, key=lambda w: w["top"]):
        if row and word["top"] - row[0]["top"] > 5:
            yield sorted(row, key=lambda w: w["x0"])
            row = []
        row.append(word)
    if row:
        yield sorted(row, key=lambda w: w["x0"])


def _cells(row, starts):
    cells = [[] for _ in starts]
    for word in row:
        index = sum(word["x0"] >= x - 2 for x in starts[1:])
        cells[index].append(word["text"])
    return [" ".join(cell) for cell in cells]


def _smear(rows, starts, day):
    findings = []
    for row in rows:
        label, text = _cells(row, starts)
        if label.lower().startswith(("sample type", "remarks", "note:")):
            break
        if "BLOOD SMEAR" in label.upper():
            continue  # The section title spans both columns.
        if label and text:
            if label.lower() == "impression":
                text = re.sub(r"^(?:Impression\s+)+", "", text, flags=re.I)
            findings.append([label, text])
        elif not label and text and findings:
            findings[-1][1] += " " + text

    results = []
    for label, text in findings:
        if label.upper() in {"WBC", "WBCS"}:
            for name, value in re.findall(
                r"\b(Neutrophils|Lymphocytes|Monocytes|Eosinophils|Basophils)\s+(\d+(?:\.\d+)?)%",
                text, re.I,
            ):
                if float(value) <= 100:
                    results.append(LabTestResult(name, float(value), "%", test_date=day))
        # Retain the narrative verbatim even when it also contains a differential.
        results.append(LabTestResult(label, None, qualitative_value=text, test_date=day))
    return results


def gmc_page(page, text):
    """Use printed column positions. Text spacing alone loses long names and units."""
    if not re.search(r"GMC\s*Clinics", text, re.I) or "Test Name" not in text:
        return None
    day = _day(text, r"Collected\s+on\s*:\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4})")
    rows = _lines(page.extract_words())
    for row in rows:
        header = " ".join(w["text"] for w in row)
        if header == "Test Name Result" and "BLOOD SMEAR" in text.upper():
            return _smear(rows, [row[0]["x0"], row[-1]["x0"]], day)
        if header == "Lab Test Name Test Result Units Reference Range Method":
            starts = [row[i]["x0"] for i in (0, 3, 5, 6, 8)]
            break
    else:
        return None

    results = []
    current = None
    for row in rows:
        name, raw, unit, ref, _ = _cells(row, starts)
        if "Collected on" in " ".join(w["text"] for w in row):
            break
        match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*([HL]?)", raw)
        if name and match and unit:
            name = {"Total Protien": "Total Protein", "Ferrittin": "Ferritin"}.get(name, name)
            current = LabTestResult(
                name, float(match[1]), unit, ref,
                flag={"H": "high", "L": "low"}.get(match[2], ""), test_date=day,
            )
            results.append(current)
        elif current and not raw and not unit:
            if re.fullmatch(r"\([A-Za-z0-9/ -]+\)", name):
                current.test_name += " " + name
            elif name:
                current = None
            elif ref:
                # A decimal can wrap across two lines in the reference column.
                separator = "" if ref.startswith(".") else " "
                current.reference_range += separator + ref
        else:
            current = None
    return results


_ABPM_FIELDS = (
    ("systolic", "mmHg"), ("diastolic", "mmHg"), ("MAP", "mmHg"),
    ("pulse pressure", "mmHg"), ("pulse", "bpm"), ("double product", "mmHg·bpm"),
)


def abpm_report(pages):
    """Read only labelled statistics, never infer individual readings from a graph."""
    if not pages or not re.search(r"\bABPM\s+REPORT\b", pages[0], re.I):
        return None
    day = _day(pages[0], r"\bStart:\s*(\d{1,2}/\d{1,2}/\d{4})")
    results = []
    period = None
    for line in "\n".join(pages).splitlines():
        line = " ".join(line.split())
        if line == "Statistics":
            period = None
        match = re.fullmatch(r"(All|Active period|Passive period) Systole Diastole MAP PP Pulse Double", line)
        if match:
            period = match[1]
        elif period and re.fullmatch(r"(Mean|Min|Max|SD)(?: \d+(?:\.\d+)?){6}", line):
            stat, *values = line.split()
            for (field, unit), value in zip(_ABPM_FIELDS, values):
                results.append(LabTestResult(
                    f"ABPM {period} {stat} {field}", float(value), unit, test_date=day,
                ))
    return {"results": results, "lab_name": None, "report_date": day}
