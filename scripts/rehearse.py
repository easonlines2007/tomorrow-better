"""Rehearse the prepared Marc demo in a disposable browser and print both clinic views."""

import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import threading

from playwright.sync_api import expect, sync_playwright

from acceptance import (QuietHandler, button, check_width, field, heading, link, option,
                        prepare_marc, tab_link, save, save_at_edge, verify_total)

ROOT = Path(__file__).resolve().parents[1]


def check_browser_accessibility(page):
    # Check the browser tree as well as the DOM labels. This cannot verify spoken output.
    session = page.context.new_cdp_session(page)
    try:
        nodes = session.send('Accessibility.getFullAXTree')['nodes']
    finally:
        session.detach()
    tree = {(n['role']['value'], n.get('name', {}).get('value', '')): n
            for n in nodes if not n.get('ignored')}
    for title in ['Símptomes', 'Fatiga', 'Estrès d’avui']:
        assert ('group', title) in tree and ('button', 'Omet ' + title) in tree
    assert '1 · Gens' in tree['group', 'Fatiga']['description']['value']
    assert '10 · Molta' in tree['group', 'Fatiga']['description']['value']
    for name in ['Cap símptoma', '6', '4']:
        control = tree['checkbox' if name == 'Cap símptoma' else 'radio', name]
        assert any(p['name'] == 'checked' and p['value']['value'] == 'true' for p in control['properties'])
    status = tree['status', '']
    assert any(p['name'] == 'live' and p['value']['value'] == 'polite' for p in status['properties'])
    assert ('link', 'Veure la previsió') in tree
    print('Chrome accessibility tree: three groups, choices, omit buttons, range, live status and link checked.')


def rehearse(page, url, args):
    page.goto(url)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    if args.axe:
        page.add_script_tag(path=args.axe)
        print('axe-core', page.evaluate('axe.version'))
    audits = []

    def audit(state):
        check_width(page)
        if args.axe:
            problems = page.evaluate('async () => (await axe.run()).violations.map(r => r.id)')
            assert not problems, (state, problems)
            audits.append(state)

    def shot(name, target=None, top=24):
        if not args.shots:
            return
        if target:
            page.locator(target).first.evaluate(
                '(el, top) => window.scrollBy(0, el.getBoundingClientRect().top - top)', top)
        # Let the native tap highlight fade before capturing the unmodified page.
        page.wait_for_timeout(350)
        page.screenshot(path=args.shots / (name + '.png'))

    def print_summary(filename):
        # Let the app re-check consent when the print button is activated.
        page.evaluate('() => { window.printRequested = false; window.print = () => { window.printRequested = true } }')
        button(page, 'Imprimeix o desa en PDF').tap()
        page.wait_for_function('window.printRequested')
        page.pdf(path=args.output / filename, prefer_css_page_size=True, print_background=True, tagged=True)

    audit('welcome')
    prepare_marc(page)
    back = tab_link(page, 'Avui')
    audit('home')
    shot('home', '.masthead', 0)
    link(page, 'Edita el registre').tap()
    expect(button(page, 'Desa el registre')).to_be_enabled()
    shot('blank', '#check-in-title')
    page.get_by_role('checkbox', name='Cap símptoma', exact=True).tap()
    page.get_by_role('radio', name='6', exact=True).tap()
    page.get_by_role('group', name='Estrès d’avui').get_by_role('radio', name='4', exact=True).tap()
    save_at_edge(page)
    check_browser_accessibility(page)
    audit('saved')
    shot('saved', '.diary-status', 560)
    link(page, 'Veure la previsió').tap()
    expect(page.locator('.prediction-metrics dd').first).to_have_text('6,2 / 10')
    expect(page.locator('.weather-source')).to_contain_text('Mostra sintètica')
    shot('forecast', '.prediction')
    page.locator('.analysis-toggle > summary').tap()
    page.locator('.weather-card > summary').tap()
    shot('weather', '.weather-card')
    page.locator('.analysis-toggle > summary').tap()
    page.locator('summary').filter(has_text='Pla per a demà').tap()
    button(page, 'Desa el pla').tap()
    expect(page.get_by_text('Descans · Tarda', exact=True)).to_be_visible()
    shot('plan', '.tomorrow-plan', 260)
    audit('plan')

    back.tap()
    tab_link(page, 'Despeses').tap()
    expect(page.locator('.ledger-actions')).to_be_visible()
    for control in page.locator('.ledger-actions > details > summary').all():
        control.click()
    page.locator('.ledger-manage > summary').click()
    save(page, 'Retira l’assignació')
    field(page, 'Data de càlcul', '2026-11-24')
    expect(page.get_by_text('Aprovada, pendent de cobrament', exact=True)).to_be_visible()
    verify_total(page, 'Espera de la decisió', r'^18 dies$')
    verify_total(page, 'Espera del cobrament', r'^22 dies$')
    verify_total(page, 'Cost net de la família', r'^100,00')
    shot('pending', '.applications')
    field(page, 'Data de càlcul', '2026-11-25')
    verify_total(page, 'Espera del cobrament', r'^23 dies$')
    verify_total(page, 'Ajuts sense assignar', r'^60,00')
    shot('received', '.applications')
    shot('bills', '.feature-card .record-list')
    shot('unmatched', 'section:has(#match-amount)')
    field(page, 'Reemborsament en euros', 60)
    shot('assign', '#match-amount', 550)
    save(page, 'Assigna el cobrament')
    for name, value in [('Avançat per la família', '^100,00'), ('Reemborsat', '^60,00'),
                        ('Cost net de la família', '^40,00'), ('Temps de cures', '^4 h$')]:
        verify_total(page, name, value)
    shot('matched', 'section:has(#match-amount)')
    audit('ledger')

    tab_link(page, 'Més').tap()
    link(page, 'Resum per a la visita').tap()
    option(page, 'Període del resum', '30 dies')
    report = page.get_by_role('article', name='Previsualització del resum')
    expect(report).to_contain_text('de cobertura')
    expect(report).not_to_contain_text('Cost net de la família')
    expect(report).not_to_contain_text('Temps de cures')
    shot('options', '.clinic-controls h1')
    shot('summary', '.clinic-report')
    print_summary('visita-diari.pdf')
    for name in ['Inclou les despeses', 'Inclou les cures']:
        page.get_by_role('checkbox', name=name, exact=True).check()
    verify_total(page, 'Cost net de la família', r'^40,00')
    expect(report).to_contain_text('Temps de cures · 4 h')
    shot('opt-in', '.clinic-controls h1')
    shot('finance', '.clinic-report .result-list', 160)
    print_summary('visita-familia.pdf')
    audit('summary')

    tab_link(page, 'Més').tap()
    link(page, 'Permisos i dades').tap()
    expect(page.get_by_role('switch', name='Ús per a la recerca')).not_to_be_checked()
    shot('permissions', '#consent-research-title', 512)
    audit('permissions')
    tab_link(page, 'Més').tap()
    link(page, 'Recerca amb dades sintètiques').tap()
    expect(button(page, 'Descarrega el CSV')).to_have_count(0)
    audit('research')
    back.tap()
    tab_link(page, 'Historial').tap()
    expect(heading(page, 'Historial')).to_be_visible()
    audit('history')
    back.tap()
    page.context.set_offline(True)
    assert page.reload().from_service_worker
    tab_link(page, 'Previsió').tap()
    page.locator('summary').filter(has_text='Pla per a demà').tap()
    expect(page.get_by_text('Descans · Tarda', exact=True)).to_be_visible()
    shot('offline', '.masthead', 0)
    print('Demo checked: grant, family balance, 2 clinic views, research off and cached plan.')
    if args.axe:
        print('No automated violations reported for', ', '.join(audits))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='Destination for the two synthetic PDFs.')
    parser.add_argument('--shots', type=Path, help='Optional directory for mobile screenshots.')
    parser.add_argument('--axe', type=Path, help='Optional path to a local axe.min.js.')
    args = parser.parse_args()
    dist = ROOT / 'dist'
    if not (dist / 'sw.js').is_file():
        parser.error('Run npm run build first.')
    for directory in (args.output, args.shots):
        if directory:
            directory.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(dist))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{server.server_port}/'
        with sync_playwright() as pw, pw.chromium.launch(channel='chrome') as browser:
            page = browser.new_page(viewport={'width': 390, 'height': 730}, device_scale_factor=2,
                                    has_touch=True, is_mobile=True, locale='ca-ES', timezone_id='Europe/Madrid')
            errors = []
            page.on('pageerror', lambda _: errors.append('page error'))
            page.context.on('request', lambda r: None if r.url.startswith(url) else errors.append('external request'))
            rehearse(page, url, args)
            assert not errors, errors


if __name__ == '__main__':
    main()
