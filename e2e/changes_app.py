"""The change notes of 28 December 2026 in the app's web preview. Run changes.py first: it makes the posts and listings seen here."""
import re, sys, time
from playwright.sync_api import sync_playwright, expect
U='http://localhost:8081'; G='http://localhost:4000/v1'; S='/tmp/shots/'; errs=[]; run=str(int(time.time()))[-5:]
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--disable-web-security']); c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}'))
    L=p.request.get(G+'/listings?q=Godavari+Meals').json()['items'][0]; J=p.request.get(G+'/listings?q=Store+keeper').json()['items'][0]
    p.goto(U); expect(p.get_by_text('Events in Kakinada')).to_be_visible(timeout=15000); tabs=p.get_by_role('tablist').get_by_role('tab').all_inner_texts(); assert [re.sub(r'\W','',t) for t in tabs]==['Home','Categories','Post','Diaries','Profile'],tabs; p.wait_for_timeout(800); p.screenshot(path=S+'c-a-home.png')
    p.get_by_role('button',name='Notifications').click(); expect(p.get_by_text('Sign in to see your notifications.')).to_be_visible(); p.goto(U+'/diaries'); expect(p.get_by_text('Every Moment. Every Story.')).to_be_visible(); p.wait_for_timeout(1800); p.screenshot(path=S+'c-a-diaries.png')
    k=p.get_by_role('button',name=re.compile('^Like')).last; n=int(re.search(r'\d+',k.get_attribute('aria-label')).group()); k.click(); expect(k).to_have_attribute('aria-label',re.compile(str(n+1)))
    p.goto(U+f"/listing/{L['slug']}"); expect(p.get_by_text('1 / 9')).to_be_visible(timeout=15000); p.wait_for_timeout(900); p.screenshot(path=S+'c-a-listing.png'); p.get_by_role('button',name='Show photo 2').click(); expect(p.get_by_text('2 / 9')).to_be_visible(); p.wait_for_timeout(900); p.screenshot(path=S+'c-a-listing2.png')
    p.goto(U+f"/listing/{J['slug']}"); p.get_by_role('button',name='Apply here').click()
    with p.expect_file_chooser() as f: p.get_by_role('button',name='Choose Resume').click()
    f.value.set_files('/tmp/fx/cv.pdf'); expect(p.get_by_text('cv.pdf')).to_be_visible(); p.screenshot(path=S+'c-a-apply.png'); p.get_by_label('Your name').fill('App Kiran'); p.get_by_role('textbox',name='Mobile number').fill('92234'+run); p.get_by_role('checkbox').click(); p.get_by_role('button',name='Send application').click(); expect(p.get_by_text(re.compile('^Sent'))).to_be_visible(); b.close()
print('app errors:',errs); sys.exit(bool(errs))
