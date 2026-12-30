"""Isolated specialty inquiries. No real provider, database or payment access."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect


def exercise_specialty(browser):
    for width in (360, 1280):
        page = browser.new_page(viewport=dict(width=width, height=860), service_workers='block')
        page.set_default_timeout(6000)
        enabled = False
        photos = False
        uploads = []
        intake_id = '1c97812a-d47e-4fca-904c-e377bc4f429a'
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
            if photos and path == '/api/specialty_photo_sign':
                uploads.append(req.post_data_json)
                return route.fulfill(json=dict(ok=True,upload_url='https://fixture.test/upload',
                    intake_id=intake_id,proof='a'*64))
            if photos and path == '/upload':
                assert req.method == 'PUT' and req.post_data_buffer.startswith(bytes.fromhex('ffd8ff'))
                assert len(req.post_data_buffer) == uploads[-1]['size']
                return route.fulfill(json={})
            if photos and path == '/api/public_photo_estimate_complete_v907':
                assert req.post_data_json == dict(intake_id=intake_id,proof='a'*64)
                return route.fulfill(json=dict(ok=True,original_upload_verified=True,
                    private_only=True,intake_id=intake_id,customer_media_published=False))
            if path != '/api/quote_first_request':
                if req.resource_type in ('xhr','fetch') or req.method != 'GET':
                    unexpected.append(path)
                return route.abort()
            if req.method == 'GET':
                return route.fulfill(json=dict(enabled=enabled, site_key='fixture',specialty_photo_enabled=photos))
            posts.append(req.post_data_json)
            if photos:
                return route.fulfill(json=dict(ok=True,reference=posts[-1]['request_id'],received=True,
                    staff_review_required=True,quote_created=False,booking_created=False,payment_taken=False,
                    intake_id=intake_id,private_photo_linked=len(posts)>1))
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
        photos = True
        posts.clear()
        page.goto(url)
        expect(send).to_be_enabled()
        field('asset_type').select_option('semi_truck')
        for key in ('dimensions','material','requested_work','asset_condition','service_area',
                    'site_access','utilities','full_name'):
            field(key).fill('Synthetic '+key)
        field('contact_consent').check()
        field('email').fill('test@example.org')
        import base64
        png = page.evaluate("document.createElement('canvas').toDataURL().split(',')[1]")
        field('private_photo').set_input_files(dict(name='private.png', mimeType='image/png',buffer=base64.b64decode(png)))
        send.click()
        assert not uploads and not posts
        field('photo_consent').check()
        send.click()
        expect(status).to_contain_text('Receipt unverified')
        send.click()
        expect(status).to_contain_text('Private photo linked')
        assert len(uploads)==1 and uploads[0]['photo_consent'] and len(posts)==2
        assert posts[0]['request_id']==posts[1]['request_id']==uploads[0]['request_id']
        assert posts[0]['photo_receipt']==posts[1]['photo_receipt']==dict(intake_id=intake_id,proof='a'*64)
        assert not unexpected
        page.close()
    print('Specialty #1214 PASS: mobile and desktop, three categories, blocked intake, rejected, lost, conflicting and replayed receipts')
    exercise_staff_review(browser)
    exercise_customer_offers(browser)


def exercise_staff_review(browser):
    page = browser.new_page(service_workers='block')
    page.set_default_timeout(6000)
    saved = {}
    blocked = []

    def serve(route):
        path = urlsplit(route.request.url).path
        if path == '/admin-leads':
            return route.fulfill(path='admin-leads.html', content_type='text/html')
        if path == '/assets/admin-shell.js':
            return route.fulfill(content_type='text/javascript', body="""
            window.AdminShell={boot(opts){
              document.querySelector('[data-admin-shell-ready]').hidden=false;
              opts.onReady()
            }}""")
        name = path.split('/')[-1]
        if name == 'public_inquiry_leads_list':
            return route.fulfill(json=dict(leads=[dict(id='fixture', full_name='Synthetic Marine',
                source_path='/specialty-detailing/', topic='general', status='contacted')]))
        if name == 'specialty_scope' and 'decision' in route.request.post_data_json:
            saved['decision'] = route.request.post_data_json
            return route.fulfill(json=dict(ok=True,id=saved['specialty_scope']['id'],
                status='scope_revision', delivered=False, booking_created=False, payment_taken=False))
        if name == 'specialty_scope':
            saved[name] = route.request.post_data_json
            return route.fulfill(json=dict(ok=True,id=saved[name]['id'],status='needs_review',
                delivered=False,booking_created=False,payment_taken=False))
        if name == 'specialty_offer':
            data = route.request.post_data_json
            saved['offer'] = data
            saved['state'] = 'scope_offered' if data['action']=='publish' else 'scope_accepted'
            return route.fulfill(json=dict(ok=True,id=data['id']))
        if name == 'quote_proposal_drafts_list':
            return route.fulfill(json=dict(drafts=[dict(source='specialty_scope_1214',
                id=saved.get('specialty_scope',{}).get('id','fixture'), updated_at='2026-12-30T00:00:00Z',
                body='Synthetic saved scope',title='Synthetic review',terms_expires_at='2099-01-01T00:00:00Z',
                structured_terms=dict(followed_at='2026-12-30T12:00:00Z' if saved.get('offer',{}).get('action')=='followed' else None),
                status=saved.get('state','scope_revision' if 'decision' in saved else 'needs_review'))]))
        if name == 'photo_estimate_uploads_list':
            return route.fulfill(json=dict(extended_review_fields_ready=True,
                uploads=[dict(id='test',status='uploaded',privacy_status='approved_private')]))
        if name in ('public_inquiry_leads_save','photo_estimate_uploads_save'):
            saved[name] = route.request.post_data_json
            return route.fulfill(json=dict(ok=True))
        if route.request.method != 'GET':
            blocked.append(path)
        return route.abort()

    page.route('**/*', serve)
    page.goto('https://fixture.test/admin-leads')
    for selector in ('data-pricing-lead','data-create-conversion','data-save-quote-draft','data-lead-booking'):
        expect(page.locator('['+selector+']')).to_be_disabled()
    expect(page.locator('[data-lead-status]')).to_have_value('contacted')
    page.get_by_text('Prepare custom scope for review').click()
    form = page.locator('[data-specialty-scope]')
    for key,value in dict(scope='Exterior clean only',safety='Synthetic permissions checked',
                          capacity='Two staff and lift',total='425.50',minutes='210').items():
        form.locator('[name="'+key+'"]').fill(value)
    form.locator('button').click()
    assert 'specialty_scope' not in saved
    form.locator('[name=verified]').check()
    form.locator('button').click()
    expect(form.locator('[role=status]')).to_contain_text('Saved for internal review')
    assert saved['specialty_scope']['total_cents']==42550
    expect(page.locator('[data-quote-drafts]')).to_contain_text('Synthetic saved scope')
    drafts = page.locator('[data-quote-drafts]')
    expect(drafts.locator('button')).to_have_count(2)
    expect(drafts.locator('[data-decision=approve]')).to_have_text('Approve internally for 7 days')
    drafts.locator('[data-review-note]').fill('Check lift capacity')
    drafts.locator('[data-decision=revise]').click()
    expect(drafts).to_contain_text('Revision requested')
    assert saved['decision'] == dict(id=saved['specialty_scope']['id'],lead_id='fixture',
        version='2026-12-30T00:00:00Z',decision='revise',note='Check lift capacity')
    expect(drafts.locator('button')).to_have_count(0)
    expect(drafts).to_contain_text('No offer sent')
    page.on('dialog', lambda dialog: dialog.accept())
    saved['state'] = 'scope_approved'
    page.locator('[data-load-drafts]').click()
    drafts.locator('[data-offer=publish]').click()
    expect(drafts).to_contain_text('Published to account')
    assert saved['offer']==dict(action='publish',id=saved['specialty_scope']['id'],
                                lead_id='fixture',version='2026-12-30T00:00:00Z')
    saved['state'] = 'scope_accepted'
    page.locator('[data-load-drafts]').click()
    drafts.locator('[data-offer=followed]').click()
    expect(drafts).to_contain_text('Followed up')
    expect(drafts.locator('button')).to_have_count(0)
    assert saved['offer']['action']=='followed'
    page.locator('[data-lead-note]').fill('Synthetic review')
    page.locator('[data-save-lead]').click()
    expect(page.locator('[data-page-status]')).to_have_text('Lead updated.')
    assert saved['public_inquiry_leads_save']['staff_note'] == 'Synthetic review'
    expect(page.locator('[data-upload-privacy]')).to_have_value('approved_private')
    page.locator('[data-upload-privacy-note]').fill('Keep private')
    page.locator('[data-save-upload]').click()
    expect(page.locator('[data-page-status]')).to_have_text('Upload review updated.')
    review = saved['photo_estimate_uploads_save']
    assert review['privacy_status'] == 'approved_private' and review['privacy_note'] == 'Keep private'
    assert not blocked
    page.close()
    print('Specialty #1214 PASS: isolated staff triage and private review notes')


def exercise_customer_offers(browser):
    for width, action, status in ((360,'accept','scope_accepted'),(1280,'decline','scope_declined')):
        page = browser.new_page(viewport=dict(width=width,height=860),service_workers='block')
        page.set_default_timeout(6000)
        posts = []
        unexpected = []
        quote = dict(id='fixture',version='2026-12-30T00:00:00Z',asset='Marine',
                     scope='Synthetic <b>scope</b>',total='Proposed total: CAD 425.50',
                     duration='Duration: 210 minutes',expires='2099-01-01T00:00:00Z',
                     status='scope_offered')

        def serve(route):
            path = urlsplit(route.request.url).path
            if path == '/my-account':
                return route.fulfill(path='my-account.html', content_type='text/html')
            if path == '/assets/specialty-offers.js':
                return route.fulfill(path=path[1:],content_type='text/javascript')
            if path == '/api/client/specialty_offer':
                data = route.request.post_data_json
                posts.append(data)
                if data['action']==action:
                    quote['status']=status
                return route.fulfill(json=dict(ok=True,offers=[quote]))
            if route.request.method != 'GET':
                unexpected.append(path)
            return route.abort()

        page.route('**/*', serve)
        page.on('dialog', lambda dialog: dialog.accept())
        page.goto('https://fixture.test/my-account')
        assert not posts
        page.locator('#loadSpecialty').click()
        panel = page.locator('#specialtyOffers')
        expect(panel).to_contain_text('CAD 425.50')
        expect(panel).to_contain_text('Synthetic <b>scope</b>')
        expect(panel.locator('b')).to_have_count(0)
        panel.get_by_role('button', name=action.capitalize()+' quote').click()
        expect(panel).to_contain_text(status.split('_')[1])
        expect(panel.locator('button')).to_have_count(0)
        assert posts == [dict(action='list'),dict(id=quote['id'],version=quote['version'],action=action),dict(action='list')]
        assert not unexpected
        page.close()
    print('Specialty #1214 PASS: mobile acceptance and desktop decline with simulated account responses')
