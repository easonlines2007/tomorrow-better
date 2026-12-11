"""Replay the synthetic product flow against a production build."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import threading
from time import perf_counter

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def link(page, name):
    return page.get_by_role('link', name=name, exact=True)


def heading(page, name):
    return page.get_by_role('heading', name=name, exact=True)


def field(page, name, value):
    page.get_by_label(name, exact=True).fill(str(value))


def option(page, name, label):
    page.get_by_role('combobox', name=name, exact=True).select_option(label=label)


def save(page, action):
    button(page, action).click()
    expect(page.get_by_text('Canvis desats.', exact=True)).to_be_visible()


def verify_total(page, name, expected):
    total = page.locator('dl div').filter(has=page.locator('dt').get_by_text(name, exact=True)).locator('dd')
    expect(total).to_have_text(re.compile(expected))


def check_width(page):
    width = page.viewport_size['width']
    over = page.evaluate('document.documentElement.scrollWidth')
    assert width == over, (page.url.split('#')[-1], width, over)


def fill_task(page):
    expect(heading(page, 'Registre d’avui')).to_be_focused()
    expect(page.get_by_role('group', name='Símptomes', exact=True)).to_be_visible()
    page.get_by_role('checkbox', name='Cap símptoma', exact=True).tap()
    for name in ['3', 'Regular', 'Alt', 'Moderada']:
        tile = page.get_by_role('radio', name=name, exact=True)
        assert tile.bounding_box()['height'] >= 44
        tile.tap()


def save_at_edge(page):
    submit = button(page, 'Desa el registre')
    submit.evaluate("el => el.scrollIntoView({block: 'end'})")
    submit.tap()
    expect(page.locator('.diary-status')).to_contain_text('Registre desat')
    expect(page.locator('.diary-status')).to_be_in_viewport(ratio=0.98)


def check_trial(context, url):
    # Use the same browser, origin and demo name. The regular notebook must survive resets.
    normal = context.new_page()
    normal.goto(url)
    normal.get_by_text('Perfils de demostració', exact=True).click()
    button(normal, 'Carrega l’escenari').tap()
    link(normal, 'Permisos i dades').tap()
    normal.get_by_role('switch', name='Diari de salut').tap()
    link(normal, 'Torna al quadern').tap()
    link(normal, 'Registre d’avui').tap()
    normal.get_by_role('radio', name='0', exact=True).tap()
    save_at_edge(normal)
    expect(normal.locator('.trial-result')).to_have_count(0)

    page = context.new_page()
    page.goto(url + '?prova=1')
    expect(heading(page, 'Un dia de la Laia')).to_be_focused()
    check_width(page)
    start = button(page, 'Activa el diari i comença')
    entry = link(page, 'Registre d’avui')
    result = page.locator('.trial-result')
    start.tap()
    expect(heading(page, 'Laia')).to_be_focused()
    entry.tap()
    fill_task(page)
    save_at_edge(page)
    expect(result).to_contain_text('Cinc respostes correctes en menys de 30 s.')
    expect(result).to_be_in_viewport(ratio=0.98)
    check_width(page)
    first = result.text_content()
    button(page, 'Desa el registre').tap()
    expect(page.locator('.diary-status')).to_contain_text('revisió 1')
    assert result.text_content() == first

    button(page, 'Nova prova').tap()
    page.add_style_tag(content='html { font-size: 200% !important; }')
    check_width(page)
    start.tap()
    expect(heading(page, 'Laia')).to_be_focused()
    entry.tap()
    expect(button(page, 'Desa el registre')).to_be_visible()
    expect(page.locator('.diary-fields input:checked')).to_have_count(0)
    expect(result).to_have_count(0)
    save_at_edge(page)
    expect(result).to_contain_text('Les respostes no coincideixen')
    check_width(page)
    missed = result.text_content()
    page.get_by_role('radio', name='3', exact=True).tap()
    button(page, 'Desa el registre').tap()
    expect(page.locator('.diary-status')).to_contain_text('revisió 2')
    assert result.text_content() == missed

    page.reload()
    expect(result).to_have_count(0)
    start.tap()
    link(page, 'Permisos i dades').tap()
    for purpose in ['Llibre de comptes familiar', 'Temps de la ciutat', 'Ús per a la recerca']:
        expect(page.get_by_role('switch', name=purpose, exact=True)).not_to_be_checked()
    page.get_by_role('switch', name='Diari de salut').tap()
    expect(page.get_by_role('alert')).to_contain_text('Prova interrompuda')
    expect(result).to_have_count(0)
    page.close()
    normal.reload()
    expect(normal.locator('.diary-status')).to_contain_text('revisió 1')
    expect(normal.get_by_role('radio', name='0', exact=True)).to_be_checked()
    normal.close()
    print('Trial passed: first receipt, narrow screen, omissions, retry, revocation and notebook isolation.')


def prepare_laia(page):
    page.get_by_text('Perfils de demostració', exact=True).click()
    button(page, 'Carrega l’escenari').click()
    expect(heading(page, 'Laia')).to_be_visible()
    link(page, 'Permisos i dades').click()
    expect(heading(page, 'Permisos i dades')).to_be_focused()
    for purpose in ['Diari de salut', 'Llibre de comptes familiar', 'Temps de la ciutat']:
        switch = page.get_by_role('switch', name=purpose, exact=True)
        switch.click()
        expect(switch).to_be_checked()
    expect(page.get_by_role('switch', name='Ús per a la recerca', exact=True)).not_to_be_checked()
    link(page, 'Torna al quadern').click()
    expect(page.locator('.weather-source')).to_contain_text('Mostra sintètica')


def prepare_ledger(page):
    for day, category, amount in [('03', 'Tractament', 80), ('22', 'Transport', 20)]:
        field(page, 'Data de la despesa', f'2026-11-{day}')
        option(page, 'Categoria', category)
        field(page, 'Import en euros', amount)
        save(page, 'Afegeix la despesa')
    field(page, 'Data de les cures', '2026-11-22')
    field(page, 'Minuts de cures', 240)
    save(page, 'Afegeix les cures')
    field(page, 'Data de sol·licitud', '2026-11-02')
    option(page, 'Decisió', 'Aprovada')
    field(page, 'Data de decisió', '2026-11-20')
    save(page, 'Afegeix la sol·licitud')
    page.get_by_text('Cobraments de l’ajut', exact=True).click()
    field(page, 'Data del cobrament', '2026-11-25')
    field(page, 'Import rebut en euros', 60)
    save(page, 'Registra el cobrament')
    for index in range(2):
        page.get_by_role('combobox', name='Despesa per vincular', exact=True).select_option(index=index)
        save(page, 'Vincula la despesa')


def replay(page, context, url, stop_server):
    page.goto(url)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    expect(heading(page, 'El diari de la Laia.')).to_be_visible()
    expect(link(page, 'Registre d’avui')).to_have_count(0)
    button(page, 'Crea un perfil').click()
    expect(heading(page, 'Perfil A')).to_be_visible()
    link(page, 'Historial').click()
    expect(link(page, 'Permisos i dades')).to_be_visible()
    link(page, 'Torna al quadern').click()
    prepare_laia(page)
    start = perf_counter()
    link(page, 'Registre d’avui').click()
    fill_task(page)
    button(page, 'Desa el registre').tap()
    expect(page.locator('.diary-status')).to_contain_text('Registre desat')
    elapsed = perf_counter() - start
    print(f'Automated check-in from home: {elapsed:.2f} seconds')
    check_width(page)
    link(page, 'Veure la previsió').click()
    expect(heading(page, 'Previsió de fatiga')).to_be_focused()
    expect(page.locator('.prediction')).to_contain_text('71 parelles de dies')
    expect(page.locator('.prediction')).to_contain_text('Diari i temperatura')
    button(page, 'Desa el pla').click()
    expect(page.get_by_text('Descans · Tarda', exact=True)).to_be_visible()
    link(page, 'Torna al quadern').click()
    link(page, 'Llibre de comptes').click()
    prepare_ledger(page)
    field(page, 'Reemborsament en euros', 60)
    save(page, 'Assigna el cobrament')
    verify_total(page, 'Espera del cobrament', r'^23 dies$')
    verify_total(page, 'Avançat per la família', r'^100,00')
    verify_total(page, 'Reemborsat', r'^60,00')
    verify_total(page, 'Cost net de la família', r'^40,00')
    verify_total(page, 'Temps de cures', r'^4 h$')
    check_width(page)
    link(page, 'Torna al quadern').click()
    link(page, 'Resum per a la visita').click()
    option(page, 'Període del resum', '30 dies')
    report = page.get_by_role('article', name='Previsualització del resum')
    expect(report).to_contain_text('de cobertura')
    expect(report).not_to_contain_text('Cost net de la família')
    page.get_by_role('checkbox', name='Inclou les despeses').check()
    verify_total(page, 'Cost net de la família', r'^40,00')
    link(page, 'Torna al quadern').click()
    link(page, 'Recerca amb dades sintètiques').click()
    expect(button(page, 'Descarrega el CSV')).to_have_count(0)
    page.close()
    # Playwright WebKit's offline toggle can reject navigation before the worker
    # runs. Close the listening socket in both engines and verify the response.
    if context.browser.browser_type.name == 'chromium':
        context.set_offline(True)
    stop_server()
    page = context.new_page()
    assert page.goto(url).from_service_worker
    expect(heading(page, 'Laia')).to_be_visible()
    link(page, 'Registre d’avui').click()
    expect(page.locator('.diary-status')).to_contain_text('revisió 1')
    button(page, 'Desa el registre').click()
    expect(page.locator('.diary-status')).to_contain_text('revisió 1')
    page.reload()
    expect(page.locator('.diary-status')).to_contain_text('revisió 1')
    assert page.goto(url + '?prova=1').from_service_worker
    button(page, 'Activa el diari i comença').tap()
    link(page, 'Registre d’avui').tap()
    fill_task(page)
    save_at_edge(page)
    expect(page.locator('.trial-result')).to_contain_text('Cinc respostes correctes')
    print('End-to-end check passed: prediction, plan, 23 days, €40, report and denied research.')
    print('With the server closed, the worker served both notebooks and the trial saved a new entry.')


def check_large_text(context, url):
    page = context.new_page()
    page.goto(url)
    page.add_style_tag(content='html { font-size: 200% !important; }')
    check_width(page)
    page.get_by_text('Perfils de demostració', exact=True).click()
    button(page, 'Carrega l’escenari').click()
    expect(heading(page, 'Laia')).to_be_visible()
    check_width(page)
    link(page, 'Permisos i dades').click()
    expect(heading(page, 'Permisos i dades')).to_be_focused()
    check_width(page)
    page.get_by_role('switch', name='Diari de salut', exact=True).press('Space')
    expect(page.get_by_role('switch', name='Diari de salut', exact=True)).to_be_checked()
    link(page, 'Torna al quadern').click()
    link(page, 'Registre d’avui').click()
    expect(button(page, 'Desa el registre')).to_be_enabled()
    check_width(page)
    first_choice = page.get_by_role('checkbox', name='Cap símptoma', exact=True)
    tab = 'Tab'
    page.keyboard.press(tab)
    if context.browser.browser_type.name == 'webkit' and page.evaluate('document.activeElement === document.body'):
        # With macOS keyboard navigation off, Option+Tab includes checkboxes and links.
        heading(page, 'Registre d’avui').focus()
        tab = 'Alt+Tab'
        page.keyboard.press(tab)
    expect(first_choice).to_be_focused()
    page.keyboard.press('Space')
    expect(first_choice).to_be_checked()
    expect(page.get_by_role('group', name='Fatiga', exact=True)).to_have_accessible_description(
        re.compile(r'0 · Gens\s*4 · Molta'))
    for _ in page.get_by_role('checkbox').all():
        page.keyboard.press(tab)
    zero = page.get_by_role('radio', name='0', exact=True)
    expect(zero).to_be_focused()
    page.keyboard.press('Space')
    page.keyboard.press('Shift+' + tab)
    expect(button(page, 'Omet Fatiga')).to_be_focused()
    page.keyboard.press('Enter')
    expect(zero).to_be_focused()
    expect(zero).not_to_be_checked()
    for steps, name in [(3, '3'), (1, 'Regular'), (2, 'Alt'), (1, 'Moderada')]:
        for _ in range(steps):
            page.keyboard.press('ArrowRight')
        expect(page.get_by_role('radio', name=name, exact=True)).to_be_checked()
        page.keyboard.press(tab)
    submit = button(page, 'Desa el registre')
    expect(submit).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.locator('.diary-status')).to_contain_text('Registre desat')
    expect(submit).to_be_focused()
    expect(page.locator('.diary-status')).to_be_in_viewport(ratio=0.98)
    page.keyboard.press(tab)
    expect(link(page, 'Veure la previsió')).to_be_focused()
    page.keyboard.press('Enter')
    expect(heading(page, 'Previsió de fatiga')).to_be_focused()
    expect(page.get_by_role('heading', name='Pla per a demà', level=2)).to_be_visible()
    plan = button(page, 'Desa el pla')
    expect(plan).to_be_enabled()
    plan.press('Enter')
    expect(page.get_by_text('Pla desat.', exact=True)).to_be_visible()
    expect(plan).to_be_focused()
    page.keyboard.press(tab)
    expect(button(page, 'Cancel·la el pla')).to_be_focused()
    page.keyboard.press('Enter')
    expect(page.get_by_text('Pla cancel·lat.', exact=True)).to_be_visible()
    expect(plan).to_be_focused()
    check_width(page)
    print('320px / 200%: keyboard check-in, omission, receipt, prediction and plan focus checked.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=Path(__file__).resolve().parents[1] / 'dist')
    parser.add_argument('--engine', choices=['chrome', 'webkit'], default='chrome')
    args = parser.parse_args()
    if not (args.dist / 'sw.js').is_file():
        parser.error('Run npm run build first.')
    handler = partial(QuietHandler, directory=str(args.dist))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        with sync_playwright() as playwright:
            browser = (playwright.webkit.launch() if args.engine == 'webkit'
                       else playwright.chromium.launch(channel='chrome'))
            print(args.engine, browser.version)
            errors = []
            def monitor(page):
                page.on('pageerror', lambda error: errors.append(type(error).__name__))
            large = browser.new_context(viewport={'width': 320, 'height': 850}, is_mobile=True, has_touch=True)
            large.on('page', monitor)
            try:
                check_large_text(large, url)
            finally:
                large.close()
            trial = browser.new_context(viewport={'width': 320, 'height': 650}, is_mobile=True, has_touch=True)
            trial.on('page', monitor)
            try:
                check_trial(trial, url)
            finally:
                trial.close()
            main_context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            main_context.on('page', monitor)
            def stop_server():
                server.shutdown()
                server.server_close()
            replay(main_context.new_page(), main_context, url, stop_server)
            assert not errors, errors
            browser.close()


if __name__ == '__main__':
    main()
