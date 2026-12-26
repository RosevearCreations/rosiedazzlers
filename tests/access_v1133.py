"""Offline quick-navigation and transfer checks with real markup and styles."""
import re
from pathlib import Path
from playwright.sync_api import expect

def exercise_access(browser):
    for route in ('progress.html','app/detailer/index.html'):
        original=Path(route).read_text()
        # Isolate page markup from real authentication, data, APIs and service workers.
        skeleton=re.sub(r'<script\b[^>]*>.*?</script>', '', original, flags=re.S|re.I)
        skeleton=skeleton.replace('</body>','<script src="/assets/access-v1133.js"></script></body>')
        for width in (320,768,1440):
            page=browser.new_page(viewport={'width':width,'height':850},reduced_motion='reduce')
            page.set_default_timeout(10000)
            if width==320:
                session=page.context.new_cdp_session(page)
                session.send('Network.enable')
                session.send('Network.emulateNetworkConditions',dict(offline=False,latency=150,downloadThroughput=125000,uploadThroughput=62500))
            requests=[]
            def serve(r):
                url=r.request.url
                if url=='https://fixture.test/':
                    return r.fulfill(content_type='text/html',body=skeleton)
                if url=='https://fixture.test/one.svg':
                    requests.append(url)
                    return r.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>')
                path=url.split('?')[0].removeprefix('https://fixture.test/')
                if path.startswith('assets/') and '..' not in path and (path.endswith('.css') or path=='assets/access-v1133.js') and Path(path).is_file():
                    return r.fulfill(path=path,content_type='text/css' if path.endswith('.css') else 'text/javascript')
                r.abort()
            page.route('**/*',serve)
            page.goto('https://fixture.test/')
            nav=page.get_by_role('navigation',name='Quick access')
            expect(nav).to_be_visible()
            assert nav.evaluate('(el)=>el.scrollWidth <= el.clientWidth+1')
            timing=page.evaluate('''()=>{const n=performance.getEntriesByType("navigation")[0];return {html:n.decodedBodySize,response_ms:n.responseEnd-n.requestStart,dom_ms:n.domContentLoadedEventEnd}}''')
            print(route,width,'isolated fixture baseline',timing)
            page.add_style_tag(content='html{font-size:200%!important}')
            assert nav.evaluate('(el)=>el.scrollWidth <= el.clientWidth+1')
            for link in nav.get_by_role('link').all():
                target=link.get_attribute('href')
                link.focus()
                page.keyboard.press('Enter')
                expect(page.locator(target)).to_be_focused()
            toggle=page.get_by_role('checkbox',name='Use less data')
            toggle.focus()
            if not toggle.is_checked():
                page.keyboard.press('Space')
            expect(toggle).to_be_checked()
            expect(page.locator('#accessState1133')).to_contain_text('Data saver on')
            page.evaluate("""()=>document.querySelector('main').insertAdjacentHTML('afterbegin',window.rdMedia1133('<img src="/one.svg" alt="Fixture">','photo'))""")
            btn=page.get_by_role('button',name='Load photo',exact=True)
            btn.focus()
            assert not requests
            with page.expect_request('https://fixture.test/one.svg'):
                page.keyboard.press('Enter')
            expect(page.get_by_alt_text('Fixture',exact=True)).to_be_focused()
            assert len(requests)==1
            page.reload()
            expect(toggle).to_be_checked()
            print(route,width,'quick links, focus, on-demand media, session preference passed')
            page.close()
