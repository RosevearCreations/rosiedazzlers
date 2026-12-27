"""Isolated specialty inquiries. No real provider, database or payment access."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect


def exercise_specialty(browser):
    for width in (360, 1280):
        page = browser.new_page(viewport=dict(width=width, height=860), service_workers='block')
        page.set_default_timeout(6000)
        enabled = False
        posts = []
        unexpected = []

        def intercept(route):
            req = route.request
            path = urlsplit(req.url).path
            if path == '/specialty-detailing/':
                return route.fulfill(path='specialty-detailing/index.html', content_type='text/html')
            if path in ('/assets/specialty-quote-v1116.mjs', '/assets/site.css'):
                return route.fulfill(path=Path(path[1:]), content_type='text/css' if path.endswith('css') else 'text/javascript')
            if path == '/turnstile/v0/api.js':
                return route.fulfill(content_type='text/javascript', body="""
                window.turnstile={
                  render(el,opts){this.opts=opts;this.n=0;this.reset();return 0},
                  reset(){this.opts.callback('synthetic-'+(++this.n))}
                }""")
            if path != '/api/quote_first_request':
                if req.resource_type in ('xhr','fetch') or req.method != 'GET':
                    unexpected.append(path)
                return route.abort()
            if req.method == 'GET':
                return route.fulfill(json=dict(enabled=enabled, site_key='fixture'))
            posts.append(req.post_data_json)
            if len(posts) == 1:
                return route.fulfill(status=400, json=dict(ok=False, error='Check details.'))
            if len(posts) == 2:
                return route.abort()
            if len(posts) == 3:
                return route.fulfill(status=403, json=dict(ok=False))
            return route.fulfill(json=dict(ok=True, reference=posts[-1]['request_id'],
                received=True, staff_review_required=True, quote_created=False,
                booking_created=False, payment_taken=len(posts) == 4, replay=True))

        page.route('**/*', intercept)
        url = 'https://fixture.test/specialty-detailing/'
        page.goto(url)
        status = page.locator('#specialtyStatus1116')
        form = page.locator('#specialtyForm1116')
        send = page.locator('#specialtySend1116')
        expect(status).to_contain_text('not currently enabled')
        expect(form).to_be_hidden()
        enabled = True
        for kind in ('marine', 'semi_truck', 'aircraft'):
            posts.clear()
            page.goto(url)
            expect(send).to_be_enabled()
            def field(name):
                return page.locator('[name="'+name+'"]')
            field('asset_type').select_option(kind)
            for key in ('dimensions','material','requested_work','asset_condition','service_area',
                        'site_access','utilities','full_name'):
                field(key).fill('Synthetic '+key)
            field('contact_consent').check()
            field('phone').fill('-------')
            if kind != 'semi_truck':
                send.click()
                assert not posts
                field('out_of_water' if kind == 'marine' else 'aircraft_review_ack').check()
            send.click()
            expect(status).to_contain_text('seven digits')
            assert not posts
            field('phone').fill('519-555-0100')
            send.click()
            expect(status).to_contain_text('Check details.')
            expect(field('material')).to_be_editable()
            field('material').fill('Synthetic paint')
            for attempt in (2,3,4):
                send.click()
                page.wait_for_function("turnstile.n === "+str(attempt+1))
                expect(field('material')).to_be_disabled()
                expect(status).to_contain_text('Receipt unverified')
                expect(status).to_contain_text(posts[1]['request_id'])
            send.click()
            expect(form).to_be_hidden()
            expect(status).to_contain_text('inquiry received')
            assert len(posts) == 5 and posts[1]['asset_type'] == kind
            assert len({p.pop('turnstile_token') for p in posts}) == 5
            assert all(p == posts[1] for p in posts[2:])
            assert not unexpected
        page.close()
    print('Specialty #1214 PASS: mobile and desktop, three categories, blocked intake, rejected, lost, conflicting and replayed receipts')
