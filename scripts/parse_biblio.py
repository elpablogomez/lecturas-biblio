"""Extrae las fichas bibliográficas y el índice por capítulo desde Bibliografia_Warburton.docx."""

from __future__ import annotations

import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS = {"w": W_NS}

SECTIONS = [
    ("obras-nombradas", "Obras nombradas en los capítulos", "1–58"),
    ("pasajes-sin-titulo", "Lecturas para los pasajes sin título", "59–110"),
    ("arte-y-referencias", "Arte y referencias editoriales", "111–122"),
    ("otros-autores", "Lecturas de otros autores mencionados", "123–158"),
]


def load_relationships(z: zipfile.ZipFile) -> dict[str, str]:
    rels_xml = ET.fromstring(z.read("word/_rels/document.xml.rels"))
    rels: dict[str, str] = {}
    for el in rels_xml:
        rid = el.attrib.get("Id")
        target = el.attrib.get("Target")
        if rid and target and "hyperlink" in el.attrib.get("Type", "").lower():
            rels[rid] = target
    return rels


def extract_para_text_and_links(p: ET.Element, rels: dict[str, str]) -> tuple[str, list[dict[str, str]]]:
    parts: list[str] = []
    links: list[dict[str, str]] = []

    for child in p:
        tag = child.tag.split("}")[-1]
        if tag == "r":
            parts.extend(t.text for t in child.findall(".//w:t", NS) if t.text)
        elif tag == "hyperlink":
            rid = child.attrib.get(f"{{{R_NS}}}id")
            label = "".join(t.text for t in child.findall(".//w:t", NS) if t.text).strip()
            url = rels.get(rid, "") if rid else ""
            if label and url:
                links.append({"label": label, "url": url})
            elif label:
                parts.append(label)

    # Si no se capturaron runs directos (por ejemplo si hay otro contenedor), fallback:
    raw_text = "".join(t.text for t in p.findall(".//w:t", NS) if t.text).strip()
    clean_text = "".join(parts).strip()

    # Quitar separadores colgantes de enlaces al final del párrafo (ej. "  ·  ")
    clean_text = re.sub(r"(?:\s*·\s*)+$", "", clean_text).strip()
    if not clean_text and not links:
        clean_text = raw_text
    return clean_text, links


def get_style(p: ET.Element) -> str:
    p_pr = p.find("w:pPr", NS)
    if p_pr is None:
        return ""
    p_style = p_pr.find("w:pStyle", NS)
    if p_style is None:
        return ""
    return p_style.attrib.get(f"{{{W_NS}}}val", "")


def parse_author_and_chapters(line: str) -> tuple[str, str, list[int]]:
    parts = [part.strip() for part in line.split("·", 1)]
    author = parts[0] if parts else line
    chapters_label = parts[1] if len(parts) > 1 else ""
    chapters = [int(n) for n in re.findall(r"\d+", chapters_label)]
    return author, chapters_label, chapters


def parse_docx(docx_path: Path) -> dict:
    with zipfile.ZipFile(docx_path) as z:
        rels = load_relationships(z)
        doc = ET.fromstring(z.read("word/document.xml"))

    body = doc.find("w:body", NS)
    if body is None:
        raise RuntimeError("No se encontró w:body en document.xml")

    section_map = {title: sid for sid, title, _ in SECTIONS}
    current_section_id = ""
    intro_blocks: list[dict] = []
    entries: list[dict] = []
    chapters: list[dict] = []

    current_entry: dict | None = None
    in_chapters_index = False

    for el in body:
        tag = el.tag.split("}")[-1]
        if tag == "p":
            style = get_style(el)
            text, links = extract_para_text_and_links(el, rels)
            if not text and not links:
                continue

            if style == "Heading1":
                if current_entry:
                    entries.append(current_entry)
                    current_entry = None
                if text == "Índice por capítulo":
                    in_chapters_index = True
                elif text in section_map:
                    current_section_id = section_map[text]
                continue

            if in_chapters_index:
                continue

            if not current_section_id:
                intro_blocks.append({"style": style, "text": text, "links": links})
                continue

            if style == "Entryhead":
                if current_entry:
                    entries.append(current_entry)
                m = re.match(r"^(\d+)\.\s+(.+)$", text)
                if not m:
                    raise ValueError(f"Formato Entryhead inesperado: {text}")
                current_entry = {
                    "id": int(m.group(1)),
                    "title": m.group(2).strip(),
                    "sectionId": current_section_id,
                    "author": "",
                    "chaptersLabel": "",
                    "chapters": [],
                    "citation": "",
                    "note": "",
                    "links": list(links),
                    "_bodyLines": [],
                }
            elif current_entry is not None:
                if not current_entry["author"] and not current_entry["_bodyLines"]:
                    author, ch_label, ch_nums = parse_author_and_chapters(text)
                    current_entry["author"] = author
                    current_entry["chaptersLabel"] = ch_label
                    current_entry["chapters"] = ch_nums
                else:
                    current_entry["_bodyLines"].append(text)
                if links:
                    current_entry["links"].extend(links)

        elif tag == "tbl":
            if current_entry:
                entries.append(current_entry)
                current_entry = None
            rows = el.findall(".//w:tr", NS)
            for r in rows[1:]:
                cells = [
                    "".join(t.text for t in c.findall(".//w:t", NS) if t.text).strip()
                    for c in r.findall(".//w:tc", NS)
                ]
                if len(cells) >= 3 and cells[0].isdigit():
                    entry_ids = [int(n) for n in re.findall(r"\d+", cells[2])]
                    chapters.append(
                        {
                            "number": int(cells[0]),
                            "title": cells[1],
                            "entryIds": entry_ids,
                        }
                    )

    if current_entry:
        entries.append(current_entry)

    for entry in entries:
        lines = entry.pop("_bodyLines")
        if len(lines) == 1:
            entry["citation"] = lines[0]
        elif len(lines) >= 2:
            entry["citation"] = lines[0]
            entry["note"] = " ".join(lines[1:])

    # Deduplicar links por URL conservando orden
    for entry in entries:
        seen_urls: set[str] = set()
        unique_links = []
        for lnk in entry["links"]:
            if lnk["url"] not in seen_urls:
                seen_urls.add(lnk["url"])
                unique_links.append(lnk)
        entry["links"] = unique_links

    title = next((b["text"] for b in intro_blocks if b["style"] == "Title"), "Bibliografía de Warburton")
    subtitle = next((b["text"] for b in intro_blocks if b["style"] == "Subtitle"), "")
    notes = [
        {"text": b["text"], "links": b["links"]}
        for b in intro_blocks
        if b["style"] not in ("Title", "Subtitle", "Navmini")
    ]

    return {
        "meta": {
            "title": title,
            "subtitle": subtitle,
            "notes": notes,
            "totalEntries": len(entries),
            "totalChapters": len(chapters),
        },
        "sections": [
            {"id": sid, "title": stitle, "range": srange}
            for sid, stitle, srange in SECTIONS
        ],
        "chapters": chapters,
        "entries": entries,
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    docx_path = root / "Bibliografia_Warburton.docx"
    out_path = root / "data.json"
    data = parse_docx(docx_path)
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"Generado {out_path.name}: {data['meta']['totalEntries']} fichas, "
        f"{data['meta']['totalChapters']} capítulos, "
        f"{sum(len(e['links']) for e in data['entries'])} enlaces en fichas."
    )


if __name__ == "__main__":
    main()
