"""local/run_local.py (start.bat): how the local database is launched on Windows."""

import importlib.util
import subprocess
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

RUN_LOCAL = Path(__file__).resolve().parents[2] / "local" / "run_local.py"

DETACHED_PROCESS = 0x00000008
CREATE_NEW_PROCESS_GROUP = 0x00000200
CREATE_NO_WINDOW = 0x08000000


def load_runner() -> ModuleType:
    spec = importlib.util.spec_from_file_location("run_local_under_test", RUN_LOCAL)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def launch_flags(monkeypatch: pytest.MonkeyPatch, *, windows: bool, detach: bool) -> int:
    runner = load_runner()
    seen: dict[str, Any] = {}

    def fake_run(args: list[str], **kwargs: Any) -> subprocess.CompletedProcess[bytes]:
        seen.update(kwargs)
        return subprocess.CompletedProcess(args, 0)

    monkeypatch.setattr(runner, "WIN", windows)
    monkeypatch.setattr(runner.subprocess, "run", fake_run)
    assert runner.pg_run(["pg_ctl", "start"], timeout=5, detach=detach) == (0, "")
    return int(seen["creationflags"])


def test_windows_database_gets_a_hidden_console(monkeypatch: pytest.MonkeyPatch) -> None:
    """pg_ctl starts the server through cmd.exe. If pg_ctl has no console at all, Windows opens a
    new visible one for cmd.exe, and closing that window (or the tab) ends the database: the
    0xC000013A exits in postgres.log. With a hidden console there is no window to close."""
    flags = launch_flags(monkeypatch, windows=True, detach=True)
    assert flags & CREATE_NO_WINDOW
    assert flags & CREATE_NEW_PROCESS_GROUP
    # Windows ignores CREATE_NO_WINDOW when DETACHED_PROCESS is also set.
    assert not flags & DETACHED_PROCESS


def test_other_database_tools_keep_the_default_flags(monkeypatch: pytest.MonkeyPatch) -> None:
    assert launch_flags(monkeypatch, windows=True, detach=False) == 0
    assert launch_flags(monkeypatch, windows=False, detach=True) == 0
