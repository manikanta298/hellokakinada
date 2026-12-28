"""Drives the real website against the real API: sign-up, listing, enquiry popup, payment, WhatsApp choices."""
import re, sys, time
from playwright.sync_api import sync_playwright, expect
W='http://localhost:3000'; S='/tmp/shots/'; mob='91'+str(int(time.time()))[-8:]
errs=[]
def watch(p): p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); p.on('console',lambda m:errs.append(f'{p.url} {m.text}') if m.type=='error' and '401' not in m.text else None)
with sync_playwright() as pw:
    b=pw.chromium.launch(); c=b.new_context(viewport={'width':1280,'height':900}); p=c.new_page(); watch(p)
    p.goto(W); expect(p.get_by_role('heading',level=1)).to_have_count(1); p.screenshot(path=S+'home.png',full_page=True)
    m=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True); q=m.new_page(); watch(q)
    for n,u in [('home','/'),('jobs','/jobs-in-kakinada/'),('rent','/listing-category/rent/'),('listing','/listing/sample-accounts-assistant/'),('plans','/plans/'),('login','/login/')]:
        q.goto(W+u); q.wait_for_timeout(500); q.screenshot(path=S+f'm-{n}.png'); w=q.evaluate('document.documentElement.scrollWidth'); assert w<=390,(u,w)
    p.goto(W+'/listing-category/rent/'); p.get_by_label('Property type').select_option('Room'); p.get_by_role('button',name='Show results').click(); expect(p.get_by_text('1 result')).to_be_visible(); p.screenshot(path=S+'rent.png'); p.goto(W+'/listing/sample-2-bhk-flat-with-parking/'); p.screenshot(path=S+'listing.png')
    # Old addresses
    r=p.request.get(W+'/kakinada-jobs/',max_redirects=0); assert r.status==308 and r.headers['location'].endswith('/jobs-in-kakinada/'),(r.status,r.headers)
    assert p.request.get(W+'/no-such-page/').status==404; assert p.request.get(W+'/listing/nope/').status==404
    assert '/listing/sample-accounts-assistant/' in p.request.get(W+'/sitemap.xml').text(); assert '"JobPosting"' in p.request.get(W+'/listing/sample-accounts-assistant/').text()
    # Register: the listing form sends a stranger to sign in, then back
    p.goto(W+'/submit-listing/'); p.wait_for_url('**/login/?next=*'); p.get_by_role('link',name='Create an account').click()
    p.get_by_label('Mobile number').fill(mob); p.get_by_role('button',name='Send code').click(); code=p.locator('text=The code is').locator('strong').inner_text()
    p.get_by_label('6-digit code').fill('000000' if code!='000000' else '111111'); p.get_by_role('button',name='Verify').click(); expect(p.get_by_role('alert').first).to_contain_text('not correct')
    p.get_by_label('6-digit code').fill(code); p.get_by_role('button',name='Verify').click(); p.get_by_label('Full name').fill('Browser Tester'); p.get_by_label('I am mainly a').select_option(label='Business Owner'); p.get_by_label('Password').fill('browser-password'); p.get_by_label('I accept the').check(); p.get_by_role('button',name='Create account').click()
    p.wait_for_url('**/submit-listing/'); p.get_by_label('Category').select_option(label='Rent & To-let'); p.get_by_label('Title').fill('Browser test house near the port'); p.get_by_label('Description').fill('Two rooms, water all day, parking for one bike.'); p.get_by_role('button',name='Send for approval').click()
    expect(p.get_by_text('Enter the monthly rent.')).to_be_visible(); p.screenshot(path=S+'form-errors.png',full_page=True)
    p.get_by_label('Monthly rent').fill('7500'); p.get_by_label('Property type').select_option('House'); p.get_by_label('Phone',exact=True).fill('9876501234'); p.locator('input[type=file]').set_input_files(S+'m-home.png'); expect(p.get_by_alt_text('Photo 1')).to_be_visible(); p.get_by_role('button',name='Send for approval').click(); expect(p.get_by_text('Listing sent.')).to_be_visible()
    # Buy a plan: fail once, then pay
    p.get_by_role('link',name='See paid plans').click(); p.get_by_role('button',name='Buy Premium Listing').click(); p.get_by_role('button',name='Fail the payment').click(); expect(p.get_by_text('did not go through')).to_be_visible(); p.get_by_role('button',name='Buy Premium Listing').click(); p.get_by_role('button',name='Pay',exact=True).click(); expect(p.get_by_text('Payment received.')).to_be_visible(); p.screenshot(path=S+'plans.png',full_page=True)
    p.goto(W+'/dashboard/listings/'); expect(p.get_by_text('Waiting for approval')).to_be_visible(); p.screenshot(path=S+'my-listings.png'); p.goto(W+'/dashboard/payments/'); p.get_by_role('link',name='Receipt').click(); p.wait_for_url(re.compile('payments/.+')); expect(p.get_by_text('HK-')).to_be_visible(); expect(p.get_by_text('₹299')).to_be_visible()
    # WhatsApp choices start off
    p.goto(W+'/dashboard/settings/'); box=p.get_by_role('checkbox',name=re.compile('^Jobs and Career')); expect(box).not_to_be_checked(); box.check(); p.get_by_role('button',name='Save WhatsApp choices').click(); expect(p.get_by_text('Your choices are saved.')).to_be_visible(); p.screenshot(path=S+'settings.png',full_page=True); p.reload(); expect(p.get_by_role('checkbox',name=re.compile('^Jobs and Career'))).to_be_checked()
    for u in ['','leads/','ads/','saved/','notifications/']: p.goto(W+'/dashboard/'+u); expect(p.get_by_role('heading',level=1)).to_be_visible()
    # A visitor: number is hidden, popup after 8 seconds, skip, then not again at once
    v=b.new_context(viewport={'width':390,'height':844}); g=v.new_page(); watch(g); g.goto(W+'/listing/sample-2-bhk-flat-with-parking/'); assert '9000000001' not in g.content(); t=time.time(); expect(g.get_by_role('dialog')).to_be_visible(timeout=12000); assert 7<time.time()-t<11; g.screenshot(path=S+'popup.png')
    g.get_by_role('button',name='Skip').click(); g.get_by_role('button',name='Show phone number').click(); expect(g.get_by_role('link',name='Call 9000000001')).to_be_visible(); g.reload(); g.wait_for_timeout(9500); expect(g.get_by_role('dialog')).to_have_count(0)
    g.get_by_role('button',name='Send an enquiry').click(); g.get_by_label('Your name').fill('Visitor One'); g.get_by_role('textbox',name='Mobile number').fill('9123400001'); g.get_by_role('dialog').get_by_role('button',name='Send enquiry').click(); expect(g.get_by_text('Please agree')).to_be_visible(); g.get_by_role('checkbox').check(); g.get_by_role('dialog').get_by_role('button',name='Send enquiry').click(); expect(g.get_by_text('Sent.')).to_be_visible()
    b.close()
print('mobile',mob); bad=[e for e in errs if '400' not in e and '422' not in e and '404' not in e]; print('browser errors:',bad); sys.exit(bool(bad))
