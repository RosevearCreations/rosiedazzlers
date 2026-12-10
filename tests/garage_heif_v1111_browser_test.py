"""Real Chrome decode, wait for asynchronous browser result without virtual time.
Synthetic upstream conformance fixture only; no customer data or external network.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
CHROME=shutil.which("google-chrome") or shutil.which("chromium")
DRIVER=shutil.which("chromedriver")
if not CHROME or not DRIVER:
    raise RuntimeError("Chrome/chromedriver missing from CI runner")
def rpc(method,path,data=None):
    req=Request("http://127.0.0.1:9515"+path,method=method,data=json.dumps(data).encode() if data is not None else None,headers={"Content-Type":"application/json"})
    with urlopen(req,timeout=20) as response:
        return json.load(response)["value"]
server=subprocess.Popen([sys.executable,"-m","http.server","8765","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
driver=subprocess.Popen([DRIVER,"--port=9515","--allowed-ips=127.0.0.1"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
session=None
try:
    for _ in range(40):
        try:
            rpc("GET","/status")
            with urlopen("http://127.0.0.1:8765/tests/garage_heif_v1111_browser.html",timeout=2): pass
            break
        except Exception:
            time.sleep(0.25)
    else: raise RuntimeError("Local fixture services did not start")
    opened=rpc("POST","/session",{"capabilities":{"alwaysMatch":{"browserName":"chrome","goog:chromeOptions":{"binary":CHROME,"args":["--headless=new","--no-sandbox","--disable-dev-shm-usage"]},"goog:loggingPrefs":{"browser":"ALL"}}}})
    session=opened["sessionId"]
    prefix="/session/"+session
    rpc("POST",prefix+"/url",{"url":"http://127.0.0.1:8765/tests/garage_heif_v1111_browser.html"})
    last=None
    for _ in range(120):
        last=rpc("POST",prefix+"/execute/sync",{"script":"return {title:document.title,result:document.getElementById('result')?.textContent}","args":[]})
        if str(last.get("result","")).startswith(("PASS_HEIC_BROWSER","FAIL_HEIC_BROWSER")): break
        time.sleep(0.25)
    print("Browser result:",json.dumps(last),flush=True)
    try: print("Browser console:",json.dumps(rpc("POST",prefix+"/log",{"type":"browser"})),flush=True)
    except Exception as exc: print("Console retrieval unavailable:",exc)
    if not last or last.get("result")!="PASS_HEIC_BROWSER": raise RuntimeError("Real browser HEIC conversion failed or timed out")
finally:
    if session:
        try: rpc("DELETE","/session/"+session)
        except Exception: pass
    for process in (driver,server):
        process.terminate()
        try: process.wait(timeout=5)
        except subprocess.TimeoutExpired: process.kill()
