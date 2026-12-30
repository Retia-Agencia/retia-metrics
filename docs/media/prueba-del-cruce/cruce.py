"""Dice qué guiones se grabaron, en qué toma y en qué segundos, comparando textos, sin IA (ticket 582).

    python3 -I cruce.py <guiones.json> <salida.json> <toma1.json> [toma2.json ...]

`guiones.json` es {"id": "texto"}; cada toma es lo que deja transcribir.py. Una palabra rara pesa más que una común: así dos guiones del
mismo tema no se confunden por sus muletillas. Primero ubica los tramos con palabras raras del guion y solo ahí alinea palabra por palabra.
"""
import json
import math
import os
import re
import sys
import time
import unicodedata
from collections import Counter
from difflib import SequenceMatcher

HUECO, MINIMO, GRABADO, TROZO, RARA = 0.1, 0.12, 0.6, 80, 2.0
ACEPTA = 0.6  # lo dicho del guion más lo propio de lo dicho; una coincidencia perfecta suma 2
PALABRAS = 20  # menos que eso coincide por azar con guiones muy cortos


def normal(x):
    x = unicodedata.normalize("NFD", x.lower().replace("ñ", "~"))
    return re.sub(r"[^a-z0-9ñ ]", "", "".join(c for c in x if unicodedata.category(c) != "Mn").replace("~", "ñ")).strip()


parecidas = {}


def igual(a, b):
    if a == b:
        return 1.0
    if len(a) < 4 or len(b) < 4 or abs(len(a) - len(b)) > 4:
        return 0.0
    if (a, b) not in parecidas:
        parecidas[a, b] = 0.7 if a[:3] == b[:3] and SequenceMatcher(None, a, b).ratio() > 0.72 else 0.0
    return parecidas[a, b]


def alinear(g, w, peso, libre):
    """El mejor tramo de w que cuenta g en orden: (cobertura, cobertura del final, parte de lo dicho que está en g, j inicio, j fin)."""
    n, m = len(g), len(w)
    H, mejor = [[0.0] * (m + 1)], (0, 0, 0)
    for i in range(1, n + 1):
        arriba, fila, p, a = H[-1], [0.0] * (m + 1), peso[g[i - 1]], g[i - 1]
        for j in range(1, m + 1):
            if not libre[j - 1]:
                continue
            e = igual(a, w[j - 1])
            v = max(0.0, arriba[j - 1] + (e * p if e else -0.4), arriba[j] - HUECO * min(p, 2), fila[j - 1] - HUECO)
            fila[j] = v
            if v > mejor[0]:
                mejor = (v, i, j)
        H.append(fila)
    _, i, j = mejor
    fin, dichas, oidas = j, set(), set()
    while i and j and H[i][j] > 0:
        e, p = igual(g[i - 1], w[j - 1]), peso[g[i - 1]]
        if H[i][j] == H[i - 1][j - 1] + (e * p if e else -0.4):
            if e:
                dichas.add(i - 1)
                oidas.add(j - 1)
            i, j = i - 1, j - 1
        elif H[i][j] == H[i - 1][j] - HUECO * min(p, 2):
            i -= 1
        else:
            j -= 1
    parte = lambda r: sum(peso[g[k]] for k in r if k in dichas) / sum(peso[g[k]] for k in r)
    dicho = [k for k in range(j, fin) if libre[k]]
    propio = sum(peso.get(w[k], RARA) for k in oidas) / (sum(peso.get(w[k], RARA) for k in dicho) or 1)
    return parte(range(n)), parte(range(int(n * 0.8), n)), propio, j, fin


def buscar(g, w, peso):
    """Todas las tomas de un guion dentro de un archivo.

    Lo leído puede ser un recorte de un guion mucho más largo: por eso el tramo se busca por trozos y se acepta si se dijo buena parte
    del guion o si buena parte de lo dicho sale de él.
    """
    largo, total, tiene = min(int(len(g) * 1.5) + 10, TROZO), sum(peso[x] for x in g), Counter(g)
    total *= min(1, TROZO / len(g))
    libre, tomas = [True] * len(w), []
    while True:
        visto, suma, mejor = Counter(), 0.0, (0.0, 0)
        for j, x in enumerate(w):
            if libre[j] and x in tiene:
                visto[x] += 1
                suma += peso[x] if visto[x] <= tiene[x] else 0
            k = j - largo
            if k >= 0 and libre[k] and w[k] in tiene:
                suma -= peso[w[k]] if visto[w[k]] <= tiene[w[k]] else 0
                visto[w[k]] -= 1
            if suma > mejor[0]:
                mejor = (suma, j)
        if mejor[0] < total * 0.3:
            return tomas
        a, b = max(0, mejor[1] - largo - len(g)), min(len(w), mejor[1] + len(g))
        c, cola, propio, x, y = alinear(g, w[a:b], peso, libre[a:b])
        if y - x < PALABRAS or c < MINIMO or c + propio < ACEPTA:
            for k in range(max(0, mejor[1] - largo), mejor[1] + 1):
                libre[k] = False
            continue
        tomas.append((c, cola, propio, a + x, a + y))
        for k in range(a + x, a + y):
            libre[k] = False


def pesos(textos):
    """Cuánto pesa cada palabra: entre 0,1 (sale en todos) y 2 (sale en uno solo)."""
    en = Counter(x for g in textos for x in set(g))
    crudo = {x: math.log(1 + len(textos) / k) for x, k in en.items()}
    alto = max(crudo.values())
    return {x: 0.1 + p / alto * 1.9 for x, p in crudo.items()}


def cruzar(guiones, tomas):
    G = {i: normal(t).split() for i, t in guiones.items()}
    peso = pesos(list(G.values()))
    todo = []
    for archivo, W in tomas.items():
        w = [x[0] for x in W]
        for i, g in G.items():
            for c, cola, propio, a, b in buscar(g, w, peso):
                todo.append({"guion": i, "toma": archivo, "cobertura": round(c, 2), "final": round(cola, 2), "propio": round(propio, 2), "a": a, "b": b, "desde": round(W[a][1], 1), "hasta": round(W[b - 1][2], 1)})
    todo.sort(key=lambda x: -(x["cobertura"] + x["propio"] + 0.2 * x["final"]))
    ok = []
    for x in todo:
        rival = next((y for y in ok if y["toma"] == x["toma"] and min(x["b"], y["b"]) - max(x["a"], y["a"]) > 0.5 * min(x["b"] - x["a"], y["b"] - y["a"])), None)
        if rival is None:
            ok.append(x)
        elif "segundo" not in rival and rival["guion"] != x["guion"]:
            rival["segundo"] = [x["guion"], x["cobertura"]]
    return ok


def leer_toma(ruta):
    ps = [(normal(w["word"]), w["start"], w["end"]) for s in json.load(open(ruta))["segments"] for w in s["words"]]
    return [p for p in ps if p[0]]


if __name__ == "__main__":
    t0 = time.time()
    guiones = json.load(open(sys.argv[1]))
    tomas = {os.path.basename(r)[:-5]: leer_toma(r) for r in sys.argv[3:]}
    ok = cruzar(guiones, tomas)
    json.dump(ok, open(sys.argv[2], "w"), indent=1)
    por = {}
    for x in ok:
        por.setdefault(x["guion"], []).append(x)
    print("guion | estado | toma desde-hasta (parte del guion que se dijo, final, parte de lo dicho que sale del guion) [segundo mejor]")
    for i, xs in sorted(por.items(), key=lambda p: -max(x["cobertura"] for x in p[1])):
        m = max(x["cobertura"] for x in xs)
        print(i, "|", "grabado" if m >= GRABADO else "dudoso", "|", "; ".join(f"{x['toma']} {x['desde']}-{x['hasta']} ({x['cobertura']}, {x['final']}, {x['propio']}) {x.get('segundo', '')}" for x in xs))
    print(f"{sum(map(len, tomas.values()))} palabras, {len(guiones)} guiones, {time.time() - t0:.1f} s")
