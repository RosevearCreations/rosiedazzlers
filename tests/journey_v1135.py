"""Browser regression with an isolated catalogue, slot check and payment failure."""
from datetime import date
from time import perf_counter
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect

def exercise_booking(browser):
    catalogue=dict(ok=True,packages=[dict(code='complete_detail',name='Synthetic Complete',prices_cad=dict(small=135))],
        addons=[dict(code='wax',name='Synthetic wax',standalone_allowed=True,prices_cad=dict(small=65)),
                dict(code='repair',name='Synthetic repair',quote_required=True)],
        booking_rules=dict(ala_carte_policy=dict(enabled=True,owner_approved=True,version='fixture',deposit_cad=20,minimum_duration_slots=1)),
        service_areas=[dict(value='demo',label='Demo zone',county='Oxford County')])
    when=f'{date.today().year+1}-06-15'
    for width in (360,1280):
        page=browser.new_page(viewport=dict(width=width,height=860),service_workers='block')
        page.set_default_timeout(8000)
        started=perf_counter()
        slot_open=False
        payments=[]
        unexpected=[]
        def intercept(route):
            request=route.request
            u=urlsplit(request.url)
            if u.netloc!='fixture.test':
                return route.abort()
            if u.path=='/api/checkout' and request.method=='POST':
                payments.append(request.post_data_json)
                return route.fulfill(status=503,json=dict(error='Synthetic uncertain checkout'))
            if request.method!='GET':
                unexpected.append(u.path)
                return route.abort()
            if u.path=='/api/pricing_catalog_public':
                return route.fulfill(json=catalogue)
            if u.path=='/api/availability':
                return route.fulfill(json=dict(ok=True,date=when,AM=slot_open,PM=True,capacity_reconciliation_738=dict(requested_fit=slot_open)))
            if u.path in ('/book-smart','/book-custom'):
                return route.fulfill(path=Path(u.path[1:])/'index.html',content_type='text/html')
            if u.path.startswith('/assets/') and '..' not in u.path:
                file=Path(u.path[1:])
                if file.is_file() and file.suffix in ('.js','.mjs','.css'):
                    return route.fulfill(path=file,content_type='text/css' if file.suffix=='.css' else 'text/javascript')
            return route.abort()
        page.route('**/*',intercept)
        page.goto('https://fixture.test/book-smart')
        expect(page.locator('#catalogStatus')).to_contain_text('Current catalogue loaded')
        page.select_option('#size','small')
        page.select_option('#condition','moderate')
        page.locator('input[name=goal][value=complete]').check()
        page.click('#suggest')
        expect(page.locator('#result')).to_contain_text('Synthetic Complete')
        assert 'package=complete_detail' in page.locator('#continue').get_attribute('href')
        assert not payments
        page.goto('https://fixture.test/book-custom')
        expect(page.locator('#catalogStatus889')).to_contain_text('Individual services are available')
        page.select_option('[name=vehicle_size]','small')
        page.locator('#service889_wax').check()
        page.locator('#quote907_repair').check()
        expect(page.locator('#basketCount907')).to_contain_text('1 payable service(s), 1 quote-only')
        for key,val in dict(service_area='demo',start_slot='AM',site_access='private_safe',site_surface='clear_level',site_weather='suitable',site_runoff='compliant').items():
            page.select_option('[name='+key+']',val)
        for key,val in dict(service_date=when,vehicle_year='2021',vehicle_make='Test',vehicle_model='Sample',address_line1='123 Sample Drive',city='Demo',postal_code='N0J 1A0',customer_name='Synthetic Driver',customer_email='fixture@example.invalid').items():
            page.fill('[name='+key+']',val)
        for key in ('ack_driveway','ack_bylaw','ack_cancellation'):
            page.check('[name='+key+']')
        page.click('#checkout889')
        expect(page.locator('#checkoutStatus889')).to_contain_text('not currently available')
        assert not payments
        slot_open=True
        page.click('#checkout889')
        expect(page.locator('#checkoutStatus889')).to_contain_text('could not be confirmed')
        expect(page.locator('#checkout889')).to_be_disabled()
        page.locator('#alaCarteForm889').evaluate('(form)=>form.requestSubmit()')
        assert len(payments)==1 and payments[0]['service_codes']==['wax'] and not unexpected
        print('Synthetic guided recommendation, manual extras, quote exclusion and slot collision and uncertain checkout lock passed',width,round(1000*(perf_counter()-started)),'ms')
        page.close()

def exercise_garage(browser):
    import json
    import subprocess
    raw=subprocess.check_output(['node','--input-type=module','-e',
        "import {replay1134} from './functions/api/_lib/demo-replay-v1134.js';console.log(JSON.stringify(replay1134()))"],text=True)
    fixture=json.loads(raw)
    page=browser.new_page(viewport=dict(width=390,height=850),service_workers='block')
    page.set_default_timeout(6000)
    calls=[]
    def serve(route):
        request=route.request
        u=urlsplit(request.url)
        if u.netloc!='fixture.test':
            return route.abort()
        if u.path=='/admin-demo-garage':
            return route.fulfill(path='admin-demo-garage.html',content_type='text/html')
        if u.path=='/assets/demo-garage-v1134.js':
            return route.fulfill(path=u.path[1:],content_type='text/javascript')
        if u.path=='/api/admin/demo_garage_v1134':
            calls.append(request.post_data_json)
            return route.fulfill(json=dict(source='synthetic',fixtures=fixture,photos=[]))
        return route.abort()
    page.route('**/*',serve)
    page.goto('https://fixture.test/admin-demo-garage')
    expect(page.locator('#workspace')).to_be_hidden()
    page.click('#sample')
    expect(page.locator('#vehicle option')).to_have_count(30)
    page.select_option('#vehicle','RD-V030')
    expect(page.locator('#profile')).to_contain_text('Bayliner')
    expect(page.locator('#history li')).to_have_count(8)
    expect(page.locator('#bookings li')).to_have_count(3)
    expect(page.locator('#cases li')).to_have_count(8)
    expect(page.locator('#cases')).not_to_contain_text('Review ·')
    page.click('#repeat')
    expect(page.locator('#vehicle')).to_have_value('RD-V001')
    page.click('#reset')
    expect(page.locator('#workspace')).to_be_hidden()
    expect(page.locator('#history li')).to_have_count(0)
    assert calls==[dict(mode='synthetic')]*2
    page.close()
    print('Private garage simulation, profile switch, repeat and reset passed')
    exercise_imported_garage(browser, fixture)


def exercise_imported_garage(browser, fixture):
    import base64
    png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
    photos = [dict(vehicle_id='RD-V001',slot_id='RD-V001__detail_'+phase+'__wheel',plan=str(i+1)*64)
              for i,phase in enumerate(('before','after'))]
    for width in (390,1280):
        page=browser.new_page(viewport=dict(width=width,height=850),service_workers='block')
        page.set_default_timeout(6000)
        calls=[]
        blocked=[]
        authorized=False
        broken=True

        def serve(route):
            request=route.request
            u=urlsplit(request.url)
            if u.netloc!='fixture.test':
                blocked.append(u.path)
                return route.abort()
            if u.path=='/admin-demo-garage':
                return route.fulfill(path='admin-demo-garage.html',content_type='text/html')
            if u.path=='/assets/demo-garage-v1134.js':
                return route.fulfill(path=u.path[1:],content_type='text/javascript')
            if u.path=='/api/admin/demo_garage_v1134':
                data=request.post_data_json
                calls.append(data)
                if not authorized:
                    return route.fulfill(status=403,json=dict(error='Administrator required'))
                if data.get('mode')=='combined':
                    return route.fulfill(json=dict(source='combined',fixtures=fixture,photos=photos))
                assert data.get('mode')=='imported'
                assert {k:v for k,v in data.items() if k!='mode'} in [
                    dict(plan=p['plan'],slot=p['slot_id'],vehicle=p['vehicle_id']) for p in photos]
                return route.fulfill(body=b'invalid' if broken else png,content_type='image/png')
            if request.method!='GET':
                blocked.append(u.path)
            return route.abort()

        page.route('**/*',serve)
        page.goto('https://fixture.test/admin-demo-garage')
        page.click('#combined')
        expect(page.locator('#status')).to_contain_text('Sign in with an administrator')
        expect(page.locator('#workspace')).to_be_hidden()
        authorized=True
        page.click('#combined')
        expect(page.locator('#total')).to_contain_text('2 photos')
        expect(page.locator('#vehicle option')).to_have_count(30)
        page.select_option('#worker','DEMO-DETAILER-01')
        page.click('#advance')
        page.click('#advance')
        page.click('#advance')
        expect(page.locator('#job')).to_contain_text('Retry')
        expect(page.locator('#trail li')).to_have_count(2)
        expect(page.locator('#picture img')).to_have_count(0)
        broken=False
        page.click('#advance')
        expect(page.locator('#trail li')).to_have_count(3)
        expect(page.locator('#status')).to_contain_text('Verified private demo photograph')
        assert page.locator('#picture img').evaluate('(img)=>img.complete && img.naturalWidth>0')
        page.click('#advance')
        page.click('#advance')
        expect(page.locator('#trail li')).to_have_count(5)
        page.click('#advance')
        page.click('#advance')
        page.select_option('#tip','10')
        page.click('#advance')
        expect(page.locator('#trail li')).to_have_count(8)
        expect(page.locator('#trail li').last).to_contain_text('CAD $10 simulated')
        expect(page.locator('#advance')).to_be_disabled()
        assert [c['plan'] for c in calls if c.get('slot')]==[photos[0]['plan'],photos[0]['plan'],photos[1]['plan']]
        page.select_option('#vehicle','RD-V029')
        expect(page.locator('#picture img')).to_have_count(0)
        expect(page.locator('#trail li')).to_have_count(0)
        expect(page.locator('#advance')).to_be_disabled()
        page.click('#reset')
        expect(page.locator('#workspace')).to_be_hidden()
        assert not blocked
        page.close()
    print('Private imported photo browser workflow PASS: mobile, desktop, denied access, bad image retry, matching photos, simulated sign-off and tip')
