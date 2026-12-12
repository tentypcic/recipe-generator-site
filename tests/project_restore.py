"""Run with python tests/project_restore.py after installing Playwright and Chromium."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


def exercise(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    page.on("dialog", lambda dialog: dialog.accept())
    expect(page.locator("#save")).to_be_enabled()

    def tab(key):
        page.locator(f'nav a[href="#{key}"]').click()
        name = "wj-generator-" + key
        expect(page.locator(f'iframe[name="{name}"]')).to_be_visible()
        frame = page.frame(name=name)
        expect(frame.locator(".bar.files")).to_be_visible()
        return frame

    grid = tab("przyrzad")
    grid.click("#gridSettings summary")
    grid.fill("#columns", "24")
    expect(page.locator("#draftStatus")).to_contain_text("niezapisane")
    grid.fill("#rows", "12")
    expect(page.locator("#draftStatus")).to_have_text("Zapisano lokalnie")
    expect(page.locator("#notice")).to_be_hidden()

    pins = tab("piny")
    pins.set_input_files("#pinCSV", {
        "name": "piny.csv", "mimeType": "text/csv",
        "buffer": b"Pin;Nr Kolumny;Nr Wiersza;X;Y;Aktywny\n1;1;1;5;8;1\n2;2;2;500;300;0\n",
    })
    expect(pins.locator("#save")).to_be_enabled()
    sheet = tab("poszycie")
    sheet.set_input_files("#dxf", {
        "name": "test.dxf", "mimeType": "text/plain",
        "buffer": b"0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n100\n21\n100\n0\nENDSEC\n0\nEOF\n",
    })
    expect(sheet.locator("#drawingName")).to_contain_text("test.dxf")
    magnets = tab("magnesy")
    magnets.focus("#name")
    with page.expect_download() as download:
        page.keyboard.press("Control+s")
    page.set_input_files("#file", download.value.path())
    expect(page.locator("#notice")).to_contain_text("Wczytano projekt")

    for reload_page in (False, True):
        if reload_page:
            page.reload()
            expect(page.locator("#save")).to_be_enabled()
        for key, scale in (("piny", "v.s"), ("poszycie", "cam.z")):
            frame = tab(key)
            frame.wait_for_function("!fitPending")
            initial = frame.evaluate(scale)
            assert initial > 0
            assert abs(initial - frame.evaluate("fit(); " + scale)) < 0.001
            frame.evaluate(scale + " *= 2")
            tab("magnesy")
            assert tab(key).evaluate(scale) == initial * 2
    page.click("header a")
    expect(page.locator("#summary-piny")).to_contain_text("1 z 2")
    page.set_viewport_size({"width": 390, "height": 844})
    for key in ("przyrzad", "piny", "poszycie", "magnesy"):
        frame = tab(key)
        for selector in (".bar.files", "#layoutButtons"):
            assert frame.locator(selector).evaluate_all(
                "els => els.every(el => el.scrollWidth <= el.clientWidth)"
            )
    assert not errors, errors


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    handler = partial(SimpleHTTPRequestHandler, directory=root)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            page = browser.new_page(reduced_motion="reduce")
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            exercise(page)
            print("OK")
        finally:
            browser.close()
            server.shutdown()
