# Cenários vivos da Colmeia: fundo em perspectiva, luz, primeiro plano e postos.
# python3 mundo.py out [cena...]
import math, os, random, subprocess, sys
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
ONLY = sys.argv[2:]
W, H = 1600, 1000
RESVG = os.path.expanduser("~/.cargo/bin/resvg")


def hx(c): return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
def tohex(t): return "#%02X%02X%02X" % tuple(round(max(0, min(255, v))) for v in t)
def mix(a, b, t): return tohex(tuple(x + (y - x) * t for x, y in zip(hx(a), hx(b))))


def blur(i, sd, pad=60):
  return f'<filter id="{i}" x="-{pad}%" y="-{pad}%" width="{100 + 2 * pad}%" height="{100 + 2 * pad}%"><feGaussianBlur stdDeviation="{sd}"/></filter>'


def render(name, body, defs="", px=1920, jpg=False, vb=(W, H)):
  w, h = vb
  svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>'
  tmp = f"/tmp/mundo-{name}.svg"
  open(tmp, "w").write(svg)
  png = f"/tmp/mundo-{name}.png"
  subprocess.run([RESVG, "-w", str(px), tmp, png], check=True)
  if jpg:
    Image.open(png).convert("RGB").save(f"{OUT}/{name}.jpg", quality=84, optimize=True, progressive=True)
  else:
    im = Image.open(png)
    im.save(f"{OUT}/{name}.png", optimize=True)


def pts(p): return " ".join(f"{x:.1f},{y:.1f}" for x, y in p)


# ---------- perspectiva ----------
HZ = 420           # horizonte (ponto de fuga)
F = 680            # câmera: o chão (y = 1) bate no pé da tela em z = 1
def proj(x, y, z): return (W / 2 + x * F / z, HZ + y * F / z)


def hexcell(cx, cy, r, flat=False):
  a0 = 0 if flat else 30
  return [(cx + r * math.cos(math.radians(a0 + 60 * k)), cy + r * math.sin(math.radians(a0 + 60 * k))) for k in range(6)]


def shrink(p, s):
  cx = sum(x for x, _ in p) / len(p); cy = sum(y for _, y in p) / len(p)
  return [(cx + (x - cx) * s, cy + (y - cy) * s) for x, y in p]


def plane_cells(kind, r, a_range, b_range, rng):
  """Hexágonos num plano. kind: back (x,y em z fixo), side (z,y em x fixo), floor (x,z em y=1).
  Devolve (zmédio, polígono projetado, polígono interno projetado, (a, b))."""
  dx, dy = math.sqrt(3) * r, 1.5 * r
  out = []
  j = 0
  b = b_range[0]
  while b <= b_range[1] + dy:
    a = a_range[0] + (dx / 2 if j % 2 else 0)
    while a <= a_range[1] + dx:
      cell = hexcell(a, b, r)
      inner = shrink(cell, 0.8)
      out.append((a, b, cell, inner))
      a += dx
    b += dy; j += 1
  return out


def colmeia():
  rng = random.Random(21)
  defs = blur("g8", 8) + blur("g20", 20) + blur("g60", 60, 80) + blur("g3", 3) \
    + '<radialGradient id="mel" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#FFE7A0"/><stop offset=".45" stop-color="#FFB020"/><stop offset="1" stop-color="#9A4E00"/></radialGradient>' \
    + '<radialGradient id="cera" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#F2C46A"/><stop offset="1" stop-color="#9C6216"/></radialGradient>' \
    + '<linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2108"/><stop offset=".42" stop-color="#2A1705"/><stop offset="1" stop-color="#120902"/></linearGradient>' \
    + '<radialGradient id="poça" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFC23D" stop-opacity=".55"/><stop offset="1" stop-color="#FFC23D" stop-opacity="0"/></radialGradient>' \
    + '<radialGradient id="teto" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".35" stop-color="#000" stop-opacity=".25"/><stop offset=".8" stop-color="#000" stop-opacity=".6"/></radialGradient>' \
    + '<radialGradient id="vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>'
  body = [f'<rect width="{W}" height="{H}" fill="url(#ceu)"/>']
  FOG = "#6B4210"
  glow, sharp = [], []

  def cell_art(poly, inner, fogt, kind):
    rim = mix("#7A4A12", FOG, fogt)
    sharp.append(f'<polygon points="{pts(poly)}" fill="{mix("#3A2208", FOG, fogt)}" stroke="{rim}" stroke-width="{max(.6, 2.2 * (1 - fogt))}"/>')
    if kind == "mel":
      sharp.append(f'<polygon points="{pts(inner)}" fill="url(#mel)" opacity="{1 - fogt * .55:.2f}"/>')
      glow.append(f'<polygon points="{pts(inner)}" fill="#FFB020" opacity="{(1 - fogt) * .9:.2f}"/>')
      hl = shrink(inner, .45)
      sharp.append(f'<polygon points="{pts([(x - (inner[0][0] - inner[3][0]) * .08, y - (inner[1][1] - inner[4][1]) * .1) for x, y in hl])}" fill="#FFF4D0" opacity="{.35 * (1 - fogt):.2f}"/>')
    elif kind == "cera":
      sharp.append(f'<polygon points="{pts(inner)}" fill="url(#cera)" opacity="{1 - fogt * .6:.2f}"/>')
    else:
      sharp.append(f'<polygon points="{pts(inner)}" fill="{mix("#160B02", FOG, fogt * .8)}"/>')

  def kind_at(x, y, bias=0.0):
    t = rng.random()
    near_light = math.exp(-((x) ** 2) / 6)
    if t < .22 + .25 * near_light + bias: return "mel"
    if t < .45 + .2 * near_light: return "cera"
    return "vazio"

  ZB = 6.0
  XW = 4.25
  # Parede do fundo (z = 6)
  for a, b, cell, inner in plane_cells("back", .34, (-XW - .4, XW + .4), (-4.6, 1.0), rng):
    if b > 1.05: continue
    poly = [proj(x, y, ZB) for x, y in cell]
    inn = [proj(x, y, ZB) for x, y in inner]
    cell_art(poly, inn, .72, kind_at(a, b, -.08))
  # Paredes dos lados (x = ±XW), z de 6 até 1.4, do fundo para a frente
  side = []
  for sgn in (-1, 1):
    for a, b, cell, inner in plane_cells("side", .34, (1.3, ZB), (-4.8, 1.0), rng):
      if b > 1.05 or a > ZB + .2: continue
      zz = [max(1.25, min(ZB, z)) for z, _ in cell]
      poly = [proj(sgn * XW, y, z) for (z0, y), z in zip(cell, zz)]
      inn = [proj(sgn * XW, y, max(1.25, min(ZB, z))) for z, y in inner]
      side.append((-a, poly, inn, .45 + .3 * (a - 1.3) / (ZB - 1.3), kind_at(0, b, -.18)))
  for _, poly, inn, t, k in sorted(side, key=lambda s: s[0]):
    cell_art(poly, inn, .55 * t, k)
  body += [f'<g filter="url(#g8)" opacity=".7">{"".join(glow)}</g>', "".join(sharp)]
  glow.clear(); sharp.clear()
  bl, br = proj(-XW, 1, ZB), proj(XW, 1, ZB)
  tl, tr = proj(-XW, -4.8, ZB), proj(XW, -4.8, ZB)
  body.append(f'<polygon points="{pts([(-10, -10), tl, bl, proj(-XW, 1, 1.25), (-10, H)])}" fill="#0A0501" opacity=".5"/>')
  body.append(f'<polygon points="{pts([(W + 10, -10), tr, br, proj(XW, 1, 1.25), (W + 10, H)])}" fill="#0A0501" opacity=".5"/>')
  body.append(f'<rect width="{W}" height="{HZ + 120}" fill="url(#teto)"/>')
  for a, b in ((tl, bl), (tr, br)):
    body.append(f'<line x1="{a[0]:.0f}" y1="{a[1]:.0f}" x2="{b[0]:.0f}" y2="{b[1]:.0f}" stroke="#FFB020" stroke-width="3" opacity=".35" filter="url(#g3)"/>')

  # Chão de favo (y = 1), z de 6 até 1
  floor = []
  for a, b, cell, inner in plane_cells("floor", .42, (-XW, XW), (1.0, ZB), rng):
    if b > ZB + .1 or abs(a) > XW + .3: continue
    poly = [proj(x, 1, max(.95, min(ZB, z))) for x, z in cell]
    inn = [proj(x, 1, max(.95, min(ZB, z))) for x, z in inner]
    floor.append((-b, poly, inn, (b - 1) / (ZB - 1)))
  fl = []
  for _, poly, inn, t in sorted(floor, key=lambda s: s[0]):
    fl.append(f'<polygon points="{pts(poly)}" fill="{mix("#2E1A06", FOG, t * .5)}" stroke="{mix("#8A5616", FOG, t * .5)}" stroke-width="{1.4 * (1 - t) + .5:.1f}"/>')
    fl.append(f'<polygon points="{pts(inn)}" fill="{mix("#4A2C0A", FOG, t * .45)}"/>')
    if rng.random() < .12:
      glow.append(f'<polygon points="{pts(inn)}" fill="#FFB020" opacity="{.5 * (1 - t) + .2:.2f}"/>')
      fl.append(f'<polygon points="{pts(inn)}" fill="url(#mel)" opacity=".8"/>')
  body += ["".join(fl), f'<g filter="url(#g8)">{"".join(glow)}</g>']

  # Neblina dourada no fundo, poça de luz no chão, abertura de luz no alto
  body += [
    f'<ellipse cx="800" cy="{HZ + 40}" rx="620" ry="170" fill="#C27A1C" opacity=".32" filter="url(#g60)"/>',
    f'<ellipse cx="800" cy="{HZ + 260}" rx="560" ry="140" fill="url(#poça)"/>',
    f'<ellipse cx="800" cy="-40" rx="380" ry="200" fill="#FFD36B" opacity=".55" filter="url(#g60)"/>',
    f'<ellipse cx="800" cy="-10" rx="170" ry="80" fill="#FFF4D0" opacity=".9" filter="url(#g20)"/>',
    f'<rect width="{W}" height="{H}" fill="url(#vig)"/>',
  ]
  render("colmeia-fundo", "".join(body), defs, jpg=True)

  # Raios de luz (animados à parte)
  rays = []
  for x, d, w, o in ((640, -330, 70, .5), (760, -120, 50, .6), (850, 120, 60, .55), (960, 330, 80, .45), (700, -40, 30, .5), (900, 40, 26, .5)):
    rays.append(f'<polygon points="{x - w / 3:.0f},-40 {x + w / 3:.0f},-40 {x + w + d:.0f},{H * .95:.0f} {x - w + d:.0f},{H * .95:.0f}" fill="#FFD36B" opacity="{o * .32:.2f}"/>')
  render("colmeia-luz", f'<g filter="url(#r)">{"".join(rays)}</g>',
         blur("r", 22) + '<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>', px=1280)

  # Primeiro plano: mel escorrendo no alto e favos desfocados nos cantos
  fg = []
  top = "M0,0 L0,22 "
  x = 0
  drips = []
  while x < W:
    nx = x + rng.uniform(40, 110)
    top += f"Q{(x + nx) / 2:.0f},{rng.uniform(24, 46):.0f} {nx:.0f},{rng.uniform(18, 34):.0f} "
    if rng.random() < .45:
      dx = (x + nx) / 2; L = rng.uniform(24, 80); wd = rng.uniform(11, 20)
      drips.append(f'<path d="M{dx - wd:.0f},20 C{dx - wd:.0f},{20 + L * .6:.0f} {dx - wd * .8:.0f},{20 + L:.0f} {dx:.0f},{20 + L + wd:.0f} C{dx + wd * .8:.0f},{20 + L:.0f} {dx + wd:.0f},{20 + L * .6:.0f} {dx + wd:.0f},20 Z" fill="url(#gota)"/>')
      drips.append(f'<ellipse cx="{dx - wd * .35:.0f}" cy="{20 + L * .8:.0f}" rx="{wd * .22:.1f}" ry="{L * .18:.1f}" fill="#FFF4D0" opacity=".55"/>')
    x = nx
  top += f"L{W},0 Z"
  fgdefs = blur("b2", 1.2) + blur("b14", 14) + blur("b30", 30) + \
    '<linearGradient id="gota" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B85F00"/><stop offset=".45" stop-color="#FFB020"/><stop offset="1" stop-color="#8A4300"/></linearGradient>' + \
    '<linearGradient id="faixa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5A2E00"/><stop offset="1" stop-color="#E08A10"/></linearGradient>'
  fg.append(f'<g filter="url(#b2)"><path d="{top}" fill="url(#faixa)"/>{"".join(drips)}</g>')
  for cx, cy, r in ((-40, 1010, 150), (150, 1060, 120), (1640, 1000, 160), (1450, 1070, 110)):
    c = hexcell(cx, cy, r)
    fg.append(f'<g filter="url(#b14)"><polygon points="{pts(c)}" fill="#1A0D03" stroke="#C98420" stroke-width="16"/><polygon points="{pts(shrink(c, .72))}" fill="#7A3E00" opacity=".9"/></g>')
  for _ in range(9):
    fg.append(f'<circle cx="{rng.uniform(0, W):.0f}" cy="{rng.choice([rng.uniform(60, 220), rng.uniform(760, 980)]):.0f}" r="{rng.uniform(10, 28):.0f}" fill="#FFC23D" opacity="{rng.uniform(.12, .3):.2f}" filter="url(#b14)"/>')
  render("colmeia-frente", "".join(fg), fgdefs, px=1600)


def ponto(name, color):
  render(name, f'<circle cx="32" cy="32" r="28" fill="url(#p)"/>',
         f'<radialGradient id="p"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="{color}"/><stop offset="1" stop-color="{color}" stop-opacity="0"/></radialGradient>',
         px=64, vb=(64, 64))



def sky_ground(defs, body, sky, ground, hz):
  defs.append(f'<linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in sky) + '</linearGradient>')
  defs.append(f'<linearGradient id="chao" x1="0" y1="0" x2="0" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in ground) + '</linearGradient>')
  body.append(f'<rect width="{W}" height="{H}" fill="url(#ceu)"/>')


def ridge(rng, y0, amp, n, fill, op=1, filt=""):
  p = f"M-20,{H} L-20,{y0}"
  ph = [rng.uniform(0, 6.3) for _ in range(4)]
  for i in range(n + 1):
    x = -20 + (W + 40) * i / n
    y = y0 - amp * (.5 * math.sin(x / 260 + ph[0]) + .3 * math.sin(x / 120 + ph[1]) + .15 * math.sin(x / 47 + ph[2]) + .5)
    p += f" L{x:.0f},{y:.0f}"
  p += f" L{W + 20},{H} Z"
  return f'<path d="{p}" fill="{fill}" opacity="{op}" {filt}/>'


def jardim():
  rng = random.Random(8)
  defs = [blur("g4", 4), blur("g10", 10), blur("g30", 30), blur("g70", 70, 90),
          '<radialGradient id="sol"><stop offset="0" stop-color="#FFF6D8"/><stop offset=".2" stop-color="#FFD58A" stop-opacity=".9"/><stop offset="1" stop-color="#FF9A5C" stop-opacity="0"/></radialGradient>',
          '<radialGradient id="vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>',
          '<linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB27A" stop-opacity="0"/><stop offset=".5" stop-color="#FFB27A" stop-opacity=".45"/><stop offset="1" stop-color="#FFB27A" stop-opacity="0"/></linearGradient>']
  body = []
  sky_ground(defs, body, [(0, "#1F3358"), (.35, "#6A4A78"), (.62, "#E2805E"), (.8, "#FFC27E"), (1, "#FFD9A0")], [(0, "#4F7A3A"), (1, "#163A1C")], 520)
  SX, SY = 1110, 470
  body.append(f'<circle cx="{SX}" cy="{SY}" r="420" fill="url(#sol)" opacity=".9"/>')
  body.append(f'<circle cx="{SX}" cy="{SY}" r="62" fill="#FFF3D0"/>')
  for _ in range(9):
    cx, cy = rng.uniform(-100, W + 100), rng.uniform(90, 360)
    body.append(f'<ellipse cx="{cx:.0f}" cy="{cy:.0f}" rx="{rng.uniform(160, 340):.0f}" ry="{rng.uniform(22, 48):.0f}" fill="{rng.choice(["#FFB38A", "#F5899A", "#FFD0A0"])}" opacity="{rng.uniform(.25, .5):.2f}" filter="url(#g30)"/>')
  body.append(ridge(rng, 470, 110, 90, "#8C6A8E", .85, 'filter="url(#g4)"'))
  body.append(ridge(rng, 505, 80, 120, "#5E5A72", .9))
  trees = []
  for _ in range(46):
    x = rng.uniform(-20, W + 20); y = rng.uniform(470, 520); r = rng.uniform(14, 34)
    trees.append(f'<circle cx="{x:.0f}" cy="{y - r * .4:.0f}" r="{r:.0f}" fill="#3F4A52"/>')
  body.append(f'<g opacity=".9">{"".join(trees)}</g>')
  body.append(f'<rect y="380" width="{W}" height="220" fill="url(#haze)"/>')
  # Campo
  body.append(ridge(rng, 548, 34, 140, "url(#chao)"))
  flowers = []
  cols = ["#FF8DB8", "#FFFFFF", "#FFE07A", "#C9A8FF", "#FF7A5C"]
  for _ in range(900):
    t = rng.random() ** 1.6
    y = 560 + t * (H - 560)
    s = 1.2 + t * 9
    x = rng.uniform(-10, W + 10)
    c = rng.choice(cols)
    flowers.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{s:.1f}" fill="{c}" opacity="{.45 + .5 * t:.2f}"/>')
    if t > .45 and rng.random() < .5:
      flowers.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{s * .35:.1f}" fill="#FFC23D"/>')
  grass = []
  for _ in range(420):
    t = rng.random() ** .7
    y = 560 + t * (H - 560); x = rng.uniform(0, W); h = 6 + t * 40
    grass.append(f'<path d="M{x:.0f},{y:.0f} q{rng.uniform(-6, 6):.0f},{-h / 2:.0f} {rng.uniform(-10, 10):.0f},{-h:.0f}" stroke="{mix("#2E5A26", "#7FAF4A", rng.random())}" stroke-width="{1 + t * 2.4:.1f}" fill="none" stroke-linecap="round" opacity=".8"/>')
  body.append("".join(grass) + "".join(flowers))
  body.append(f'<ellipse cx="{SX}" cy="600" rx="520" ry="90" fill="#FFC27E" opacity=".35" filter="url(#g30)"/>')
  # Árvore com colmeia à esquerda
  tree = ('<path d="M120,1000 C140,820 150,640 118,460 L178,460 C186,600 204,800 240,1000 Z" fill="#2A1C14"/>'
          '<path d="M150,520 C230,470 330,430 420,420" stroke="#2A1C14" stroke-width="22" fill="none" stroke-linecap="round"/>'
          '<path d="M370,425 L372,470" stroke="#2A1C14" stroke-width="5"/>')
  canopy = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>' for x, y, r, c in ((40, 330, 190, "#1E3A24"), (220, 260, 170, "#24452B"), (380, 330, 140, "#1E3A24"), (130, 170, 150, "#2B5030"), (-60, 520, 140, "#1A3320")))
  hive = []
  for i in range(6):
    w = 44 - abs(i - 2.2) * 7
    hive.append(f'<ellipse cx="372" cy="{478 + i * 17}" rx="{w:.0f}" ry="11" fill="{["#E8A23A", "#C8801E"][i % 2]}"/>')
  hive.append('<ellipse cx="372" cy="540" rx="9" ry="7" fill="#2A1404"/>')
  body.append(f'<g opacity=".97">{canopy}{tree}{"".join(hive)}</g>')
  body.append(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
  render("jardim-fundo", "".join(body), "".join(defs), jpg=True)
  rays = "".join(f'<polygon points="{SX},{SY} {SX + 2000 * math.cos(math.radians(a - 2)):.0f},{SY + 2000 * math.sin(math.radians(a - 2)):.0f} {SX + 2000 * math.cos(math.radians(a + 2)):.0f},{SY + 2000 * math.sin(math.radians(a + 2)):.0f}" fill="#FFE2A8" opacity=".16"/>' for a in range(150, 390, 17))
  render("jardim-luz", f'<g filter="url(#r)">{rays}</g>', blur("r", 18), px=1280)
  fg = []
  for side in (0, 1):
    for _ in range(26):
      x = rng.uniform(-40, 260) if side == 0 else rng.uniform(W - 260, W + 40)
      h = rng.uniform(140, 320)
      fg.append(f'<path d="M{x:.0f},{H + 10} q{rng.uniform(-30, 30):.0f},{-h / 2:.0f} {rng.uniform(-70, 70):.0f},{-h:.0f} q{rng.uniform(-6, 6):.0f},{h / 2:.0f} {rng.uniform(16, 26):.0f},{h:.0f} Z" fill="{mix("#0F2A12", "#2F5A26", rng.random())}"/>')
  for cx, cy, r, c in ((180, 900, 46, "#FF8DB8"), (1450, 930, 54, "#FFE07A"), (1330, 990, 40, "#FFFFFF")):
    pet = "".join(f'<ellipse cx="{cx + r * .7 * math.cos(a):.0f}" cy="{cy + r * .7 * math.sin(a):.0f}" rx="{r * .55:.0f}" ry="{r * .32:.0f}" transform="rotate({math.degrees(a):.0f} {cx + r * .7 * math.cos(a):.0f} {cy + r * .7 * math.sin(a):.0f})" fill="{c}"/>' for a in [i * math.pi / 4 for i in range(8)])
    fg.append(f'<g filter="url(#b8)" opacity=".9">{pet}<circle cx="{cx}" cy="{cy}" r="{r * .35:.0f}" fill="#FFB020"/></g>')
  for _ in range(10):
    fg.append(f'<circle cx="{rng.uniform(0, W):.0f}" cy="{rng.uniform(80, 980):.0f}" r="{rng.uniform(8, 24):.0f}" fill="{rng.choice(["#FFE2A8", "#FFFFFF", "#FFB3DA"])}" opacity="{rng.uniform(.12, .3):.2f}" filter="url(#b14)"/>')
  render("jardim-frente", f'<g filter="url(#b6)">{"".join(fg[:52])}</g>' + "".join(fg[52:]), blur("b6", 6) + blur("b8", 8) + blur("b14", 14), px=1600)


def noite():
  rng = random.Random(13)
  defs = [blur("g2", 2), blur("g6", 6), blur("g30", 30), blur("g80", 80, 90),
          '<radialGradient id="lua"><stop offset="0" stop-color="#DDE6FF" stop-opacity=".55"/><stop offset="1" stop-color="#7C93FF" stop-opacity="0"/></radialGradient>',
          '<radialGradient id="vig" cx=".5" cy=".45" r=".78"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>',
          '<linearGradient id="nevoa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7C93FF" stop-opacity="0"/><stop offset=".5" stop-color="#8EA2FF" stop-opacity=".32"/><stop offset="1" stop-color="#7C93FF" stop-opacity="0"/></linearGradient>']
  body = []
  sky_ground(defs, body, [(0, "#04061A"), (.4, "#0D1440"), (.7, "#1E2A6A"), (1, "#2C3A7A")], [(0, "#0E1A2C"), (1, "#03070D")], 540)
  # Via láctea
  body.append('<ellipse cx="700" cy="260" rx="900" ry="120" transform="rotate(-18 700 260)" fill="#6A7CFF" opacity=".18" filter="url(#g80)"/>')
  stars = []
  for _ in range(520):
    x, y = rng.uniform(0, W), rng.uniform(0, 560)
    d = abs((y - 260) * math.cos(math.radians(18)) + (x - 700) * math.sin(math.radians(18)))
    if d > 160 and rng.random() < .6: continue
    stars.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rng.choice([.6, .8, 1, 1.3, 1.8])}" fill="{rng.choice(["#FFFFFF", "#DDE6FF", "#FFF2C8"])}" opacity="{rng.uniform(.35, 1):.2f}"/>')
  body.append("".join(stars))
  MX, MY = 1240, 190
  body.append(f'<circle cx="{MX}" cy="{MY}" r="300" fill="url(#lua)"/>')
  body.append(f'<circle cx="{MX}" cy="{MY}" r="74" fill="#F2F5FF"/>')
  for dx, dy, r in ((-22, -14, 14), (18, 10, 10), (-6, 28, 8), (26, -24, 7)):
    body.append(f'<circle cx="{MX + dx}" cy="{MY + dy}" r="{r}" fill="#C9D3F5" opacity=".55"/>')
  body.append(ridge(rng, 470, 170, 90, "#1B2558", .95, 'filter="url(#g2)"'))
  body.append(ridge(rng, 520, 110, 120, "#131B44"))
  # Colmeia ao longe: janelas de favo acesas num morro
  city = []
  for i in range(70):
    x = 260 + rng.gauss(0, 70); y = 470 + abs(rng.gauss(0, 28))
    c = hexcell(x, y, rng.uniform(3, 6))
    city.append(f'<polygon points="{pts(c)}" fill="{rng.choice(["#FFC23D", "#FFDB22", "#FFB020"])}" opacity="{rng.uniform(.5, 1):.2f}"/>')
  body.append(f'<ellipse cx="260" cy="480" rx="160" ry="60" fill="#FFB020" opacity=".25" filter="url(#g30)"/><g filter="url(#g2)">{"".join(city)}</g>{"".join(city)}')
  body.append(f'<rect y="440" width="{W}" height="200" fill="url(#nevoa)"/>')
  body.append(ridge(rng, 566, 30, 140, "url(#chao)"))
  # Linhas de favo no chão, em perspectiva, bem leves
  lines = []
  for a, b, cell, inner in plane_cells("floor", .5, (-6, 6), (1.0, 6.0), rng):
    poly = [proj(x, 1, max(.95, min(6, z))) for x, z in cell]
    if min(y for _, y in poly) < 575: continue
    t = (b - 1) / 5
    lines.append(f'<polygon points="{pts(poly)}" fill="none" stroke="#5CC8FF" stroke-width="{1.2 * (1 - t) + .4:.1f}" opacity="{.16 * (1 - t) + .03:.2f}"/>')
  body.append("".join(lines))
  body.append(f'<ellipse cx="{MX - 300}" cy="720" rx="600" ry="120" fill="#7C93FF" opacity=".12" filter="url(#g30)"/>')
  body.append(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
  render("noite-fundo", "".join(body), "".join(defs), jpg=True)
  render("noite-luz", f'<polygon points="{MX - 60},{MY} {MX + 60},{MY} 700,1000 300,1000" fill="#B8C6FF" opacity=".16" filter="url(#r)"/>', blur("r", 40), px=1280)
  fg = []
  for side in (0, 1):
    for _ in range(30):
      x = rng.uniform(-40, 300) if side == 0 else rng.uniform(W - 300, W + 40)
      h = rng.uniform(100, 300)
      fg.append(f'<path d="M{x:.0f},{H + 10} q{rng.uniform(-30, 30):.0f},{-h / 2:.0f} {rng.uniform(-60, 60):.0f},{-h:.0f} q{rng.uniform(-6, 6):.0f},{h / 2:.0f} {rng.uniform(14, 22):.0f},{h:.0f} Z" fill="#02050A"/>')
  bok = "".join(f'<circle cx="{rng.uniform(0, W):.0f}" cy="{rng.uniform(560, 990):.0f}" r="{rng.uniform(6, 18):.0f}" fill="#E8FF7A" opacity="{rng.uniform(.15, .4):.2f}" filter="url(#b10)"/>' for _ in range(12))
  render("noite-frente", f'<g filter="url(#b4)">{"".join(fg)}</g>{bok}', blur("b4", 4) + blur("b10", 10), px=1600)


def vidro():
  rng = random.Random(4)
  defs = [blur("g6", 6), blur("g20", 20), blur("g70", 70, 90),
          '<linearGradient id="painel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".55"/><stop offset="1" stop-color="#FFFFFF" stop-opacity=".18"/></linearGradient>',
          '<linearGradient id="reflexo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".5"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>',
          '<radialGradient id="vig" cx=".5" cy=".45" r=".8"><stop offset=".6" stop-color="#2A3A80" stop-opacity="0"/><stop offset="1" stop-color="#2A3A80" stop-opacity=".18"/></radialGradient>']
  body = []
  sky_ground(defs, body, [(0, "#E9ECFA"), (.5, "#F4F2FB"), (1, "#FDF7F0")], [(0, "#EEF1FA"), (1, "#D9DFF2")], 520)
  for cx, cy, rx, ry, c in ((300, 260, 420, 300, "#B9A3FF"), (1300, 240, 460, 320, "#8FE3FF"), (820, 420, 380, 200, "#FFC9A0"), (560, 120, 260, 160, "#FFB3DA")):
    body.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{c}" opacity=".75" filter="url(#g70)"/>')
  # Painéis de vidro na parede do fundo
  for i in range(7):
    x = 120 + i * 200
    body.append(f'<rect x="{x}" y="60" width="170" height="460" rx="26" fill="url(#painel)" stroke="#FFFFFF" stroke-opacity=".9" stroke-width="2"/>')
    body.append(f'<rect x="{x + 16}" y="76" width="18" height="420" rx="9" fill="#FFFFFF" opacity=".45"/>')
  body.append(f'<rect y="520" width="{W}" height="{H - 520}" fill="url(#chao)"/>')
  # Reflexo dos painéis no chão
  for i in range(7):
    x = 120 + i * 200
    body.append(f'<rect x="{x}" y="524" width="170" height="220" rx="20" fill="url(#reflexo)" opacity=".55" filter="url(#g6)"/>')
  lines = []
  for a, b, cell, inner in plane_cells("floor", .55, (-6, 6), (1.0, 6.0), rng):
    poly = [proj(x, 1, max(.95, min(6, z))) for x, z in cell]
    if min(y for _, y in poly) < 528: continue
    t = (b - 1) / 5
    lines.append(f'<polygon points="{pts(poly)}" fill="none" stroke="#FFFFFF" stroke-width="{2 * (1 - t) + .6:.1f}" opacity="{.8 * (1 - t) + .2:.2f}"/>')
  body.append("".join(lines))
  body.append(f'<rect y="512" width="{W}" height="16" fill="#FFFFFF" opacity=".8" filter="url(#g6)"/>')
  # Hexágonos de vidro flutuando
  for _ in range(9):
    cx, cy, r = rng.uniform(80, W - 80), rng.uniform(90, 420), rng.uniform(18, 46)
    c = hexcell(cx, cy, r)
    body.append(f'<polygon points="{pts(c)}" fill="#FFFFFF" fill-opacity=".35" stroke="#FFFFFF" stroke-width="2"/>')
  body.append(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
  render("vidro-fundo", "".join(body), "".join(defs), jpg=True)
  rays = "".join(f'<polygon points="{x},-40 {x + w},-40 {x + w + 700},{H} {x + 700},{H}" fill="#FFFFFF" opacity="{o}"/>' for x, w, o in ((-100, 120, .5), (140, 70, .4), (330, 160, .35), (620, 60, .4)))
  render("vidro-luz", f'<g filter="url(#r)">{rays}</g>', blur("r", 30), px=1280)
  fg = []
  for cx, cy, r, c in ((60, 960, 170, "#B9A3FF"), (1560, 980, 190, "#8FE3FF"), (1500, 40, 120, "#FFC9A0")):
    h = hexcell(cx, cy, r)
    fg.append(f'<g filter="url(#b12)"><polygon points="{pts(h)}" fill="#FFFFFF" fill-opacity=".35" stroke="{c}" stroke-width="18" stroke-opacity=".8"/></g>')
  render("vidro-frente", "".join(fg), blur("b12", 12), px=1600)


# ---------- postos (onde cada abelha trabalha) ----------
PB = (240, 170)      # caixa do posto
TOP = (120, 52, 104, 40)   # centro e raios da face de cima


def hexface(cx, cy, rx, ry): return [(cx + rx, cy), (cx + rx / 2, cy + ry), (cx - rx / 2, cy + ry), (cx - rx, cy), (cx - rx / 2, cy - ry), (cx + rx / 2, cy - ry)]


def pod(name, top, inner, sides, rim, extra=""):
  cx, cy, rx, ry = TOP
  t = hexface(cx, cy, rx, ry)
  hh = 58
  sh = f'<ellipse cx="{cx}" cy="{cy + ry + hh + 6}" rx="{rx * 1.05}" ry="20" fill="#000" opacity=".38" filter="url(#s)"/>'
  faces = [(t[0], t[1], sides[0]), (t[1], t[2], sides[1]), (t[2], t[3], sides[2])]
  body = sh
  for a, b, col in faces:
    body += f'<polygon points="{pts([a, b, (b[0], b[1] + hh), (a[0], a[1] + hh)])}" fill="{col}"/>'
  for a, b in ((t[1], t[2]), (t[0], t[1]), (t[2], t[3])):
    body += f'<line x1="{b[0]:.1f}" y1="{b[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1] + hh:.1f}" stroke="{rim}" stroke-opacity=".5" stroke-width="1.5"/>'
  body += f'<polygon points="{pts(t)}" fill="{top}" stroke="{rim}" stroke-width="3"/>'
  body += f'<polygon points="{pts(hexface(cx, cy, rx * .78, ry * .78))}" fill="url(#in)"/>'
  body += extra
  render(name, body, blur("s", 6) + inner, px=PB[0] * 2, vb=PB)


def postos():
  pod("posto-colmeia", "#D9982E",
      '<radialGradient id="in" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#FFE7A0"/><stop offset=".5" stop-color="#FFB020"/><stop offset="1" stop-color="#8A4A00"/></radialGradient>',
      ["#A8650F", "#C98420", "#7A4708"], "#FFD36B")
  pod("posto-noite", "#2E3866",
      '<radialGradient id="in" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#3A4A8A"/><stop offset="1" stop-color="#0E1430"/></radialGradient>',
      ["#1E2648", "#2A3462", "#141A36"], "#8EA2FF")
  pod("posto-vidro", "#FFFFFF",
      '<radialGradient id="in" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE3F7"/></radialGradient>',
      ["#E6EBF8", "#F6F8FE", "#D4DBF0"], "#FFFFFF")
  # Flor (Jardim): caule, folhas e a flor vista um pouco de cima
  cx, cy = 120, 58
  b = f'<ellipse cx="120" cy="164" rx="70" ry="10" fill="#000" opacity=".3" filter="url(#s)"/>'
  b += '<path d="M120,165 C112,140 128,110 120,80" stroke="#2F6A2A" stroke-width="7" fill="none" stroke-linecap="round"/>'
  b += '<path d="M118,140 C92,128 76,132 64,146 C88,152 106,150 118,140 Z" fill="#3E8A34"/><path d="M122,122 C148,108 166,112 178,124 C156,132 136,132 122,122 Z" fill="#4C9C3E"/>'
  pet = []
  for i in range(12):
    a = i * math.pi / 6 + .13
    # pétala no plano da flor, projetada (achatada em y)
    ps = []
    for k in range(17):
      u = k / 16 * 2 * math.pi
      r_ = 52 + 40 * math.cos(u)
      w_ = 17 * math.sin(u)
      x3 = r_ * math.cos(a) - w_ * math.sin(a)
      z3 = r_ * math.sin(a) + w_ * math.cos(a)
      ps.append((cx + x3, cy + z3 * .42))
    depth = math.sin(a)
    col = mix("#FF9EC4", "#E8558F", .5 - .5 * depth) if i % 2 else mix("#FFC2DA", "#F06CA0", .5 - .5 * depth)
    pet.append((depth, f'<polygon points="{pts(ps)}" fill="{col}" stroke="#C8457E" stroke-width=".8"/>'))
  pet = "".join(p for _, p in sorted(pet))
  b += pet
  b += f'<ellipse cx="{cx}" cy="{cy}" rx="38" ry="16" fill="url(#in)"/>'
  rng = random.Random(2)
  b += "".join(f'<circle cx="{cx + rng.uniform(-28, 28):.0f}" cy="{cy + rng.uniform(-10, 10):.0f}" r="1.4" fill="#7A3E00" opacity=".6"/>' for _ in range(40))
  render("posto-jardim", b, blur("s", 6) + '<radialGradient id="in" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#FFE07A"/><stop offset="1" stop-color="#E08A10"/></radialGradient>', px=PB[0] * 2, vb=PB)
  # Luz do status (máscara): contorno da face de cima, com brilho
  cx, cy, rx, ry = TOP
  t = pts(hexface(cx, cy, rx, ry))
  open(f"{OUT}/posto-luz.svg", "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 170" width="240" height="170"><defs>{blur("b", 4)}</defs><polygon points="{t}" fill="none" stroke="#fff" stroke-width="6" filter="url(#b)"/><polygon points="{t}" fill="none" stroke="#fff" stroke-width="2"/></svg>')
  e = f'cx="120" cy="58" rx="42" ry="18"'
  open(f"{OUT}/flor-luz.svg", "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 170" width="240" height="170"><defs>{blur("b", 4)}</defs><ellipse {e} fill="none" stroke="#fff" stroke-width="6" filter="url(#b)"/><ellipse {e} fill="none" stroke="#fff" stroke-width="2"/></svg>')
  # Portão "precisa de você": anel grande de luz
  open(f"{OUT}/chamado.svg", "w").write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120" width="300" height="120"><defs>' + blur("b", 8) + '</defs><ellipse cx="150" cy="60" rx="130" ry="40" fill="none" stroke="#fff" stroke-width="10" filter="url(#b)"/><ellipse cx="150" cy="60" rx="130" ry="40" fill="none" stroke="#fff" stroke-width="2.5"/><ellipse cx="150" cy="60" rx="96" ry="28" fill="#fff" opacity=".18" filter="url(#b)"/></svg>')
  for name, color in (("ponto-colmeia", "#FFC23D"), ("ponto-jardim", "#FFE2A8"), ("ponto-noite", "#E8FF7A"), ("ponto-vidro", "#FFFFFF")):
    ponto(name, color)


SCENES = {"colmeia": colmeia, "jardim": jardim, "noite": noite, "vidro": vidro, "postos": postos}
if __name__ == "__main__":
  os.makedirs(OUT, exist_ok=True)
  for k, f in SCENES.items():
    if not ONLY or k in ONLY: f()
