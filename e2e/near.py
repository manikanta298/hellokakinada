"""Nearest first, suggestions and forgiving search, and message sounds: website and the app's web preview."""
import re
from playwright.sync_api import sync_playwright,expect
W='http://localhost:3000'; U='http://localhost:8081'; S='/tmp/shots/'; errs=[]
tuni={'latitude':17.36,'longitude':82.54}; delhi={'latitude':28.6,'longitude':77.2}
with sync_playwright() as pw:
    b=pw.chromium.launch()
    for w,h,n in ((360,740,'m'),(1280,900,'d')):
        c=b.new_context(viewport={'width':w,'height':h},geolocation=tuni,permissions=['geolocation']); c.add_init_script("localStorage.setItem('hk_lead_done','1')"); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}'))
        p.goto(W); p.get_by_role('button',name='Kakinada, Andhra Pradesh').click(); d=p.get_by_role('dialog'); expect(d.get_by_role('button',name='Use my location')).to_be_visible(); p.wait_for_timeout(300); p.screenshot(path=S+f'p-{n}-sheet.png'); d.get_by_role('button',name='Use my location').click(); expect(p.get_by_role('button',name='Near Tuni')).to_be_visible(); p.wait_for_timeout(500); p.screenshot(path=S+f'p-{n}-home.png')
        p.goto(W+'/search/'); expect(p.get_by_role('button',name='Near Tuni')).to_be_visible()
        p.get_by_role('button',name='Near Tuni').click(); p.get_by_role('dialog').get_by_label('Search your town').fill('pith'); p.get_by_role('button',name='Pithapuram').click(); expect(p.get_by_role('button',name='Near Pithapuram')).to_be_visible()
        p.goto(W+'/search/?q=acounts'); expect(p.get_by_text('Showing results for')).to_be_visible(); assert p.locator('article').count()>0
        p.goto(W); s=p.get_by_role('combobox',name='What are you looking for?'); s.click(); s.press_sequentially('restar',delay=40); o=p.get_by_role('listbox',name='Suggestions').get_by_role('option',name='Restaurants',exact=True); expect(o).to_be_visible(); p.wait_for_timeout(300); p.screenshot(path=S+f'p-{n}-suggest.png'); s.press('ArrowDown'); s.press('Enter'); p.wait_for_url('**/listing-category/restaurant**')
        c.set_geolocation(delhi); p.goto(W); p.get_by_role('button',name='Near Pithapuram').click(); p.get_by_role('button',name='Use my location').click(); expect(p.get_by_text('far from the places')).to_be_visible(); p.get_by_role('button',name='All areas, no order').click(); expect(p.get_by_role('button',name='Kakinada, Andhra Pradesh')).to_be_visible()
    # said no
    c=b.new_context(); p=c.new_page(); p.goto(W); p.get_by_role('button',name='Kakinada, Andhra Pradesh').click(); p.get_by_role('button',name='Use my location').click(); expect(p.get_by_text('choose your place below')).to_be_visible()
    b2=pw.chromium.launch(args=['--disable-web-security']); c=b2.new_context(viewport={'width':360,'height':740},device_scale_factor=2,geolocation=tuni,permissions=['geolocation'],has_touch=True,is_mobile=True); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); v=lambda n,role='button':p.get_by_role(role,name=n).locator('visible=true').last
    p.goto(U); expect(p.get_by_text('See what is near you first')).to_be_visible(timeout=15000); p.wait_for_timeout(4500); p.screenshot(path=S+'p-app-ask.png'); v('Choose').click(); p.wait_for_timeout(600); p.screenshot(path=S+'p-app-sheet.png'); v('Use my location').click(); expect(p.get_by_text('Near Tuni').locator('visible=true').last).to_be_visible(); expect(p.get_by_text('See what is near you first')).to_have_count(0); p.wait_for_timeout(700); p.screenshot(path=S+'p-app-home.png')
    x=p.get_by_label('What are you looking for?').locator('visible=true').last; x.click(); x.press_sequentially('pitapu',delay=40); expect(v('Pithapuram')).to_be_visible(); p.wait_for_timeout(300); p.screenshot(path=S+'p-app-suggest.png'); v('Pithapuram').click(); p.wait_for_timeout(1500); p.screenshot(path=S+'p-app-place.png')
    p.goto(U+'/search?q=acounts&t=1'); expect(p.get_by_text('Showing results for').locator('visible=true').last).to_be_visible(); expect(p.get_by_text('Near Tuni').locator('visible=true').last).to_be_visible(); p.wait_for_timeout(4500); p.screenshot(path=S+'p-app-search.png')
print('errors:',errs[:6]); print('NEAR OK')
