"""Run against an isolated local Supabase and the normal Rosie UI/handlers."""
from datetime import datetime, timezone
import hashlib
import io
import os
import secrets
import uuid

import requests
from PIL import Image
from playwright.sync_api import expect, sync_playwright

DB = os.environ.get("TEST_SUPABASE_URL", "http://127.0.0.1:54321").rstrip("/")
assert DB in ("http://127.0.0.1:54321", "http://127.0.0.1:64321"), "Disposable loopback database only"
APP = "http://127.0.0.1:8939"
EMAIL = "detailer@example.test"
client = requests.Session()
key = os.environ["TEST_SERVICE_KEY"]
client.headers.update({"apikey": key, "Authorization": f"Bearer {key}"})


def uid():
    return str(uuid.uuid4())


def post(path, **kwargs):
    response = client.post(DB + path, timeout=15, **kwargs)
    response.raise_for_status()
    return response


def insert(table, **row):
    return post("/rest/v1/" + table, json=row, headers={"Prefer": "return=representation"}).json()[0]


def seed():
    actor, booking, permission = uid(), uid(), uid()
    token, other_token, password = uid(), uid(), secrets.token_urlsafe(24)
    insert("staff_users", id=actor, email=EMAIL, full_name="Acceptance Detailer", role_code="detailer",
           is_active=True, password_hash="sha256:" + hashlib.sha256(password.encode()).hexdigest())
    insert("bookings", id=booking, assigned_staff_user_id=actor, customer_name="Sample Interior",
           progress_token=token, progress_enabled=True, service_date=datetime.now(timezone.utc).date().isoformat(), job_status="complete")
    insert("bookings", id=uid(), progress_token=other_token, progress_enabled=True, customer_name="Second booking")
    revision = insert("jobsite_intake", booking_id=booking, updated_at="2026-11-28T12:00:00Z")["updated_at"]
    insert("booking_events", id=permission, booking_id=booking, event_type="detailer_onsite_setup_v746",
           payload={"photo_consent": "internal_job_evidence", "intake_revision": revision})
    post("/storage/v1/bucket", json={"id": "private-job", "name": "private-job", "public": False})
    media = []
    for i, stage in enumerate(["arrival", "final", "pre_existing", "final"]):
        mid = uid()
        path = f"jobs/{booking}/v747/{stage}/{mid}.png"
        image = io.BytesIO()
        Image.new("RGB", (3, 3), color=(40*i, 20, 80)).save(image, format="PNG")
        data = image.getvalue()
        post("/storage/v1/object/private-job/" + path, data=data, headers={"Content-Type": "image/png"})
        if i == 0:
            session = insert("live_upload_sessions", booking_id=booking, staff_user_id=actor,
                             storage_path=path, storage_bucket="private-job", content_type="image/png",
                             media_kind="image", file_size_bytes=len(data), status="uploading")
            original = dict(booking_id=booking, stage=stage, kind="photo", caption="Footwell before",
                            storage_bucket="private-job", storage_path=path, content_type="image/png",
                            upload_session_id=session["id"], file_size_bytes=len(data),
                            original_sha256=hashlib.sha256(data).hexdigest(), audience="internal",
                            capture_details={"captured_at":"2026-01-10T14:00:00.000Z","viewpoint":"footwell"},
                            privacy_review={"finding":"clear","faces_plates_addresses_checked":True})
            media.append(None)
            continue
        insert("job_media", id=mid, booking_id=booking, stage=stage, storage_bucket="private-job", storage_path=path,
               caption=f"Sample {i+1}", kind="photo", visibility="internal", upload_status="complete")
        insert("booking_events", booking_id=booking, event_type="detailer_original_photo_v747",
               payload={"job_media_id": mid, "original_storage_bucket": "private-job", "original_storage_path": path,
                        "original_sha256": hashlib.sha256(data).hexdigest(), "authentic_stage": stage,
                        "consent_receipt_id": permission, "consent_intake_revision": revision,
                        "privacy_review": {"finding": "clear", "faces_plates_addresses_checked": True}})
        media.append(mid)
    return password, booking, token, other_token, media, original


def run():
    password, booking, token, other_token, media, original = seed()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--no-sandbox"])
        staff = browser.new_page()
        staff.goto(APP + "/admin-login?next=/detailer-jobs")
        staff.locator("#staff-email").fill(EMAIL)
        staff.locator("#staff-password").fill(password)
        staff.locator("#staff-login-submit").click()
        staff.locator(f'[data-booking="{booking}"]').click()
        registered = staff.evaluate("""async original => {
            const response = await fetch('/api/detailer/media_post', {
                method: 'POST', credentials: 'same-origin',
                headers: {'Content-Type': 'application/json'}, body: JSON.stringify(original)
            });
            return response.json();
        }""", original)
        assert registered.get("ok"), registered.get("error")
        row = registered["media"]
        media[0] = row["id"]
        # Replaying a completed upload must return the original media identity.
        def register(payload):
            return staff.evaluate("""async payload => {
                const response = await fetch('/api/detailer/media_post', {
                    method:'POST', credentials:'same-origin',
                    headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)
                });
                return {status:response.status, data:await response.json()};
            }""", payload)
        replay = register(original)
        assert replay["data"].get("already_saved") and replay["data"]["media"]["id"] == row["id"]
        changed = register(dict(original, original_sha256="f"*64))
        assert changed["status"] == 409 and changed["data"].get("code") == "replay_conflict", changed
        changed_time = register(dict(original, capture_details={"captured_at":"2026-01-10T14:01:00.000Z","viewpoint":"footwell"}))
        assert changed_time["status"] == 409 and changed_time["data"].get("code") == "replay_conflict", changed_time
        # A different session for the same bytes must not create another media record.
        duplicate_path = f"jobs/{booking}/v747/arrival/{uid()}.png"
        duplicate_session = insert("live_upload_sessions", booking_id=booking, staff_user_id=row["staff_user_id"],
            storage_path=duplicate_path, storage_bucket="private-job", content_type="image/png",
            media_kind="image", file_size_bytes=original["file_size_bytes"], status="uploading")
        duplicate = register(dict(original, upload_session_id=duplicate_session["id"], storage_path=duplicate_path))
        assert duplicate["status"] == 409 and duplicate["data"].get("code") == "authentic_photo_conflict", duplicate
        assert datetime.fromisoformat(row["created_at"]) > datetime.fromisoformat(original["capture_details"]["captured_at"])
        # Two concurrent sessions for identical, genuinely stored original bytes.
        buf = io.BytesIO()
        Image.new("RGB", (3, 3), color=(211, 17, 12)).save(buf, format="PNG")
        bytes941 = buf.getvalue()
        concurrent = []
        for _ in range(2):
            path941 = f"jobs/{booking}/v747/arrival/{uid()}.png"
            post("/storage/v1/object/private-job/" + path941, data=bytes941, headers={"Content-Type":"image/png"})
            session941 = insert("live_upload_sessions", booking_id=booking, staff_user_id=row["staff_user_id"],
                storage_path=path941, storage_bucket="private-job", content_type="image/png",
                media_kind="image", file_size_bytes=len(bytes941), status="uploading")
            concurrent.append(dict(original, upload_session_id=session941["id"], storage_path=path941,
                file_size_bytes=len(bytes941), original_sha256=hashlib.sha256(bytes941).hexdigest(), caption="Concurrent fixture"))
        results941 = staff.evaluate("""async payloads => Promise.all(payloads.map(async body => {
            const res=await fetch('/api/detailer/media_post',{method:'POST',credentials:'same-origin',
                headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
            return {status:res.status,data:await res.json()};
        }))""", concurrent)
        assert sorted(r["status"] for r in results941) == [200,409], results941
        receipts941 = client.get(DB+"/rest/v1/booking_events", params={"booking_id":"eq."+booking,
            "event_type":"eq.detailer_original_photo_v747", "payload->>original_sha256":"eq."+hashlib.sha256(bytes941).hexdigest()}, timeout=15)
        receipts941.raise_for_status()
        assert len(receipts941.json())==1, "Duplicate receipt committed"
        rows941=client.get(DB+"/rest/v1/job_media",params={"booking_id":"eq."+booking,
            "upload_session_id":"in.("+",".join(p["upload_session_id"] for p in concurrent)+")"},timeout=15)
        rows941.raise_for_status()
        assert len(rows941.json())==1, "Duplicate media committed"
        print("Build 941 concurrent registration: one media, one receipt, one winner")
        staff.get_by_role("button", name="Prepare or review handover").click()
        panel = staff.locator("#handover938")
        sections = panel.locator("fieldset")
        for i in range(2):
            area = sections.nth(i)
            area.locator("select").nth(1).select_option(media[2*i])
            area.locator("select").nth(2).select_option(media[3-2*i])
            area.locator("textarea").nth(0).fill(["Footwell cleaned", "Bolster wiped"][i])
            area.locator("textarea").nth(1).fill(["Allow carpet to dry", "Use a soft cloth"][i])
        sections.nth(2).locator("select").first.select_option("skip")
        sections.nth(2).locator("textarea").first.fill("Cargo area occupied")
        panel.get_by_text("Save for private customer review").click()
        expect(panel.get_by_text("Saved.", exact=False)).to_be_visible()
        # Correct the two swapped after photos. Both saved pairings must remain auditable.
        sections.nth(0).locator("select").nth(2).select_option(media[1])
        sections.nth(1).locator("select").nth(2).select_option(media[3])
        with staff.expect_response(lambda r: r.url.endswith("/api/admin/handover938")) as correction:
            panel.get_by_text("Save for private customer review").click()
        assert correction.value.ok
        history = client.get(DB+"/rest/v1/booking_events", params={"booking_id":"eq."+booking,
            "event_type":"eq.private_handover_report_938", "order":"created_at.asc", "select":"payload"}).json()
        assert [[v["after"] for v in r["payload"]["views"][:2]] for r in history] == [[media[3],media[1]],[media[1],media[3]]]
        customer = browser.new_page(viewport={"width":390,"height":844})
        customer.goto(APP + "/progress?token=" + token)
        customer.get_by_text("Review my private handover").click()
        box = customer.locator("#handover938")
        expect(box.locator("img")).to_have_count(0)
        choice = box.get_by_label("Show the private photos", exact=False)
        choice.check()
        box.get_by_text("Save my choices").click()
        for txt in ["Footwell cleaned", "Bolster wiped", "Allow carpet to dry", "Use a soft cloth", "Cargo area occupied"]:
            expect(box.get_by_text(txt, exact=False)).to_be_visible()
        expect(box.locator("img")).to_have_count(4)
        # Stale concurrent browser choice and idempotent retry against the real database.
        snapshot=customer.evaluate("""async token=>{const r=await fetch('/api/progress/handover938',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read',token})});return r.json();}""",token)
        change=dict(action="save",token=token,report=snapshot["report"],expectedChoice=snapshot["choiceRevision"],
                    requestId=uid(),viewPhotos=True,maintenance=True,reminders=False,promotionContact=False)
        def consent_request(payload):
            return customer.evaluate("""async body=>{const r=await fetch('/api/progress/handover938',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};}""",payload)
        first=consent_request(change)
        assert first["status"]==200,first
        retry=consent_request(change)
        assert retry["status"]==200 and retry["data"]["choiceRevision"]==first["data"]["choiceRevision"],retry
        conflict=consent_request(dict(change,requestId=uid(),maintenance=False))
        assert conflict["status"]==409 and conflict["data"].get("code")=="stale_choices",conflict
        changed_retry=consent_request(dict(change,maintenance=False))
        assert changed_retry["status"]==409 and changed_retry["data"].get("code")=="request_conflict",changed_retry
        print("Build 942 revision-safe choices: exact retry, stale-tab and conflicting request rejection PASS")
        def staff_follow(payload):
            return staff.evaluate("""async body=>{const r=await fetch('/api/admin/handover938',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};}""",dict(booking_id=booking,**payload))
        pending943=staff_follow(dict(action="maintenance_read"))
        assert pending943["status"]==200 and pending943["data"]["state"]=="requested",pending943
        revision943=pending943["data"]["choiceRevision"]
        stale943=staff_follow(dict(action="maintenance_ack",expectedChoice=uid()))
        assert stale943["status"]==409,stale943
        review943=staff_follow(dict(action="maintenance_ack",expectedChoice=revision943))
        assert review943["status"]==200 and review943["data"]["state"]=="reviewed",review943
        repeat943=staff_follow(dict(action="maintenance_ack",expectedChoice=revision943))
        assert repeat943["data"]["receipt"]==review943["data"]["receipt"],repeat943
        withdrawal943=consent_request(dict(change,expectedChoice=revision943,requestId=uid(),maintenance=False))
        assert withdrawal943["status"]==200,withdrawal943
        assert staff_follow(dict(action="maintenance_read"))["data"]["state"]=="not_requested"
        assert staff_follow(dict(action="maintenance_ack",expectedChoice=revision943))["status"]==409
        print("Build 943 staff follow-up: current request, stale rejection, exact receipt retry, consent withdrawal PASS")
        customer.reload()
        customer.get_by_text("Review my private handover").click()
        expect(box.locator("img")).to_have_count(4)
        captions = box.locator("figcaption")
        expect(captions.first).to_contain_text("staff-entered")
        expect(captions.first).to_contain_text("Registered")
        expect(captions.first).to_contain_text("Original viewpoint: Driver’s footwell")
        expect(captions.nth(1)).to_contain_text("Capture time unknown")
        customer.wait_for_function("Array.from(document.querySelectorAll('#handover938 img')).every(i=>i.naturalWidth===3)")
        second = browser.new_page()
        second.goto(APP + "/progress?token=" + other_token)
        second.get_by_text("Review my private handover").click()
        expect(second.get_by_text("A handover has not been prepared yet.")).to_be_visible()
        expect(second.locator("#handover938 img")).to_have_count(0)
        choice.uncheck()
        box.get_by_text("Save my choices").click()
        expect(box.locator("img")).to_have_count(0)
        customer.reload()
        customer.get_by_text("Review my private handover").click()
        expect(choice).not_to_be_checked()
        panel.get_by_text("Withdraw private report").click()
        expect(panel.get_by_text("Report withdrawn.")).to_be_visible()
        customer.reload()
        with customer.expect_response(lambda r: r.url.endswith("/api/progress/handover938")) as response:
            customer.get_by_text("Review my private handover").click()
        assert response.value.json() == {"available": False}
        expect(box.locator("img")).to_have_count(0)
        # Simulate a media insert succeeding but its audit insert never completing.
        # This deletes only the isolated fixture's receipt after all handover checks.
        receipt = client.get(DB+"/rest/v1/booking_events", params={"booking_id":"eq."+booking,
            "event_type":"eq.detailer_original_photo_v747", "payload->>job_media_id":"eq."+row["id"], "select":"id"}, timeout=15)
        receipt.raise_for_status()
        assert len(receipt.json()) == 1
        removed = client.delete(DB+"/rest/v1/booking_events", params={"id":"eq."+receipt.json()[0]["id"]}, timeout=15)
        removed.raise_for_status()
        missing = register(original)
        assert missing["status"] == 503 and missing["data"].get("code") == "provenance_unconfirmed", missing
        browser.close()
    print("PASS: delayed staff-entered capture, server registration, original viewpoint, legacy unknown time, preserved pairing history")
    print("PASS: assigned detailer login, two private pairs, skip, four decoded originals, booking isolation, customer and staff withdrawals")


if __name__ == "__main__":
    run()
