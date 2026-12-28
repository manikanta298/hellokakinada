"""Homepage banners and the media gallery, as staff use them in a browser, and what visitors then get."""
import io, sys, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
A='http://localhost:3001'; W='http://localhost:3000'; I='http://localhost:4000/v1'; S='/tmp/shots/'; errs=[]; run=str(int(time.time()))[-6:]
def watch(p): p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); p.on('console',lambda m:errs.append(f'{p.url} {m.text}') if m.type=='error' and not any(c in m.text for c in('401','422','ERR_TUNNEL','ERR_CONN','gsi')) else None)
def pic(w,h,c,t):
    i=Image.new('RGB',(w,h),c); d=ImageDraw.Draw(i); d.rectangle((6,6,w-7,h-7),outline='white',width=10); d.text((w//2-60,h//3),t,fill='white',font_size=60); b=io.BytesIO(); i.save(b,'JPEG',quality=90); return {'name':f'{t.lower()} {run}.jpg','mimeType':'image/jpeg','buffer':b.getvalue()}
with sync_playwright() as pw:
    b=pw.chromium.launch(); p=b.new_context(viewport={'width':1366,'height':900},accept_downloads=True).new_page(); watch(p)
    p.goto(A+'/banners'); p.get_by_label('Mobile number or email').fill('9000000099'); p.get_by_label('Password').fill('dev-admin-password'); p.get_by_role('button',name='Continue').click(); p.get_by_label('6-digit code').fill(p.locator('text=The code is').locator('strong').inner_text()); p.get_by_role('button',name='Sign in').click()
    expect(p.get_by_text('Website Management')).to_be_visible(); expect(p.get_by_role('heading',name='Banner Management')).to_be_visible()
    def make(name,desk,mob,head=''):
        p.get_by_role('button',name='New banner').click(); d=p.get_by_role('dialog'); d.get_by_label('Name, only for staff').fill(name)
        for k,f in (('Desktop picture',desk),('Mobile picture',mob)):
            if f: d.locator(f'input[type=file][aria-label="{k}"]').set_input_files(f); expect(d.get_by_role('img',name=k)).to_be_visible(timeout=15000)
        if head: d.get_by_label('Heading (optional)').fill(head); d.get_by_label('Line below it (optional)').fill('Jobs, homes and shops in one place'); d.get_by_label('Button words').fill('See jobs'); d.get_by_label('Opens this page').fill('/jobs-in-kakinada/')
        d.get_by_label('Switched on').check(); return d
    d=make('First '+run,pic(1920,650,'#1273b8','DESKTOP'),pic(750,1000,'#17713f','MOBILE'),'Find work '+run); p.screenshot(path=S+'banner-edit.png'); d.get_by_role('group',name='Screen').get_by_role('button',name='Mobile').click(); d.get_by_role('button',name='Save banner').click(); expect(d).to_have_count(0)
    d=make('Second '+run,pic(1920,650,'#a5611a','SECOND'),None); d.get_by_role('button',name='Save banner').click(); expect(d).to_have_count(0); p.wait_for_timeout(500); p.screenshot(path=S+'banner-list.png',full_page=True)
    first=p.locator('ol > li').filter(has_text='First '+run); second=p.locator('ol > li').filter(has_text='Second '+run); expect(first.get_by_text('Mobile: yes')).to_be_visible(); expect(second.get_by_text('Mobile: no')).to_be_visible()
    p.get_by_role('button',name=f'Move Second {run} up').click(); p.wait_for_timeout(700); assert 'Second' in p.locator('ol > li').filter(has_text=run).first.inner_text()
    p.get_by_role('button',name=f'Move Second {run} down').click(); p.wait_for_timeout(700)
    # What visitors get
    live=p.request.get(I+'/banners').json(); assert [x['title'] for x in live['items'] if run in x['title']]==['First '+run,'Second '+run]; F=next(x for x in live['items'] if x['title']=='First '+run)
    for w,h,k in ((1366,900,'desktop'),(820,1100,'desktop'),(390,844,'mobile')):
        c=b.new_context(viewport={'width':w,'height':h}); q=c.new_page(); watch(q)
        for _ in range(45):
            q.goto(W+'/'); 
            if q.get_by_label('Announcements').count() and q.get_by_label('Announcements').get_by_text('Find work '+run).count(): break
            q.wait_for_timeout(2000)
        box=q.get_by_label('Announcements'); im=box.locator('img').first; im.scroll_into_view_if_needed(); q.wait_for_timeout(900); r=im.evaluate('e=>[e.currentSrc,e.naturalWidth/e.naturalHeight,e.clientWidth/e.clientHeight]'); assert r[0]==F[k]['url'],(w,r,F[k]); assert abs(r[1]-r[2])<.03,(w,r); q.screenshot(path=f'{S}banner-site-{w}.png')
        assert q.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if w==1366:
            box.get_by_role('button',name='Next banner').click(); q.wait_for_timeout(1200); expect(box.get_by_role('button',name='Banner 2')).to_have_attribute('aria-current','true'); box.get_by_role('button',name='Banner 1').click(); q.wait_for_timeout(1200); box.get_by_role('link').first.click(); q.wait_for_url('**/jobs-in-kakinada/')
        c.close()
    # The gallery
    p.get_by_role('link',name='Media Gallery').click(); expect(p.get_by_text('All files')).to_be_visible(); p.wait_for_timeout(1200); p.screenshot(path=S+'media-grid.png',full_page=True)
    p.get_by_label('File name').fill('desktop '+run); p.get_by_role('button',name='Search').click(); card=p.locator('li.glass').get_by_role('button'); expect(card).to_have_count(1)
    card.click(); d=p.get_by_role('dialog'); expect(d.get_by_text('Staff upload')).to_be_visible(); expect(d.get_by_text('Homepage banner: First '+run)).to_be_visible(); p.wait_for_timeout(500); p.screenshot(path=S+'media-details.png')
    with p.expect_download() as dl: d.get_by_role('button',name='Download').click()
    assert dl.value.suggested_filename==f'desktop {run}.webp',dl.value.suggested_filename
    d.get_by_role('button',name='Delete').click(); d=p.get_by_role('dialog'); expect(d.get_by_role('button',name='Delete 0 files')).to_be_disabled(); d.get_by_label('Delete these too').check(); p.screenshot(path=S+'media-delete.png'); d.get_by_role('button',name='Delete 1 file').click(); expect(p.get_by_text('1 file deleted.')).to_be_visible()
    z=next(x for x in p.request.get(I+'/banners').json()['items'] if x['title']=='First '+run); assert z['desktop'] is None and z['mobile']
    p.get_by_role('button',name='Clear',exact=True).click(); p.get_by_role('button',name='Table').click(); expect(p.get_by_role('table').first).to_be_visible(); p.wait_for_timeout(800); p.screenshot(path=S+'media-table.png')
    p.get_by_role('button',name='More filters').click(); p.get_by_label('Uploaded from').fill('2099-01-01'); p.get_by_role('button',name='Search').click(); expect(p.get_by_text('No file matches these filters.')).to_be_visible(); p.get_by_role('button',name='Clear',exact=True).click(); expect(p.get_by_role('table').first).to_be_visible()
    p.locator('form select').first.select_option('resume'); p.wait_for_timeout(900); p.screenshot(path=S+'media-resume.png')
    if p.get_by_role('table').count(): p.get_by_role('table').locator('tbody button').first.click(); p.wait_for_timeout(1800); p.screenshot(path=S+'media-pdf.png'); p.get_by_role('button',name='Close').click()
    p.get_by_role('button',name='Check now').click(); expect(p.get_by_text('files are in the storage')).to_be_visible(timeout=20000)
    # Tidy up
    p.goto(A+'/banners'); 
    for n in ('First ','Second '):
        r=p.locator('ol > li').filter(has_text=n+run); r.get_by_role('button',name='Delete').click(); p.get_by_role('dialog').get_by_role('button',name='Delete').click(); expect(r).to_have_count(0)
    b.close()
print('browser errors:',errs); sys.exit(bool(errs))
