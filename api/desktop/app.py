"""Standalone desktop entry point: FastAPI on localhost inside a native window."""

import os
import socket
import sys
import threading
import time
import traceback
import urllib.request
import webbrowser
from contextlib import asynccontextmanager
from pathlib import Path

from platformdirs import user_config_dir, user_log_dir

APP_NAME = "HEALTool"
FROZEN = getattr(sys, "frozen", False)
API_DIR = Path(__file__).resolve().parent.parent
# PyInstaller unpacks bundled data into _MEIPASS; in development the models
# live in api/ and the UI build in ../web/dist.
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", API_DIR))

if not FROZEN:
    sys.path.insert(0, str(API_DIR / "src"))


def _redirect_output() -> None:
    """A windowed build has no console, so stdout/stderr are None."""
    if sys.stdout is not None and sys.stderr is not None:
        return

    log_dir = Path(user_log_dir(APP_NAME, appauthor=False))
    log_dir.mkdir(parents=True, exist_ok=True)
    stream = open(log_dir / "heal-tool.log", "a", buffering=1, encoding="utf-8")
    sys.stdout = sys.stdout or stream
    sys.stderr = sys.stderr or stream


_redirect_output()

# Settings are read when `config` is first imported, so set them before that.
os.environ.setdefault("MODELS_DIR", str(BUNDLE_DIR / "models"))
os.environ["DOWNLOAD_MODELS"] = "false"

from app_settings import get_tutorial_on_launch, set_tutorial_on_launch  # noqa: E402

DEFAULT_WEB_DIR = BUNDLE_DIR / "web" if FROZEN else API_DIR.parent / "web" / "dist"
WEB_DIR = Path(os.environ.get("WEB_DIST_DIR", DEFAULT_WEB_DIR))
SPLASH_PATH = BUNDLE_DIR / "desktop" / "splash.html"
SETTINGS_PATH = Path(user_config_dir(APP_NAME, appauthor=False)) / "settings.json"
LOG_PATH = Path(user_log_dir(APP_NAME, appauthor=False)) / "heal-tool.log"


def build_app(startup):
    from fastapi import FastAPI
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles
    from starlette.exceptions import HTTPException as StarletteHTTPException

    from service.main import app as api_app

    class SpaFiles(StaticFiles):
        async def get_response(self, path, scope):
            try:
                return await super().get_response(path, scope)
            except StarletteHTTPException as exc:
                if exc.status_code != 404:
                    raise
                return FileResponse(WEB_DIR / "index.html")

    @asynccontextmanager
    async def lifespan(app):
        try:
            async with api_app.router.lifespan_context(app):
                yield
        except Exception as exc:
            traceback.print_exc()
            startup.fail(f"Could not initialize the prediction service: {exc}")
            raise

    # The API keeps the /api prefix the web client already uses, so the UI
    # needs no changes to its request paths.
    # Mount does not run a sub-app's lifespan, so reuse it here to load models.
    app = FastAPI(
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.model_load_progress = startup.model_progress
    # Mount already supplies the /api root path; the service's own setting is
    # for the nginx proxy and would double it.
    api_app.root_path = ""
    app.mount("/api", api_app)
    app.mount("/", SpaFiles(directory=WEB_DIR, html=True), name="web")
    return app


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Api:
    """Exposed to the page as window.pywebview.api."""

    def __init__(self, startup):
        self._startup = startup

    def get_startup_status(self) -> dict:
        return self._startup.status()

    def get_tutorial_on_launch(self) -> bool:
        return get_tutorial_on_launch(SETTINGS_PATH)

    def set_tutorial_on_launch(self, enabled: bool) -> None:
        set_tutorial_on_launch(SETTINGS_PATH, enabled)

    def open_external(self, url: str) -> None:
        if url.startswith(("http://", "https://")):
            webbrowser.open(url)


# Sends target=_blank and off-site links to the system browser instead of a
# second webview window.
LINK_HANDLER = """
document.addEventListener('click', (event) => {
  const link = event.target.closest && event.target.closest('a[href]');
  if (!link) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) {
    event.preventDefault();
    window.pywebview.api.open_external(url.href);
  }
}, true);
"""


def wait_until_ready(
    url: str, thread: threading.Thread, cancelled: threading.Event, timeout: float
) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if cancelled.is_set():
            return False
        if not thread.is_alive():
            raise RuntimeError("The local server stopped unexpectedly.")
        try:
            with urllib.request.urlopen(f"{url}/api/health", timeout=2):
                return True
        except OSError:
            cancelled.wait(0.2)
    raise TimeoutError("The local server did not start in time.")


class Startup:
    def __init__(self, timeout: float = 60):
        self.started = time.monotonic()
        self.deadline = self.started + timeout
        self.lock = threading.Lock()
        self.cancelled = threading.Event()
        self.state = "starting"
        self.message = "Starting services..."
        self.url = ""
        self.server = None
        self.server_thread = None

    def report(self, message: str) -> None:
        with self.lock:
            if self.state != "starting" or self.cancelled.is_set():
                return
            self.message = message
        print(f"Startup {time.monotonic() - self.started:.2f}s: {message}", flush=True)

    def model_progress(self, loaded: int, total: int) -> None:
        self.report(f"Loading prediction models ({loaded} of {total})...")

    def fail(self, message: str) -> None:
        with self.lock:
            if self.state != "starting" or self.cancelled.is_set():
                return
            self.state = "error"
            self.message = f"{message} See the console or log: {LOG_PATH}"
            self.cancelled.set()
            if self.server is not None:
                self.server.should_exit = True
        print(f"Startup failed: {message}", file=sys.stderr, flush=True)

    def status(self) -> dict:
        if time.monotonic() >= self.deadline:
            self.fail("Startup timed out.")
        with self.lock:
            return {"state": self.state, "message": self.message, "url": self.url}

    def run(self) -> None:
        try:
            if self.cancelled.is_set():
                return
            if not (WEB_DIR / "index.html").is_file():
                raise RuntimeError(
                    f"Web build not found at {WEB_DIR}. Run `npm run build`."
                )

            self.report("Starting services...")
            import uvicorn

            port = free_port()
            server = uvicorn.Server(
                uvicorn.Config(
                    build_app(self), host="127.0.0.1", port=port, log_config=None
                )
            )

            def serve():
                try:
                    server.run()
                except SystemExit as exc:
                    self.fail(f"The local server exited with code {exc.code}.")

            thread = threading.Thread(target=serve, daemon=True)
            with self.lock:
                if self.cancelled.is_set():
                    return
                self.server, self.server_thread = server, thread
                thread.start()

            url = f"http://127.0.0.1:{port}"
            if not wait_until_ready(
                url, thread, self.cancelled, self.deadline - time.monotonic()
            ):
                return
            with self.lock:
                if self.cancelled.is_set():
                    return
                self.state, self.message, self.url = "ready", "Ready", url
            print(
                f"Startup {time.monotonic() - self.started:.2f}s: backend ready",
                flush=True,
            )
        except Exception as exc:
            if not self.cancelled.is_set():
                traceback.print_exc()
                self.fail(str(exc))

    def close(self) -> None:
        with self.lock:
            self.cancelled.set()
            if self.server is not None:
                self.server.should_exit = True
            thread = self.server_thread
        if thread is not None:
            thread.join(timeout=5)


def main() -> None:
    startup = Startup()

    # CI runs the packaged app headlessly to prove the bundle starts and loads models.
    if os.environ.get("HEALTOOL_SMOKE_TEST"):
        try:
            startup.run()
            if startup.status()["state"] != "ready":
                raise SystemExit(1)
        finally:
            startup.close()
        return

    import webview

    splash = SPLASH_PATH.read_text(encoding="utf-8")
    window = webview.create_window(
        "HEAL Tool",
        html=splash,
        js_api=Api(startup),
        width=1280,
        height=860,
        min_size=(900, 600),
        background_color="#0d1509",
    )

    def on_loaded():
        print(
            f"Startup {time.monotonic() - startup.started:.2f}s: window content loaded",
            flush=True,
        )
        window.evaluate_js(LINK_HANDLER)

    window.events.loaded += on_loaded
    try:
        webview.start(lambda: threading.Thread(target=startup.run, daemon=True).start())
    finally:
        startup.close()


if __name__ == "__main__":
    main()
