"""Prepare a Universal ZIP offline, optionally from an encrypted .roca export."""

import argparse
import base64
import binascii
from getpass import getpass
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile


REPO = Path(__file__).resolve().parent.parent
SOURCE = REPO / 'fixed-identity' / 'source-5.8.2.1'
PREFIX = 'guia_rocabado_chrome/'
ORIGINAL = '5.8.2.0'
VERSION = '5.8.2.1'
FORMAT = 'ROCASTEIN-REFERENCIAS-CIFRADAS-1'
LIMIT = 2_000_000
LANDMARKS = ('Occ_McG', 'Od_AntInf', 'Od_Apice', 'C1_Sup', 'C1_Inf', 'C2_Espin', 'C3', 'H', 'RGn')
ANCHORS = ('S', 'Na', 'Po', 'Ba', 'Or', 'PNS', 'Me', 'Co', 'Pt', 'R3', 'Xi')


def decrypt(path, password):
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.hashes import SHA256
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

    if path.stat().st_size > LIMIT or len(password) < 12:
        raise ValueError('Archivo .roca o contraseña inválidos.')
    envelope = json.loads(path.read_bytes())
    if envelope['format'] != FORMAT:
        raise ValueError('Elige un archivo .roca exportado por ROCASTEIN.')
    salt, iv, cipher = (base64.b64decode(envelope[key], validate=True) for key in ('salt', 'iv', 'cipher'))
    if len(salt) != 16 or len(iv) != 12 or len(cipher) < 17:
        raise ValueError('Archivo .roca inválido.')
    key = PBKDF2HMAC(algorithm=SHA256(), length=32, salt=salt, iterations=600_000).derive(password.encode())
    try:
        return json.loads(AESGCM(key).decrypt(iv, cipher, FORMAT.encode()))
    except InvalidTag as error:
        raise ValueError('Contraseña incorrecta o archivo .roca dañado.') from error


def sanitise(reference):
    h = reference['h']
    if reference['version'] != 1 or reference['w'] != 1000 or type(h) is not int or not 250 <= h <= 2000:
        raise ValueError('Dimensiones de referencia incompatibles.')
    points = {}
    for name in (*ANCHORS, *LANDMARKS):
        point = reference['points'].get(name)
        if point is None and name in ANCHORS:
            continue
        if (not isinstance(point, list) or len(point) != 2
                or any(type(coord) not in (int, float) for coord in point)
                or not (0 < point[0] < 1000 and 0 < point[1] < h)):
            raise ValueError(f'Punto incompatible: {name}.')
        points[name] = point
    if sum(name in points for name in ANCHORS) < 4:
        raise ValueError('Faltan puntos de referencia de WebCeph.')
    patches = {}
    for name in LANDMARKS:
        patch = reference['patches'][name]
        x, y = (int(coord) - 13 for coord in points[name])
        grey = patch['data']
        if (patch['x'] != x or patch['y'] != y or not (0 <= x <= 973 and 0 <= y <= h - 27)
                or not isinstance(grey, list) or len(grey) != 729
                or any(type(pixel) not in (int, float) or not 0 <= pixel <= 255 for pixel in grey)):
            raise ValueError(f'Patrón incompatible: {name}.')
        patches[name] = {'x': x, 'y': y, 'data': grey}
    return {'version': 1, 'w': 1000, 'h': h, 'points': points, 'patches': patches}


def build(package, references):
    starter_file = 'roc-visual-starter.js'
    starter = (SOURCE / starter_file).read_text(encoding='utf-8')
    marker = 'const PACKAGED_STARTER = [];'
    if starter.count(marker) != 1:
        raise ValueError('El código no tiene un espacio único para la base inicial.')
    payload = json.dumps(references, separators=(',', ':'), allow_nan=False)
    updated = {
        starter_file: starter.replace(marker, f'const PACKAGED_STARTER = {payload};'),
        'roc-visual-engine.js': (SOURCE / 'roc-visual-engine.js').read_bytes(),
        'roc-visual-preview.js': (SOURCE / 'roc-visual-preview.js').read_bytes(),
    }
    with ZipFile(REPO / f'Guia_Rocabado_Chrome_v{ORIGINAL}.zip') as base:
        manifest = json.loads(base.read(PREFIX + 'manifest.json'))
        if manifest['version'] != ORIGINAL:
            raise ValueError('El ZIP de base tiene una versión inesperada.')
        manifest['version'] = VERSION
        scripts = next(group['js'] for group in manifest['content_scripts'] if 'roc-visual-preview.js' in group['js'])
        scripts.insert(scripts.index('roc-visual-preview.js'), starter_file)
        updated['manifest.json'] = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
        background = base.read(PREFIX + 'background.js').decode('utf-8')
        updated['background.js'] = background + f"\nimportScripts('{starter_file}');\n"
        popup = base.read(PREFIX + 'popup.html').decode('utf-8')
        updated['popup.html'] = popup.replace(f'v{ORIGINAL}', f'v{VERSION}', 1)

        for item in base.infolist():
            name = item.filename.removeprefix(PREFIX)
            if name in updated or item.is_dir():
                continue
            package.writestr(item.filename, base.read(item))
        for name, contents in updated.items():
            package.writestr(PREFIX + name, contents)


def private_installer(extension):
    name = 'INSTALAR_ROCASTEIN_UNIVERSAL.cmd'
    script = (REPO / 'fixed-identity' / name).read_bytes().decode('utf-8')
    digest = sha256(extension).hexdigest()
    script, replaced_hash = re.subn(r"(?m)^\$expected='[0-9a-f]{64}'", f"$expected='{digest}'", script)
    original = f"Invoke-WebRequest -Uri ($base+'Guia_Rocabado_Chrome_v{ORIGINAL}.zip') -UseBasicParsing -OutFile $zip -TimeoutSec 90"
    copy = "Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $env:ROCA_SETUP_SELF) 'ROCASTEIN_base.zip') -Destination $zip"
    if replaced_hash != 1 or script.count(original) != 1:
        raise ValueError('El instalador de origen cambió; no se pudo preparar el paquete privado.')
    return name, script.replace(original, copy)


def write_package(output, references, windows_update=False):
    if windows_update:
        buffer = BytesIO()
        with ZipFile(buffer, 'w', compression=ZIP_DEFLATED) as package:
            build(package, [])
        extension = buffer.getvalue()
        installer = 'ACTUALIZAR_ROCASTEIN.cmd'
        script = (SOURCE.parent / installer).read_text(encoding='utf-8')
        script = script.replace('@@HASH@@', sha256(extension).hexdigest()).replace('@@VERSION@@', VERSION)
        with ZipFile(output, 'x', compression=ZIP_DEFLATED) as bundle:
            bundle.writestr(installer, script.replace('\n', '\r\n'))
            bundle.writestr('ROCASTEIN_actualizacion.zip', extension)
    elif references:
        buffer = BytesIO()
        with ZipFile(buffer, 'w', compression=ZIP_DEFLATED) as package:
            build(package, references)
        extension = buffer.getvalue()
        installer, script = private_installer(extension)
        with ZipFile(output, 'x', compression=ZIP_DEFLATED) as bundle:
            bundle.writestr(installer, script)
            bundle.writestr('ROCASTEIN_base.zip', extension)
    else:
        with ZipFile(output, 'x', compression=ZIP_DEFLATED) as package:
            build(package, references)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--referencias', type=Path, help='Exportación cifrada .roca, solo para distribución autorizada.')
    mode.add_argument('--actualizar-windows', action='store_true', help='Empaqueta la actualización para una instalación Universal existente.')
    parser.add_argument('--salida', type=Path, required=True, help='Ruta del ZIP nuevo.')
    args = parser.parse_args()
    try:
        references = []
        if args.referencias:
            opened = decrypt(args.referencias, getpass('Contraseña del archivo .roca: '))
            if not isinstance(opened, list) or not 1 <= len(opened) <= 6:
                raise ValueError('El archivo debe contener de una a seis referencias.')
            references = [sanitise(item) for item in opened]
        write_package(args.salida, references, args.actualizar_windows)
    except ImportError:
        parser.exit(1, 'Instala el paquete Python cryptography para abrir un archivo .roca.\n')
    except (OSError, KeyError, TypeError, ValueError, binascii.Error) as error:
        parser.exit(1, f'{error}\n')

    print(f'{args.salida} · {len(references)} referencias de arranque')


if __name__ == '__main__':
    main()
