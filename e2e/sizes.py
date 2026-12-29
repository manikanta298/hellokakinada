"""Every main page at phone, tablet and desktop widths: nothing may stick out sideways, no picture may be stretched, no button may be cut."""
import sys
from playwright.sync_api import sync_playwright
W='http://localhost:3000'; A='http://localhost:3001'; U='http://localhost:8081'; S='/tmp/shots/'; bad=[]
SIZES=[(320,640),(360,780),(414,896),(600,960),(768,1024),(820,1180),(1024,768),(1280,800),(1920,1080)]
JS="""()=>{const vw=innerWidth,o=[],scr=e=>{for(let p=e.parentElement;p;p=p.parentElement){const c=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(c.overflowX)&&p!==document.body&&p!==document.documentElement)return true}return false};
if(document.documentElement.scrollWidth>vw+1)o.push('page is '+document.documentElement.scrollWidth+' wide');
for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect(),c=getComputedStyle(e);if(!r.width||!r.height||c.visibility=='hidden'||c.opacity=='0'||e.closest('.sr-only')||c.clipPath=='inset(50%)'||r.width<3)continue;
if(r.right>vw+2&&r.left<vw&&!scr(e)&&c.position!='fixed')o.push('sticks out: '+e.tagName+' '+(e.innerText||e.className||'').toString().slice(0,40));
if(e.tagName=='IMG'&&e.naturalWidth&&(c.objectFit=='fill')){const a=e.naturalWidth/e.naturalHeight,b=r.width/r.height;if(Math.abs(a/b-1)>.04)o.push('stretched picture: '+e.src.slice(-50))}
if((e.tagName=='BUTTON'||(e.tagName=='A'&&e.classList.contains('btn')))&&e.scrollWidth>e.clientWidth+3&&c.overflowX!='visible')o.push('cut text: '+e.innerText.slice(0,40))}
return [...new Set(o)].slice(0,5)}"""
def see(p,name,url,sizes=SIZES,shot=()):
    p.goto(url); p.wait_for_timeout(900)
    if url.startswith(U):
        p.get_by_role('button',name='Skip the opening').click(); p.wait_for_timeout(900)
    for w,h in sizes:
        p.set_viewport_size({'width':w,'height':h}); p.wait_for_timeout(350); r=p.evaluate(JS)
        if r: bad.append((name,w,r))
        if w in shot: p.screenshot(path=f'{S}z-{name}-{w}.png')
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--disable-web-security']); c=b.new_context(); p=c.new_page(); q=c.request
    l=q.get('http://localhost:4000/v1/listings?limit=50').json()['items']; pick=lambda m:next((x['slug'] for x in l if x['module']==m),l[0]['slug'])
    for n,u in {'home':'/','jobs':'/jobs-in-kakinada/','rent':'/listing-category/rent/','search':'/search/','cats':'/categories/','diaries':'/diaries/','plans':'/plans/','login':'/login/','register':'/register/','support':'/support/','delete':'/delete-account/','blogs':'/blogs/','job':f"/listing/{pick('JOB')}/",'house':f"/listing/{pick('PROPERTY_RENT')}/",'shop':f"/listing/{pick('BUSINESS')}/",'vendor':f"/vendor/{l[0]['owner']['slug']}/"}.items(): see(p,n,W+u,shot=(820,) if n in('home','house','diaries','rent') else ())
    a=b.new_context().new_page(); a.goto(A); a.get_by_label('Mobile number or email').fill('9000000099'); a.get_by_label('Password').fill('dev-admin-password'); a.get_by_role('button',name='Continue').click(); a.get_by_label('6-digit code').fill(a.locator('text=The code is').locator('strong').inner_text()); a.get_by_role('button',name='Sign in').click(); a.wait_for_timeout(1500)
    for n in ('','listings','claims','reviews','leads','users','roles','diaries','banners','bin','media','categories','locations','content','ads','payments','plans','subscriptions','whatsapp','contacts','sms','notifications','integrations','settings','security','audit','old-site'): see(a,'admin-'+(n or 'home'),f'{A}/{n}',sizes=[(360,780),(820,1180),(1024,768),(1366,800)],shot=(820,) if n in('','listings') else ())
    d=b.new_context().new_page(); d.goto(U)
    for n,u in {'home':'/','search':'/search','cats':'/categories','diaries':'/diaries','house':f"/listing/{pick('PROPERTY_RENT')}",'login':'/login','register':'/register','contact':'/page/contact'}.items(): see(d,'app-'+n,U+u,sizes=[(320,640),(360,780),(412,915),(600,960),(800,1280),(1280,800)],shot=(800,))
    b.close()
for x in bad: print(x)
print(len(bad),'problems'); sys.exit(bool(bad))
