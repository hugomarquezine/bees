# Added in the Bees fork of Herdr (2026-12). Gera as camadas que o app usa, em defaults/mods/novo-agente/caras:
#   corpo-<forma>-<cor>.png            o corpo já pintado
#   rosto-<forma>-<olhos>-<estado>.png olhos e boca (livre, pergunta, falhou), por cima do corpo
# Rode depois do montar.py: python camadas.py   (precisa do Chrome, Pillow e numpy)
import pathlib, re, shutil, subprocess, sys, tempfile
import numpy as np
from PIL import Image
AQUI = pathlib.Path(__file__).parent
SAIDA = AQUI.parents[1] / "defaults" / "mods" / "novo-agente" / "caras"
CHROME = next(p for p in (shutil.which("chrome"), r"C:\Program Files\Google\Chrome\Application\chrome.exe", shutil.which("google-chrome")) if p and pathlib.Path(p).exists())
LADO = 160
FORMAS = ["favo", "gota", "abelha", "flor", "colmeia", "polen", "folha", "cogumelo", "pote"]
CORES = dict(mel="#f2a71b", laranja="#f27a2e", coral="#f0604f", rosa="#f07fb0", uva="#9a5fd6", lavanda="#a9a0f2", azul="#3f86f0",
             mar="#27b5c9", menta="#4fcf9c", folha="#7fb83c", cafe="#a9744f", nuvem="#dfe3ec")
OLHOS, ESTADOS = ["conta", "brilho", "sono", "oculos"], {"livre": "ociosa", "pergunta": "pergunta", "falhou": "falhou"}
SAIDA.mkdir(parents=True, exist_ok=True)
def grava(im, nome): im.quantize(160, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(SAIDA / nome, optimize=True)

# A mesma conta do filtro() do modelo.html: cinza escuro vira a sombra da cor, claro vira a luz.
mix = lambda a, b, k: a + (np.array(b) - a) * k
for f in FORMAS:
    im = np.asarray(Image.open(AQUI / f"{f}.png").convert("LA")).astype(float) / 255
    for nome, h in CORES.items():
        c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        tab = np.array([mix(c * .36, [.12, .05, .2], .22), c * .74, c, mix(c, [1, 1, 1], .16), mix(c, [1, 1, 1], .42)])
        rgb = np.stack([np.interp(im[..., 0], np.linspace(0, 1, 5), tab[:, i]) for i in range(3)] + [im[..., 1]], -1)
        grava(Image.fromarray((rgb * 255).round().astype("uint8")).resize((LADO, LADO), Image.LANCZOS), f"corpo-{f}-{nome}.png")

# Os rostos saem do próprio modelo, desenhados pelo Chrome numa folha transparente.
html = (AQUI / "bichinhos.html").read_text("utf8")
js = re.search(r"<script>(.*?)const A=\{", html, re.S).group(1)
lista = [(f, o, e) for f in FORMAS for o in OLHOS for e in ESTADOS]
COL, G = 12, LADO * 2
pag = f"<!doctype html><meta charset=utf-8><style>*{{margin:0}}body{{width:{COL * G}px;display:flex;flex-wrap:wrap}}svg{{width:{G}px;height:{G}px;display:block}}</style><body><script>{js}\n" \
      f"document.body.innerHTML={[[f, o, ESTADOS[e]] for f, o, e in lista]!r}.map(([f,o,e])=>`<svg viewBox='0 0 256 256'>${{rosto(CORPOS.find(c=>c.id===f),o,e)}}</svg>`).join('')</script>"
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
    d = pathlib.Path(d); (d / "p.html").write_text(pag, "utf8")
    subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--default-background-color=00000000", f"--user-data-dir={d / 'c'}",
                    f"--window-size={COL * G},{len(lista) // COL * G}", f"--screenshot={d / 'r.png'}", (d / "p.html").as_uri()], check=True, capture_output=True, timeout=90)
    folha = Image.open(d / "r.png").convert("RGBA"); folha.load()
for i, (f, o, e) in enumerate(lista):
    x, y = i % COL * G, i // COL * G
    grava(folha.crop((x, y, x + G, y + G)).resize((LADO, LADO), Image.LANCZOS), f"rosto-{f}-{o}-{e}.png")
arqs = list(SAIDA.glob("*.png")); print("ok", len(arqs), "imagens;", sum(a.stat().st_size for a in arqs) // 1024, "KB")
