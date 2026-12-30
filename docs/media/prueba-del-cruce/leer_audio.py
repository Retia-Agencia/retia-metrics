"""Saca solo el audio de un MP4 o MOV remoto, sin bajar el video (ticket 582).

    python3 -I leer_audio.py <url que acepte Range> <salida.wav>

Lee el índice (moov), ubica los pedazos de audio y pide solo esos rangos. Solo PCM (`twos` o `sowt`), que es lo que graban las
cámaras probadas. `ffmpeg -vn` contra una URL no sirve: lee el archivo entero.
"""
import collections
import concurrent.futures as cf
import http.client
import struct
import subprocess
import sys
import threading
import time
import urllib.request
from urllib.parse import urlsplit

URL, SALIDA = sys.argv[1:3]
leidos, tiempos, fallos, hilo = [0], [], collections.Counter(), threading.local()
with urllib.request.urlopen(urllib.request.Request(URL, headers={"Range": "bytes=0-15"}), timeout=20) as x:
    DESTINO = urlsplit(x.url)


def pedir(a, b):
    """Un pedazo. Cada hilo reusa su conexión, y un pedido trabado se corta a los 20 s y se repite."""
    for intento in range(6):
        t = time.time()
        try:
            if not getattr(hilo, "con", None):
                hilo.con = http.client.HTTPSConnection(DESTINO.netloc, timeout=20)
            hilo.con.request("GET", f"{DESTINO.path}?{DESTINO.query}", headers={"Range": f"bytes={a}-{b - 1}"})
            r = hilo.con.getresponse()
            d = r.read()
            if r.status == 206 and len(d) == b - a:
                leidos[0] += len(d)
                tiempos.append(time.time() - t)
                return d
            if r.status == 200:
                raise SystemExit("el servidor no respeta Range")
            fallos[r.status] += 1
        except (OSError, http.client.HTTPException) as e:
            fallos[type(e).__name__] += 1
        hilo.con = None
        time.sleep(0.5 * 2**intento)
    raise SystemExit(f"fallo tras 6 intentos: {dict(fallos)}")


def cajas(b, o=8):
    while o + 8 <= len(b):
        n, t = struct.unpack(">I4s", b[o : o + 8])
        yield t, b[o : o + n]
        o += max(n, 8)


def hijo(b, *ruta):
    for x in ruta:
        b = next(c for t, c in cajas(b) if t == x)
    return b


pos, moov = 0, None
while moov is None:
    cab = pedir(pos, pos + 16)
    n, t = struct.unpack(">I4s", cab[:8])
    if n == 1:
        n = struct.unpack(">Q", cab[8:16])[0]
    if t == b"moov":
        moov = pedir(pos, pos + n)
    pos += n

mdia = next(m for t, k in cajas(moov) if t == b"trak" for m in [hijo(k, b"mdia")] if hijo(m, b"hdlr")[16:20] == b"soun")
tablas = dict(cajas(hijo(mdia, b"minf", b"stbl")))
stsd, stsc, stsz = tablas[b"stsd"], tablas[b"stsc"], tablas[b"stsz"]
codec = stsd[20:24]
canales, bits = struct.unpack(">HH", stsd[40:44])
hz = struct.unpack(">I", stsd[48:52])[0] >> 16
if codec not in (b"twos", b"sowt"):
    raise SystemExit(f"audio {codec!r}: no es PCM de 16 bits")

largo = b"co64" in tablas
co = tablas[b"co64" if largo else b"stco"]
n = struct.unpack(">I", co[12:16])[0]
inicios = struct.unpack(f">{n}{'Q' if largo else 'I'}", co[16 : 16 + n * (8 if largo else 4)])
k = struct.unpack(">I", stsc[12:16])[0]
grupos = [struct.unpack(">III", stsc[16 + 12 * i : 28 + 12 * i]) for i in range(k)]
por_muestra = canales * bits // 8
rangos, j = [], 0
for i, o in enumerate(inicios):
    while j + 1 < k and grupos[j + 1][0] <= i + 1:
        j += 1
    rangos.append((o, o + grupos[j][1] * por_muestra))

t0 = time.time()
orden = "s16be" if codec == b"twos" else "s16le"
cmd = ["ffmpeg", "-v", "error", "-y", "-f", orden, "-ar", str(hz), "-ac", str(canales), "-i", "-", "-ac", "1", "-ar", "16000", SALIDA]
with cf.ThreadPoolExecutor(12) as ex, subprocess.Popen(cmd, stdin=subprocess.PIPE) as f:
    for d in ex.map(lambda r: pedir(*r), rangos):
        f.stdin.write(d)
    f.stdin.close()
tiempos.sort()
print(
    f"{codec.decode()} {canales} canales {hz} Hz, {len(rangos)} pedazos, {leidos[0] / 1e6:.1f} MB leídos, {time.time() - t0:.1f} s, "
    f"mediana {tiempos[len(tiempos) // 2]:.2f} s y máximo {tiempos[-1]:.1f} s por pedido, fallos {dict(fallos)}"
)
