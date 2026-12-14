import subprocess
from datetime import date
from pathlib import Path

import pytest
from pytest import MonkeyPatch

from meta_morphis import config, send_counts
from meta_morphis.meta.decklists import DeckCount
from meta_morphis.meta.saved_count import read_count, save_count
from meta_morphis.models.meta import MetaEntry
from meta_morphis.send_counts import count_formats, main, send


def _git(repo: Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True
    )
    return done.stdout.strip()


def _count(name: str, day: str = "2026-12-14") -> DeckCount:
    return DeckCount([MetaEntry(name, 1, 50.0, 4.0)], date.fromisoformat(day))


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: MonkeyPatch) -> Path:
    """A repo with one commit of its own, and an empty remote, "origin",
    at tmp_path/remote.git"""
    # Git as on a machine with no settings of its own, and someone to
    # make the commits
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(tmp_path / "no-gitconfig"))
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    for who in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{who}_NAME", "Someone")
        monkeypatch.setenv(f"GIT_{who}_EMAIL", "someone@example.com")
    remote = tmp_path / "remote.git"
    _git(tmp_path, "init", "--quiet", "--bare", str(remote))
    repo = tmp_path / "repo"
    _git(tmp_path, "init", "--quiet", "--initial-branch=main", str(repo))
    (repo / "README.md").write_text("A file of the repo's own")
    _git(repo, "add", "README.md")
    _git(repo, "commit", "--quiet", "-m", "First")
    _git(repo, "remote", "add", "origin", str(remote))
    return repo


def test_sends_one_commit_of_the_decklist_formats_counts(
    tmp_path: Path, repo: Path
) -> None:
    counts = tmp_path / "counts"
    save_count(counts, "pauper", _count("Hydroblast"))
    save_count(counts, "modern", _count("Consign to Memory", "2026-12-13"))
    # Ranked from Scryfall's data on GitHub too
    save_count(counts, "commander", _count("Sol Ring"))
    remote = tmp_path / "remote.git"

    commit = send(counts, repo)

    assert _git(remote, "rev-parse", "counts") == commit
    assert _git(remote, "ls-tree", "--name-only", "counts").split() == [
        "modern.json",
        "pauper.json",
    ]
    assert _git(remote, "show", "counts:pauper.json") == (
        (counts / "pauper.json").read_text().strip()
    )
    assert _git(remote, "log", "-1", "--format=%s", "counts") == (
        "Count Magic Online's decklists to 2026-12-14"
    )
    # The repo's own branch and files are left as they are
    assert _git(repo, "status", "--porcelain") == ""
    assert _git(repo, "branch", "--format=%(refname:short)") == "main"
    assert _git(repo, "rev-list", "--count", "main") == "1"


def test_a_new_send_replaces_the_last(tmp_path: Path, repo: Path) -> None:
    counts = tmp_path / "counts"
    save_count(counts, "pauper", _count("Hydroblast"))
    send(counts, repo)
    save_count(counts, "pauper", _count("Pyroblast", "2026-12-15"))

    send(counts, repo)

    remote = tmp_path / "remote.git"
    # No history: one commit, with no parent
    assert _git(remote, "rev-list", "--count", "counts") == "1"
    assert "Pyroblast" in _git(remote, "show", "counts:pauper.json")


def test_sends_from_a_counts_folder_named_from_here(
    tmp_path: Path, repo: Path, monkeypatch: MonkeyPatch
) -> None:
    save_count(tmp_path / "counts", "pauper", _count("Hydroblast"))
    monkeypatch.chdir(tmp_path)

    send(Path("counts"), repo)

    assert _git(tmp_path / "remote.git", "ls-tree", "--name-only", "counts") == (
        "pauper.json"
    )


def test_sends_nothing_with_no_count(tmp_path: Path, repo: Path) -> None:
    with pytest.raises(RuntimeError, match="No count to send"):
        send(tmp_path / "counts", repo)


def test_counts_each_decklist_format(tmp_path: Path, monkeypatch: MonkeyPatch) -> None:
    asked: list[str] = []

    def fake_count(format_name: str) -> DeckCount | None:
        asked.append(format_name)
        return None if format_name == "modern" else _count(f"{format_name} card")

    monkeypatch.setattr(send_counts, "count_meta_cards", fake_count)
    save_count(tmp_path, "modern", _count("Last Modern Card", "2026-11-29"))

    failed = count_formats(tmp_path)

    assert asked == config.DECKLIST_FORMATS
    assert failed == ["modern"]
    pauper = read_count(tmp_path, "pauper")
    assert pauper is not None
    assert [m.name for m in pauper.cards] == ["pauper card"]
    # The one that failed keeps its last count
    modern = read_count(tmp_path, "modern")
    assert modern is not None
    assert [m.name for m in modern.cards] == ["Last Modern Card"]


class Sent:
    """What main sent and started, with send and start_deploy faked"""

    def __init__(self, monkeypatch: MonkeyPatch, deploy_fails: bool = False) -> None:
        self.sends = 0
        self.deploys = 0

        def fake_send(counts_dir: Path) -> str:
            self.sends += 1
            return "0123456789"

        def fake_deploy() -> None:
            self.deploys += 1
            if deploy_fails:
                raise subprocess.CalledProcessError(1, "gh", stderr="no login")

        monkeypatch.setattr(send_counts, "send", fake_send)
        monkeypatch.setattr(send_counts, "start_deploy", fake_deploy)


def _counted(monkeypatch: MonkeyPatch, *failing: str) -> None:
    monkeypatch.setattr(
        send_counts,
        "count_meta_cards",
        lambda name: None if name in failing else _count(f"{name} card"),
    )


def test_main_sends_the_counts_and_starts_the_deploy(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "COUNTS_DIR", tmp_path)
    _counted(monkeypatch)
    sent = Sent(monkeypatch)

    assert main() == 0
    assert (sent.sends, sent.deploys) == (1, 1)


def test_main_sends_what_was_counted_and_fails(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "COUNTS_DIR", tmp_path)
    _counted(monkeypatch, "premodern")
    sent = Sent(monkeypatch)

    assert main() == 1
    assert (sent.sends, sent.deploys) == (1, 1)


def test_main_sends_nothing_when_nothing_was_counted(
    tmp_path: Path, monkeypatch: MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "COUNTS_DIR", tmp_path)
    _counted(monkeypatch, *config.DECKLIST_FORMATS)
    sent = Sent(monkeypatch)

    assert main() == 1
    assert (sent.sends, sent.deploys) == (0, 0)


def test_a_deploy_that_fails_to_start_still_sends(
    tmp_path: Path, monkeypatch: MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(config, "COUNTS_DIR", tmp_path)
    _counted(monkeypatch)
    sent = Sent(monkeypatch, deploy_fails=True)

    assert main() == 0
    assert sent.sends == 1
    assert "Could not start the Deploy workflow" in caplog.text
    assert "no login" in caplog.text
