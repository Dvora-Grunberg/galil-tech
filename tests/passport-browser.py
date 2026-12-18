"""Run python tests/passport-browser.py with Playwright, Chromium and Node.

Uses the same isolated fictional accounts and loopback server as accounts-browser.py.
"""
import os
import runpy
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name("accounts-browser.py")))
BASE, ROOT = helpers["BASE"], helpers["ROOT"]
device, login, logout = helpers["device"], helpers["login"], helpers["logout"]
PASSPORT = BASE + "passport.html"
SYNCED = '#sync-status[data-state="ok"]'


def open_editor(page):
    page.goto(PASSPORT)
    page.wait_for_selector(SYNCED)
    assert page.is_enabled("#plant-name") and page.is_enabled("#measure-save")


def save(page, button):
    def student_save(response):
        return (response.url == BASE + "__demo" and response.request.method == "POST"
                and response.request.post_data_json.get("type") == "student_save")

    with page.expect_response(student_save) as request:
        page.click(button)
    assert request.value.json()["ok"]
    page.wait_for_selector(SYNCED)


def check_no_credit(page):
    assert page.evaluate("""() => {
      const p = JSON.parse(GC_STORE.getItem('passport1'));
      const lessons = [...Array.from({length:17}, (_, i) => i + 1), 55];
      return !localStorage.getItem('passport1') && !localStorage.getItem('plantName') &&
        !p.resume && !Object.keys(p.resumeByLesson || {}).length &&
        !Object.keys(p.done || {}).length && !Object.keys(p.passportAwards || {}).length &&
        lessons.every(n => !Number(GC_STORE.getItem('ls' + n)) &&
          GC_STORE.getItem('lesson' + n + '_completed') !== '1');
    }""")


def check(browser):
    # Use a custom confirmation handler for the offline logout scenario.
    context = browser.new_context(service_workers="block", locale="he-IL")
    context.set_default_timeout(5000)
    context.route("**/*", helpers["intercept"])
    context.on("page", lambda p: p.on("pageerror", lambda err: helpers["ERRORS"].append(str(err))))
    page = context.new_page()
    cancel_logout = False
    page.on("dialog", lambda dialog: dialog.dismiss() if cancel_logout else dialog.accept())
    page.goto(PASSPORT + "?student=1234")
    page.wait_for_selector("#guest")
    assert not page.is_visible("#passport-app")
    assert not page.evaluate("GC_ID.getIdentity()")
    login(page)
    open_editor(page)
    page.fill("#plant-name", "נבט")
    page.fill("#plant-species", "חסה")
    page.fill("#plant-description", "עלים קטנים")
    save(page, "#profile-form button[type=submit]")

    old = device(browser)
    login(old)
    open_editor(old)
    assert old.input_value("#plant-name") == "נבט"
    assert old.locator("[data-edit]").count() == 0
    stale = context.new_page()
    open_editor(stale)
    stale.fill("#plant-name", "טיוטה ישנה")
    page.fill("#plant-name", "נבט חדש")
    save(page, "#profile-form button[type=submit]")
    stale.wait_for_selector("#gc-stale-lesson")
    stale.click("#gc-stale-lesson button")
    stale.wait_for_selector("#gc-stale-lesson", state="detached")
    stale.wait_for_selector(SYNCED)
    assert stale.input_value("#plant-name") == "נבט חדש"
    stale.close()

    # Block the fixture API, cancel logout, then retry the original addition.
    page.route(BASE + "__demo*", lambda route: route.abort())
    page.fill("#measure-height", "0")
    page.fill("#measure-leaves", "0")
    page.fill("#measure-obs", "עדיין לא נבט")
    page.click("#measure-save")
    page.wait_for_selector('#sync-status[data-state="error"]')
    assert page.locator("[data-edit]").count() == 1
    assert page.is_visible("#retry-sync")
    cancel_logout = True
    with page.expect_event("dialog") as prompt:
        page.click("#gc-account-control button")
    assert prompt.value.type == "confirm" and "שטרם סונכרנו" in prompt.value.message
    cancel_logout = False
    assert page.is_visible("#passport-app") and page.is_visible("#retry-sync")
    page.unroute(BASE + "__demo*")
    save(page, "#retry-sync")
    assert page.locator("[data-edit]").count() == 1
    page.click("[data-edit]")
    assert page.input_value("#measure-height") == page.input_value("#measure-leaves") == "0"
    page.fill("#measure-height", "16.5")
    page.fill("#measure-leaves", "4")
    page.fill("#measure-obs", "ארבעה עלים")
    save(page, "#measure-save")
    assert page.locator("[data-edit]").count() == 1
    check_no_credit(page)

    # Logging out on an untouched second device cannot restore an older profile.
    logout(old)
    logout(page)
    page.goto(PASSPORT)
    page.wait_for_selector("#guest")
    assert not page.input_value("#plant-name") and not page.inner_text("#history-list")
    login(page, "אור", "4321")
    open_editor(page)
    assert not page.input_value("#plant-name") and not page.input_value("#plant-description")
    assert page.locator("[data-edit]").count() == 0
    logout(page)
    login(old)
    open_editor(old)
    assert old.input_value("#plant-name") == "נבט חדש"
    assert old.input_value("#plant-description") == "עלים קטנים"
    assert old.locator("[data-edit]").count() == 1
    old.click("[data-edit]")
    assert old.input_value("#measure-height") == "16.5"
    assert old.input_value("#measure-leaves") == "4"
    assert old.input_value("#measure-obs") == "ארבעה עלים"
    check_no_credit(old)
    assert not helpers["ERRORS"], helpers["ERRORS"]


def check_school_measurement(browser):
    page = device(browser)
    login(page, "אור", "4321")
    assert page.evaluate("GC_SYNC.teacherUnlock(5,'test-a',false)")["ok"]
    page.reload()
    page.evaluate("GC_SYNC.hydrated")
    assert page.locator(".home-links a").evaluate_all("links => links.map(a=>a.getAttribute('href'))") == [
        "#lessons-section", "passport.html", "#sims-section"]
    page.click('.home-links a[href="passport.html"]')
    page.wait_for_selector(SYNCED)
    page.fill("#plant-name", "חסה צעירה")
    page.fill("#plant-description", "עלה ראשון")
    save(page, "#profile-form button[type=submit]")
    check_no_credit(page)

    def lesson(n):
        # Navigate straight to the form so this test is independent of quiz content.
        page.goto(BASE + f"elementary/lessons/lesson-{n:02d}.html")
        page.evaluate("GC_SYNC.hydrated")
        page.evaluate("goTo(5)")

    def submit_measurement():
        page.evaluate("saveMeasure()")
        assert page.evaluate("GC_SYNC.flushStudent()")["ok"]
        return page.evaluate("GC.getPassport('measurements')")

    lesson(3)
    assert page.input_value("#plant-name") == "חסה צעירה"
    assert page.input_value("#plant-desc") == "עלה ראשון"
    page.evaluate("document.querySelector('#plant-desc').value='שני עלים'; savePlant()")
    assert page.evaluate("GC_SYNC.flushStudent()")["ok"]
    lesson(4)
    page.evaluate("""() => {
        document.querySelector('#m-height').value='11';
        document.querySelector('#m-leaves').value='0';
        document.querySelector('#status button').click();
    }""")
    assert submit_measurement()[0]["height"] == 11
    earned = page.evaluate("Number(GC_STORE.getItem('ls4'))")
    assert earned > 0
    page.evaluate("document.querySelector('#m-height').value='14'")
    entries = submit_measurement()
    assert len(entries) == 1 and entries[0]["height"] == 14 and entries[0]["leaves"] == 0
    open_editor(page)
    assert page.input_value("#plant-description") == "שני עלים"
    page.click("[data-edit]")
    assert page.input_value("#measure-height") == "14"
    page.fill("#measure-height", "16.5")
    page.select_option("#measure-color", "yellow")
    page.fill("#measure-obs", "שינוי בצבע")
    save(page, "#measure-save")
    lesson(4)
    assert page.input_value("#m-height") == "16.5"
    assert page.locator("#status .ok").inner_text() == "עלים צהובים"
    assert page.input_value("#m-obs") == "שינוי בצבע"
    assert len(submit_measurement()) == 1
    assert page.evaluate("Number(GC_STORE.getItem('ls4'))") == earned
    lesson(5)
    page.evaluate("""() => {
        document.querySelector('#m-height').value='17.25';
        document.querySelector('#m-ph').value='6.5';
        document.querySelector('#m-ec').value='1.3';
    }""")
    entries = submit_measurement()
    assert len(entries) == 2 and entries[0]["height"] == 16.5
    assert entries[1]["ph"] == 6.5 and entries[1]["height"] == 17.25
    open_editor(page)
    page.locator(".entry").filter(has_text="שיעור 5").locator("[data-edit]").click()
    page.fill("#measure-ec", "1.45")
    save(page, "#measure-save")
    lesson(5)
    assert page.input_value("#m-ec") == "1.45"
    assert len(submit_measurement()) == 2
    assert not helpers["ERRORS"], helpers["ERRORS"]


if __name__ == "__main__":
    server = subprocess.Popen(["node", "tests/serve-accounts.cjs"], cwd=ROOT, stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline().startswith(b"Fictional accounts")
        with sync_playwright() as playwright:
            chromium = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
            check(chromium)
            check_school_measurement(chromium)
            chromium.close()
        print("Passport editing, offline retry, isolated accounts and stale copies passed.")
    finally:
        server.terminate()
        server.wait(timeout=5)
