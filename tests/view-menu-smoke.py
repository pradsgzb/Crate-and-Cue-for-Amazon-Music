"""Exercise the title bar in the actual shadow-root workspace, entirely offline."""
import os
import shutil
from playwright.sync_api import sync_playwright

from youtube_harness import BOOT, ROOT, manifest, worker


def test_view(browser, origin):
    page = browser.new_page(viewport={'width': 1200, 'height': 810})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/*', lambda route: route.fulfill(content_type='text/html', body='<!doctype html><main></main>'))
    scripts = '\n;\n'.join((ROOT/file).read_text() for group in manifest['content_scripts']
                          if origin+'/*' in group['matches'] for file in group['js'])

    def start():
        page.goto(origin+'/')
        assert page.evaluate(BOOT, [worker, scripts])['open']
        page.evaluate("""()=>{
            window.trigger=panel.querySelector('header .cue-appearance-trigger');
            window.menu=$('cue-view-menu');
            window.visible=e=>!!e.getClientRects().length;
            $('playlists-tab').click();
        }""")

    def click(selector):
        element = page.evaluate_handle("s=>panel.querySelector(s)", selector)
        element.as_element().click(timeout=2500)
        element.dispose()

    start()
    assert page.evaluate("""trigger.textContent.trim()==='View' && !visible($('import-log')) &&
        !visible($('playlist-format')) && !visible(panel.querySelector('.playlist-input .pane-grip')) &&
        visible($('public-note')) && visible($('import-status')) && visible($('import'))""")
    page.evaluate("fill('playlist-json','My song, Artist'); trigger.focus()")
    page.keyboard.press('Enter')
    page.wait_for_function("trigger.getAttribute('aria-expanded')==='true'")
    page.keyboard.press('Tab')
    assert page.evaluate("panel.activeElement===$('cue-show-import-log')")
    page.keyboard.press('Space')
    assert page.evaluate("visible($('import-log')) && !$('cue-show-album-log').checked")
    for name in ('album-log', 'diagnostics', 'tips', 'handles'):
        click('#cue-show-'+name)
    page.keyboard.press('Escape')
    page.wait_for_function("trigger.getAttribute('aria-expanded')==='false'")
    assert page.evaluate("""visible($('playlist-format')) && visible(panel.querySelector('.playlist-input .pane-grip'))
        && $('playlist-json').value==='My song, Artist' && !$('storage-issue').getClientRects().length""")
    click('#albums-tab')
    assert page.evaluate("visible($('logs')) && visible($('urls'))")
    click('#studio-tab')
    assert page.evaluate("visible($('st-level'))")
    click('.cue-appearance-trigger')
    click('#cue-show-diagnostics')
    page.mouse.click(50, 100)
    page.wait_for_function("!menu.matches(':popover-open')")
    assert page.evaluate("!visible($('st-diagnostics')) && visible($('st-message'))")
    start()
    assert page.evaluate("""visible($('import-log')) && $('cue-show-import-log').checked &&
        $('cue-show-album-log').checked && !$('cue-show-diagnostics').checked && visible($('playlist-format'))""")
    page.set_viewport_size({'width': 320, 'height': 300})
    click('.cue-appearance-trigger')
    page.wait_for_function("menu.matches(':popover-open') && menu.getBoundingClientRect().left>=0")
    assert page.evaluate("""()=>{
        const b=menu.getBoundingClientRect();
        return b.right<=innerWidth && b.bottom<=innerHeight && b.top>=0 && menu.scrollWidth<=menu.clientWidth;
    }""")
    click('#cue-show-import-log')
    assert page.evaluate("!visible($('import-log')) && $('cue-show-album-log').checked")
    assert not errors, errors
    page.close()
    print('PASS defaults, keyboard, mouse, independent toggles, reload and narrow View menu', origin)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium'),
                                 args=['--no-sandbox'])
    for site in ('https://music.amazon.in', 'https://music.amazon.com', 'https://music.youtube.com'):
        test_view(browser, site)
    browser.close()
