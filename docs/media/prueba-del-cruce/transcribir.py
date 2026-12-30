"""Transcribe un WAV en este computador, con la hora de cada palabra, en el formato que lee cruce.py (ticket 582).

    python3 -I transcribir.py <modelo ggml-large-v3.bin> <audio.wav> <salida.json>

Usa `whisper-cli` (whisper.cpp). La hora sale de la alineación fina (`-dtw`), no del estimado normal, que se corre varios segundos en las pausas.
"""
import json
import os
import subprocess
import sys
import tempfile
import time

MODELO, AUDIO, SALIDA = sys.argv[1:4]
t0 = time.time()
with tempfile.TemporaryDirectory() as tmp:
    base = os.path.join(tmp, "t")
    cmd = ["whisper-cli", "-m", MODELO, "-l", "es", "-mc", "0", "-dtw", "large.v3", "-nfa", "-ojf", "-of", base, "-np", AUDIO]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    crudo = json.loads(open(base + ".json", "rb").read().decode("utf-8", "replace"))
segmentos = []
for s in crudo["transcription"]:
    palabras = []
    for t in s["tokens"]:
        if t["text"].startswith("[_"):
            continue
        fin = t["t_dtw"] / 100 if t["t_dtw"] >= 0 else t["offsets"]["to"] / 1000
        if t["text"].startswith(" ") or not palabras:
            palabras.append({"word": t["text"], "start": fin, "end": fin})
        else:
            palabras[-1]["word"] += t["text"]
            palabras[-1]["end"] = fin
    segmentos.append({"start": s["offsets"]["from"] / 1000, "end": s["offsets"]["to"] / 1000, "words": palabras})
json.dump({"segments": segmentos}, open(SALIDA, "w"), ensure_ascii=False)
print(f"{sum(len(s['words']) for s in segmentos)} palabras, {time.time() - t0:.0f} s")
