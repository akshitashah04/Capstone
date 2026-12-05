from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
import json
import os
from pathlib import Path
import shutil
import subprocess
import threading
from typing import Any

# Browser release used for catalog, model configuration, and ranking parity.
FRONTEND_COMMIT = "436bbff91d0c9b8f138ae4193ddf695491501319"
REPOSITORY = "https://github.com/akshitashah04/Capstone.git"
ROOT = Path("/tmp/violet-library-mcp")
FRONTEND = ROOT / "violet-library" / "frontend"
ENGINE = Path(__file__).with_name("engine.mjs")


def prepare_runtime() -> Path:
    """Fetch only the frontend into the remote Space and install its pinned Node packages."""
    ready = ROOT / ".ready"
    if not ready.exists() or ready.read_text() != FRONTEND_COMMIT:
        if ROOT.exists():
            shutil.rmtree(ROOT)
        ROOT.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["git", "clone", "--depth=1", "--filter=blob:none", "--sparse", REPOSITORY, str(ROOT)],
            check=True,
            stdout=subprocess.DEVNULL,
            timeout=300,
        )
        subprocess.run(
            ["git", "-C", str(ROOT), "sparse-checkout", "set", "violet-library/frontend"],
            check=True,
            stdout=subprocess.DEVNULL,
            timeout=300,
        )
        subprocess.run(
            ["git", "-C", str(ROOT), "fetch", "--depth=1", "origin", FRONTEND_COMMIT],
            check=True,
            stdout=subprocess.DEVNULL,
            timeout=300,
        )
        subprocess.run(
            ["git", "-C", str(ROOT), "checkout", "--detach", "FETCH_HEAD"],
            check=True,
            stdout=subprocess.DEVNULL,
            timeout=300,
        )
        subprocess.run(
            ["npm", "ci", "--no-audit", "--no-fund"],
            cwd=FRONTEND,
            check=True,
            stdout=subprocess.DEVNULL,
            timeout=300,
        )
        ready.write_text(FRONTEND_COMMIT)
    target = FRONTEND / "mcp-engine.mjs"
    shutil.copyfile(ENGINE, target)
    return target


class NodeSearchEngine:
    """Serialize calls to the same pinned TypeScript search pipeline used by the website."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._process: subprocess.Popen[str] | None = None

    def _start(self) -> None:
        target = prepare_runtime()
        self._process = subprocess.Popen(
            ["node", str(target)],
            cwd=FRONTEND,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            bufsize=1,
            env={**os.environ, "HF_HOME": "/tmp/violet-library-hf-cache"},
        )

    def search(self, **kwargs: Any) -> list[dict[str, Any]]:
        with self._lock:
            if self._process is None or self._process.poll() is not None:
                self._start()
            assert self._process and self._process.stdin and self._process.stdout
            self._process.stdin.write(json.dumps(kwargs, ensure_ascii=False) + "\n")
            self._process.stdin.flush()
            def read_result() -> list[dict[str, Any]]:
                for _ in range(50):
                    line = self._process.stdout.readline()
                    if not line:
                        raise RuntimeError("The semantic model process stopped.")
                    if line.startswith("__RESULT__"):
                        payload = json.loads(line[len("__RESULT__"):])
                        if "error" in payload:
                            raise RuntimeError(payload["error"])
                        return payload["results"]
                raise RuntimeError("The semantic model returned an invalid response.")

            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(read_result)
                try:
                    return future.result(timeout=120)
                except FutureTimeout as error:
                    self._process.kill()
                    self._process.wait(timeout=10)
                    self._process = None
                    raise RuntimeError("Semantic search timed out; please retry.") from error
