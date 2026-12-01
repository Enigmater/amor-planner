"""Bounded SSH operations. Credentials are accepted on stdin, never stored."""
import json
import sys
import getpass
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
try:
    import paramiko
except ModuleNotFoundError:
    # Optional cache from the original machine; not required for a normal install.
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / '.deploy-deps'))
    import paramiko

def main():
    request = json.loads(getpass.getpass('SSH request (hidden): ') if sys.stdin.isatty() else sys.stdin.readline())
    client = paramiko.SSHClient()
    client.load_host_keys(str(Path(__file__).resolve().parents[1] / '.ssh-known-hosts'))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect('192.168.1.61', username='root', password=request.pop('password'),
                   timeout=12, auth_timeout=15, banner_timeout=15,
                   allow_agent=False, look_for_keys=False)
    try:
        if request.get('environment'):
            import re
            with client.open_sftp() as sftp:
                target = '/etc/amor/amor.env'
                with sftp.open(target, 'r') as stream:
                    lines = stream.read().decode('utf-8').splitlines()
                for key, value in request['environment'].items():
                    if not re.fullmatch(r'[A-Z][A-Z0-9_]*', key) or not re.fullmatch(r'[A-Za-z0-9_:/?.=@+-]+', value):
                        raise ValueError('Invalid environment value')
                    lines = [line for line in lines if not line.startswith(key + '=')]
                    lines.append(key + '=' + value)
                with sftp.open(target, 'w') as stream:
                    stream.write('\n'.join(lines) + '\n')
                sftp.chmod(target, 0o600)
        if request.get('upload'):
            with client.open_sftp() as sftp:
                for source, target in request['upload']:
                    sftp.put(source, target)
        if request.get('download'):
            with client.open_sftp() as sftp:
                for source, target in request['download']:
                    sftp.get(source, target)
        if request.get('command'):
            stdin, stdout, stderr = client.exec_command(request['command'], timeout=60)
            stdin.close()
            out = stdout.read(40000).decode('utf-8', errors='replace')
            err = stderr.read(8000).decode('utf-8', errors='replace')
            print(json.dumps({'exit': stdout.channel.recv_exit_status(), 'stdout': out, 'stderr': err}, ensure_ascii=False))
    finally:
        client.close()

if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(json.dumps({'error': type(exc).__name__, 'message': str(exc)}, ensure_ascii=False))
        sys.exit(1)
