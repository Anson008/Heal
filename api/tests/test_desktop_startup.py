import threading
from types import SimpleNamespace

from desktop import app as desktop
import config
from service import bundles


def test_model_loading_reports_completed_bundles(models):
    progress = []

    assert bundles.load(models, lambda loaded, total: progress.append((loaded, total))) == [
        "MHLTH"
    ]
    assert progress == [(0, 1), (1, 1)]


def test_startup_serves_only_after_models_are_ready(models, tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("workspace", encoding="utf-8")
    monkeypatch.setattr(desktop, "WEB_DIR", tmp_path)
    monkeypatch.setattr(config.settings, "models_dir", models)
    startup = desktop.Startup()
    progress = []
    original = startup.model_progress

    def record_progress(loaded, total):
        progress.append((loaded, total, startup.status()["state"]))
        original(loaded, total)

    startup.model_progress = record_progress
    try:
        startup.run()
        assert startup.status()["state"] == "ready"
        assert progress == [(0, 1, "starting"), (1, 1, "starting")]
        assert startup.status()["url"].startswith("http://127.0.0.1:")
    finally:
        startup.close()


def test_startup_failure_is_visible(tmp_path, monkeypatch):
    monkeypatch.setattr(desktop, "WEB_DIR", tmp_path)
    startup = desktop.Startup()

    startup.run()

    assert startup.status()["state"] == "error"
    assert "Web build not found" in startup.status()["message"]


def test_model_loading_failure_is_visible(tmp_path, monkeypatch):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("workspace", encoding="utf-8")
    monkeypatch.setattr(desktop, "WEB_DIR", web)
    monkeypatch.setattr(config.settings, "models_dir", tmp_path / "missing-models")
    startup = desktop.Startup()
    try:
        startup.run()
        assert startup.status()["state"] == "error"
        assert "No model directory" in startup.status()["message"]
    finally:
        startup.close()


def test_timeout_stops_server_and_cannot_turn_into_success():
    startup = desktop.Startup(timeout=0)
    startup.server = SimpleNamespace(should_exit=False)

    assert startup.status()["state"] == "error"
    startup.report("Loading prediction models")
    assert "timed out" in startup.status()["message"]
    assert startup.cancelled.is_set()
    assert startup.server.should_exit


def test_closing_during_initialization_prevents_server_start(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("workspace", encoding="utf-8")
    monkeypatch.setattr(desktop, "WEB_DIR", tmp_path)
    startup = desktop.Startup()
    entered = threading.Event()
    release = threading.Event()

    def build_app(_startup):
        entered.set()
        assert release.wait(10)
        return lambda scope, receive, send: None

    monkeypatch.setattr(desktop, "build_app", build_app)

    worker = threading.Thread(target=startup.run)
    worker.start()
    try:
        assert entered.wait(10)
        startup.close()
    finally:
        release.set()
        worker.join(timeout=10)

    assert not worker.is_alive()
    assert startup.server_thread is None
