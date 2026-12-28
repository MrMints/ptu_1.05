"""Assemble the frozen Alpha 2 R3 installer using the original PTU media."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile

BASE = Path(__file__).resolve().parent
INDEX = '52997f6a3dfe6acfc0ed8badabab8064495f7c19e26a7e6e30698ed494d01935'
PARTS = '9a221bd844e47ec9f6d19d4072108a6d3c85485eda7b0d967e3a794bbe953d9a'
ZIP = '13c3a7f754e508711f0f7987b7bcb2e097bc3f9a32de5e8515aad49507e38428'
MANIFEST = 'd2bf92414517019c5e22e23e55e19294b5cc2c0b1e12aa77fc89bc2df71683a5'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def assemble(source, out):
    index = (BASE/'media-index.json').read_bytes()
    packed = b''.join((BASE/f'installer.{i:03}').read_bytes() for i in range(1, 14))
    assert digest(index) == INDEX and digest(packed) == PARTS
    entries = json.loads(index)
    assert len(entries) == len({name for _, name, _, _ in entries}) == 6299
    last = 0
    with out.open('xb') as dst:
        for offset, name, size, blob in entries:
            assert last < offset <= len(packed)
            assert Path(name).parts[0] in {'css', 'static', 'images'}
            path = source/name
            assert path.resolve().is_relative_to(source) and not path.is_symlink()
            data = path.read_bytes()
            assert len(data) == size
            assert hashlib.sha1(b'blob %d\0' % size + data).hexdigest() == blob, name
            dst.write(packed[last:offset])
            dst.write(data)
            last = offset
        dst.write(packed[last:])
    assert out.stat().st_size == 1114828934
    with out.open('rb') as f:
        assert hashlib.file_digest(f, 'sha256').hexdigest() == ZIP
    print(f'6,299 media blobs verified. ZIP SHA-256 {ZIP}')


def verify(out):
    manifest = Path('system.json').read_bytes()
    assert digest(manifest) == MANIFEST
    assert Path('SHA256SUMS.txt').read_bytes() == f'{MANIFEST}  system.json\n{ZIP}  system.zip\n'.encode()
    meta = json.loads(manifest)
    assert meta['id'] == 'ptu' and meta['version'] == '1.0.0-alpha.2'
    assert meta['title'].endswith('v1.0.0-alpha.2 (TEST ONLY)')
    url = 'https://github.com/MrMints/ptu_1.05/releases/download/v1.0.0-alpha.2/'
    assert meta['download'] == url+'system.zip' and meta['manifest'] == url+'system.json'
    with zipfile.ZipFile(out) as z:
        assert len(z.namelist()) == len({n.casefold() for n in z.namelist()}) == 6877
        assert z.testzip() is None and z.read('system.json') == manifest
        assert len(meta['packs']) == 15
        for pack in meta['packs']:
            d = pack['path']+'/'
            assert d == 'packs/'+pack['name']+'/'
            assert z.getinfo(d+z.read(d+'CURRENT').decode().strip()).file_size > 0
        status = json.loads(z.read('content-scope-status.json'))
        assert status['revision'] == 'R3' and status['dependencyBlockers'] == 0
        assert status['catalog']['unknown'] == 0 and status['catalog']['packaged'] == 7268
        assert not status['completeSupportedScope'] and status['catalog']['manualOrHeld'] == 4220
        assert '## 1.0.0-alpha.2 - 2026-12-28' in z.read('CHANGELOG.md').decode()
    print('6,877 members, manifest, release URLs, pack pointers, catalog and test status verified.')


if __name__ == '__main__':
    if not __debug__:
        sys.exit('Run with assertions enabled.')
    output = Path('system.zip')
    assemble(Path(sys.argv[1]).resolve(), output)
    verify(output)
