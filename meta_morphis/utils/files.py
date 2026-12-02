import json
from pathlib import Path


def write_json(path: Path, data: object) -> None:
    """Writes `data` as JSON, indented, through write_file"""
    write_file(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def write_file(path: Path, text: str) -> None:
    """Writes the whole file under a temporary name first, then swaps it
    in for the old one. A run that stops halfway - killed, or the disk
    full - leaves the old file whole, never a cut-off one. The temporary
    file is removed below when the write fails. One left by a killed run
    is written over by the next write, and export_all removes those in
    the export folder at the start of the next run, as that folder is
    published as it is.
    """
    temp = path.with_name(path.name + ".tmp")
    try:
        temp.write_text(text, encoding="utf-8")
        temp.replace(path)
    finally:
        # Gone already after the swap; after a failed write, don't leave
        # the half-written file to be published
        temp.unlink(missing_ok=True)
