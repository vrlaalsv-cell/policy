import pytest

pytest.importorskip("playwright")

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
PAGE_FILES = {
    "/", "/index.html", "/styles.css", "/manifest.webmanifest",
    "/data.js", "/cabinet.js", "/news.js", "/bizboard.js", "/app.js",
}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".ico", ".svg"}
FONT_CSS = "https://cdn.jsdelivr.net/gh/moonspam/NanumSquare@2.0/nanumsquare.css"


class DashboardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB, **kwargs)

    def do_GET(self):
        path = PurePosixPath(unquote(urlsplit(self.path).path))
        target = WEB / str(path).lstrip("/")
        is_image = (
            len(path.parts) >= 3
            and path.parts[1] in {"images", "icons"}
            and path.suffix in IMAGE_SUFFIXES
            and all(not part.startswith(".") for part in path.parts[1:])
        )
        if (
            (str(path) in PAGE_FILES or is_image)
            and target.resolve().is_relative_to(WEB)
            and (str(path) == "/" or target.is_file())
        ):
            super().do_GET()
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def dashboard_url():
    with ThreadingHTTPServer(("127.0.0.1", 0), DashboardHandler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


@pytest.fixture
def dashboard(dashboard_url, monkeypatch):
    with TemporaryDirectory(prefix=".policy-browser-test-", dir=ROOT) as temp:
        with monkeypatch.context() as env:
            for name in ("TMP", "TEMP", "TMPDIR"):
                env.setenv(name, temp)

            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(
                    proxy={"server": "http://127.0.0.1:1", "bypass": "127.0.0.1"},
                )
                context = browser.new_context(service_workers="block")
                page = context.new_page()
                errors = []
                blocked = []
                page.on("pageerror", lambda error: errors.append(str(error)))

                def local_only(route):
                    url = route.request.url
                    if url.startswith(dashboard_url + "/"):
                        if urlsplit(url).path.startswith("/api/"):
                            blocked.append(url)
                            route.abort()
                        else:
                            route.continue_()
                    else:
                        if url != FONT_CSS:
                            blocked.append(url)
                        route.abort()

                page.route("**/*", local_only)
                try:
                    yield page
                finally:
                    context.close()
                    browser.close()
                    assert errors == [], f"화면 자바스크립트 오류 {errors}"
                    assert blocked == [], f"허용하지 않은 요청 {blocked}"


def open_dashboard(page, dashboard_url):
    with page.expect_response(dashboard_url + "/data.js") as response:
        page.goto(dashboard_url)
    assert response.value.status == 200, "화면 자료 web/data.js를 불러오지 못했습니다."


def test_의원_카드를_누르면_근거_발언을_열고_닫는다(dashboard, dashboard_url):
    open_dashboard(dashboard, dashboard_url)
    dashboard.get_by_role("button", name="국회로 이동").click()

    cards = dashboard.locator("#cards .mcard")
    expect(cards.first).to_be_visible()
    name = cards.first.locator(".nm").inner_text()
    assert name.strip()
    expect(dashboard.locator("#listCount")).to_have_text(f"{cards.count()}명")
    cards.first.click()

    overlay = dashboard.locator("#overlay")
    expect(overlay).to_be_visible()
    expect(overlay.locator(".mhd").get_by_text(name, exact=True)).to_be_visible()
    expect(overlay.get_by_text("근거 발언", exact=True)).to_be_visible()
    overlay.get_by_role("button", name="닫기").click()
    expect(overlay).to_be_hidden()


def test_청와대_갱신이_거절되면_자동_갱신_안내를_보여준다(dashboard, dashboard_url):
    requests = []

    def reject_update(route):
        requests.append((route.request.method, route.request.headers.get("x-policy-update")))
        route.fulfill(status=403, json={"success": False, "error": "공개 주소에서는 실행할 수 없습니다"})

    dashboard.route(dashboard_url + "/api/update-cabinet", reject_update)
    dashboard.clock.install()
    open_dashboard(dashboard, dashboard_url)
    dashboard.get_by_role("button", name="청와대로 이동").click()
    expect(dashboard.get_by_role("heading", name="대한민국 정부 · 국무총리 및 국무위원 조직도")).to_be_visible()

    button = dashboard.get_by_role("button", name="🔄 업데이트")
    button.click()
    update = dashboard.locator("#updateBtn")
    expect(update).to_have_text("자동 갱신만 됩니다")
    expect(update).to_be_enabled()
    assert requests == [("POST", "1")]

    dashboard.clock.fast_forward(2600)
    expect(update).to_have_text("🔄 업데이트")
