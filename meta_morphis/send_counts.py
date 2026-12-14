"""Counts Magic Online's decklists on this computer and sends the counts
to GitHub, for the daily run there to publish: mtgo.com doesn't answer
GitHub's servers (issue #85). A scheduled task on a home computer runs
it once a day:

    uv run python -m meta_morphis.send_counts

It downloads the new events from mtgo.com and counts each format's decks
- see meta/decklists.py - saving each count in COUNTS_DIR, as the export
does. Then it replaces the COUNTS_BRANCH branch of this repo with one
commit of those files and no history: the numbers the app shows anyway,
and no decklists. Last, it starts the Deploy workflow, so the app gets
the new counts at once rather than at the next daily run.
"""

import logging
import subprocess
import sys
from datetime import date
from pathlib import Path

from meta_morphis import config
from meta_morphis.meta.decklists import count_meta_cards
from meta_morphis.meta.saved_count import read_count, save_count

log = logging.getLogger(__name__)

# The workflow that publishes the app - see .github/workflows/deploy.yml
DEPLOY_WORKFLOW = "deploy.yml"


def count_formats(counts_dir: Path) -> list[str]:
    """Counts each of DECKLIST_FORMATS and saves its count in
    `counts_dir`. The formats that could not be counted, which keep
    their last count."""
    failed: list[str] = []
    for format_name in config.DECKLIST_FORMATS:
        count = count_meta_cards(format_name)
        if count is None or not count.cards:
            # Why was logged by count_meta_cards
            log.warning(f"Could not count the {format_name} decks")
            failed.append(format_name)
            continue
        save_count(counts_dir, format_name, count)
    return failed


def send(
    counts_dir: Path, repo: Path = config.PROJECT_ROOT, remote: str = "origin"
) -> str:
    """Replaces the COUNTS_BRANCH branch of `remote` with one commit of
    the counts of DECKLIST_FORMATS in `counts_dir`, and returns its id.
    The commit is made from those files alone, in `repo`'s object store:
    the files, branches and index of `repo` are left as they are."""
    files = [
        counts_dir / f"{name}.json"
        for name in config.DECKLIST_FORMATS
        if (counts_dir / f"{name}.json").exists()
    ]
    if not files:
        raise RuntimeError(f"No count to send in {counts_dir}")
    entries = [
        f"100644 blob {_git(repo, 'hash-object', '-w', str(file.resolve()))}\t{file.name}"
        for file in files
    ]
    tree = _git(repo, "mktree", text="\n".join(entries) + "\n")
    commit = _git(repo, "commit-tree", tree, "-m", _message(counts_dir))
    _git(
        repo,
        "push",
        "--force",
        "--quiet",
        remote,
        f"{commit}:refs/heads/{config.COUNTS_BRANCH}",
    )
    return commit


def _message(counts_dir: Path) -> str:
    """The commit's message: "Count Magic Online's decklists to
    2026-12-14", the newest day of decks counted"""
    days = [
        date.fromisoformat(count.decks_to)
        for name in config.DECKLIST_FORMATS
        if (count := read_count(counts_dir, name)) and count.decks_to
    ]
    to = f" to {max(days)}" if days else ""
    return f"Count Magic Online's decklists{to}"


def _git(repo: Path, *args: str, text: str | None = None) -> str:
    """Runs git in `repo`, with `text` as its input; its output"""
    done = subprocess.run(
        ["git", "-C", str(repo), *args],
        input=text,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.strip()


def start_deploy() -> None:
    """Starts the Deploy workflow on main, with the GitHub CLI's login"""
    subprocess.run(
        ["gh", "workflow", "run", DEPLOY_WORKFLOW, "--ref", "main"],
        cwd=config.PROJECT_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )


def main() -> int:
    """Exit code 1 if a format could not be counted, or nothing could be
    sent. What could be counted is still sent."""
    # With the time: a scheduled task's log is read days later
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    failed = count_formats(config.COUNTS_DIR)
    if len(failed) == len(config.DECKLIST_FORMATS):
        log.error("No format could be counted - nothing was sent")
        return 1
    try:
        commit = send(config.COUNTS_DIR)
    except (subprocess.CalledProcessError, OSError, RuntimeError) as e:
        stderr = getattr(e, "stderr", None) or ""
        log.error(f"Could not send the counts ({e}) {stderr}".strip())
        return 1
    log.info(f"Sent the counts to the {config.COUNTS_BRANCH} branch ({commit[:7]})")
    try:
        start_deploy()
    except (subprocess.CalledProcessError, OSError) as e:
        stderr = getattr(e, "stderr", None) or ""
        # The next daily run publishes them all the same
        log.warning(f"Could not start the Deploy workflow ({e}) {stderr}".strip())
    else:
        log.info("Started the Deploy workflow")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
