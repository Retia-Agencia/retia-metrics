"""Dice qué guiones se grabaron y en qué segundos, comparando textos, sin IA (ticket 582). Prueba del 24-dic: 12 de 12.

    python3 -I cruce.py   (lee de su carpeta guiones.json, crudo.json de `whisper --word_timestamps True` y verdad.json)
"""
import json,re,unicodedata,os,time
from difflib import SequenceMatcher as SM
D=os.path.dirname(os.path.abspath(__file__))
n=lambda x:re.sub(r'[^a-z0-9ñ ]','',''.join(c for c in unicodedata.normalize('NFD',x.lower().replace('ñ','~')) if unicodedata.category(c)!='Mn').replace('~','ñ')).strip()
G={int(k):[w for w in n(v).split() if w] for k,v in json.load(open(D+'/guiones.json')).items()}
W=[(n(w['word']),w['start'],w['end']) for s in json.load(open(D+'/crudo.json'))['segments'] for w in s['words']]; W=[w for w in W if w[0]]
V=json.load(open(D+'/verdad.json'))
memo={}
def eq(a,b):
    if a==b:return 2
    k=(a,b)
    if k not in memo: memo[k]=1 if len(a)>3 and len(b)>3 and SM(None,a,b).ratio()>.75 else -1
    return memo[k]
def local(g,w): # Smith-Waterman; devuelve tomas (cobertura, ini, fin)
    out=[];w=list(w);mask=[0]*len(w)
    while 1:
        H=[[0]*(len(w)+1) for _ in range(len(g)+1)];best=(0,0,0)
        for i in range(1,len(g)+1):
            for j in range(1,len(w)+1):
                if mask[j-1]:continue
                v=max(0,H[i-1][j-1]+eq(g[i-1],w[j-1][0]),H[i-1][j]-.6,H[i][j-1]-.6);H[i][j]=v
                if v>best[0]:best=(v,i,j)
        v,i,j=best;hit=set();je=j
        while i and j and H[i][j]>0:
            if H[i][j]==H[i-1][j-1]+eq(g[i-1],w[j-1][0]):
                if eq(g[i-1],w[j-1][0])>0:hit.add(i-1)
                i-=1;j-=1
            elif H[i][j]==H[i-1][j]-.6:i-=1
            else:j-=1
        c=len(hit)/len(g)
        if c<.2:return out
        # cola: que tanto del final propio aparece
        cola=sum(k in hit for k in range(int(len(g)*.8),len(g)))/(len(g)-int(len(g)*.8))
        out.append((round(c,2),round(cola,2),w[j][1],w[je-1][2]))
        for x in range(j,je):mask[x]=1
t=time.time();T={i:local(g,W) for i,g in G.items()}
# cada tramo se lo queda el guion que mejor lo explica (desempata el final)
tr=[(c+cola*.2,c,cola,a,b,i) for i,x in T.items() for c,cola,a,b in x];tr.sort(reverse=True);ok=[]
for s,c,cola,a,b,i in tr:
    if all(min(b,y[4])-max(a,y[3])<.5*min(b-a,y[4]-y[3]) for y in ok):ok.append((s,c,cola,a,b,i))
print('palabras',len(W),'seg',round(time.time()-t,1))
print('guion | verdad (inicio-fin) | encontrado | cobertura')
bien=0
for i in G:
    v=[(a,b) for k,a,b in V if k==i];e=sorted((round(a,1),round(b,1),c) for _,c,_,a,b,k in ok if k==i)
    fin=[x for x in e if x[2]>=.6]; est='grabado' if fin else ('dudoso' if e else 'no grabado'); r=bool(v)==bool(fin); bien+=r
    print(i,'|',v or 'NO','|',e or '-','|',est,'' if r else '<<< MAL')
print(bien,'de',len(G))
err=[max(abs(max((x for x in ok if x[5]==i),key=lambda x:x[1])[3]-[a for k,a,b in V if k==i][-1]),abs(max((x for x in ok if x[5]==i),key=lambda x:x[1])[4]-[b for k,a,b in V if k==i][-1])) for i in G if any(k==i for k,_,_ in V)]
print('error maximo en bordes (s):',round(max(err),1))
