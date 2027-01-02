"""Pictures, the blue tick, a member's page, and credits in Diaries: website, admin and the app's web preview."""
import re,time,subprocess
from playwright.sync_api import sync_playwright,expect
W='http://localhost:3000'; U='http://localhost:8081'; G='http://localhost:4000/v1'; S='/tmp/shots/'; run=str(int(time.time()))[-8:]; errs=[]
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--disable-web-security']); n2=pw.chromium.launch()
    c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True,is_mobile=True); c.add_init_script("localStorage.setItem('hk_lead_done','1')"); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}'))
    v=lambda n,role='button':p.get_by_role(role,name=n).locator('visible=true').last; f=lambda l,x:p.get_by_label(l,exact=True).locator('visible=true').last.fill(x)
    p.goto(U+'/register'); f('Mobile number','94'+run); v('Send code').click(); f('6-digit code',re.search(r'code is (\d{6})',p.get_by_text('The code is').inner_text())[1]); v('Verify').click(); f('Full name','Padma Textiles'); v(re.compile('^I am mainly a')).click(); p.get_by_role('button',name='Business Owner',exact=True).last.click(); p.wait_for_timeout(450); f('Password','app-password-1'); v('I accept the terms and privacy policy','checkbox').click(); v('Create account').click(); expect(p.get_by_text('Hello, Padma').locator('visible=true').last).to_be_visible()
    tok={'x-client':'mobile','authorization':'Bearer '+p.evaluate("localStorage.getItem('hk_token')")}
    p.goto(U+'/profile')
    with p.expect_file_chooser() as fc: v(re.compile('Add your photo')).click()
    fc.value.set_files('/tmp/fx/room.jpg'); expect(v('Remove')).to_be_visible(timeout=20000); p.wait_for_timeout(700); p.screenshot(path=S+'f-app-profile.png')
    A=n2.new_context(viewport={'width':1280,'height':900}); a=A.request; O={'x-client':'web','origin':'http://localhost:3001'}; q=a.post(G+'/admin/auth/login',headers=O,data={'identifier':'9000000099','password':'dev-admin-password'}).json(); r=a.post(G+'/admin/auth/verify',headers=O,data={'ticket':q.get('ticket') or q.get('challengeId'),'challengeId':q.get('challengeId'),'code':q.get('devCode')}); assert r.ok,r.text()
    me=a.get(G+'/me',headers=tok).json(); cat=next(x for x in a.get(G+'/meta').json()['categories'] if x['module']=='BUSINESS')['id']
    r=a.post(G+'/me/listings',headers=tok,data={'categoryId':cat,'title':f'Padma Textiles {run}','description':'Sarees and dress material near Main Road. Open every day.','phone':'9876543210'}); assert r.status==201,r.text(); L=r.json(); assert a.post(G+f"/admin/listings/{L['id']}/status",headers=O,data={'action':'approve'}).status==204
    # admin gives the tick
    z=A.new_page(); z.on('pageerror',lambda e:errs.append(f'{z.url} {e}')); z.goto('http://localhost:3001/users'); z.get_by_label(re.compile('Search name')).fill(f'94{run}'); z.keyboard.press('Enter'); expect(z.get_by_role('row',name=re.compile('Padma'))).to_have_count(1); z.get_by_role('row',name=re.compile(f'94{run}')).get_by_role('button',name='Give blue tick').click(); expect(z.get_by_role('row',name=re.compile(f'94{run}')).get_by_text('✔ Verified')).to_be_visible(); z.screenshot(path=S+'f-admin-users.png')
    # admin posts a diary with a credit
    z.goto('http://localhost:3001/diaries'); z.get_by_role('button',name='New post').click()
    z.locator('input[type=file]').first.set_input_files('/tmp/fx/room.jpg'); z.get_by_label('Title',exact=True).fill(f'Saree exhibition {run}'); z.get_by_label(re.compile('^Description')).fill('Three days at the town hall.'); z.get_by_label('Name',exact=True).fill('Padma Textiles'); z.get_by_label('Phone',exact=True).fill('12'); z.get_by_label('Website').fill('padma.example.com'); z.get_by_label('More details').fill('Main Road, Kakinada. Ask for Padma.'); z.wait_for_timeout(1500); z.screenshot(path=S+'f-admin-diary.png',full_page=True)
    z.get_by_role('button',name='Publish now').click(); expect(z.get_by_text('Enter a proper phone number.')).to_be_visible(); z.get_by_label('Phone',exact=True).fill('9876543210'); z.get_by_role('button',name='Publish now').click(); expect(z.get_by_role('button',name=f'Saree exhibition {run}')).to_be_visible()
    slug=next(x for x in a.get(G+'/diaries').json()['items'] if run in x['title'])['slug']
    # website: not signed in
    for w,h,n in ((1280,900,'d'),(390,844,'m')):
        x=n2.new_context(viewport={'width':w,'height':h}); x.add_init_script("localStorage.setItem('hk_lead_done','1')"); d=x.new_page(); d.on('pageerror',lambda e:errs.append(f'{d.url} {e}'))
        d.goto(f"{W}/listing/{L['slug']}/"); own=d.get_by_role('link',name=re.compile('Listed by')); expect(own).to_be_visible(); own.scroll_into_view_if_needed(); d.screenshot(path=S+f'f-{n}-listing.png'); own.click(); expect(d.get_by_role('heading',level=1,name=re.compile('Padma'))).to_be_visible(); expect(d.get_by_role('img',name='Verified').first).to_be_visible(); expect(d.get_by_text(f'Padma Textiles {run}').first).to_be_visible(); d.screenshot(path=S+f'f-{n}-vendor.png')
        d.goto(f'{W}/diaries/{slug}/'); d.locator('summary',has_text='Padma Textiles').click(); expect(d.locator('a[href="tel:+919876543210"]').first).to_be_visible(); expect(d.get_by_role('link',name='padma.example.com')).to_be_visible(); d.wait_for_timeout(500); d.screenshot(path=S+f'f-{n}-diary.png',full_page=True)
        assert d.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'sideways scroll at {w}'
    # app
    p.goto(f"{U}/listing/{L['slug']}"); own=v(re.compile('^Listed by'),'link'); own.scroll_into_view_if_needed(); p.screenshot(path=S+'f-app-listing.png'); own.click(); expect(p.get_by_text('Member since').locator('visible=true').last).to_be_visible(); expect(p.get_by_text(f'Padma Textiles {run}').locator('visible=true').last).to_be_visible(); p.wait_for_timeout(600); p.screenshot(path=S+'f-app-member.png')
    p.goto(U+'/diaries'); v(re.compile('^Contact: Padma')).click(); expect(p.get_by_text('+919876543210').locator('visible=true').last).to_be_visible(); v('Call').scroll_into_view_if_needed(); p.wait_for_timeout(500); p.screenshot(path=S+'f-app-diary.png')
    p.goto(U+'/account'); p.wait_for_timeout(1200); p.screenshot(path=S+'f-app-account.png')
print('errors:',errs); print('FACES OK')
