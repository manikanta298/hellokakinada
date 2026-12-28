"""The Security page: what was tried, shutting an address out, visitors can only look, and signing out other staff."""
import sys, time
from playwright.sync_api import sync_playwright, expect
A='http://localhost:3001'; W='http://localhost:3000'; I='http://localhost:4000'; S='/tmp/shots/'; errs=[]
def enter(b,w=1366):
    p=b.new_context(viewport={'width':w,'height':900}).new_page(); p.on('pageerror',lambda e:errs.append(str(e))); p.on('console',lambda m:errs.append(m.text) if m.type=='error' and '401' not in m.text and '422' not in m.text else None)
    p.goto(A+'/security'); p.get_by_label('Mobile number or email').fill('9000000099'); p.get_by_label('Password').fill('dev-admin-password'); p.get_by_role('button',name='Continue').click(); p.get_by_label('6-digit code').fill(p.locator('text=The code is').locator('strong').inner_text()); p.get_by_role('button',name='Sign in').click(); expect(p.get_by_role('heading',name='Security',exact=True)).to_be_visible(); return p
with sync_playwright() as pw:
    b=pw.chromium.launch(); r=b.new_context().request
    for u in ('/.env','/wp-login.php','/phpmyadmin/'): assert r.get(I+u).status==404
    first=enter(b); time.sleep(61); p=enter(b); expect(p.get_by_role('cell',name='wp-login.php').first).to_be_visible(); p.screenshot(path=S+'security.png',full_page=True)
    p.get_by_label('Shut out an address').fill('nonsense'); p.get_by_role('button',name='Shut out',exact=True).click(); expect(p.get_by_text('Enter an address such as')).to_be_visible()
    p.get_by_label('Shut out an address').fill('203.0.113.77'); p.get_by_role('button',name='Shut out',exact=True).click(); row=p.get_by_role('row',name='203.0.113.77'); expect(row.first).to_be_visible(); row.get_by_role('button',name='Let in again').click(); expect(p.get_by_role('button',name='Let in again')).to_have_count(0)
    def press(n):
        p.get_by_role('button',name=n,exact=True).click(); d=p.get_by_role('dialog'); 
        if d.count(): d.get_by_role('button',name=n,exact=True).or_(d.get_by_role('button',name='Yes')).first.click()
    p.on('dialog',lambda d:d.accept()); press('Visitors can only look'); expect(p.get_by_text('Visitors can only look now.')).to_be_visible(); assert r.post(I+'/v1/auth/login',data={'identifier':'a@b.co','password':'x'}).status==503; assert r.get(W).status==200
    p.get_by_role('button',name='Let visitors sign in and post again').click(); expect(p.get_by_text('Visitors can only look now.')).to_have_count(0); assert r.post(I+'/v1/auth/login',data={'identifier':'a@b.co','password':'x'}).status==401
    press('Sign out all staff'); p.wait_for_timeout(1500); first.reload(); expect(first.get_by_role('heading',name='Admin sign-in')).to_be_visible(); p.reload(); expect(p.get_by_role('heading',name='Security',exact=True)).to_be_visible()
    for u in (W,A): h=r.get(u).headers; assert "default-src 'self'" in h['content-security-policy'],u
    m=p; m.set_viewport_size({'width':390,'height':844}); m.goto(A+'/security'); expect(m.get_by_role('heading',name='In an emergency')).to_be_visible(); w=m.evaluate('document.documentElement.scrollWidth'); assert w<=390,w; m.screenshot(path=S+'security-m.png'); b.close()
errs=[e for e in errs if '404' not in e]; print('browser errors:',errs); sys.exit(bool(errs))
