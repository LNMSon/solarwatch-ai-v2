"""Audit one committed release tree, not .git, ignored caches, or the working directory."""
import argparse
import json
import re
import subprocess
from pathlib import PurePosixPath


SIGNATURES = {
    'private-key': rb'-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----',
    'github-token': rb'(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})',
    'aws-access-id': rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b',
    'provider-key': rb'\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{28,}|xox[baprs]-[A-Za-z0-9-]{20,})',
    'literal-credential': rb'''(?im)^\s*(?:password|api_key|secret_access_key|access_token)\s*[:=]\s*["'][^\s"'$<]{12,}["']''',
}
EXCLUDED = {'node_modules', 'data_raw', 'data_processed', '.cache', '.venv', 'dist'}


def inspect(rev):
    commit = subprocess.check_output(['git', 'rev-parse', '--verify', '--end-of-options', rev+'^{commit}'], text=True).strip()
    tree = subprocess.check_output(['git', 'ls-tree', '-rzl', commit])
    files = []
    findings = []
    large = []
    patterns = {key: re.compile(expr) for key, expr in SIGNATURES.items()}
    with subprocess.Popen(['git', 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as reader:
        for item in filter(None, tree.split(b'\0')):
            meta, path = item.split(b'\t', 1)
            _, kind, oid, size = meta.split()
            path = PurePosixPath(path.decode())
            if kind != b'blob':
                findings.append([str(path), 'not a blob'])
                continue
            size = int(size)
            files.append(size)
            if size >= 5_000_000:
                large.append([str(path), size])
            if size >= 50_000_000 or EXCLUDED.intersection(path.parts) or (path.name.startswith('.env') and path.name != '.env.example') or path.parts[:2] in {('data', 'hourly-proof'), ('data', 'live'), ('ml', 'runs')}:
                findings.append([str(path), 'excluded path or >=50 MB'])
            reader.stdin.write(oid+b'\n')
            reader.stdin.flush()
            header = reader.stdout.readline().split()
            if header != [oid, b'blob', str(size).encode()]:
                raise ValueError('unexpected Git object header')
            data = reader.stdout.read(size)
            if len(data) != size or reader.stdout.read(1) != b'\n':
                raise ValueError('incomplete Git object')
            for key, pattern in patterns.items():
                if pattern.search(data):
                    findings.append([str(path), key])
        reader.stdin.close()
    if reader.returncode:
        raise RuntimeError('git cat-file failed')
    return dict(commit=commit, tracked_files=len(files), tracked_bytes=sum(files), at_least_5MB=large, findings=findings)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('revision', nargs='?', default='HEAD')
    result = inspect(parser.parse_args().revision)
    print(json.dumps(result, indent=2))  # names and sizes only; never matched bytes
    raise SystemExit(bool(result['findings']))
