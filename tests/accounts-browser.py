"""Optional browser regression test. Requires Python Playwright and Chromium.
Run with python tests/accounts-browser.py. The server uses fictional accounts only.
"""
import os
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:4173/"
ROOT = Path(__file__).resolve().parents[1]
ERRORS = []


def intercept(route):
    # No external data or scripts. Only the visibility utilities used by the
    # login gates are needed for these functional tests.
    url = urlsplit(route.request.url)
    if url.netloc == "127.0.0.1:4173":
        return route.continue_()
    if url.hostname == "cdn.tailwindcss.com":
        return route.fulfill(content_type="application/javascript", body="""
            window.tailwind={};
            const style=document.createElement('style');
            style.textContent='.hidden,[hidden]{display:none!important}';
            document.head.appendChild(style);
        """)
    return route.fulfill(status=200, body="")


def device(browser):
    context = browser.new_context(service_workers="block", locale="he-IL")
    context.set_default_timeout(5000)
    context.route("**/*", intercept)
    context.add_init_script("""if (location.hostname==='127.0.0.1') {
      for (const id of ['home','teacher','teacher_v2','teacher_panel','l03e'])
        localStorage.setItem('gc_tutorial_'+id,'1');
    }""")

    def on_page(page):
        page.on("pageerror", lambda err: ERRORS.append(str(err)))
        page.on("dialog", lambda dialog: dialog.accept())

    context.on("page", on_page)
    page = context.new_page()
    page.goto(BASE)
    assert page.evaluate("SHEETS_CONFIG.url") == BASE + "__demo"
    return page


def login(page, name="דנה", code="1234"):
    if not page.is_visible("#gc-id-name"):
        page.click("#gc-account-control button")
    page.fill("#gc-id-name", name)
    page.fill("#gc-id-existing-code", code)
    page.click("#gc-id-submit")
    page.wait_for_selector(".gc-account-name")
    assert page.inner_text(".gc-account-name").startswith(name)


def logout(page):
    page.click("#gc-account-control button")
    page.wait_for_selector('#gc-account-control button:text("כניסה לחשבון")')
    assert page.evaluate("!GC_ID.getIdentity() && !GC_ID.staff()")


def check(browser):
    old, page = device(browser), device(browser)
    login(old)
    login(page)
    assert page.inner_text(".gc-account-name") == "דנה בדיקה"
    page.evaluate("GC.savePassport('plantName','אורן')")
    assert page.evaluate("GC_SYNC.pushNow()")["ok"]
    logout(old)
    logout(page)
    login(page, "אור", "4321")
    assert not page.evaluate("GC.getPassport('plantName')")
    logout(page)
    login(page)
    assert page.evaluate("GC.getPassport('plantName')") == "אורן"
    assert page.evaluate("GC_SYNC.teacherUnlock(3,'test-a', false)")["ok"]
    assert not page.evaluate("GC_ID.staff()")
    lesson = BASE + "elementary/lessons/lesson-03.html"
    page.goto(lesson)
    page.wait_for_selector("#needs")
    second = page.context.new_page()
    second.goto(lesson)
    second.wait_for_selector("#needs")
    page.evaluate("GC.saveOpenAnswer('qa','חדש'); GC.addLeaves(10,'S'); goTo(2)")
    second.wait_for_selector("#gc-stale-lesson")
    second.evaluate("GC.saveOpenAnswer('qa','ישן'); GC_STORE.setItem('ls3','5')")
    assert page.evaluate("GC.getOpenAnswer('qa')") == "חדש"
    assert page.evaluate("GC_STORE.getItem('ls3')") == "10"
    assert page.evaluate("GC.getPassport('resume').step") == 2
    logout(page)
    second.wait_for_url(BASE + "index.html")
    assert not second.evaluate("GC_ID.getIdentity()")
    page.goto(BASE + "teacher-dashboard.html")
    page.fill("#pw", "test-a")
    page.click("#login-btn")
    page.wait_for_selector('.gc-staff-control button:text("התנתקות")')
    row = page.evaluate("""async () =>
      (await GC_SYNC.pullClassProgress('יסודי לדוגמה','ד1')).rows[0]""")
    assert row["student_name"] == "דנה בדיקה" and row["ls3"] == 10
    logout(page)
    assert not ERRORS, ERRORS


if __name__ == "__main__":
    server = subprocess.Popen(["node", "tests/serve-accounts.cjs"], cwd=ROOT, stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline().startswith(b"Fictional accounts")
        with sync_playwright() as playwright:
            chromium = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
            check(chromium)
            chromium.close()
        print("Account switch, two devices, stale tab and teacher permissions passed.")
    finally:
        server.terminate()
        server.wait(timeout=5)
