"""Telugu and English: the switch beside the bell on the website and in the app, kept between pages, and nothing members wrote is changed."""
import re
from playwright.sync_api import sync_playwright,expect
W='http://localhost:3000'; U='http://localhost:8081'; S='/tmp/shots/'; errs=[]; left={}
EN=re.compile(r'[A-Za-z]{3,}')
with sync_playwright() as pw:
    b=pw.chromium.launch(); q=b.new_context().request; L=q.get('http://localhost:4000/v1/listings?module=JOB').json()['items'][0]
    for w,h,n in ((360,740,'m'),(1024,800,'t'),(1280,900,'d')):
        c=b.new_context(viewport={'width':w,'height':h}); c.add_init_script("localStorage.setItem('hk_lead_done','1')"); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); p.on('console',lambda m:errs.append(f'{p.url} {m.text[:200]}') if m.type=='error' and 'localStorage' not in m.text and '401' not in m.text else None)
        p.goto(W); hdr=p.locator('header > div').first; assert w>400 or hdr.bounding_box()['height']<75,'the phone header broke into two lines'; s=p.get_by_role('switch',name='తెలుగు / English'); expect(s).to_be_visible(); s.click(); expect(p.get_by_text('ఎక్కువగా చూసే విభాగాలు')).to_be_visible(); p.wait_for_timeout(800); p.screenshot(path=S+f'l-{n}-home.png'); assert w>400 or hdr.bounding_box()['height']<75,'two lines in Telugu'
        for path in ('/','/jobs-in-kakinada/',f"/listing/{L['slug']}/",'/login/','/register/','/plans/','/categories/','/support/','/diaries/'):
            p.goto(W+path); expect(p.locator('html')).to_have_attribute('lang','te'); p.wait_for_timeout(700); assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'sideways {path} {w}'
            if n=='d':
                for t in p.evaluate("(()=>{const r=[],w=document.createTreeWalker(document.body,4);for(let n=w.nextNode();n;n=w.nextNode()){const e=n.parentElement;if(e&&!e.closest('[translate=no],script,style')&&e.offsetParent&&n.nodeValue.trim())r.push(n.nodeValue.trim())}return r})()"):
                    if EN.search(t) and not re.search('[\u0c00-\u0c7f]',t): left.setdefault(t,path)
            if path.startswith('/listing'): expect(p.get_by_role('heading',level=1)).to_have_text(L['title']); p.screenshot(path=S+f'l-{n}-listing.png')
            if path=='/register/' : p.screenshot(path=S+f'l-{n}-register.png')
        if n=='m':
            p.goto(W); p.wait_for_timeout(600); p.get_by_role('button',name='మెనూ').click(); p.get_by_role('link',name='ఉద్యోగాలు',exact=True).first.click(); p.wait_for_url('**/jobs-in-kakinada/'); expect(p.get_by_role('heading',level=1)).to_contain_text('కాకినాడలో ఉద్యోగాలు'); p.screenshot(path=S+'l-m-jobs.png')
        p.get_by_role('switch').first.click(); p.wait_for_timeout(300); assert not re.search('విభాగాలు|ఉద్యోగాలు',p.evaluate('document.body.innerText')),'English did not come back'
    b=pw.chromium.launch(args=['--disable-web-security']); c=b.new_context(viewport={'width':360,'height':740},device_scale_factor=2); p=c.new_page(); p.on('pageerror',lambda e:errs.append(f'{p.url} {e}')); p.goto(U); p.wait_for_timeout(5000); p.screenshot(path=S+'l-app-en.png'); s=p.get_by_role('switch').first; s.click(); expect(p.get_by_text('ఎక్కువగా చూసే విభాగాలు')).to_be_visible(); p.wait_for_timeout(700); p.screenshot(path=S+'l-app-home.png')
    for path,n in (('/search?module=JOB&t=1','search'),(f"/listing/{L['slug']}",'listing'),('/login','login'),('/categories','cats')):
        p.goto(U+path); p.wait_for_timeout(5500); p.screenshot(path=S+f'l-app-{n}.png')
        for t in p.evaluate("[...document.querySelectorAll('[dir=auto]')].filter(e=>e.offsetParent).map(e=>e.textContent)"):
            if EN.search(t) and not re.search('[\u0c00-\u0c7f]',t): left.setdefault(t[:90],'app'+path)
print('LEFT'); [print(' ',v,'|',k[:110]) for k,v in left.items()]; print('errors:',errs[:8]); print('LANG OK')
