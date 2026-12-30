"""Busca en las tomas la pregunta o el gancho de cada guion, no el guion entero (ticket 582).

    python3 -I preguntas.py <guiones.json> <salida.json> <toma1.json> [toma2.json ...]

Sirve cuando al creador le leen una pregunta y responde sin leer: el cuerpo no coincide, la pregunta sí. También cuenta las señales que
separan un video de otro dentro del crudo: la cuenta regresiva y las preguntas dichas en voz alta.
"""
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cruce import alinear, leer_toma, normal, pesos  # noqa: E402

UMBRAL, MINIMO_PALABRAS = 0.6, 6


def frases(texto):
    """Las preguntas del guion y su primera frase."""
    todas = [f.strip() for f in re.split(r"(?<=[.?!])\s+|\n+", texto) if f.strip()]
    for k, f in enumerate(todas):
        if (k == 0 or "?" in f) and len(normal(f).split()) >= MINIMO_PALABRAS:
            yield "gancho" if k == 0 else "pregunta", normal(f).split()


def senales(toma):
    w = [x[0] for x in toma]
    cuenta = [toma[i][1] for i in range(len(w) - 2) if w[i : i + 3] in (["tres", "dos", "uno"], ["3", "2", "1"])]
    return [round(x, 1) for x in cuenta]


if __name__ == "__main__":
    t0 = time.time()
    guiones = json.load(open(sys.argv[1]))
    tomas = {os.path.basename(r)[:-5]: leer_toma(r) for r in sys.argv[3:]}
    consultas = [(i, tipo, f) for i, t in guiones.items() for tipo, f in frases(t)]
    peso = pesos([f for _, _, f in consultas])
    salida = []
    for i, tipo, f in consultas:
        total = sum(peso[x] for x in f)
        for nombre, toma in tomas.items():
            w, ancho = [x[0] for x in toma], len(f) * 2 + 4
            for a in range(0, max(1, len(w) - ancho // 2), ancho // 2):
                tramo = w[a : a + ancho]
                if sum(peso[x] for x in set(f) & set(tramo)) < total * 0.4:
                    continue
                c, _, _, x, y = alinear(f, tramo, peso, [True] * len(tramo))
                if c >= UMBRAL:
                    salida.append({"guion": i, "tipo": tipo, "toma": nombre, "puntaje": round(c, 2), "desde": round(toma[a + x][1], 1), "hasta": round(toma[a + y - 1][2], 1)})
    json.dump(salida, open(sys.argv[2], "w"), indent=1)
    for x in sorted(salida, key=lambda x: -x["puntaje"]):
        print(x)
    for n, t in tomas.items():
        print(n, "cuentas regresivas en", senales(t))
    print(f"{len(consultas)} frases, {time.time() - t0:.1f} s")
