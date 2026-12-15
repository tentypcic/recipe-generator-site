"""Exercise the largest fixture in a fresh browser session."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from time import perf_counter

from playwright.sync_api import expect, sync_playwright


def exercise(page):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.click('nav a[href="#przyrzad"]')
    expect(page.locator('iframe[name="wj-generator-przyrzad"]')).to_be_visible()
    expect(page.frame_locator('iframe[name="wj-generator-przyrzad"]').locator('.bar.files')).to_be_visible()
    fixture = page.frame(name="wj-generator-przyrzad")
    fixture.click("#editGrid")
    fixture.fill("#columns", "100")
    fixture.fill("#stepX", "227.5")
    fixture.fill("#stepY", "161.5")
    start = perf_counter()
    fixture.fill("#rows", "30")
    expect(fixture.locator("[data-point]")).to_have_count(3000)
    page.click('nav a[href="#magnesy"]')
    expect(page.locator('iframe[name="wj-generator-magnesy"]')).to_be_visible()
    expect(page.frame_locator('iframe[name="wj-generator-magnesy"]').locator('.bar.files')).to_be_visible()
    magnets = page.frame(name="wj-generator-magnesy")
    cells = magnets.locator("#grid [data-magnet-point]")
    expect(cells).to_have_count(3000, timeout=15000)
    print(f"100 x 30, fixture and magnet grid: {perf_counter()-start:.3f} s")
    cells.first.click()
    start = perf_counter()
    magnets.click("#tabPlates")
    expect(cells).to_have_count(3000)
    expect(magnets.locator("#grid [data-magnet-point]:enabled")).to_have_count(1)
    print(f"Plate view: {perf_counter()-start:.3f} s")
    magnets.click("#tabMagnets")
    magnets.click("#undoLayout")
    assert magnets.evaluate("allAssigned(recipes[0]).size") == 0
    magnets.click("#redoLayout")
    assert magnets.evaluate("allAssigned(recipes[0]).size") == 1
    # Sort two previously unsorted layouts, then undo and redo them independently.
    magnets.evaluate("""() => {
        for (const layout of recipes.slice(0, 2)) {
            layout.A[0] = {c: 4, m: [1, 0, 0, 0]};
            layout.A[1] = {c: 1, m: [1, 0, 0, 0]};
        }
        render();
        $('sortMagnets').click();
    }""")
    columns = "recipes.slice(0,2).map(l => l.A[0].c)"
    assert magnets.evaluate(columns) == [1, 1]
    magnets.click("#undoLayout")
    assert magnets.evaluate(columns) == [4, 1]
    magnets.click("#layoutButtons button:nth-child(2)")
    magnets.click("#undoLayout")
    assert magnets.evaluate(columns) == [4, 4]
    magnets.click("#redoLayout")
    assert magnets.evaluate(columns) == [4, 1]
    magnets.click("#layoutButtons button:first-child")
    magnets.click("#redoLayout")
    assert magnets.evaluate(columns) == [1, 1]
    assert not errors, errors


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parents[1])
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            page = browser.new_page(reduced_motion="reduce")
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            expect(page.locator("#save")).to_be_enabled()
            exercise(page)
        finally:
            browser.close()
            server.shutdown()
