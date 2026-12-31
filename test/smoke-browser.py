"""Optional real Chromium browser smoke test. No external services or account required."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import Popen, PIPE, STDOUT
import os
import socket
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory() as tmp:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port = sock.getsockname()[1]
    env = dict(os.environ, DB_PATH=str(Path(tmp)/"test.sqlite"), PORT=str(port), HOST="127.0.0.1")
    srv=Popen(["node", "src/server.js"], cwd=root, env=env, stdout=PIPE, stderr=STDOUT)
    try:
        url=f"http://127.0.0.1:{port}"
        for _ in range(50):
            try:
                with urlopen(url, timeout=2): break
            except OSError: time.sleep(.1)
        else: raise RuntimeError("Server unavailable")
        with sync_playwright() as pw:
            chrome = os.environ.get('CHROMIUM_PATH')
            browser=pw.chromium.launch(executable_path=chrome or None, headless=True,args=['--no-sandbox'])
            page=browser.new_page(viewport={"width":1440,"height":1050},device_scale_factor=1)
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(url)
            expect(page.locator("#metrics .metric")).to_have_count(4)
            expect(page.locator("#salesChart svg")).to_be_visible()
            if os.environ.get("CAPTURE_SCREENSHOTS")=="1":
                (root/"docs").mkdir(exist_ok=True)
                page.screenshot(path=root/"docs/dashboard.png", full_page=True)
            page.get_by_role("button",name="Produtos",exact=True).click()
            expect(page.locator("#productRows tr")).to_have_count(9)
            if os.environ.get("CAPTURE_SCREENSHOTS")=="1":
                page.screenshot(path=root/"docs/products.png", full_page=True)
            page.get_by_role("button",name="Novo produto").click()
            page.locator("#productName").fill("Produto QA")
            page.locator("#productSku").fill("QA-123")
            page.locator("#productCategory").fill("Laboratório")
            page.locator("#productCost").fill("100000.00")
            page.locator("#productPrice").fill("21.50")
            page.get_by_role("button",name="Salvar produto").click()
            expect(page.get_by_role("status")).to_have_text("Produto cadastrado.")
            page.locator("#productSearch").fill("QA-123")
            row=page.locator("#productRows tr").first
            expect(row).to_contain_text("Produto QA")
            row.get_by_role("button",name="Mover").click()
            page.locator("#movementQty").fill("5")
            page.get_by_role("button",name="Registrar movimento").click()
            expect(page.get_by_role("status")).to_have_text("Movimentação registrada.")
            row.get_by_role("button",name="Mover").click()
            page.locator("#movementKind").select_option("sale")
            page.locator("#movementQty").fill("8")
            page.get_by_role("button",name="Registrar movimento").click()
            expect(page.locator("#movementDialog .dialog-error")).to_contain_text("Estoque insuficiente")
            page.locator("#movementQty").fill("2")
            page.locator("#movementPrice").fill("1.00")
            page.get_by_role("button",name="Registrar movimento").click()
            expect(page.get_by_role("status")).to_have_text("Movimentação registrada.")
            expect(row).to_contain_text("3 un.")
            page.get_by_role("button",name="Visão geral",exact=True).click()
            # Every cost bar stays within the plot, even when a sale is below cost.
            expect(page.locator("#salesChart svg")).to_be_visible()
            assert page.locator("#salesChart rect.cost").evaluate_all("bars => bars.every(b => Number(b.getAttribute('y')) >= 12.99)")
            page.reload()
            page.get_by_role("button",name="Movimentações",exact=True).click()
            page.locator("#movementType").select_option("sale")
            expect(page.locator("#movementRows tr").first).to_contain_text("Produto QA")
            expect(page.locator("#exportCsv")).to_have_attribute("href","/api/movements.csv?type=sale")
            mobile=browser.new_page(viewport={"width":390,"height":844},device_scale_factor=1)
            mobile.goto(url);expect(mobile.locator("#metrics .metric")).to_have_count(4)
            assert mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),"Mobile layout overflow"
            if os.environ.get("CAPTURE_SCREENSHOTS")=="1":
                mobile.screenshot(path=root/"docs/mobile.png",full_page=True)
            assert not errors, errors
            browser.close()
        print("Browser smoke passed: CRUD, entry, sale, rejection, persistence, filters, responsive layout.")
    finally:
        srv.terminate();srv.wait(timeout=10)
