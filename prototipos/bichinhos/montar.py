# Added in the Bees fork of Herdr (2026-12). Corta a imagem base dos bichinhos (base.png, gerada no
# Magnific) em 9 corpos cinza com fundo transparente e monta bichinhos.html (criador de agente, protótipo).
# Uso: python montar.py   (precisa de Pillow, numpy e scipy)
import base64, io, json, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as nd
AQUI = pathlib.Path(__file__).parent
# nome, rótulo, onde fica o rosto (x, y em 0..1 do quadro) e a distância entre os olhos
CORPOS = [("favo", "Favo", .5, .50, .17), ("gota", "Gota", .5, .64, .15), ("abelha", "Abelha", .5, .58, .13),
          ("flor", "Flor", .5, .53, .13), ("colmeia", "Colmeia", .5, .55, .15), ("polen", "Pólen", .5, .50, .16),
          ("folha", "Folha", .5, .60, .16), ("cogumelo", "Cogumelo", .5, .73, .10), ("pote", "Pote", .5, .62, .16)]
cinza = np.asarray(Image.open(AQUI / "base.png").convert("L")).astype(float)
rot, n = nd.label(nd.binary_closing(cinza > 34, iterations=3))
tam = nd.sum(np.ones_like(cinza), rot, range(1, n + 1))
maiores = [i + 1 for i in np.argsort(tam)[::-1][:9]]
assert len(maiores) == 9, "não achei os 9 corpos"
cx = {i: nd.center_of_mass(rot == i) for i in maiores}
ordem = sorted(maiores, key=lambda i: (int(cx[i][0] // (cinza.shape[0] / 3)), cx[i][1]))
dados = []
for i, (nome, rotulo, x, y, d) in zip(ordem, CORPOS):
    m = nd.binary_fill_holes(rot == i)
    perto = nd.binary_dilation(m, iterations=3)
    dentro = nd.binary_erosion(m, iterations=3)
    alfa = np.where(dentro, 1, np.clip((cinza - 14) / 60, 0, 1) * perto)
    l, c = np.where(alfa > .02); t, b, e, f = l.min(), l.max() + 1, c.min(), c.max() + 1
    g, a = cinza[t:b, e:f], alfa[t:b, e:f]
    lo, hi = np.percentile(g[a > .95], [1, 99.5])
    g = np.clip((g / np.maximum(a, .35) - lo) / (hi - lo), 0, 1) * 255      # mesma luz em todos
    im = Image.merge("LA", [Image.fromarray(v.astype("uint8")) for v in (g, a * 255)])
    k = 240 / max(im.size); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    q = Image.new("LA", (256, 256), (0, 0)); q.paste(im, ((256 - im.width) // 2, (256 - im.height) // 2))
    q.save(AQUI / f"{nome}.png", optimize=True)
    s = io.BytesIO(); q.save(s, "PNG", optimize=True)
    dados.append({"id": nome, "rotulo": rotulo, "x": x, "y": y, "d": d, "img": "data:image/png;base64," + base64.b64encode(s.getvalue()).decode()})
modelo = (AQUI / "modelo.html").read_text("utf8")
(AQUI / "bichinhos.html").write_text(modelo.replace("/*CORPOS*/[]", json.dumps(dados, ensure_ascii=False)), "utf8")
print("ok", len(dados), "corpos;", sum(len(d["img"]) for d in dados) // 1024, "KB")
