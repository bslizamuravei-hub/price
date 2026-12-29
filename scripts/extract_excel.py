#!/usr/bin/env python3
"""Extract the account-62 counterparty balances from the supplied XLSX file.

The workbook uses the 1C turnover-and-balance report layout: column B contains
an account or counterparty name and columns C..H contain debit/credit amounts.
Only Python's standard library is required so the extraction is reproducible in
CI and on a fresh Windows machine.
"""

from __future__ import annotations

import json
import re
import sys
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS = {"m": MAIN_NS, "r": REL_NS}
ACCOUNT_RE = re.compile(r"^62(?:\.\d+)?$")


def text_of(element: ET.Element) -> str:
    return "".join(node.text or "" for node in element.iter(f"{{{MAIN_NS}}}t"))


def number(value: str) -> float:
    if value is None or value == "":
        return 0.0
    try:
        return round(float(value), 2)
    except (TypeError, ValueError):
        return 0.0


def read_workbook(path: Path) -> dict:
    with zipfile.ZipFile(path) as archive:
        shared_strings: list[str] = []
        shared_name = next(
            (name for name in archive.namelist() if name.lower() == "xl/sharedstrings.xml"),
            None,
        )
        if shared_name:
            shared_root = ET.fromstring(archive.read(shared_name))
            shared_strings = [text_of(item) for item in shared_root.findall("m:si", NS)]

        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {rel.attrib["Id"]: rel.attrib["Target"] for rel in relationships}
        sheets = workbook.find("m:sheets", NS)
        if sheets is None:
            raise ValueError("Workbook has no sheets")
        sheet = sheets[0]
        target = targets[sheet.attrib[f"{{{REL_NS}}}id"]]
        if not target.startswith("xl/"):
            target = "xl/" + target.lstrip("/")
        sheet_root = ET.fromstring(archive.read(target))

        rows: list[dict[str, str]] = []
        for row in sheet_root.findall(".//m:sheetData/m:row", NS):
            values: dict[str, str] = {}
            for cell in row.findall("m:c", NS):
                reference = cell.attrib.get("r", "")
                match = re.match(r"[A-Z]+", reference)
                if not match:
                    continue
                column = match.group(0)
                cell_type = cell.attrib.get("t")
                value_node = cell.find("m:v", NS)
                inline_node = cell.find("m:is", NS)
                if cell_type == "s" and value_node is not None:
                    value = shared_strings[int(value_node.text or "0")]
                elif cell_type == "inlineStr" and inline_node is not None:
                    value = text_of(inline_node)
                elif value_node is not None:
                    value = value_node.text or ""
                else:
                    value = ""
                values[column] = value
            rows.append({"row": int(row.attrib["r"]), "values": values})

        organization = ""
        period = ""
        for item in rows:
            for value in item["values"].values():
                if "Общество с ограниченной ответственностью" in value:
                    organization = value.strip()
                if value.strip().startswith("Период:"):
                    period = value.strip()

        records = []
        current_account = ""
        for item in rows:
            row_number = item["row"]
            values = item["values"]
            name = values.get("B", "").strip()
            if ACCOUNT_RE.match(name):
                current_account = name
                continue
            if not current_account or not name or name == "Итого" or name == "Субконто":
                continue
            # The report has one counterparty row per account. Keep rows with
            # activity as well as rows with a closing balance so imports are
            # lossless; the UI separates debts from advances.
            record = {
                "id": f"{current_account}-{row_number}",
                "name": name,
                "account": current_account,
                "sourceRow": row_number,
                "openingDebit": number(values.get("C", "")),
                "openingCredit": number(values.get("D", "")),
                "turnoverDebit": number(values.get("E", "")),
                "turnoverCredit": number(values.get("F", "")),
                "endingDebit": number(values.get("G", "")),
                "endingCredit": number(values.get("H", "")),
                "shipmentDate": "",
                "paymentDays": "",
                "dueDate": "",
                "note": "",
                "paidAmount": 0,
                "payments": [],
            }
            records.append(record)

        return {
            "version": 1,
            "source": path.name,
            "organization": organization,
            "period": period,
            "records": records,
        }


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "Desktop.xlsx"
    data = read_workbook(source)
    output_dir = root / "app" / "data"
    output_dir.mkdir(parents=True, exist_ok=True)
    json_text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    (output_dir / "register.json").write_text(json_text, encoding="utf-8")
    # A JavaScript global also lets the HTML GUI be opened directly in a browser
    # without a server; Electron uses the JSON file in the main process.
    js_text = "window.__REGISTER_INITIAL_DATA__ = " + json.dumps(data, ensure_ascii=False) + ";\n"
    (output_dir / "register.js").write_text(js_text, encoding="utf-8")
    debts = sum(max(record["endingDebit"], 0) for record in data["records"])
    advances = sum(max(record["endingCredit"], 0) for record in data["records"])
    print(f"Extracted {len(data['records'])} counterparty rows")
    print(f"Debit balances: {debts:.2f}; credit balances: {advances:.2f}")
    print(f"Period: {data['period']}")


if __name__ == "__main__":
    main()
