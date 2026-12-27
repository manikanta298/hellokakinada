"""Makes the pictures the website and app use: the hero photo, the category icons, the emblem and the app icon.
Run: python3 design/art.py  (needs playwright and Pillow).
Photo: "Kakinada port" by Arunk336, Wikimedia Commons, CC BY-SA 4.0. The credit must stay on the homepage and in the app.
Icons: Phosphor regular (MIT), copied into design/src/icons."""
import io, os, glob
from playwright.sync_api import sync_playwright
from PIL import Image, ImageFilter
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); WEB=ROOT+'/frontend/public/art/'; APP=ROOT+'/app/assets/'
INK='#1273b8'   # every icon is the same blue; the tint behind it tells the kinds apart
ICONS=dict(hire=('identification-card','sun'),jobs=('briefcase','sun'),pg=('bed','sea'),rent=('key','sea'),property=('map-pin-area','leaf'),food=('fork-knife','coral'),hotel=('buildings','sea'),beauty=('scissors','rose'),wedding=('heart','rose'),study=('graduation-cap','sun'),physio=('heartbeat','leaf'),hospital=('hospital','coral'),lab=('flask','lagoon'),pet=('paw-print','sun'),gym=('barbell','coral'),party=('confetti','rose'),event=('calendar-star','rose'),movers=('truck','lagoon'),mobile=('device-mobile','sea'),gold=('sketch-logo','sun'),car=('car-profile','coral'),bike=('motorcycle','leaf'),sale=('tag','coral'),cloth=('t-shirt','rose'),laptop=('laptop','lagoon'),promo=('megaphone','sea'),grocery=('basket','leaf'),star=('star','rose'),insure=('shield-check','leaf'),service=('wrench','lagoon'),other=('squares-four','sea'),shop=('storefront','lagoon'),dentist=('tooth','lagoon'),driving=('steering-wheel','sun'))
def icon(n,t): return open(ROOT+f'/design/src/icons/{n}.svg').read().replace('fill="currentColor"',f'fill="{INK}"')
EMB=open(ROOT+'/design/emblem.txt').read()   # the owner's own emblem, traced from hellokakinada.in
def mark(sz=512,bg=False,pad=1.0): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{sz}" height="{sz}">{"<rect width=\'512\' height=\'512\' fill=\'#fff\'/>" if bg else ""}<g transform="translate({256*(1-pad)} {256*(1-pad)}) scale({pad})"><circle cx="256" cy="256" r="249" fill="#fff"/><path d="{EMB}" fill="#1076bf" fill-rule="evenodd"/></g></svg>'
def main():
    os.makedirs(WEB+'cat',exist_ok=True); os.makedirs(APP+'art/cat',exist_ok=True)
    im=Image.open(ROOT+'/design/src/kakinada-port.jpg').convert('RGB').filter(ImageFilter.MedianFilter(3)); w,h=im.size
    big=im.resize((1920,round(h*1920/w)),Image.LANCZOS).filter(ImageFilter.UnsharpMask(2,60,2)); H=big.height
    big.crop((0,int(H*.22),1640,int(H*.22)+880)).save(WEB+'port.webp',quality=82,method=6)
    s=big.crop((0,int(H*.25),1920,int(H*.25)+1008)).resize((1200,630)); s.save(WEB+'share.jpg',quality=85)
    open(WEB+'mark.svg','w').write(mark()); open(ROOT+'/frontend/app/icon.svg','w').write(mark())
    with sync_playwright() as pw:
        b=pw.chromium.launch(); p=b.new_page()
        def shot(svg,n,path,alpha=False):
            p.set_viewport_size({'width':n,'height':n}); p.set_content(f'<style>*{{margin:0}}svg{{display:block;width:{n}px;height:{n}px}}</style>{svg}'); x=Image.open(io.BytesIO(p.screenshot(omit_background=alpha))); (x if alpha else x.convert('RGB')).save(path)
        for k,(n,t) in ICONS.items(): open(WEB+f'cat/{k}.svg','w').write(icon(n,t)); shot(icon(n,t),160,APP+f'art/cat/{k}.png',True)
        shot(mark(256),256,APP+'art/mark.png',True); shot(mark(1024,True,.8),1024,APP+'icon.png'); shot(mark(1024,pad=.58),1024,APP+'adaptive.png',True); shot(mark(180,True,.86),180,ROOT+'/frontend/app/apple-icon.png'); b.close()
if __name__=='__main__': main()
