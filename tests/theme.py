"""Verify system theme tracking, manual overrides and embedded editors."""
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


def exercise(page, url):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    select = page.locator('#theme')
    expect(select).to_have_value('system')
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    assert page.evaluate("localStorage.getItem('wj.theme')") is None
    page.emulate_media(color_scheme='light')
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    select.select_option('dark')
    page.reload()
    expect(select).to_have_value('dark')
    frames = []
    for key in ['przyrzad', 'piny', 'poszycie', 'magnesy']:
        page.click(f'nav a[href="#{key}"]')
        frame = page.frame_locator(f'iframe[name="wj-generator-{key}"]')
        expect(frame.locator('main')).to_be_visible()
        expect(frame.locator('html')).to_have_attribute('data-theme', 'dark')
        frames.append(frame)
    page.locator('#train').fill('301WE')
    select.select_option('light')
    page.emulate_media(color_scheme='dark')
    for frame in frames:
        expect(frame.locator('html')).to_have_attribute('data-theme', 'light')
    select.select_option('system')
    for frame in frames:
        expect(frame.locator('html')).to_have_attribute('data-theme', 'dark')
    expect(page.locator('#train')).to_have_value('301WE')
    assert page.evaluate("localStorage.getItem('wj.theme')") is None
    assert not errors, errors


if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parents[1])
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        try:
            page = browser.new_page(reduced_motion='reduce', color_scheme='dark')
            exercise(page, f'http://127.0.0.1:{server.server_port}/')
        finally:
            browser.close()
            server.shutdown()
