# Gera a arte da abelha orb do Bees (camadas PNG/SVG) em OUT.
import colorsys, math, os, subprocess, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
os.makedirs(OUT, exist_ok=True)

CX, CY, R = 100.0, 110.0, 60.0          # caixa de 200 unidades; centro e raio da casca
RC = R * 0.83                          # núcleo
PAL = {
  "mel":     ["#FFE9A3", "#FFC23D", "#E88A06", "#3D1F00", "#F2A20C", "#FFB020"],
  "ambar":   ["#FFB36B", "#FF7A3D", "#E0461F", "#5A1405", "#C2321A", "#FF5A2A"],
  "ciano":   ["#2BE6FA", "#1F7BFF", "#1A22E8", "#070C7A", "#2A1BFF", "#1060FF"],
  "violeta": ["#D2B6FF", "#9B6BFF", "#5B2EE6", "#1C0866", "#7B2BFF", "#6A3DF0"],
  "menta":   ["#8CFFDA", "#1FD69B", "#0E9471", "#03301F", "#12B486", "#1FBF8A"],
  "rosa":    ["#FFB3DA", "#FF5FA8", "#D42A72", "#4A0723", "#E6338B", "#FF4F98"],
}
def hx(c): return tuple(int(c[i:i+2], 16) / 255 for i in (1, 3, 5))
def tohex(t): return "#%02X%02X%02X" % tuple(round(max(0, min(1, v)) * 255) for v in t)
def sleepy(c):
  h, l, s = colorsys.rgb_to_hls(*hx(c)); return tohex(colorsys.hls_to_rgb(h, min(1, l * 0.9 + 0.12), s * 0.3))
PAL["sono"] = [sleepy(c) for c in PAL["mel"]]

def write(name, body, vb, size):
  """vb = (x, y, w, h) em unidades; size = largura em px do PNG (None = deixa SVG)."""
  x, y, w, h = vb
  svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}">{body}</svg>'
  if size is None:
    open(f"{OUT}/{name}.svg", "w").write(svg); return
  tmp = f"/tmp/orb-{name}.svg"; open(tmp, "w").write(svg)
  subprocess.run([os.path.expanduser("~/.cargo/bin/resvg"), "-w", str(size), tmp, f"{OUT}/{name}.png"], check=True)

def blur(i, sd, pad="60%"): return f'<filter id="{i}" x="-{pad}" y="-{pad}" width="{100+2*int(pad[:-1])}%" height="{100+2*int(pad[:-1])}%"><feGaussianBlur stdDeviation="{sd}"/></filter>'

# Retângulos das camadas (unidades da caixa de 200): o JS usa os mesmos.
RECT = {
  "sombra": (40, 172, 120, 28),
  "glow": (0, 70, 200, 130),
  "asas": (6, 14, 188, 70),
  "antenas": (56, 8, 88, 64),
  "casca": (CX - R - 14, CY - R - 10, 2 * R + 28, 2 * R + 28),
  "nucleo": (CX - RC - 8, CY - RC - 8, 2 * RC + 16, 2 * RC + 16),
  "aro": (CX - R - 2, CY - R - 2, 2 * R + 4, 2 * R + 4),
  "reflexo": (CX - R, CY - R, 2 * R, 2 * R),
  "rosto": (CX - 33, CY - 21 + 4, 66, 44),
}

# 1. sombra no chão
x, y, w, h = RECT["sombra"]
write("orb-sombra", f'<defs>{blur("b",3)}<radialGradient id="g"><stop offset="0" stop-color="rgb(12,22,80)" stop-opacity=".38"/><stop offset="1" stop-color="rgb(12,22,80)" stop-opacity="0"/></radialGradient></defs>'
      f'<ellipse cx="100" cy="186" rx="40" ry="7" fill="url(#g)" filter="url(#b)"/>', RECT["sombra"], 180)

# 2. brilho embaixo, por paleta
for p, c in PAL.items():
  write(f"orb-glow-{p}", f'<defs>{blur("b",10)}<radialGradient id="g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{c[1]}" stop-opacity=".42"/><stop offset=".55" stop-color="{c[2]}" stop-opacity=".16"/><stop offset="1" stop-color="{c[2]}" stop-opacity="0"/></radialGradient></defs>'
        f'<ellipse cx="100" cy="148" rx="82" ry="44" fill="url(#g)" filter="url(#b)"/>', RECT["glow"], 200)

# 3. asas de vidro (atrás da casca), presas no alto da esfera
def wing(side):
  s = 1 if side > 0 else -1
  def P(px, py):
    px, py = 16 + (px - 14) * .72, 70 + (py - 70) * .72
    return f"{CX + s*px:.1f},{py:.1f}"
  fore = f'M{P(14,70)} C{P(30,44)} {P(62,14)} {P(84,20)} C{P(98,24)} {P(88,44)} {P(60,58)} C{P(42,66)} {P(26,72)} {P(14,70)}Z'
  hind = f'M{P(18,74)} C{P(40,64)} {P(70,56)} {P(80,64)} C{P(88,72)} {P(64,82)} {P(42,82)} C{P(30,82)} {P(22,80)} {P(18,74)}Z'
  vein = f'M{P(16,70)} C{P(36,52)} {P(58,32)} {P(80,24)} M{P(30,62)} C{P(46,52)} {P(62,44)} {P(76,40)} M{P(22,76)} C{P(42,72)} {P(60,68)} {P(76,66)}'
  return fore, hind, vein
body = ['<defs>', blur("b", 1.6), blur("soft", 4),
        '<linearGradient id="vid" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".72"/><stop offset=".6" stop-color="#E9EEFF" stop-opacity=".42"/><stop offset="1" stop-color="#DCE6FF" stop-opacity=".3"/></linearGradient>',
        '<linearGradient id="iri" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9FE8FF"/><stop offset=".45" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFB8E2"/></linearGradient>',
        '</defs>']
for side in (-1, 1):
  fore, hind, vein = wing(side)
  for d, op in ((hind, .85), (fore, 1)):
    body.append(f'<path d="{d}" fill="#C8D2F5" opacity=".45" filter="url(#soft)"/>')
    body.append(f'<path d="{d}" fill="url(#vid)" opacity="{op}"/>')
    body.append(f'<path d="{d}" fill="none" stroke="url(#iri)" stroke-width="2.4" opacity=".55" filter="url(#b)"/>')
    body.append(f'<path d="{d}" fill="none" stroke="#FFFFFF" stroke-width=".9" opacity=".95"/>')
  body.append(f'<path d="{vein}" fill="none" stroke="#FFFFFF" stroke-width=".6" opacity=".7" stroke-linecap="round"/>')
write("orb-asas", "".join(body), RECT["asas"], 470)

# 4. antenas, ponta brilhando na cor da paleta
for p, c in PAL.items():
  b = ['<defs>', blur("b", 2.2), '</defs>']
  for s in (-1, 1):
    x0, x1, x2 = CX + s * 12, CX + s * 20, CX + s * 30
    b.append(f'<path d="M{x0},66 C{x0 + s*2},44 {x1},28 {x2},18" fill="none" stroke="#1A120B" stroke-width="2.1" stroke-linecap="round" opacity=".9"/>')
    b.append(f'<path d="M{x0 + s*.6},64 C{x0 + s*2.4},44 {x1+ s*.2},29 {x2 - s*.4},19.5" fill="none" stroke="#FFFFFF" stroke-width=".55" stroke-linecap="round" opacity=".45"/>')
    b.append(f'<circle cx="{x2}" cy="18" r="7" fill="{c[1]}" opacity=".75" filter="url(#b)"/>')
    b.append(f'<circle cx="{x2}" cy="18" r="3.6" fill="{c[0]}"/>')
    b.append(f'<circle cx="{x2 - .9}" cy="16.9" r="1.2" fill="#FFFFFF"/>')
  write(f"orb-antenas-{p}", "".join(b), RECT["antenas"], 220)

# 5. casca de vidro leitoso, duas versões da borda líquida
for k, seed in (("a", 3), ("b", 11)):
  b = ['<defs>', blur("sh", 6), blur("in", 5),
       f'<filter id="liq" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.024" numOctaves="2" seed="{seed}"/><feDisplacementMap in="SourceGraphic" scale="4" xChannelSelector="R" yChannelSelector="G"/></filter>',
       '<radialGradient id="f" cx=".44" cy=".34" r=".7"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#EEF2FB"/><stop offset=".9" stop-color="#D3DBF3"/><stop offset="1" stop-color="#C4CDF0"/></radialGradient>',
       f'<clipPath id="c"><circle cx="{CX}" cy="{CY}" r="{R}"/></clipPath>',
       '</defs><g filter="url(#liq)">',
       f'<ellipse cx="{CX}" cy="{CY + 10}" rx="{R*.92}" ry="{R*.9}" fill="rgb(12,22,80)" opacity=".28" filter="url(#sh)"/>',
       f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="url(#f)"/>',
       f'<g clip-path="url(#c)"><circle cx="{CX}" cy="{CY + 14}" r="{R}" fill="none" stroke="#9FB0E6" stroke-width="12" opacity=".55" filter="url(#in)"/>'
       f'<circle cx="{CX}" cy="{CY - 12}" r="{R}" fill="none" stroke="#FFFFFF" stroke-width="10" opacity=".9" filter="url(#in)"/></g>',
       f'<circle cx="{CX}" cy="{CY}" r="{R - .5}" fill="none" stroke="#FFFFFF" stroke-opacity=".85" stroke-width="1"/>',
       '</g>']
  write(f"orb-casca-{k}", "".join(b), RECT["casca"], 330)

# 6. núcleo: tinta líquida + listras de abelha, 3 quadros que se misturam
FRAMES = [
  # manchas A, B, C, D (cx, cy em fração do núcleo) e ondulação das listras
  dict(A=(.34, .26, 1.0), B=(.26, .52, 1.0), C=(.72, .74, 1.0), D=(.50, .86, 1.0), wob=0),
  dict(A=(.46, .30, 1.1), B=(.58, .30, 1.25), C=(.52, .58, 1.0), D=(.50, .74, 1.15), wob=1),
  dict(A=(.30, .38, 1.05), B=(.44, .62, 1.1), C=(.80, .50, .95), D=(.38, .80, 1.05), wob=-1),
]
def core(p, c, k, fr):
  d = 2 * RC; X = lambda f: CX - RC + f * d; Y = lambda f: CY - RC + f * d
  def blob(key, col, op, rx, ry):
    fx, fy, sc = fr[key]
    return f'<ellipse cx="{X(fx):.1f}" cy="{Y(fy):.1f}" rx="{rx*d/2*sc:.1f}" ry="{ry*d/2*sc:.1f}" fill="{col}" opacity="{op}" filter="url(#bl)"/>'
  w = fr["wob"] * 4
  def stripe(y0, bend, thick):
    return (f'<path d="M{CX - RC - 4},{CY + y0 + w*.5} Q{CX + w},{CY + y0 + bend - w} {CX + RC + 4},{CY + y0 - w*.5}" '
            f'fill="none" stroke="{c[3]}" stroke-width="{thick}" stroke-linecap="round" opacity=".78" filter="url(#st)"/>')
  b = ['<defs>', blur("bl", 5.5), blur("st", 1.7), blur("all", 1.4), blur("edge", 5),
       f'<radialGradient id="g" cx=".4" cy=".8" r=".85"><stop offset="0" stop-color="{c[3]}"/><stop offset=".34" stop-color="{c[2]}"/><stop offset=".62" stop-color="{c[1]}"/><stop offset="1" stop-color="{c[0]}"/></radialGradient>',
       f'<clipPath id="cl"><circle cx="{CX}" cy="{CY}" r="{RC}"/></clipPath></defs>',
       f'<circle cx="{CX}" cy="{CY}" r="{RC + 1}" fill="none" stroke="{c[0]}" stroke-width="7" opacity=".5" filter="url(#edge)"/>',
       '<g clip-path="url(#cl)"><g filter="url(#all)">',
       f'<rect x="{CX-RC-6}" y="{CY-RC-6}" width="{d+12}" height="{d+12}" fill="url(#g)"/>',
       blob("B", c[4], .85, .62, .62), blob("C", c[5], .8, .58, .5),
       stripe(-RC * .3, 14, 9), stripe(RC * .18, 17, 10),
       blob("A", c[0], .9, .86, .58), blob("D", c[3], .7, .56, .4),
       '</g>',
       f'<circle cx="{CX}" cy="{CY}" r="{RC}" fill="none" stroke="#04061A" stroke-width="12" opacity=".5" filter="url(#edge)"/>',
       f'<ellipse cx="{CX + 6}" cy="{CY + RC*.86}" rx="{RC*.5}" ry="{RC*.16}" fill="{c[1]}" opacity=".55" filter="url(#edge)"/>',
       '</g>']
  write(f"orb-nucleo-{p}-{k}", "".join(b), RECT["nucleo"], 190)
for p, c in PAL.items():
  for k, fr in enumerate(FRAMES): core(p, c, k, fr)

# 7. linhas finas internas (máscara, gira)
x, y, w, h = RECT["reflexo"]
ox, oy = x + .62 * w, y + .38 * h
rings = "".join(f'<circle cx="{ox:.1f}" cy="{oy:.1f}" r="{r:.1f}"/>' for r in [2.4 * i for i in range(2, 40)])
write("orb-linhas", f'<defs><radialGradient id="m" cx="{CX}" cy="{CY}" r="{RC}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
      f'<mask id="mk"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="url(#m)"/></mask></defs>'
      f'<g mask="url(#mk)" fill="none" stroke="#fff" stroke-width=".45">{rings}</g>', RECT["reflexo"], None)

# 8. aro de vidro (PNG) e faixas giratórias (máscaras)
write("orb-aro", f'<defs>{blur("b",1.1)}<radialGradient id="g" cx="{CX}" cy="{CY}" r="{R}" gradientUnits="userSpaceOnUse">'
      '<stop offset=".78" stop-color="#FFFFFF" stop-opacity="0"/><stop offset=".9" stop-color="#FAFBFF" stop-opacity=".55"/>'
      '<stop offset=".96" stop-color="#FFFFFF" stop-opacity=".95"/><stop offset="1" stop-color="#C4CDF0" stop-opacity=".9"/></radialGradient></defs>'
      f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="url(#g)" filter="url(#b)"/>', RECT["aro"], 260)
def arc_band(name, start, span, r0, r1, peak=1.0, seg=28):
  x, y, w, h = RECT["aro"]
  parts = [f'<defs><radialGradient id="g" cx="{CX}" cy="{CY}" r="{r1}" gradientUnits="userSpaceOnUse"><stop offset="{r0/r1:.3f}" stop-color="#fff" stop-opacity="0"/>'
           f'<stop offset="{(r0/r1+1)/2:.3f}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>']
  for i in range(seg):
    a0 = math.radians(start + span * i / seg); a1 = math.radians(start + span * (i + 1) / seg + .4)
    op = peak * math.sin(math.pi * (i + .5) / seg) ** 1.5
    pt = lambda r, a: f"{CX + r*math.cos(a):.2f},{CY + r*math.sin(a):.2f}"
    parts.append(f'<path d="M{pt(r0,a0)} L{pt(r1,a0)} A{r1},{r1} 0 0 1 {pt(r1,a1)} L{pt(r0,a1)} A{r0},{r0} 0 0 0 {pt(r0,a0)}Z" fill="url(#g)" opacity="{op:.3f}"/>')
  write(name, "".join(parts), RECT["aro"], None)
arc_band("orb-arco-1", 200, 110, R * .80, R + 1)
arc_band("orb-arco-2", 330, 80, R * .82, R + 1)
arc_band("orb-arco-3", 60, 95, R * .80, R + 1)
arc_band("orb-fio", 250, 140, R * .955, R + .8, seg=40)

# 9. reflexos especulares
x, y, w, h = RECT["reflexo"]
X = lambda f: x + f * w; Y = lambda f: y + f * h
write("orb-reflexo", f'<defs>{blur("b",3.2)}{blur("s",1.2)}</defs>'
      f'<ellipse cx="{X(.38)}" cy="{Y(.15)}" rx="{w*.22}" ry="{h*.085}" fill="#fff" opacity=".85" filter="url(#b)" transform="rotate(-14 {X(.38)} {Y(.15)})"/>'
      f'<circle cx="{X(.29)}" cy="{Y(.22)}" r="{w*.028}" fill="#fff" filter="url(#s)"/>'
      f'<ellipse cx="{X(.9)}" cy="{Y(.5)}" rx="{w*.018}" ry="{h*.13}" fill="#fff" opacity=".75" filter="url(#s)"/>'
      f'<ellipse cx="{X(.5)}" cy="{Y(.955)}" rx="{w*.22}" ry="{h*.012}" fill="rgb(12,22,80)" opacity=".35" filter="url(#s)"/>', RECT["reflexo"], 240)

# 10. rostos (traço branco com halo)
def face(name, inner):
  x, y, w, h = RECT["rosto"]
  sx = w / 100
  g = f'<g transform="translate({x},{y}) scale({sx})" stroke-linecap="round" stroke-linejoin="round">{inner}</g>'
  write(name, f'<defs>{blur("h",2.2)}</defs><g filter="url(#h)" opacity=".55" stroke="#fff" fill="#fff">{g}</g><g stroke="#fff" fill="#fff">{g}</g>', RECT["rosto"], 240)
def eyes(w=10, hgt=17, y=30, dy=0):
  return "".join(f'<rect x="{cx - w/2}" y="{y - hgt/2 + dy}" width="{w}" height="{hgt}" rx="{w/2}" stroke="none"/>' for cx in (30, 70))
def flat(y=30): return f'<path d="M25,{y} L35,{y} M65,{y} L75,{y}" fill="none" stroke-width="4.5"/>'
M = lambda d, sw=4.5: f'<path d="{d}" fill="none" stroke-width="{sw}"/>'
face("orb-rosto-parada", eyes() + M("M44,54 L56,54"))
face("orb-rosto-parada-pisca", flat() + M("M44,54 L56,54"))
face("orb-rosto-foco", eyes(9, 14, 32) + M("M20,15 L38,21 M80,15 L62,21") + M("M43,55 L57,55"))
face("orb-rosto-foco-pisca", flat(32) + M("M20,15 L38,21 M80,15 L62,21") + M("M43,55 L57,55"))
face("orb-rosto-aflito", eyes(11, 19, 28) + M("M20,12 L37,7 M80,12 L63,7") + M("M38,55 L44,50 L50,55 L56,50 L62,55", 4))
face("orb-rosto-aflito-pisca", flat(28) + M("M20,12 L37,7 M80,12 L63,7") + M("M38,55 L44,50 L50,55 L56,50 L62,55", 4))
face("orb-rosto-feliz", M("M22,33 Q30,22 38,33 M62,33 Q70,22 78,33") + M("M36,49 Q50,63 64,49"))
face("orb-rosto-dorme", M("M22,28 Q30,37 38,28 M62,28 Q70,37 78,28") + M("M45,54 L55,54"))

# 11. pedestal hexagonal (vidro) + anel de luz (máscara tingida pelo status)
def hexpts(cx, cy, rx, ry):
  return " ".join(f"{cx + rx*math.cos(math.radians(a)):.1f},{cy + ry*math.sin(math.radians(a)):.1f}" for a in range(0, 360, 60))
write("pedestal", f'<defs>{blur("b",2)}<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".26"/><stop offset="1" stop-color="#FFFFFF" stop-opacity=".06"/></linearGradient>'
      '<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>'
      f'<polygon points="{hexpts(100, 36, 88, 24)}" fill="url(#s)" transform="translate(0,10)"/>'
      f'<polygon points="{hexpts(100, 30, 86, 22)}" fill="url(#t)" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="1"/>'
      f'<polygon points="{hexpts(100, 30, 62, 15)}" fill="none" stroke="#FFFFFF" stroke-opacity=".12" stroke-width="1"/>', (0, 0, 200, 70), 400)
write("pedestal-luz", f'<defs>{blur("b",3)}</defs><polygon points="{hexpts(100, 30, 86, 22)}" fill="none" stroke="#fff" stroke-width="3" filter="url(#b)"/>'
      f'<polygon points="{hexpts(100, 30, 86, 22)}" fill="none" stroke="#fff" stroke-width="1.2"/>', (0, 0, 200, 70), None)
# onda de luz (máscara): anel suave
write("orb-onda", f'<defs><radialGradient id="g" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse"><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset=".92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
      '<circle cx="50" cy="50" r="50" fill="url(#g)"/>', (0, 0, 100, 100), None)
print("ok", len(os.listdir(OUT)))
import json; json.dump({k: v for k, v in RECT.items()}, open(f"{OUT}/../rect.json", "w"))
