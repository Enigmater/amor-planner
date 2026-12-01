"""Server-side smoke check; temporary accounts are deleted in finally."""
import json
import secrets
import subprocess
import urllib.request
import urllib.error
import http.cookiejar
import os

origin = os.environ.get('AMOR_TEST_ORIGIN', 'https://planner.amoraura.ru').rstrip('/')
emails = [f'smoke-{secrets.token_hex(12)}@example.invalid' for _ in range(2)]
def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(opener, path, data=None, method=None, source=origin):
    headers = {'Content-Type': 'application/json', 'Origin': source}
    request = urllib.request.Request(origin+'/api/'+path, data=None if data is None else json.dumps(data).encode(), headers=headers, method=method)
    try:
        with opener.open(request, timeout=15) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)
a, b = client(), client()
try:
    for opener, email in zip([a,b], emails):
        assert call(opener,'auth/register',{'email':email,'password':secrets.token_urlsafe(24)})[0] == 200
    task={'title':'HTTP smoke','type':'task','date':'','time':'','notes':'','done':False,'projectId':None,'settings':{}}
    status, record = call(a,'records/tasks',{'doc':task})
    assert status == 200, record
    assert call(b,'records/tasks') == (200,[])
    assert call(b,'records/tasks',{'id':record['id'],'version':record['version'],'doc':task})[0] == 409
    assert call(b,'records/tasks',{'id':record['id'],'version':record['version']},'DELETE')[0] == 409
    assert call(a,'records/tasks',{'doc':task},source='http://evil.invalid')[0] == 403
    task['done']=True
    status, updated=call(a,'records/tasks',{'id':record['id'],'version':record['version'],'doc':task})
    assert status == 200 and updated['done'] and updated['version']==2
    assert call(a,'records/tasks',{'id':record['id'],'version':record['version'],'doc':task})[0] == 409
    assert call(a,'auth/logout',{})[0] == 200
    assert call(a,'auth/me')[0] == 401
    print('HTTP smoke passed: accounts, ownership, CSRF, completion, conflict, logout')
finally:
    # Generated email tokens contain only hexadecimal characters.
    sql="DELETE FROM users WHERE email IN ("+','.join("'"+email+"'" for email in emails)+")"
    subprocess.run(['runuser','-u','postgres','--','psql','-d','amor','-c',sql],check=True)
