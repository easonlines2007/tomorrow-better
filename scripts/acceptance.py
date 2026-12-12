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
    start_empty(normal)
    link(normal, 'Registre d’avui').tap()
    normal.get_by_role('radio', name='6', exact=True).tap()
    save_at_edge(normal)
    expect(normal.locator('.trial-result')).to_have_count(0)

    page = context.new_page()
    page.goto(url + '?prova=1')
    expect(heading(page, 'Dia d’en Marc')).to_be_focused()
    check_width(page)
    start = button(page, 'Activa el diari i comença')
    entry = link(page, 'Registre d’avui')
    result = page.locator('.trial-result')
    start.tap()
    expect(heading(page, 'Marc')).to_be_focused()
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
    expect(heading(page, 'Marc')).to_be_focused()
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
    expect(normal.get_by_role('radio', name='6', exact=True)).to_be_checked()
    normal.close()
    print('Trial passed: first receipt, narrow screen, omissions, retry, revocation and notebook isolation.')


def tab_link(page, name):
    return link(page.get_by_role('navigation'), name)


def start_empty(page):
    page.locator('.mode-list button').first.click()
    expect(heading(page, 'Com et trobes avui?')).to_be_visible()


def prepare_marc(page):
    page.locator('.mode-list button').last.click()
    expect(heading(page, 'Hola, Marc!')).to_be_visible()
    expect(page.locator('.daily-score')).to_contain_text('6,2')


def measurements(page):
    page.locator('.watch-inputs summary').click()
    inputs = page.get_by_role('spinbutton')
    for i, value in enumerate(['5.5', '78', '12600', '0.6']):
        expect(inputs.nth(i)).to_have_value('')
        inputs.nth(i).fill(value)


def prepare_ledger(page):
    for control in page.locator('.ledger-actions > details > summary').all():
        control.click()
    field(page, 'Data de càlcul', '2026-12-01')
    for day, category, amount in [('03', 'Tractament', 80), ('22', 'Transport', 20)]:
        field(page, 'Data de la despesa', f'2026-11-{day}')
        option(page, 'Categoria', category)
        field(page, 'Import en euros', amount)
        save(page, 'Afegeix la despesa')
    expect(page.locator('#cost-metric')).to_have_value('spentCents')
    expect(page.locator('.cost-trend figcaption strong')).to_contain_text('100,00')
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
    page.locator('.link-suggestions summary').click()
    expect(button(page, 'Confirma el vincle')).to_have_count(2)
    button(page, 'Confirma el vincle').first.click()
    expect(button(page, 'Confirma el vincle')).to_have_count(1)
    expect(page.locator('#cost-metric')).to_have_value('netCents')
    page.locator('.ledger-manage > summary').click()
    page.get_by_role('combobox', name='Despesa per vincular', exact=True).select_option(index=1)
    save(page, 'Vincula la despesa')
    expect(page.locator('.link-suggestions')).to_have_count(0)


def replay(page, context, url, stop_server):
    page.goto(url)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    expect(page.locator('.mode-list button')).to_have_count(2)
    expect(page.locator('body')).not_to_contain_text('Laia')
    start_empty(page)
    expect(page.locator('.daily-score')).to_have_count(0)
    expect(page.locator('.week-strip > div')).to_have_count(7)
    expect(page.locator('.week-strip .recorded')).to_have_count(0)
    tab_link(page, 'Historial').click()
    expect(heading(page, 'Cap registre en aquest període')).to_be_visible()
    tab_link(page, 'Avui').click()
    link(page, 'Registre d’avui').click()
    page.get_by_role('radio', name='6', exact=True).tap()
    page.get_by_role('group', name='Estrès d’avui').get_by_role('radio', name='4', exact=True).tap()
    measurements(page)
    save_at_edge(page)
    link(page, 'Veure la previsió').click()
    expect(page.locator('.prediction-metrics dd').first).to_have_text('6,8 / 10')
    tab_link(page, 'Avui').click()
    link(page, 'Edita el registre').click()
    page.locator('.watch-inputs summary').click()
    page.get_by_role('spinbutton', name='Son d’ahir a la nit (h)').fill('8')
    save_at_edge(page)
    expect(page.locator('.diary-status')).to_contain_text('revisió 2')
    tab_link(page, 'Avui').click()
    page.reload()
    expect(page.locator('.daily-score')).to_contain_text('6,2')
    expect(page.locator('.week-strip .recorded')).to_have_count(1)
    tab_link(page, 'Historial').click()
    expect(page.locator('.history-days')).to_contain_text('Fatiga · 6/10')
    tab_link(page, 'Despeses').click()
    link(page, 'Permisos i dades').click()
    page.get_by_role('switch', name='Llibre de comptes familiar').click()
    expect(page.get_by_role('switch', name='Llibre de comptes familiar')).to_be_checked()
    tab_link(page, 'Despeses').click()
    expect(page.locator('.ledger-actions')).to_be_visible()
    prepare_ledger(page)
    field(page, 'Reemborsament en euros', 60)
    save(page, 'Assigna el cobrament')
    verify_total(page, 'Espera del cobrament', r'^23 dies$')
    verify_total(page, 'Avançat per la família', r'^100,00')
    verify_total(page, 'Reemborsat', r'^60,00')
    verify_total(page, 'Cost net de la família', r'^40,00')
    verify_total(page, 'Temps de cures', r'^4 h$')
    # A time shortcut fills the field. Only a form submit changes the ledger.
    page.locator('.care-presets button').nth(2).click()
    expect(page.locator('#care-value')).to_have_value('60')
    verify_total(page, 'Temps de cures', r'^4 h$')
    field(page, 'Data de les cures', '2026-11-26')
    save(page, 'Afegeix les cures')
    verify_total(page, 'Temps de cures', r'^5 h$')
    recent = page.locator('.ledger-entries .record-list button').first
    recent.click()
    expect(page.locator('#care-value')).to_be_focused()
    field(page, 'Minuts de cures', 30)
    save(page, 'Desa els canvis')
    verify_total(page, 'Temps de cures', r'^4,5 h$')
    recent.click()
    page.once('dialog', lambda dialog: dialog.accept())
    page.locator('.remove-entry').click()
    verify_total(page, 'Temps de cures', r'^4 h$')
    trend = page.locator('.cost-trend')
    trend.locator('summary').click()
    expect(trend.locator('li strong')).to_have_text([re.compile(r'^80,00'), re.compile(r'^100,00'), re.compile(r'^40,00')])
    trend.locator('#care-rate').fill('12,50')
    expect(trend.locator('output')).to_contain_text('50,00')
    verify_total(page, 'Cost net de la família', r'^40,00')
    option(page, 'Indicador acumulat', 'Temps de cures')
    expect(trend.locator('li strong').last).to_have_text('4 h')
    field(page, 'Data inicial del resum', '2026-11-22')
    verify_total(page, 'Cost net de la família', r'^20,00')
    field(page, 'Data inicial del resum', '2026-12-02')
    expect(page.get_by_role('alert')).to_contain_text('Comprova')
    field(page, 'Data inicial del resum', '')
    page.locator('.brand').click()
    button(page, 'English').click()
    expect(heading(page, 'Family cost trends')).to_be_visible()
    expect(trend.locator('figcaption strong')).to_contain_text('€40.00')
    check_width(page)
    page.locator('.brand').click()
    button(page, 'Català').click()
    check_width(page)
    tab_link(page, 'Més').click()
    link(page, 'Canvia de diari').click()
    prepare_marc(page)
    tab_link(page, 'Previsió').click()
    expect(page.locator('.weather-source')).to_contain_text('Mostra sintètica')
    expect(page.locator('.prediction-metrics dd').first).to_have_text('6,2 / 10')
    expect(page.locator('.method')).to_be_hidden()
    expect(page.locator('.prediction .forecast-factors strong')).to_have_text(['6 /10', '7,8 h'])
    expect(page.locator('.gauge .comparison')).to_contain_text('+0,2')
    page.locator('.analysis-toggle > summary').click()
    expect(page.locator('.method')).to_be_visible()
    expect(page.locator('.method dl > div')).to_have_count(4)
    expect(page.locator('.weather-measures').first).to_be_hidden()
    page.locator('.weather-card > summary').click()
    expect(page.locator('.weather-measures').first).to_contain_text('Pressió atmosfèrica')
    page.locator('summary').filter(has_text='Altres símptomes al vespre').click()
    expect(page.locator('.prediction-symptom-list > li strong')).to_have_count(3)
    page.locator('summary').filter(has_text='Pla per a demà').click()
    button(page, 'Desa el pla').click()
    expect(page.get_by_text('Descans · Tarda', exact=True)).to_be_visible()
    tab_link(page, 'Despeses').click()
    verify_total(page, 'Cost net de la família', r'^40,00')
    tab_link(page, 'Més').click()
    link(page, 'Resum per a la visita').click()
    option(page, 'Període del resum', '30 dies')
    report = page.get_by_role('article', name='Previsualització del resum')
    expect(report).to_contain_text('de cobertura')
    page.get_by_role('checkbox', name='Inclou la previsió').check()
    expect(report).to_contain_text('6,2 / 10')
    expect(report).not_to_contain_text('Cost net de la família')
    page.get_by_role('checkbox', name='Inclou les despeses').check()
    verify_total(page, 'Cost net de la família', r'^40,00')
    tab_link(page, 'Més').click()
    link(page, 'Recerca amb dades sintètiques').click()
    expect(button(page, 'Descarrega el CSV')).to_have_count(0)
    tab_link(page, 'Més').click()
    link(page, 'Permisos i dades').click()
    page.get_by_role('switch', name='Temps de la ciutat').click()
    expect(page.get_by_role('switch', name='Temps de la ciutat')).not_to_be_checked()
    tab_link(page, 'Previsió').click()
    expect(page.locator('.prediction-metrics dd').first).to_be_visible()
    expect(page.locator('.weather-card')).to_have_count(0)
    tab_link(page, 'Més').click()
    page.locator('.menu-list select').select_option(label='Perfil A')
    link(page, 'Edita el registre').click()
    expect(page.locator('.diary-status')).to_contain_text('revisió 2')
    page.locator('.identity').click()
    page.locator('.mode-list button').last.click()
    expect(heading(page, 'Hola, Marc!')).to_be_visible()
    page.close()
    # Playwright WebKit's offline toggle can reject navigation before the worker
    # runs. Close the listening socket in both engines and verify the response.
    if context.browser.browser_type.name == 'chromium':
        context.set_offline(True)
    stop_server()
    page = context.new_page()
    assert page.goto(url).from_service_worker
    expect(heading(page, 'Hola, Marc!')).to_be_visible()
    link(page, 'Edita el registre').click()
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
    start_empty(page)
    check_width(page)
    tab_link(page, 'Més').click()
    link(page, 'Permisos i dades').click()
    expect(heading(page, 'Permisos i dades')).to_be_focused()
    check_width(page)
    expect(page.get_by_role('switch', name='Diari de salut', exact=True)).to_be_checked()
    tab_link(page, 'Avui').click()
    link(page, 'Registre d’avui').click()
    expect(button(page, 'Desa el registre')).to_be_enabled()
    check_width(page)
    first_choice = page.get_by_role('group', name='Fatiga', exact=True).get_by_role('radio', name='1', exact=True)
    assistant = button(page, 'Assistent de veu')
    tab = 'Tab'
    page.keyboard.press(tab)
    if context.browser.browser_type.name == 'webkit' and not assistant.evaluate('el => document.activeElement === el'):
        # With macOS keyboard navigation off, Option+Tab includes checkboxes and links.
        heading(page, 'Registre d’avui').focus()
        tab = 'Alt+Tab'
        page.keyboard.press(tab)
    expect(assistant).to_be_focused()
    page.keyboard.press(tab)
    expect(button(page, 'Nota de veu')).to_be_focused()
    page.keyboard.press(tab)
    expect(first_choice).to_be_focused()
    expect(page.get_by_role('group', name='Fatiga', exact=True)).to_have_accessible_description(
        re.compile(r'1 · Gens\s*10 · Molta'))
    first = first_choice
    page.keyboard.press('Space')
    page.keyboard.press('Shift+' + tab)
    expect(button(page, 'Omet Fatiga')).to_be_focused()
    page.keyboard.press('Enter')
    expect(first).to_be_focused()
    expect(first).not_to_be_checked()
    expect(page.locator('.rating-value')).to_have_count(0)
    for title, steps, name in [('Fatiga', 5, '6'), ('Estrès d’avui', 3, '4')]:
        for _ in range(steps):
            page.keyboard.press('ArrowRight')
        expect(page.get_by_role('group', name=title, exact=True).get_by_role('radio', name=name, exact=True)).to_be_checked()
        page.keyboard.press(tab)
    expect(page.locator('.rating-value')).to_have_text(['6 / 10', '4 / 5'])
    first_symptom = page.get_by_role('checkbox', name='Cap símptoma', exact=True)
    expect(first_symptom).to_be_focused()
    page.keyboard.press('Space')
    for _ in page.get_by_role('checkbox').all():
        page.keyboard.press(tab)
    expect(page.locator('.watch-inputs summary')).to_be_focused()
    page.keyboard.press('Enter')
    for i, value in enumerate(['5', '78', '12600', '1']):
        page.keyboard.press(tab)
        expect(page.get_by_role('spinbutton').nth(i)).to_be_focused()
        page.keyboard.type(value)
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
    analysis = page.locator('.analysis-toggle > summary')
    expect(analysis).to_be_visible()
    analysis.press('Enter')
    expect(page.locator('.prediction-details dt').first).to_be_visible()
    page.locator('summary').filter(has_text='Altres símptomes al vespre').press('Enter')
    expect(page.locator('.prediction-symptoms')).to_be_visible()
    page.locator('summary').filter(has_text='Pla per a demà').press('Enter')
    check_width(page)
    expect(page.locator('.tomorrow-plan')).to_be_visible()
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


def check_switch(context, url):
    page = context.new_page()
    # Simulate both a remote voice and a failing local one. No audio or health text leaves the page.
    page.add_init_script("""(() => {
      const voices = [{lang: 'en-GB', localService: false}, {lang: 'en-GB', localService: true}]
      const synth = new EventTarget()
      synth.getVoices = () => voices
      synth.cancel = () => {}
      synth.speak = phrase => {
        window.usedLocalVoice = phrase.voice === voices[1]
        phrase.onerror()
      }
      Object.defineProperty(window, 'speechSynthesis', {value: synth})
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {value: class {}})
    })()""")
    page.goto(url)
    start_empty(page)
    tab_link(page, 'Més').click()
    button(page, 'Controls grans i registre amb un botó').click()
    tab_link(page, 'Avui').click()
    link(page, 'Registre d’avui').click()
    page.locator('.brand').click()
    button(page, 'English').click()
    page.reload()
    target = page.locator('.switch-target')
    expect(target).to_contain_text('Start scanning')
    page.add_style_tag(content='html { font-size: 200% !important; }')
    check_width(page)
    measurements(page)
    page.locator('.switch-input select').select_option('1')
    narration = page.get_by_role('checkbox', name='Read aloud with an on-device voice')
    narration.check()
    target.press('Space')
    expect(target).to_contain_text('Fatigue')
    expect(narration).not_to_be_checked()
    assert page.evaluate('window.usedLocalVoice')
    expect(target).to_have_text(re.compile(r'10\s*2$'))
    target.press('Space')
    expect(target).to_contain_text('Today’s stress')
    target.press('Escape')
    expect(page.get_by_role('group', name='Fatigue', exact=True).get_by_role('radio', name='2')).to_be_checked()
    expect(page.locator('.diary-status')).to_be_empty()
    page.locator('.switch-input select').select_option('8')
    target.tap()
    target.press('ArrowRight')
    page.locator('.switch-input select').focus()
    expect(target).to_contain_text('Resume')
    target.press('Enter')
    for _ in range(4):
        target.press('ArrowRight')
    target.press('Space')
    for _ in range(3):
        target.press('ArrowRight')
    target.press('Space')
    expect(target).to_contain_text('Continue to save')
    for _ in range(3):
        target.press('ArrowRight')
    target.press('Space')
    expect(target).to_contain_text('Symptoms')
    target.press('ArrowRight')
    target.press('ArrowRight')
    expect(target).to_contain_text('Add · Pain')
    target.press('Space')
    expect(page.get_by_role('checkbox', name='Pain', exact=True)).to_be_checked()
    check_width(page)
    target.press('Space')
    expect(target).to_contain_text('Confirm and save')
    expect(page.locator('.diary-status')).to_be_empty()
    target.press('Enter')
    expect(page.locator('.diary-status')).to_contain_text('Entry saved · revision 1')
    expect(page.locator('.diary-receipt')).to_be_focused()
    link(page, 'View forecast').click()
    expect(page.locator('.prediction-metrics dd').first).to_have_text('6.8 / 10')
    check_width(page)
    page.goto(url + '#historial')
    expect(page.locator('.history-days')).to_contain_text('Fatigue · 6/10')
    print('Single-switch check-in, timing, edits, confirmation and saved forecast passed.')


def check_motion(context, url):
    page = context.new_page()
    page.goto(url)
    expect(page.locator('.intro .signature')).to_be_visible()
    assert page.locator('.intro .signature').evaluate("el => el.isEqualNode(document.querySelector('.brand .signature'))")
    page.touchscreen.tap(155, 210)
    expect(page.locator('.intro')).to_have_count(0)
    expect(page.locator('.brand .signature')).to_be_visible()
    prepare_marc(page)
    tabs = page.locator('.tabs a')
    indicator = page.locator('.tab-indicator')
    page.wait_for_function("() => !document.getAnimations().length")
    expect(page.locator('.week-strip .recorded')).to_have_count(7)
    # A connector must stop at the adjacent badge rim, clear of the tick.
    assert page.locator('.week-strip').evaluate("""strip =>
        [...strip.children].slice(1).every(day => {
            const bridge = getComputedStyle(day, '::before')
            const end = day.getBoundingClientRect().right - parseFloat(bridge.right)
            const start = end - parseFloat(bridge.width)
            const previous = day.previousElementSibling.querySelector('span').getBoundingClientRect()
            const current = day.querySelector('span').getBoundingClientRect()
            return Math.abs(start - previous.right) < 2 && Math.abs(end - current.left) < 2
        })""")
    # Change direction before the indicator settles. The last tap wins.
    assert page.evaluate("""async () => {
        const tabs = document.querySelectorAll('.tabs a')
        for (const index of [0, 0, 1, 4, 2, 3]) {
            const drawing = tabs[index].querySelector('svg')
            tabs[index].click()
            await new Promise(requestAnimationFrame)
            const next = tabs[index].querySelector('svg')
            if (next === drawing || !next.getAnimations({subtree:true}).length) return false
        }
        return true
    }""")
    expect(tabs.nth(3)).to_have_attribute('aria-current', 'page')
    expect(page.locator('main h1')).to_be_focused()
    period = page.locator('.ledger-actions > details > summary').last
    expect(period).to_be_visible()
    page.wait_for_function("() => !document.getAnimations().length")
    assert indicator.evaluate("""el => {
        const target = document.querySelector('.tabs a[aria-current]').getBoundingClientRect()
        const actual = el.getBoundingClientRect()
        return Math.abs(target.left - actual.left) < 1 && Math.abs(target.width - actual.width) < 1
    }""")
    period.evaluate("""el => scrollBy(0, el.getBoundingClientRect().bottom
        - document.querySelector('.tabs').getBoundingClientRect().top + 8)""")
    period.tap()
    expect(page.locator('#ledger-through')).to_be_visible()
    page.wait_for_function("""() => {
        const last = document.querySelector('#ledger-from').getBoundingClientRect()
        return last.height >= 44 && last.bottom <= document.querySelector('.tabs').getBoundingClientRect().top
    }""")
    check_width(page)
    # Reverse a disclosure while it is still closing, preserving form state.
    period.evaluate("""async el => {
        el.click()
        await new Promise(requestAnimationFrame)
        el.click()
    }""")
    expect(page.locator('#ledger-through')).to_have_value('2026-12-01')
    expect(page.locator('#ledger-through')).to_be_visible()
    tabs.nth(3).tap()
    page.wait_for_function('() => scrollY === 0')
    expect(page.locator('main h1')).to_be_focused()
    page.emulate_media(reduced_motion='reduce')
    page.set_viewport_size({'width': 844, 'height': 390})
    tabs.nth(1).tap()
    expect(page.locator('.gauge')).to_be_visible()
    page.locator('.analysis-toggle > summary').tap()
    expect(page.locator('.method')).to_be_visible()
    assert page.evaluate('document.getAnimations().length') == 0
    check_width(page)
    print('Rapid tabs, phone disclosure clearance, retap, landscape and reduced motion passed.')


def check_voice(context, url):
    page = context.new_page()
    chrome = context.browser.browser_type.name == 'chromium'
    # The speech service is never invoked. Exercise MediaRecorder using a
    # generated tone so the test cannot capture the developer's surroundings.
    page.add_init_script("""
      Object.defineProperty(window, 'speechSynthesis', { value: undefined })
      Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined })
      Object.defineProperty(window, 'SpeechRecognition', { value: %s })
      Object.defineProperty(navigator, 'mediaDevices', { value: {
        getUserMedia: async () => {
          const ctx = new AudioContext()
          const target = ctx.createMediaStreamDestination()
          const tone = ctx.createOscillator()
          tone.connect(target)
          tone.start()
          await ctx.resume()
          window.testStream = target.stream
          return target.stream
        }
      }})
    """ % ("""class {
        start() {
          const result = [{ transcript: window.replies.shift() }]
          result.isFinal = true
          setTimeout(() => { this.onresult({ results: [result] }); this.stop() }, 40)
        }
        stop() { if (!this.ended) { this.ended = true; this.onend() } }
        abort() { this.ended = true }
      }""" if chrome else 'undefined'))
    page.goto(url)
    if chrome:
        start_empty(page)
    else:
        prepare_marc(page)
    page.goto(url + '#registre')
    button(page, 'Assistent de veu').click()
    button(page, 'Activa l’assistent').click()
    expect(page.locator('#assistant-text')).to_be_visible()
    page.locator('.brand').click()
    button(page, 'English').click()
    check_width(page)
    if chrome:
        page.select_option('#assistant-language', 'zh-CN')
        page.evaluate("window.replies = ['疲劳6，压力4，睡了7小时，静息心率70，走了5000步，腕温偏差-0.2']")
        button(page, 'Speak freely').click()
    else:
        page.fill('#assistant-text', 'Fatigue 6, stress 4, slept 7 hours, 70 bpm, 5000 steps, wrist temperature -0.2')
        button(page, 'Suggest answers').click()
    expect(page.locator('.voice-status')).to_contain_text('Suggestions · 6')
    expect(page.locator('[name=fatigue]:checked + span')).to_have_text('6')
    expect(page.locator('[name=stress]:checked + span')).to_have_text('4')
    for key, value in [('sleep', '7'), ('pulse', '70'), ('steps', '5000'), ('skin', '-0.2')]:
        expect(page.locator(f'[name={key}]')).to_have_value(value)
    check_width(page)
    if chrome:
        expect(page.locator('.diary-status')).to_be_empty()
        page.select_option('#assistant-language', 'en-GB')
        page.evaluate("window.replies = ['seven', 'three', 'pain', '7.5', '66', '5500', 'minus 0.3']")
        button(page, 'Ask me one question at a time').click()
        expect(page.locator('.voice-status')).to_contain_text('Suggestions · 7')
        expect(page.locator('[name=fatigue]:checked + span')).to_have_text('7')
        expect(page.locator('[name=skin]')).to_have_value('-0.3')
        expect(page.get_by_role('checkbox', name='Pain', exact=True)).to_be_checked()
    page.locator('[name=pulse]').fill('72')
    page.locator('.diary-form [type=submit]').click()
    expect(page.locator('.diary-status')).to_contain_text('Entry saved')
    page.reload()
    expect(page.locator('[name=pulse]')).to_have_value('72')
    link(page, 'View forecast').click()
    expect(page.locator('.prediction-metrics dd').first).to_contain_text('/ 10')
    page.goto(url + '#registre')
    if chrome:
        button(page, 'Voice note').click()
        button(page, 'Record voice note').click()
        expect(page.locator('.recording')).to_be_visible()
        page.wait_for_timeout(1200)
        page.locator('.recording').click()
        expect(page.locator('audio')).to_have_count(1)
        assert page.evaluate('testStream.getTracks().every(t => t.readyState === "ended")')
        page.goto(url + '#historial')
        page.locator('.recorded-days button').first.click()
        expect(page.locator('audio')).to_have_count(1)
        page.locator('audio').evaluate('audio => audio.play()')
        page.on('dialog', lambda dialog: dialog.accept())
        page.locator('.voice-note button').click()
        expect(page.locator('.recorded-days')).to_have_count(0)
    page.goto(url + '#permisos')
    page.get_by_role('switch', name='Voice assistant').click()
    expect(page.get_by_role('switch', name='Voice assistant')).not_to_be_checked()
    page.goto(url + '#registre')
    button(page, 'Voice assistant').click()
    expect(button(page, 'Enable assistant')).to_be_visible()
    print('Voice check-in passed with ' + ('simulated speech and audio.' if chrome else 'typed fallback.'))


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
            motion = browser.new_context(viewport={'width': 390, 'height': 658}, is_mobile=True, has_touch=True,
                                         reduced_motion='no-preference')
            motion.on('page', monitor)
            try:
                check_motion(motion, url)
            finally:
                motion.close()
            voice = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
            voice.on('page', monitor)
            try:
                check_voice(voice, url)
            finally:
                voice.close()
            large = browser.new_context(viewport={'width': 320, 'height': 850}, is_mobile=True, has_touch=True)
            large.on('page', monitor)
            try:
                check_large_text(large, url)
            finally:
                large.close()
            assisted = browser.new_context(viewport={'width': 320, 'height': 850}, is_mobile=True, has_touch=True)
            assisted.on('page', monitor)
            try:
                check_switch(assisted, url)
            finally:
                assisted.close()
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
