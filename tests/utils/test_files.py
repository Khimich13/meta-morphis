import errno
import json
from pathlib import Path
from typing import Any

import pytest
from pytest import MonkeyPatch

from meta_morphis.utils.files import write_json


def test_write_json_keeps_the_old_file_when_writing_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    path = tmp_path / "pauper.json"
    path.write_text('{"old": true}', encoding="utf-8")
    real_write_text = Path.write_text

    def disk_full(self: Path, text: str, *args: Any, **kwargs: Any) -> int:
        # Half the file gets written, then the disk is full
        real_write_text(self, text[: len(text) // 2], *args, **kwargs)
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr(Path, "write_text", disk_full)
    with pytest.raises(OSError, match="No space left"):
        write_json(path, {"format": "pauper", "cards": []})

    assert json.loads(path.read_text(encoding="utf-8")) == {"old": True}
    # Nor is the half-written file left behind to be published
    assert list(tmp_path.iterdir()) == [path]
