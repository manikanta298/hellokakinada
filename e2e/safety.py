"""Block and report on the website and in the app, the terms tick box, the delete-account page and no way from the app to paid plans."""
import sys, time, re, json
from playwright.sync_api import sync_playwright, expect
W='http://localhost:3000'; U='http://localhost:8081'; A='http://localhost:3001'; I='http://localhost:4000/v1'; S='/tmp/shots/'; errs=[]; run=str(int(time.time()))[-7:]
def watch(p): p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); p.on('console',lambda m:errs.append(f'{p.url} {m.text}') if m.type=='error' and not any(c in m.text for c in('401','422','400','404','ERR_TUNNEL','ERR_CONN')) else None)
with sync_playwright() as pw:
    b=pw.chromium.launch(); m=pw.chromium.launch(args=['--disable-web-security'])
    def join(n,pre):
        q=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True).new_page(); watch(q); q.goto(W+'/register/'); q.get_by_label('Mobile number').fill(pre+run); q.get_by_role('button',name='Send code').click(); q.get_by_label('6-digit code').fill(q.locator('text=The code is').locator('strong').inner_text()); q.get_by_role('button',name='Verify').click(); q.get_by_label('Full name').fill(n); q.get_by_label('I am mainly a').select_option(index=1); q.get_by_label('Password').fill('blue-boat-at-dawn'); q.get_by_role('button',name='Create account').click()
        expect(q.get_by_text('Please accept the terms')).to_be_visible(); q.screenshot(path=S+'terms.png'); q.get_by_label('I accept the').check(); q.get_by_role('button',name='Create account').click(); q.wait_for_url('**/dashboard/**'); return q
    v=join('Rude Visitor','911'); l=v.request.get(I+'/listings?limit=1&q=parking').json()['items'][0]
    v.goto(f"{W}/vendor/{l['owner']['slug']}/"); name=l['owner']['name']; v.get_by_role('button',name='Report this member').click(); v.get_by_role('dialog').get_by_label('Details').fill('Asked for money first '+run); v.screenshot(path=S+'report.png'); v.get_by_role('button',name='Send report').click(); expect(v.get_by_text('Our staff will look at this member')).to_be_visible()
    v.get_by_role('button',name='Block this member').click(); v.get_by_role('button',name='Block',exact=True).click(); expect(v.get_by_role('button',name='Unblock this member')).to_be_visible(); v.reload(); expect(v.get_by_role('button',name='Unblock this member')).to_be_visible(); assert v.evaluate('document.documentElement.scrollWidth')<=390
    v.goto(W+'/dashboard/settings/'); expect(v.get_by_role('heading',name='Blocked members')).to_be_visible(); v.get_by_role('button',name='Unblock').click(); expect(v.get_by_text('You have not blocked anyone.')).to_be_visible()
    v.goto(W+'/delete-account/'); expect(v.get_by_role('heading',name='What is deleted')).to_be_visible(); v.screenshot(path=S+'delete.png',full_page=True)
    p=m.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True).new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); vis=lambda n,role='button',**k: p.get_by_role(role,name=n,**k).locator('visible=true').last
    p.goto(U+'/login'); p.get_by_label('Mobile number or email',exact=True).locator('visible=true').last.fill('911'+run); p.get_by_label('Password',exact=True).locator('visible=true').last.fill('blue-boat-at-dawn'); vis('Sign in').click(); p.wait_for_timeout(2500)
    p.goto(f"{U}/listing/{l['slug']}"); vis('Block this member','link').click(); vis('Block',exact=True).click(); expect(p.get_by_text(f'{name} is blocked')).to_be_visible(timeout=9000); p.screenshot(path=S+'app-block.png')
    vis('Report this member','link').click(); vis('Send report').click(); expect(p.get_by_text('Our staff will look at this member')).to_be_visible()
    p.goto(U+'/profile'); expect(p.get_by_text('Blocked members')).to_be_visible(); vis('Unblock').click(); expect(p.get_by_text('You have not blocked anyone.')).to_be_visible()
    for u in ('/payments','/my-listings'): p.goto(U+u); p.wait_for_timeout(1500); assert p.get_by_text('plans on the website').count()==0
    p.goto(U+'/page/contact'); expect(p.get_by_text(re.compile('contact details will|We can help')).last).to_be_visible(); b.close()
print('browser errors:',errs); sys.exit(bool(errs))
