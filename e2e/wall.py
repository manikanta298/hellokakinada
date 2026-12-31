"""People must sign in to open a post: website and app preview, and the switch in the admin panel."""
import re,time,subprocess
from playwright.sync_api import sync_playwright,expect
W='http://localhost:3000';U='http://localhost:8081';G='http://localhost:4000/v1';S='/tmp/shots/';run=str(int(time.time()))[-8:];errs=[]
def wall(on): subprocess.run(['mariadb','hk_app','-e',"insert into Setting (`key`,value,updatedAt) values ('site','{\"loginToOpen\":%s}',now(3)) on duplicate key update value=json_set(value,'$.loginToOpen',%s)"%(('true',"true") if on else ('false',"false"))],check=True)
wall(True)
try:
    with sync_playwright() as pw:
        b=pw.chromium.launch(args=['--disable-web-security']); J=b.new_context().request.get(G+'/listings?module=JOB').json()['items'][0]; path=f"/listing/{J['slug']}/"
        for w in (390,1366):
            c=b.new_context(viewport={'width':w,'height':844}); c.add_init_script("localStorage.setItem('hk_cookies','no')"); p=c.new_page(); p.on('pageerror',lambda e:None if 'localStorage' in str(e) else errs.append(str(e)))
            for _ in range(40):
                p.goto(W+path); p.wait_for_timeout(1200)
                if p.get_by_role('heading',name='Sign in to see this job').is_visible(): break
                p.wait_for_timeout(2000)
            expect(p.get_by_role('heading',name=J['title'],level=1)).to_be_visible(); expect(p.get_by_role('button',name=re.compile('^Apply here')).first).not_to_be_visible(); p.wait_for_timeout(9500); assert p.locator('dialog[open]').count()==0; assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'); p.screenshot(path=S+f'wall-{w}.png')
        card=p.locator('section[aria-labelledby=wall]'); card.get_by_role('link',name='Create an account').click(); p.get_by_label('Mobile number').fill('95'+run); p.get_by_role('button',name='Send code').click(); k=p.locator('text=The code is').locator('strong').inner_text(); p.get_by_label('6-digit code').fill(k); p.get_by_role('button',name='Verify').click(); p.get_by_label('Full name').fill('Wall Web'); p.get_by_label('I am mainly a').select_option(index=1); p.get_by_label('Password').fill('browser-pass-1'); p.get_by_label('I accept the').check(); p.get_by_role('button',name='Create account').click(); p.wait_for_url('**'+path); expect(p.get_by_role('button',name=re.compile('^Apply here')).first).to_be_visible(); assert p.locator('#wall').count()==0
        c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True); q=c.new_page(); q.on('pageerror',lambda e:errs.append('app '+str(e))); q.goto(U); q.wait_for_timeout(5500); q.get_by_text(J['title']).locator('visible=true').first.click(); expect(q.get_by_text('Sign in to see this job')).to_be_visible(); q.wait_for_timeout(9500); assert not q.get_by_text('Want them to call you?').count(); q.screenshot(path=S+'wall-app.png')
        v=lambda n:q.get_by_role('button',name=n,exact=True).locator('visible=true').last; v('Sign in').click(); q.get_by_label('Mobile number or email').last.fill('95'+run); q.get_by_label('Password').last.fill('browser-pass-1'); q.get_by_role('button',name='Sign in',exact=True).locator('visible=true').last.click(); expect(q.get_by_role('button',name=re.compile('^Apply here')).locator('visible=true')).to_be_visible(); assert not q.get_by_text('Sign in to see this job').locator('visible=true').count()
finally: wall(False)
print('errors:',errs); assert not errs
