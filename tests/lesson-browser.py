"""Run python tests/lesson-browser.py with Node and Playwright Chromium.
Uses only the V2 loopback fixture. No shared spreadsheet, roster or live credentials.
"""
import os
import runpy
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name('accounts-browser.py')))
BASE, ROOT = helpers['BASE'], helpers['ROOT']
login, logout = helpers['login'], helpers['logout']
CARD = '#student-lessons-grid '
RETRY = '.gc-retry[open]'
LESSON = 'elementary/lessons/lesson-01.html'


def device(browser):
    p = helpers['device'](browser)
    p.context.add_init_script("""if (location.hostname === '127.0.0.1') {
        for (const name of ['l01e', 'p2_academy']) localStorage.setItem('gc_tutorial_'+name,'1');
    }""")
    login(p, 'ניצן', '6611')
    return p


def flush(page):
    assert page.evaluate("GC_SYNC.flushStudent()")['ok']


def load(page, path):
    page.goto(BASE + path)
    assert page.evaluate("GC_SYNC.hydrated")['ok']
    if path:
        page.wait_for_selector('.gc-stages')
    assert page.evaluate("!localStorage.passport1 && !localStorage.ls1")


def check(browser):
    p = device(browser)
    p.set_viewport_size({'width': 390, 'height': 844})
    load(p, LESSON)
    assert p.locator('.gc-stages button:disabled').count() == 5
    # Play through the number ladder. Stop at a missed practice question and a missed quiz.
    for i in range(7):
        p.click('#ladder-opts [data-ok="1"]')
        if i:
            p.click('#ratio-opts [data-ok="1"]')
        if i < 6:
            p.click('#ladder-next')
    p.click('#cnt1 button:first-child')
    p.click('#cnt2 [data-ok="1"]')
    p.click('#btn1')
    p.click('#g1 div:nth-child(2)')
    assert p.locator('.gc-improve').is_hidden()
    assert p.locator('.gc-stages button:enabled').count() == 2
    flush(p)
    p.context.close()
    p = device(browser)
    assert 'באמצע' in p.inner_text(CARD + '.card:first-child')
    load(p, LESSON)
    p.wait_for_selector('#step-2.active')
    assert p.inner_text('#g1 .gc-picked') == 'מספר המכוניות'
    # Set up a finished record via the lesson navigator, without grading other tasks.
    p.evaluate("goTo(6)")
    p.fill('[data-answer-key="l01e_northstar"]', 'השתיל שלי')
    flush(p)
    original = p.evaluate("GC.getPassport()")
    before = int(p.inner_text('#lc'))
    load(p, '')
    link = CARD + 'a[href="' + LESSON + '?retry=1"]'
    assert p.inner_text(link) == 'לשפר'
    p.click(CARD + 'a[href="' + LESSON + '"]')
    p.wait_for_selector('.gc-stages')
    assert p.locator('.gc-stages button:enabled').count() == 6
    p.click('.gc-stages button:nth-child(6)')
    assert p.input_value('[data-answer-key="l01e_northstar"]') == 'השתיל שלי'
    p.click('.gc-stages button:nth-child(2)')
    assert p.locator('#g1 .gc-picked').count() == 1
    assert p.evaluate('GC.getPassport()') == original
    assert int(p.inner_text('#lc')) == before
    load(p, '')
    p.click(link)
    p.wait_for_selector(RETRY)
    assert p.locator(RETRY+' .gc-retry-options [class]').count() == 0
    assert p.locator(RETRY+' .gc-retry-options button').all_text_contents()[1] != 'בערך 11 ימים'
    p.locator(RETRY).get_by_role('button', name='בערך 11 ימים', exact=True).click()
    assert int(p.inner_text('#lc')) == before
    p.click('.gc-retry-next')
    assert p.locator(RETRY+' svg').count() == 1
    p.locator(RETRY).get_by_role('button', name='מספר האנשים', exact=True).click()
    assert int(p.inner_text('#lc')) == before + 5
    flush(p)
    logout_button = '#gc-account-control button'
    p.click('button.gc-retry-exit')
    assert p.is_visible(logout_button)
    logout(p)
    login(p, 'אור', '4321')
    load(p, LESSON + '?retry=1')
    assert p.locator(RETRY+',.gc-picked').count() == 0
    assert p.locator('.gc-stages button:enabled').count() == 1
    assert not p.input_value('[data-answer-key="l01e_northstar"]')
    p.context.close()

    p = device(browser)
    assert p.locator(link).count() == 0
    load(p, LESSON + '?retry=1')
    assert p.locator(RETRY).count() == 0
    assert p.locator('.gc-corrected').count() == 2
    assert int(p.inner_text('#lc')) == before + 5

    # The dynamic robotics lesson credits a whole stage exactly once.
    robot = 'elementary/lessons/lesson-06.html'
    load(p, robot)
    for _ in range(4):
        p.click('.step-panel.active .p2-btn:not(.ghost)')
    p.click('#step-5 .p2-opt:nth-of-type(2)')
    for _ in range(4):
        p.click('.step-panel.active .p2-btn:not(.ghost)')
    flush(p)
    p.context.close()
    p = device(browser)
    rlink = CARD + 'a[href="' + robot + '?retry=1"]'
    assert p.inner_text(rlink) == 'לשפר'
    p.click(rlink)
    p.wait_for_selector(RETRY)
    p.locator(RETRY+' .gc-retry-options button').filter(has_text='נגיעה').click()
    assert int(p.inner_text('#lc')) == 5
    flush(p)
    load(p, robot)
    assert int(p.inner_text('#lc')) == 5
    assert p.locator('#step-5 .p2-opt.ok').count() == 1
    load(p, '')
    assert p.locator(rlink).count() == 0
    # Hebrew text crosses the browser keepalive byte limit before the server's
    # per-cell character limit. Oversize writes must leave the previous copy safe.
    p.evaluate("GC.savePassport('sample', 'ש'.repeat(34000))")
    flush(p)
    p.evaluate("GC.savePassport('sample', 'ש'.repeat(50000))")
    assert not p.evaluate("GC_SYNC.flushStudent()")['ok']
    assert p.is_visible('#gc-save-size')
    p.evaluate("GC.savePassport('sample', 'ש'.repeat(34001))")
    flush(p)
    assert not p.is_visible('#gc-save-size')
    p.context.close()
    p = device(browser)
    assert p.evaluate("GC.getPassport('sample').length") == 34001
    p.context.close()
    assert not helpers['ERRORS'], helpers['ERRORS']


if __name__ == '__main__':
    server = subprocess.Popen(['node', 'tests/serve-accounts.cjs'], cwd=ROOT,
                              env={**os.environ, 'TEST_LESSONS':'1'}, stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline().startswith(b'Fictional accounts')
        with sync_playwright() as playwright:
            chromium = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM'))
            check(chromium)
            chromium.close()
        print('Lesson resume, mobile, practice, review, cross-device corrections and account isolation passed.')
    finally:
        server.terminate()
        server.wait(timeout=5)
