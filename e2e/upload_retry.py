"""The server restarts while a photo is being sent: the photo must still arrive, without anyone pressing anything."""
import subprocess, time, os, signal
from playwright.sync_api import sync_playwright, expect
A='http://localhost:3001'; B=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../backend')
def start(): return subprocess.Popen(['npx','tsx','src/server.ts'],cwd=B,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(); p=b.new_page(); p.goto(A+'/diaries'); p.get_by_label('Mobile number or email').fill('9000000099'); p.get_by_label('Password').fill('dev-admin-password'); p.get_by_role('button',name='Continue').click(); p.get_by_label('6-digit code').fill(p.locator('text=The code is').locator('strong').inner_text()); p.get_by_role('button',name='Sign in').click()
    p.get_by_role('button',name='Add a post').or_(p.get_by_role('button',name='New post')).first.click()
    subprocess.run(['pkill','-f','src/server.ts']); time.sleep(1); p.locator('input[type=file]').first.set_input_files('/tmp/fx/tall.jpg' if os.path.exists('/tmp/fx/tall.jpg') else [f'/tmp/fx/{x}' for x in sorted(os.listdir('/tmp/fx')) if x.endswith('.jpg')][0]); time.sleep(4); start()
    expect(p.locator('img[src*="/media/"]').first).to_be_visible(timeout=45000); assert p.get_by_text('cut off').count()==0; print('arrived after the restart'); b.close()
