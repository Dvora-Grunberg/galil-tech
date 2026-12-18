"""Run python tests/phase2-browser.py with Playwright, Chromium and Node.

Exercise all robot academy activities using fictional accounts on loopback.
"""
import os
import runpy
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

helpers = runpy.run_path(str(Path(__file__).with_name("accounts-browser.py")))
BASE, ROOT = helpers["BASE"], helpers["ROOT"]

# Drive the current panel's own controls. The per-lesson configuration tells
# the test which card goes where, never what the engine has already saved.
SOLVE = """() => {
    const panel = document.querySelector('.step-panel.active');
    const s = P2._cfg.steps[Number(panel.id.slice(5)) - 1];
    const all = selector => [...panel.querySelectorAll(selector)];
    const click = selector => panel.querySelector(selector).click();
    const text = html => {
        const d = document.createElement('div'); d.innerHTML = html;
        return d.textContent;
    };
    const change = (input, event = 'input') => input.dispatchEvent(new Event(event, {bubbles: true}));
    const slide = value => {
        const input = panel.querySelector('input[type=range]');
        input.value = value;
        change(input);
    };
    switch (s.type) {
    case 'intro': break;
    case 'sort':
        for (const card of all('.p2-chip')) {
            card.click();
            all('.p2-zone')[s.items[card.dataset.i][1]].click();
        }
        break;
    case 'match':
        for (const card of all('.p2-chip[data-k]')) {
            card.click();
            const answer = text(s.pairs[card.dataset.k][1]);
            all('.p2-chip:not([data-k])').find(item => item.textContent === answer).click();
        }
        break;
    case 'order':
        for (const item of s.items) {
            all('.p2-chip').find(card => card.textContent === (s.ltr ? item : text(item))).click();
        }
        break;
    case 'quiz':
        s.questions.forEach((q, i) => all('.mb-5')[i].querySelectorAll('button')[q.a].click());
        break;
    case 'wires':
        all('select').forEach((select, i) => {
            select.value = s.pins[i].answer;
            change(select, 'change');
        });
        break;
    case 'lab':
        switch (s.lab) {
        case 'switch': click('#b-sw'); click('#b-sc'); break;
        case 'battery':
            click('#b-wire'); click('#b-wire');
            if (!s.simple) { click('#b-res'); click('#b-flip'); }
            break;
        case 'pressure': slide(3.3); slide(5); break;
        case 'moisture': slide(1); slide(97); break;
        case 'pwm': click('#slow'); click('#fast'); slide(20); slide(80); break;
        case 'robot': slide(20); slide(40); slide(80); break;
        default: throw Error('No test for lab ' + s.lab);
        }
        break;
    case 'idcard':
        all('input,select').forEach((el, i) => {
            if (el.tagName === 'SELECT') el.selectedIndex = 1;
            else el.value = 'TEST' + i;
            change(el);
        });
        if (s.guess) click('.p2-opt');
        break;
    case 'checklist':
        all('input').forEach(cb => cb.click());
        break;
    default: throw Error('No test for step ' + s.type);
    }
    if (!panel.querySelector('.p2-done.show')) throw Error('Incomplete ' + panel.id + ' ' + s.type);
    panel.querySelector(':scope > div:last-child button:last-child').click();
}"""


def snapshot(page):
    return page.evaluate("""() => {
        const {track, lesson} = P2._cfg;
        const record = GC.getLessonRecord(track, lesson);
        const all = selector => [...document.querySelectorAll('#p2-main ' + selector)];
        return {
            leaves: GC._lv, stored: Number(GC_STORE.getItem('ls' + lesson)),
            complete: record.done, choices: record.choices, mistakes: GC.retryGroups(record),
            paid: GC.getPassport('p2aw_' + lesson),
            completed: all('.p2-done.show').length,
            marks: all('.ok').map(el => el.textContent).sort(),
            feedback: all('.p2-why.show').map(el => el.textContent),
            fields: all(':is(input,select)').map(el =>
                [el.type === 'checkbox' ? el.checked : el.value, el.disabled]),
            switches: all('.p2-card button[id]').map(button => button.textContent),
        };
    }""")


def check(browser, track, name, code, lessons):
    page = helpers["device"](browser)
    helpers["login"](page, name, code)
    page.evaluate("GC_STORE.setItem('gc_tutorial_p2_academy', '1')")
    prefix = "elementary/" if track == "elementary" else ""
    for slug, target in lessons.items():
        page.goto(f"{BASE}{prefix}lessons/lesson-{slug}.html")
        page.wait_for_selector(".gc-stages")
        total = page.evaluate("P2._cfg.steps.length")
        for step in range(1, total):
            page.wait_for_selector(f"#step-{step}.active")
            page.evaluate(SOLVE)
            if step == 2:
                # A paid stage and an unfinished lesson must survive together.
                before = snapshot(page)
                assert not before["complete"] and 0 < before["leaves"] < target
                assert page.evaluate("GC_SYNC.flushStudent()")["ok"]
                page.reload()
                page.wait_for_selector(".gc-stages")
                assert snapshot(page) == before, (track, slug, "partial")
                page.locator(".gc-stages button").nth(step).click()
        page.wait_for_selector(f"#step-{total}.active")
        before = snapshot(page)
        assert before["complete"] and before["completed"] == total - 1, (track, slug)
        assert before["choices"] and not before["mistakes"], (track, slug)
        assert before["leaves"] == before["stored"] == target, (track, slug, before)
        assert page.evaluate("GC_SYNC.flushStudent()")["ok"]
        page.reload()
        page.wait_for_selector(".gc-stages")
        assert snapshot(page) == before, (track, slug, "completed")
        assert page.locator(".gc-stages button:enabled").count() == total
        assert not page.is_visible(".gc-improve")
        assert not helpers["ERRORS"], helpers["ERRORS"]
    page.context.close()


if __name__ == "__main__":
    server = subprocess.Popen(["node", "tests/serve-accounts.cjs"], cwd=ROOT,
                              env={**os.environ, "TEST_LESSONS": "1"}, stdout=subprocess.PIPE)
    try:
        assert server.stdout.readline().startswith(b"Fictional accounts")
        with sync_playwright() as playwright:
            chromium = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM"))
            check(chromium, "elementary", "ניצן", "6611", {"05-5": 45, "06": 50, "07": 55, "08": 55})
            check(chromium, "middle", "שחר", "6622", {"05-5-basic": 85, "06": 100, "07": 115, "08": 92})
            chromium.close()
        print("All eight robot lessons passed partial and completed review with the expected leaf totals.")
    finally:
        server.terminate()
        server.wait(timeout=5)
