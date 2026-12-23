"""Run with python tests/project_restore.py after installing Playwright and Chromium."""
import json
import os
from zipfile import ZipFile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from tack_order import verify_tack_order


def exercise(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    def reject_native(dialog):
        errors.append((dialog.type, dialog.message))
        dialog.accept()
    page.on("dialog", reject_native)
    modal = page.locator("#decision")
    accept = page.locator("#decisionAccept")
    cancel = page.locator("#decisionCancel")
    expect(page.locator("#save")).to_be_enabled()

    original_viewport = page.viewport_size
    for width, height, expected in ((1366, 768, 38), (1920, 1080, 50),
                                    (2560, 1440, 58), (3840, 2160, 66), (1920, 720, 38)):
        page.set_viewport_size({"width": width, "height": height})
        logo = page.locator("header img").bounding_box()
        header = page.locator("header").bounding_box()
        assert logo["height"] == expected and header["height"] == expected + 14, (width, logo, header)
        assert abs(logo["width"] / logo["height"] - 0.75) < 0.01
        bar = page.locator(".bar").bounding_box()
        assert bar["height"] == (50 if width >= 1920 else 46)
        for link in page.locator("nav a").all():
            assert link.bounding_box()["height"] == bar["height"] - 1
        for control in page.locator(".project button, .names input").all():
            rect = control.bounding_box()
            assert rect["height"] == 35
            assert abs(rect["y"] + rect["height"]/2 - bar["y"] - (bar["height"]-1)/2) < 1
    page.set_viewport_size(original_viewport)

    def tab(key):
        page.locator(f'nav a[href="#{key}"]').click()
        name = "wj-generator-" + key
        expect(page.locator(f'iframe[name="{name}"]')).to_be_visible()
        expect(page.frame_locator(f'iframe[name="{name}"]').locator(".bar.files")).to_be_visible()
        frame = page.frame(name=name)
        expect(frame.locator(".bar.files")).to_be_visible()
        expect(page.locator("#title")).to_have_text("Generator Receptur")
        expect(page.locator("#subtitle")).to_have_text("Przygotowanie i zarządzanie recepturami produkcyjnymi")
        expect(page.locator("nav a[aria-current=page]")).to_have_attribute("href", "#" + key)
        return frame

    expect(page).to_have_title("Generator Receptur | WJATECH")
    expect(page.locator("#title")).to_have_text("Generator Receptur")
    page.click("#review")
    expect(page.locator("#packageRows [data-state=error]")).to_have_count(4)
    expect(page.locator("#packageResult")).to_contain_text("4 pliki do poprawy")
    expect(page.locator("#downloadPackage")).to_be_disabled()
    page.click("#closePackage")
    tab("magnesy").click("#openGrid")
    expect(page.locator("nav [aria-current]")).to_have_text("Przyrząd")
    page.fill("#train", "Łódź")
    def check_pan_lock(frame, selector, state):
        surface = frame.locator(selector)
        for locked in (True, False):
            frame.click("#panLock")
            expect(frame.locator("#panLock")).to_have_attribute("aria-pressed", str(locked).lower())
            surface.scroll_into_view_if_needed()
            box = surface.bounding_box()
            before = frame.evaluate(state)
            page.mouse.move(box["x"]+40, box["y"]+40)
            page.mouse.down()
            page.mouse.move(box["x"]+100, box["y"]+70, steps=4)
            page.mouse.up()
            assert (frame.evaluate(state) == before) == locked
        frame.click("#fit")

    grid = tab("przyrzad")
    grid.click('[popovertarget="fixtureHelp"]')
    expect(grid.locator("#fixtureHelp")).to_be_visible()
    grid.click("#fixtureHelp button")
    # Both modules must reconstruct the same descending X and ascending Y axes.
    fixture_csv = ("Typ;Numer;X;Y\nKOLUMNA;1;500;\nKOLUMNA;2;272,5;\n"
                   "KOLUMNA;3;0;\nWIERSZ;1;;0\nWIERSZ;2;;161,5\nWYKLUCZENIE;1;3;2")
    assert grid.evaluate("""text => {
        const {x,y} = parseGridCSV(text);
        return generate(configFromAxes(x,y)).map(row => row.slice(2));
    }""", fixture_csv) == [[500,0], [500,161.5], [272.5,0], [272.5,161.5], [0,0], [0,161.5]]
    grid.click("#editGrid")
    expect(grid.locator("#columns")).to_be_focused()
    grid.fill("#columns", "24")
    expect(page.locator("#draftStatus")).to_contain_text("niezapisane")
    grid.fill("#rows", "12")
    grid.fill("#stepY", "161.5")
    expect(page.locator("#draftStatus")).to_have_text("Zapisano lokalnie")
    expect(page.locator("#notice")).to_be_hidden()

    grid.click("#exclusions summary")
    grid.click('[data-point="4,4"]')
    expect(grid.locator("#excludeColumn")).to_have_value("4")
    expect(grid.locator("#excludeRow")).to_have_value("4")
    expect(grid.locator("#togglePoint")).to_have_text("Przywróć punkt")
    expect(grid.locator("#excludedCount")).to_have_text("1 z 288")
    grid.press("#excludeRow", "Enter")
    expect(grid.locator("#excludeFeedback")).to_be_empty()
    expect(grid.locator("#restorePoints")).to_be_disabled()
    grid.fill("#excludeRow", "13")
    expect(grid.locator("#togglePoint")).to_be_disabled()
    grid.fill("#excludeRow", "12")
    grid.click("#togglePoint")
    assert "WYKLUCZENIE;1;4;12" in grid.evaluate("exportCSV()")
    for point in ["10,3", "4,2", "2,1"]:
        grid.click(f'[data-point="{point}"]')
    expect(grid.locator("#excludeFeedback")).to_have_text("[2, 1] [4, 2] [4, 12] [10, 3]")
    before_clear = grid.evaluate("exportCSV()")
    grid.click("#restorePoints")
    expect(cancel).to_be_focused()
    page.keyboard.press("Escape")
    expect(modal).to_be_hidden()
    assert grid.evaluate("exportCSV()") == before_clear
    grid.click("#restorePoints")
    accept.click()
    expect(grid.locator("#excludeFeedback")).to_be_empty()
    grid.click("#undoSelection")
    assert grid.evaluate("exportCSV()") == before_clear
    grid.click("#redoSelection")
    expect(grid.locator("#excludeFeedback")).to_be_empty()
    expect(grid.locator("#excludedCount")).to_have_text("0 z 288")
    assert "WYKLUCZENIE" not in grid.evaluate("exportCSV()")
    grid.click("#exclusions summary")

    pins = tab("piny")
    pins.set_input_files("#pinCSV", {
        "name": "piny.csv", "mimeType": "text/csv",
        "buffer": b"Pin;Nr Kolumny;Nr Wiersza;X;Y;Aktywny\n1;1;1;5;8;1\n2;2;2;500;300;0\n",
    })
    pins.set_input_files("#pinCSV", {"name":"blad.csv","mimeType":"text/csv","buffer":b"bad"})
    expect(pins.locator("#error")).to_contain_text("blad.csv")
    expect(pins.locator("#pinCSVName")).to_have_text("piny.csv")
    assert pins.evaluate("pins.length") == 2
    expect(pins.locator("#save")).to_be_enabled()
    expect(pins.locator("#undoSelection")).to_be_disabled()
    pins.click("#all")
    pins.press("#all", "Control+z")
    assert pins.evaluate("pins.map(p => p.on)") == [True, False]
    pins.press("#all", "Control+y")
    assert pins.evaluate("pins.map(p => p.on)") == [True, True]
    pins.click("#undoSelection")
    pins.locator("#body input").first.click()
    expect(pins.locator("#redoSelection")).to_be_disabled()
    assert pins.evaluate("pins.map(p => p.on)") == [False, False]
    pins.click("#undoSelection")
    assert pins.evaluate("pins.map(p => p.on)") == [True, False]
    check_pan_lock(pins, "#canvas", "[v.x,v.y]")
    sheet = tab("poszycie")
    expect(sheet.locator(".editor-tabs button")).to_have_text(["Korekcje", "Spoiny robota", "Szczepy robota"])
    # Ignore only a complete reference cross at the known base.
    assert sheet.evaluate("""() => {
        const paths = [[[-50,0],[50,0]],[[0,-50],[0,50]],[[200,10],[300,90]]];
        return sheetBounds(paths, [-50,-50,300,90], [0,0]);
    }""") == [200, 10, 300, 90]
    assert sheet.evaluate("""() => {
        const paths = [[[-50,0],[50,0]],[[200,0],[200,10]],[[200,10],[300,90]]];
        return sheetBounds(paths, [-50,0,300,90], [0,0]);
    }""") == [-50, 0, 300, 90]
    sheet.set_input_files("#dxf", {"name":"blad.dxf","mimeType":"text/plain","buffer":b"bad"})
    expect(sheet.locator("#fileError")).to_contain_text("blad.dxf")
    sheet.set_input_files("#dxf", {
        "name": "test.dxf", "mimeType": "text/plain",
        "buffer": b"0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n100\n21\n100\n0\nENDSEC\n0\nEOF\n",
    })
    expect(sheet.locator("#drawingName")).to_contain_text("test.dxf")
    expect(sheet.locator("#fileError")).to_be_hidden()
    assert sheet.evaluate("() => { draw(); const a = sheetPath.shape; draw(); return a === sheetPath.shape; }")
    check_pan_lock(sheet, "#view", "[cam.x,cam.y]")
    expect(sheet.locator("#labels")).not_to_be_checked()
    assert sheet.evaluate("layouts[active].points.length") == 0
    sheet.locator("details:has(#bx) summary").first.click()
    sheet.fill("#bx", "100")
    sheet.fill("#by", "100")
    sheet.set_input_files("#importCsv", {
        "name": "pos.csv", "mimeType": "text/csv",
        "buffer": (b"NrUlozenia;NrElementu;Korekcja;SrodekElementu;PozycjaCeli;NrPunktu;X;Y\n"
                   b"1;1;Tak;5;8970;1;2;3\n1;1;Tak;5;8970;2;8;3\n"),
    })
    expect(sheet.locator("#csv")).to_be_enabled()
    expect(sheet.locator("#slotId")).to_have_count(0)
    expect(sheet.locator("#correctionYes")).to_have_attribute("aria-pressed", "true")
    expect(sheet.locator("#segmentList")).to_contain_text("P1–P2")
    assert sheet.evaluate("weldOutline().correctionSlots[0][0].x") == 5
    sheet.set_input_files("#importCsv", {
        "name": "elements.csv", "mimeType": "text/csv",
        "buffer": (b"NrUlozenia;NrElementu;Korekcja;SrodekElementu;PozycjaCeli;NrPunktu;X;Y\n"
                   b"1;1;Nie;50;8925;1;10;10\n1;1;Nie;50;8925;2;40;40\n1;1;Nie;50;8925;3;90;90\n"
                   b"1;2;Nie;55;8920;4;20;60\n1;2;Nie;55;8920;5;90;60\n"),
    })
    expect(page.locator("#decisionFile")).to_have_text("elements.csv")
    accept.click()
    expect(sheet.locator("#rows tr")).to_have_count(5)
    sheet.click("#correctionYes")
    expect(sheet.locator("#segmentList")).to_contain_text("pierwszy")
    assert sheet.evaluate("Boolean(weldOutline().error)")

    def click_point(i):
        x, y = sheet.evaluate(f"screen(points[{i - 1}].p)")
        sheet.locator("#view").click(position={"x": x, "y": y})

    click_point(4)
    click_point(1)
    click_point(1)
    expect(sheet.locator("#segmentList")).to_contain_text("drugi")
    click_point(2)
    expect(sheet.locator("#segmentList")).to_contain_text("P1–P2")
    assert sheet.evaluate("weldOutline().correctionSlots[0]") == [{"number": 1, "x": 25}]
    sheet.click("#pickSegment")
    sheet.get_by_role("button", name="P2", exact=True).click()
    sheet.get_by_role("button", name="P3", exact=True).click()
    assert sheet.evaluate("weldOutline().correctionSlots[0][0].x") == 65
    sheet.click("#undoLayout")
    assert sheet.evaluate("weldOutline().correctionSlots[0][0].x") == 25
    sheet.click("#layoutButtons button:nth-child(2)")
    expect(sheet.locator("#redoLayout")).to_be_disabled()
    sheet.click("#layoutButtons button:first-child")
    sheet.click("#redoLayout")
    assert sheet.evaluate("weldOutline().correctionSlots[0][0].x") == 65
    sheet.click('#elementButtons [data-id="2"]')
    expect(sheet.locator("#correctionNo")).to_have_attribute("aria-pressed", "true")
    sheet.click("#correctionYes")
    expect(sheet.locator("#segmentList")).to_contain_text("P4–P5")
    sheet.click("#correctionNo")
    sheet.click('#elementButtons [data-id="1"]')
    expect(sheet.locator("#segmentList")).to_contain_text("P2–P3")
    expect(sheet.locator("#rows tr")).to_have_count(5)
    page.set_viewport_size({"width": 1905, "height": 937})
    overlay = sheet.get_by_role("checkbox", name="Pokaż magnesy")
    overlay.check()
    expect(sheet.locator("#magnetInfo")).to_be_visible()
    overlay.uncheck()
    expect(sheet.locator("#magnetInfo")).to_be_hidden()
    for mode in ("welds", "tacks", "points"):
        sheet.click(f'[data-sheet="{mode}"]')
        if mode != "points":
            expect(sheet.locator("#showMagnets")).to_be_hidden()
            expect(sheet.locator("#correctionTitle")).to_be_hidden()
        panels = sheet.locator(".layout-picker > div:visible")
        expect(panels).to_have_count(2 if mode == "tacks" else 3)
        boxes = panels.evaluate_all("""items => items.map(el => {
            const rect = el.getBoundingClientRect(), css = getComputedStyle(el);
            return [rect.top, rect.height, css.borderTopWidth, css.paddingTop];
        })""")
        assert all(box == boxes[0] for box in boxes), (mode, boxes)
        assert boxes[0][1:] == [50, "1px", "5px"]
    page.set_viewport_size({"width": 1280, "height": 720})
    magnets = tab("magnesy")
    assert magnets.evaluate("""text => {
        const {map, excluded} = parseGrid(text);
        return [map.get(key(2,2)), map.get(key(3,1)), excluded.has(key(3,2))];
    }""", fixture_csv) == [[272.5,161.5], [0,0], True]
    magnets.locator("#grid button[data-magnet-point]").first.click()
    magnets.click("#undoLayout")
    assert magnets.evaluate("allAssigned(recipes[0]).size") == 0
    magnets.click("#redoLayout")
    assert magnets.evaluate("allAssigned(recipes[0]).size") == 1
    expect(magnets.locator("#export")).to_be_enabled()
    assert len(magnets.evaluate("exportText()").splitlines()[0].split(";")) == 31
    magnets.click("#tabClamps")
    expect(magnets.locator("#magnetWorkspace")).to_be_hidden()
    expect(magnets.locator(".editor-tabs button")).to_have_text(
        ["Rozmieszczenie", "Korekcje", "Blaszki", "Dociski górne", "Podgląd zbiorczy"])
    expect(magnets.locator("#clampToggle1")).to_be_disabled()
    layouts = magnets.locator("#layoutButtons button")
    expect(layouts).to_have_count(1)
    magnets.click("#tabCorrections")
    magnets.wait_for_function("!outlinePending")
    expect(magnets.locator("#correctionEditor")).to_be_hidden()
    expect(magnets.locator("#correctionPrompt")).to_be_visible()
    assert layouts.all_text_contents() == ["1"]
    magnets.evaluate("window.savedOutline=outline; outline={...outline,correctionSlots:recipes.map(()=>[])};render()")
    expect(layouts).to_have_count(0)
    expect(magnets.locator("#layoutEmpty")).to_be_visible()
    expect(magnets.locator("#magnetWorkspace")).to_be_hidden()
    magnets.evaluate("recipes[0].slotPoints.A[1]={r:1,v:1,x:65,fixed:1,moving:2}")
    assert magnets.evaluate("errors().length === 0 && !parseRecipe(exportText())[0].slotPoints.A[1]")
    # S1 in another layout must not move to this layout's S1.
    magnets.evaluate("""() => {
      delete recipes[0].slotPoints.A[1];
      const between = c => (points.get(key(c,1))[0]+points.get(key(c+1,1))[0])/2;
      window.slotX1 = between(11);
      window.slotX2 = between(1);
      outline.correctionSlots[0] = [{number:1,x:slotX1}];
      outline.correctionSlots[1] = [{number:1,x:slotX2}];
      recipes[1].slotPoints.A[1] = {r:3,v:0.3,x:slotX2,fixed:1,moving:2};
      recipes[1].slotPoints.B[1] = {r:10,v:0.4,x:slotX2,fixed:1,moving:2};
      $('layout').value = '0';
      $('showOthers').checked = true;
      $('showSlotValues').checked = true;
      render();
    }""")
    for mode in ("corrections", "magnets"):
        magnets.evaluate("mode => { editorMode=mode; draw() }", mode)
        expect(magnets.locator("#grid th.reference-slot")).to_have_text("U2 · S1")
        expect(magnets.locator("#grid .reference-slot .other-value")).to_have_text(["U2: 0,3 mm", "U2: 0,4 mm"])
        expect(magnets.locator("#grid .reference-slot button, #grid td:not(.reference-slot) .other-value")).to_have_count(0)
        expect(magnets.locator(".matrix-panel #showOthers")).to_be_visible()
        magnets.uncheck("#showOthers")
        expect(magnets.locator("#grid .reference-slot")).to_have_count(0)
        magnets.check("#showOthers")
        magnets.evaluate("outline.correctionSlots[0]=[{number:2,x:slotX2}];draw()")
        expect(magnets.locator("#grid .reference-slot")).to_have_count(0)
        expect(magnets.locator("#grid .other-value")).to_have_text(["U2: 0,3 mm", "U2: 0,4 mm"])
        magnets.evaluate("outline.correctionSlots[0]=[{number:1,x:slotX1}];draw()")
    magnets.evaluate("""() => {
      delete recipes[1].slotPoints.A[1];
      delete recipes[1].slotPoints.B[1];
      $('showSlotValues').checked = false;
      editorMode='corrections';
      outline=savedOutline;
      render();
    }""")
    magnets.click("#tabMagnets")
    for idx in (1, 2, 3, 9):
        layouts.nth(idx).click()
        magnets.locator("#grid button[data-magnet-point]").first.click()
    magnets.click("#tabPlates")
    assert layouts.all_text_contents() == ["1", "2", "3", "4", "10"]
    magnets.click("#tabClamps")
    assert layouts.all_text_contents() == ["1", "2", "3", "4", "10"]
    layouts.nth(1).click()
    magnets.click("#clampToggle1")
    expect(magnets.locator("#export")).to_be_disabled()
    assert magnets.evaluate("parseProject(JSON.stringify(collect())).data[1].clamps[0].enabled")
    page.click("#review")
    page.click('#packageRows a[href="#magnesy"]')
    expect(magnets.locator("#clampX1")).to_be_focused()
    expect(magnets.locator("#clampX2")).to_be_disabled()
    expect(magnets.locator("#clampToggle2")).to_be_disabled()
    expect(magnets.locator("#maxBeams button").nth(1)).to_be_disabled()
    magnets.fill("#clampX1", "1523,5")
    magnets.press("#clampX1", "Enter")
    for invalid in ("1600", "1243,51"):
        magnets.fill("#clampX2", invalid)
        magnets.press("#clampX2", "Enter")
        expect(magnets.locator("#clampX2")).to_have_value("")
        expect(magnets.locator("#clampWarning")).to_be_visible()
    magnets.fill("#clampX2", "1243,5")
    magnets.press("#clampX2", "Enter")
    expect(magnets.locator("#clampX2")).to_have_value("1243,5")
    magnets.fill("#clampX2", "1100")
    magnets.press("#clampX2", "Enter")
    assert magnets.evaluate("parseRecipe(exportText())[1].clamps[1]") == {"x": "1100", "enabled": False}
    magnets.fill("#clampX1", "")
    magnets.press("#clampX1", "Enter")
    expect(magnets.locator("#clampX1")).to_have_value("1523,5")
    for number, x in [(3, "600"), (4, "300")]:
        magnets.fill(f"#clampX{number}", x)
        magnets.press(f"#clampX{number}", "Enter")
    magnets.fill("#clampX5", "0")
    magnets.press("#clampX5", "Enter")
    magnets.click("#clampToggle5")
    layouts.last.click()
    expect(magnets.locator("#clampX1")).to_have_value("1523,5")
    expect(magnets.locator("#clampX1")).to_have_attribute("data-inherited", "true")
    expect(magnets.locator("#clampToggle1")).to_have_attribute("aria-pressed", "true")
    layouts.nth(2).click()
    magnets.click("#clampToggle1")
    layouts.nth(1).click()
    magnets.fill("#clampX1", "1524")
    magnets.press("#clampX1", "Enter")
    magnets.click("#undoLayout")
    expect(magnets.locator("#clampX1")).to_have_value("1523,5")
    assert magnets.evaluate("recipes[2].clamps[0].enabled") is False
    magnets.click("#redoLayout")
    expect(magnets.locator("#clampX1")).to_have_value("1524")
    layouts.nth(3).click()
    expect(magnets.locator("#clampX1")).to_have_value("1524")
    expect(magnets.locator("#clampToggle1")).to_have_attribute("aria-pressed", "false")
    magnets.fill("#clampX1", "1700")
    magnets.press("#clampX1", "Enter")
    magnets.click("#clampReset1")
    expect(magnets.locator("#clampX1")).to_have_value("1524")
    layouts.nth(1).click()
    magnets.fill("#clampX1", "1523,5")
    magnets.press("#clampX1", "Enter")
    layouts.last.click()
    expect(magnets.locator("#clampX1")).to_have_value("1523,5")
    magnets.fill("#clampX3", "678.25")
    magnets.press("#clampX3", "Enter")
    assert magnets.evaluate("positionIssue(recipes,1,1,'950',true).includes('U10')")
    assert magnets.evaluate("!positionIssue(recipes,1,1,'958,25',true)")
    magnets.click("#clampToggle3")
    csv = magnets.evaluate("exportText()").splitlines()
    assert len(csv) == 201 and all(len(row.split(";")) == 31 for row in csv)
    assert all(row.split(";")[25:] == ["0"] * 6 for row in csv[1:])
    csv = [";".join(row.split(";")[:25]) for row in csv]
    assert all(row.endswith(";0;0;0") for row in csv[81:181])
    assert not magnets.evaluate("recipes.slice(4,9).some(l => l.clamps.some(c => c.x || c.enabled))")
    assert csv[41].endswith(";1;1523,5;0") and csv[181].endswith(";1;1523,5;0")
    assert csv[21].endswith(";1;1523,5;1") and csv[25].endswith(";5;0;1")
    assert all(row.endswith(";0;0;0") for row in csv[1:21])
    assert magnets.evaluate("parseRecipe(exportText())[9].clamps[2]") == {"x": "678,25", "enabled": True, "overrides": 3}
    assert magnets.evaluate("""() => {
      try { parseRecipe(exportText().replace(';1;1523,5;1', ';2;1523,5;1')); }
      catch { return true; }
      return false;
    }""")
    magnets.click("#editBeam1")
    magnets.locator("#comparison").get_by_role("button", name="Powiększ okno").click()
    expect(magnets.locator("#maxBeamBar")).to_be_visible()
    expect(magnets.locator("#compareLayers input:checked")).to_have_count(5)
    for layer in ("Pins", "Magnets", "Corrections", "Welds", "Clamps"):
        legend = magnets.locator(f'[data-layer="layer{layer}"]').first
        magnets.uncheck("#layer"+layer)
        expect(legend).to_be_hidden()
        magnets.check("#layer"+layer)
        expect(legend).to_be_visible()
    magnets.uncheck("#layerClamps")
    expect(magnets.locator("#beamSlider")).to_have_count(0)
    expect(magnets.locator("#maxPickX")).to_be_disabled()
    magnets.check("#layerClamps")
    magnets.locator("#maxBeams button").nth(2).click()
    expect(magnets.locator("#maxBeamX")).to_contain_text("678.25")
    magnets.locator("#comparePlot").hover()
    expect(magnets.locator("#maxXY")).to_contain_text("Y ")
    magnets.locator("#maxBeams button").first.click()
    expect(magnets.locator("#maxBeamX")).to_contain_text("1523,5")
    magnets.locator("#comparison").get_by_role("button", name="Przywróć okno").click()
    expect(magnets.locator("#maxBeamBar")).to_be_hidden()
    slider = magnets.locator("#beamSlider")
    expect(slider).to_be_visible()
    magnets.click("#compareFit")
    assert magnets.evaluate("""() => {
        const pts = Array.from(points.values());
        const x = pts.map(p=>p[0]), y = pts.map(p=>-p[1]);
        return Math.abs(2*view[0]+view[2]-Math.min(...x)-Math.max(...x)) < 1e-6 &&
          Math.abs(2*view[1]+view[3]-Math.min(...y)-Math.max(...y)) < 1e-6;
    }""")
    plot = magnets.locator("#comparePlot")
    plot.scroll_into_view_if_needed()
    for locked in (True, False):
        magnets.click("#compareLock")
        expect(magnets.locator("#compareLock")).to_have_attribute("aria-pressed", str(locked).lower())
        box = plot.bounding_box()
        before = magnets.evaluate("view.slice()")
        page.mouse.move(box["x"]+40, box["y"]+40)
        page.mouse.down()
        page.mouse.move(box["x"]+100, box["y"]+70, steps=4)
        page.mouse.up()
        assert (magnets.evaluate("view.slice()") == before) == locked
    magnets.click("#compareFit")
    beam = magnets.locator("#comparePlot [data-beam='1']")
    expect(beam).to_have_attribute("width", "280")
    original_x = magnets.evaluate("parseNumber(recipes[9].clamps[0].x)")
    assert float(beam.get_attribute("x")) == original_x - 140
    slider.press("ArrowLeft")
    assert magnets.evaluate("parseNumber(recipes[9].clamps[0].x)") == original_x - 1
    assert float(beam.get_attribute("x")) == original_x - 1 - 140
    slider.press("ArrowRight")
    current_x = magnets.evaluate("parseNumber(recipes[9].clamps[0].x)")
    for n in range(1,6):
        a,b = [magnets.locator(f"#cylinder{side}{n}").bounding_box() for side in "AB"]
        assert a["y"] == b["y"] and a["height"] == b["height"]
    magnets.select_option("#cylinderA1", "1")
    expect(magnets.locator('#cylinderA2 option[value="1"]')).to_have_js_property("disabled", True)
    magnets.select_option("#cylinderB1", index=1)
    expect(magnets.locator("#comparePlot [data-stamp]")).to_have_count(2)
    expect(magnets.locator("#comparePlot [data-stamp]").first).to_have_attribute("fill", "none")
    contact = magnets.locator("#comparePlot [data-stamp-contact='1']")
    expect(contact).to_have_count(0)
    for circle in magnets.locator("#comparePlot [data-stamp]").all():
        expect(circle).to_have_attribute("r", "55")
        assert float(circle.get_attribute("stroke-width")) >= 3
        assert float(circle.get_attribute("cx")) == current_x
    assert "A1" not in magnets.locator("#comparePlot text").all_text_contents()

    assert len(magnets.evaluate("exportText()").splitlines()[0].split(";")) == 31
    old_rows = magnets.evaluate("parseRecipe(exportText())[9].clamps[0].tool.rows")
    assert old_rows[0] == 1 and old_rows[4] and old_rows[8:] == [0, 0]
    for side in "AB":
        magnets.select_option("#cylinder"+side+"5", index=2)
        expect(magnets.locator(f'#comparePlot [data-stamp="{side}5"]')).to_have_count(1)
    csv = magnets.evaluate("exportText()").splitlines()
    assert csv[0].endswith(";NrBelkiDociskowej;PozycjaBelkiDociskowej;DociskAktywny;Stempel;Silownik1;Silownik2;Silownik3;Silownik4;Silownik5")
    a,b = [row.split(";") for row in (csv[181],csv[191])]
    assert a[22:26] == b[22:26]
    assert list(map(int,a[26:] + b[26:])) == magnets.evaluate("['A','B'].flatMap(s => [1,2,3,4,5].map(i => +$('cylinder'+s+i).value))")
    assert magnets.evaluate("csv=>exportText(parseRecipe(csv))===exportText()", "\n".join([csv[0],*reversed(csv[1:])]))
    for width in [22,25,34,36]:
        old=[row.split(';')[:22]+['0']*14 for row in csv]
        old[0][22:]=("NrBelkiDociskowej;PozycjaXDocisku;DociskAktywny;Stempel;WierszA1;WierszA2;WierszA3;WierszA4;WierszB1;WierszB2;WierszB3;WierszB4;WierszA5;WierszB5").split(';')
        old[21][22:]=('1;1000;1;0;1;2;3;4;7;8;9;10;5;11').split(';')
        result=magnets.evaluate("csv=>parseRecipe(csv)[1].clamps[0]", "\n".join(';'.join(r[:width]) for r in old))
        if width>=34: assert result['tool']['rows']==[1,2,3,4,7,8,9,10]+([5,11] if width==36 else [0,0])
    b[24] = str(1-int(b[24]))
    csv[191] = ";".join(b)
    assert magnets.evaluate("""text => {
        try { parseRecipe(text); } catch (e) { return e.message.includes('Niezgodne dane docisku'); }
        return false;
    }""", "\n".join(csv))
    rows = magnets.evaluate("parseRecipe(exportText())[9].clamps[0].tool.rows")
    assert rows[:8] == old_rows[:8] and all(rows[8:])
    assert magnets.evaluate("restoreTool({stamp:true,rows:Array(8).fill(0),mask:256}).mask === stampBit")
    magnets.click("#stampUse")
    expect(magnets.locator(".stampRows select:disabled")).to_have_count(10)
    expect(magnets.locator("#comparePlot [data-stamp]")).to_have_count(0)
    expect(beam).to_have_attribute("width", "280")
    expect(contact).to_have_attribute("width", "110")
    gap = float(contact.get_attribute("y")) - float(beam.get_attribute("y"))
    assert gap > 0 and abs(float(beam.get_attribute("height")) - float(contact.get_attribute("height")) - 2*gap) < 1e-6
    assert float(contact.get_attribute("stroke-width")) >= 3
    assert float(contact.get_attribute("x")) == current_x - 55
    badge = magnets.locator("[data-stamp-beam]")
    expect(badge).to_have_text("STEMPEL")
    assert badge.evaluate("""e => e.getBoundingClientRect().top >
        e.parentNode.querySelector('[data-beam="1"]').getBoundingClientRect().bottom""")
    tool = magnets.evaluate("parseRecipe(exportText())[9].clamps[0].tool")
    assert tool["stamp"] and tool["rows"] == [0] * 10
    magnets.click("#stampUse")
    expect(contact).to_have_count(0)
    expect(magnets.locator("#cylinderA1")).to_be_enabled()
    expect(magnets.locator("#cylinderA1")).to_have_value("0")
    magnets.click("#stampUse")
    magnets.click("#removeClamp")
    expect(magnets.locator("#clampWarning")).to_contain_text("Najpierw usuń belkę 5")
    for number in (5, 4, 3, 2):
        magnets.click(f"#editBeam{number}")
        magnets.click("#removeClamp")
        accept.click()
    magnets.click("#editBeam1")
    magnets.click("#removeClamp")
    expect(accept).to_have_text("Usuń belkę")
    accept.click()
    expect(magnets.locator("#clampX1")).to_have_value("")
    expect(magnets.locator("#stampUse")).to_have_attribute("aria-pressed", "false")
    expect(magnets.locator("#removeClamp")).to_be_hidden()
    expect(magnets.locator("#comparePlot [data-beam='1']")).to_have_count(0)
    assert magnets.evaluate("parseRecipe(exportText())[9].clamps[0].x") == ""
    assert magnets.evaluate("recipes[1].clamps[0].x") == "1523,5"
    assert magnets.evaluate("recipes[9].clamps[2].x") == ""
    layouts.nth(1).click()
    for number in (5, 4, 3):
        magnets.click(f"#editBeam{number}")
        magnets.click("#removeClamp")
        accept.click()
    magnets.click("#editBeam2")
    magnets.select_option("#cylinderA1", "1")
    magnets.click("#removeClamp")
    expect(accept).to_have_text("Usuń belkę")
    accept.click()
    magnets.wait_for_function("recipes.every(l=>!l.clamps[1].x && !hasTool(l.clamps[1]))")
    magnets.click("#tabCompare")
    layouts.first.click()
    magnets.wait_for_function("!outlinePending && !pinPort")
    expect(magnets.locator("#comparePlot [data-correction]")).to_have_count(0)
    magnets.evaluate("""() => {
      recipes[0].slotPoints.A[1] = {r:3,v:0.3,x:25,fixed:1,moving:2};
      recipes[0].slotPoints.B[1] = {r:10,v:0.4,x:25,fixed:1,moving:2};
      renderComparison();
    }""")
    for side, row in (("A",3),("B",10)):
        marker = magnets.locator(f'#comparePlot [data-correction="{side}:1"]')
        y = magnets.evaluate("r => -points.get(key(1,r))[1]", row)
        expect(marker).to_have_attribute("transform", f"translate(65 {y})")
    assert magnets.evaluate("""() => {
      const marker = svg.querySelector('[data-correction]');
      const width = () => marker.getBoundingClientRect().width;
      const stroke = () => parseFloat(getComputedStyle(marker.lastChild).strokeWidth);
      const initial = [width(), stroke()];
      zoomComparison(8);
      const smaller = width() < initial[0] && stroke() < initial[1];
      zoomComparison(1/64);
      const capped = width() <= 12.01 && stroke() <= 3.51;
      zoomComparison(8);
      return smaller && capped && Math.abs(width()-initial[0]) < .01;
    }""")
    saved_layers = magnets.evaluate("JSON.stringify(collect())")
    for layer, selector in (("Pins", "[data-pin]"), ("Magnets", "[data-cell]"), ("Corrections", "[data-correction]")):
        marks = magnets.locator("#comparePlot " + selector)
        expect(marks.first).to_be_visible()
        magnets.uncheck("#layer" + layer)
        expect(marks).to_have_count(0)
        magnets.check("#layer" + layer)
        expect(marks.first).to_be_visible()
    assert magnets.evaluate("JSON.stringify(collect())") == saved_layers
    magnets.evaluate("delete recipes[0].slotPoints.A[1];delete recipes[0].slotPoints.B[1];renderComparison()")
    magnets.click("#tabMagnets")
    layouts.nth(1).click()
    page.click("#review")
    expect(page.locator("#packageRows")).to_contain_text("Różne widoki")
    expect(page.locator("#packageResult")).to_contain_text("Uwagi nie blokują pobrania")
    expect(page.locator("#downloadPackage")).to_be_enabled()
    page.click("#closePackage")
    magnets.locator("#layoutButtons button").first.click()
    # Simulate a stale cached fixture and corrections without changing the source project.
    for field, replacement, hint in (("gridText", "''", "Siatka różni się"),
                                     ("outline.correctionSlots", "[]", "Zmieniono szczeliny")):
        magnets.evaluate(f"window.oldValue = {field}; {field} = {replacement}")
        page.click("#review")
        expect(page.locator("#packageRows")).to_contain_text(hint)
        expect(page.locator("#downloadPackage")).to_be_disabled()
        page.click("#closePackage")
        magnets.evaluate(f"{field} = window.oldValue")
    magnets.evaluate("window.originalPair=[gridText,outline.correctionSlots];gridText='';outline.correctionSlots=[]")
    page.click("#review")
    for hint in ("Siatka różni się", "Zmieniono szczeliny"):
        expect(page.locator("#packageRows")).to_contain_text(hint)
    expect(page.locator("#downloadPackage")).to_be_disabled()
    page.click("#closePackage")
    magnets.evaluate("[gridText,outline.correctionSlots]=window.originalPair")
    magnets.fill("#name", "ŁÓDŹ-PINY")
    page.click("#review")
    expect(page.locator("#packageRows")).to_contain_text("Powtórzona nazwa")
    expect(page.locator("#packageRows [data-state=error]")).to_have_count(2)
    expect(page.locator("#downloadPackage")).to_be_disabled()
    page.click('#packageRows a[href="#magnesy"]')
    expect(magnets.locator("#name")).to_be_focused()
    magnets.fill("#name", "Łódź-magnesy")
    exports = {}
    for key, button in (("przyrzad", "#download"), ("piny", "#save"),
                        ("poszycie", "#csv"), ("magnesy", "#export")):
        frame = tab(key)
        with page.expect_download() as file:
            frame.click(button)
        exports[file.value.suggested_filename] = file.value.path().read_bytes()
    page.click("#review")
    expect(page.locator("#downloadPackage")).to_be_enabled()
    expect(page.locator("#packageName")).to_have_text("Łódź-projekt.zip")
    with page.expect_download() as package:
        page.click("#downloadPackage")
    assert package.value.suggested_filename == "Łódź-projekt.zip"
    with ZipFile(package.value.path()) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == 5
        for name, data in exports.items():
            assert archive.read(name) == data
        project = archive.read("Łódź-projekt.json")
        assert len(json.loads(project)["tabs"]) == 4
    magnets.focus("#name")
    with page.expect_download() as download:
        page.keyboard.press("Control+s")
    assert download.value.path().read_bytes() == project
    page.click("#review")
    expect(page.locator("#packageRows .unchanged")).to_have_count(4)
    page.click("#closePackage")
    magnets.fill("#name", "Łódź-magnesy-v2")
    tab("piny").click("#all")
    page.click("#review")
    expect(page.locator("#packageCompare")).to_contain_text("Łódź-projekt.zip")
    expect(page.locator("#packageRows .changed")).to_have_text(["Zmieniono dane", "Zmieniono nazwę"])
    expect(page.locator("#packageRows .unchanged")).to_have_count(2)
    page.click("#closePackage")
    legacy = json.loads(project)
    clamps = legacy["tabs"]["magnesy"]["content"].pop("upperClamps")
    assert clamps[1][0] == {"enabled": True, "x": "1523,5"}
    old = legacy["tabs"]["poszycie"]["content"]["layouts"][0]
    del old["correctedElements"], old["mixedElements"]
    old["points"][0]["slot"] = 9
    page.set_input_files("#file", {
        "name": "anuluj.json", "mimeType": "application/json",
        "buffer": json.dumps(legacy).encode(),
    })
    expect(page.locator("#decisionFile")).to_have_text("anuluj.json")
    expect(page.locator("#decisionRows tr")).to_have_count(5)
    expect(page.locator("#decisionTable thead th")).to_have_text(["Moduł","Bieżący projekt","Nowy projekt"])
    cancel.click()
    expect(page.locator("#load")).to_be_enabled()
    assert not magnets.is_detached()
    page.set_input_files("#file", {
        "name": "legacy.json", "mimeType": "application/json",
        "buffer": json.dumps(legacy).encode(),
    })
    expect(accept).to_have_text("Wczytaj projekt")
    accept.click()
    expect(page.locator("#notice")).to_contain_text("legacy.json")
    assert not tab("magnesy").evaluate("recipes.some(hasClamps)")
    restored = tab("poszycie")
    expect(restored.locator("#segmentList")).to_contain_text("Różne ustawienia")
    assert restored.evaluate("Boolean(weldOutline().error)")
    restored.click("#correctionNo")
    assert restored.evaluate("weldOutline().correctionSlots[0]") == []
    expect(restored.locator("#rows tr")).to_have_count(5)
    page.set_input_files("#file", download.value.path())
    accept.click()
    expect(page.locator("#notice")).not_to_contain_text("legacy.json")
    expect(page.locator("#notice")).to_contain_text("Wczytano projekt")

    page.click("#review")
    expect(page.locator("#packageCompare")).to_be_hidden()
    expect(page.locator("#packageRows .changed")).to_have_count(0)
    page.click("#closePackage")
    layers = tab("magnesy")
    layers.click("#tabCompare")
    layers.uncheck("#layerWelds")
    layers.uncheck("#layerPins")
    for reload_page in (False, True):
        if reload_page:
            page.wait_for_function("draftIsSaved()")
            page.reload()
            expect(page.locator("#save")).to_be_enabled()
            layers = tab("magnesy")
            for mode in ("#tabClamps", "#tabCompare"):
                layers.click(mode)
                expect(layers.locator("#layerWelds")).not_to_be_checked()
                expect(layers.locator("#layerPins")).not_to_be_checked()
                expect(layers.locator("#compareLayers input:checked")).to_have_count(3)
            layers.check("#layerWelds")
            layers.check("#layerPins")
        assert tab("magnesy").evaluate("recipes.map(l => l.clamps)") == clamps
        for key, scale in (("piny", "v.s"), ("poszycie", "cam.z")):
            frame = tab(key)
            frame.wait_for_function("!fitPending")
            if key == "poszycie":
                expect(frame.locator("#segmentList")).to_contain_text("P2–P3")
                assert frame.evaluate("weldOutline().correctionSlots[0][0].x") == 65
            initial = frame.evaluate(scale)
            assert initial > 0
            assert abs(initial - frame.evaluate("fit(); " + scale)) < 0.001
            frame.evaluate(scale + " *= 2")
            tab("magnesy")
            assert tab(key).evaluate(scale) == initial * 2
    page.click("header a")
    expect(page.locator("#summary-piny")).to_contain_text("1 z 2")
    for width, height in [(1905, 937), (1366, 768), (1280, 720)]:
        page.set_viewport_size({"width": width, "height": height})
        page.click("header a")
        expect(page.locator("#guide")).to_be_visible()
        assert page.locator("#guide").evaluate("el => el.scrollHeight <= el.clientHeight")
        steps = page.locator("#guide li").all()
        assert len(steps) == 5
        assert all(a.bounding_box()["y"] < b.bounding_box()["y"] for a, b in zip(steps, steps[1:]))
        sizes = {}
        for key in ("przyrzad", "piny", "poszycie", "magnesy"):
            frame = tab(key)
            selectors = [".files", "[data-output-name]", ".outputs button"]
            if key in ("poszycie", "magnesy"):
                selectors += [".layout-choice", "#layoutButtons", ".editor-tabs button:first-child"]
            for selector in selectors:
                bounds = frame.locator(selector).evaluate(
                    "el => { const r = el.getBoundingClientRect(); return [r.x,r.y,r.width,r.height].map(Math.round); }"
                )
                assert bounds == sizes.setdefault(selector, bounds), (width, key, selector, bounds, sizes)
            if key == "poszycie":
                points_table, slots_table = frame.locator(".output .table").all()
                top, bottom = points_table.bounding_box(), slots_table.bounding_box()
                assert bottom["y"] >= top["y"] + top["height"]
                assert top["width"] == bottom["width"] > width * 0.9
            if key in ("poszycie", "piny"):
                for table in frame.locator(".table").all():
                    head = table.locator("th").first
                    expect(head).to_have_css("background-color", "rgb(234, 240, 246)")
                    expect(table).to_have_css("border-radius", "8px")
    page.set_viewport_size({"width": 390, "height": 844})
    for key in ("przyrzad", "piny", "poszycie", "magnesy"):
        frame = tab(key)
        for selector in (".bar.files", "#layoutButtons"):
            assert frame.locator(selector).evaluate_all(
                "els => els.every(el => el.scrollWidth <= el.clientWidth)"
            )
    page.click("#newProject")
    expect(accept).to_have_text("Rozpocznij nowy projekt")
    cancel.click()
    expect(modal).to_be_hidden()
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
            preview = browser.new_page(reduced_motion="reduce")
            preview.goto(page.url.split("#")[0])
            verify_tack_order(preview)
            print("OK")
        finally:
            browser.close()
            server.shutdown()
