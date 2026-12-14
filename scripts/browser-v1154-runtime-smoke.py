# Optional validation helper. Requires Python Playwright + Chromium.
# Validates capture propagation, JS-created audio, and exact layout fidelity.
import asyncio,base64,json,subprocess,html as htmlmod
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[1]

def bridges():
    code="""import {legacyCaptureBridgeScript} from './dist/src/core/legacyCapture.js'; console.log(JSON.stringify({outer:legacyCaptureBridgeScript('v1154',false),nested:legacyCaptureBridgeScript('v1154',true)}));"""
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',code],cwd=ROOT,text=True))

async def main():
    bsrc=bridges()
    wav='data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
    nested=f'''<!doctype html><html><body><button id="nestedBtn">nested</button><div id="nestedText">N0</div><script>document.getElementById('nestedBtn').onclick=()=>{{document.getElementById('nestedText').textContent='N1'}}</script><script>{bsrc['nested']}</script></body></html>'''
    nested_attr=htmlmod.escape(nested,quote=True)
    inner=f'''<!doctype html><html><body><div class="screen ecs-capture-target active"><button id="btn">next</button><div id="txt">before</div><iframe id="nested" srcdoc="{nested_attr}"></iframe></div><script>document.getElementById('btn').onclick=()=>{{document.getElementById('txt').textContent='after';window.v=new Audio({json.dumps(wav)});window.v.play().catch(()=>{{}})}}</script><script>{bsrc['outer']}</script></body></html>'''
    mod='data:text/javascript;base64,'+base64.b64encode((ROOT/'dist/src/import/fidelity.js').read_bytes()).decode()
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
        page=await browser.new_page()
        await page.set_content('<!doctype html><body><iframe id="capture" sandbox="allow-scripts"></iframe><script>window.messages=[];addEventListener("message",e=>{if(e.data?.type==="ecs-legacy-capture")window.messages.push(e.data)})</script></body>')
        await page.locator('#capture').evaluate('(frame,srcdoc)=>frame.srcdoc=srcdoc',inner)
        outer=page.frame_locator('#capture')
        await outer.locator('#btn').wait_for(state='visible')
        nested_frame=outer.frame_locator('#nested')
        await nested_frame.locator('#nestedBtn').wait_for(state='visible')
        await page.wait_for_timeout(250)
        await outer.locator('#btn').click()
        await page.wait_for_timeout(500)
        await nested_frame.locator('#nestedBtn').click()
        await page.wait_for_timeout(650)
        msgs=await page.evaluate('window.messages')
        def html(m): return (m.get('targetHtml') or '')+(m.get('bodyHtml') or '')
        assert any('after' in html(m) for m in msgs), 'outer mutation was not captured'
        assert any('N1' in html(m) for m in msgs), 'nested iframe mutation was not propagated'
        assert any(any(x.get('kind')=='audio' and str(x.get('src','')).startswith('data:audio/wav') for x in (m.get('media') or [])) for m in msgs), 'JS-created Audio was not captured'
        assert all(not m.get('bodyHtml') for m in msgs if m.get('targetHtml')), 'target capture should not duplicate full body HTML'
        src='''<!doctype html><style>.stage{display:grid;grid-template-columns:200px 200px 200px}.screen{position:relative;width:200px;height:100px}.photo{position:absolute;left:0}.screen:nth-child(3) .photo{left:50px}</style><div class="stage"><section class="screen">1</section><section class="screen">2</section><section class="screen"><i class="photo"></i></section></div>'''
        geo=await page.evaluate('''async ({u,s})=>{const m=await import(u),d=new DOMParser().parseFromString(s,'text/html'),r=m.buildExactStandaloneScreenReference(d,2,'x'),f=document.createElement('iframe');document.body.append(f);f.srcdoc=r.html;await new Promise(q=>f.onload=q);const t=f.contentDocument.querySelector('.ecs-exact-target'),p=t.querySelector('.photo');return {screens:f.contentDocument.querySelectorAll('.screen').length,placeholders:f.contentDocument.querySelectorAll('.ecs-exact-placeholder').length,x:Math.round(p.getBoundingClientRect().left-t.getBoundingClientRect().left)}}''',{'u':mod,'s':src})
        assert geo=={'screens':3,'placeholders':2,'x':50}, geo
        print(json.dumps({'pass':True,'captureMessages':len(msgs),'reasons':sorted(set(m.get('reason') for m in msgs)),'mediaCaptured':any(m.get('media') for m in msgs),'fidelity':geo},indent=2))
        await browser.close()

asyncio.run(main())
