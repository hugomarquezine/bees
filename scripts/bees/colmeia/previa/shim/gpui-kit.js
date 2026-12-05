// Prévia no navegador: um pedaço do gpui-kit do Bees, só o que o mod Colmeia usa,
// para rodar o mesmo main.js numa página. Loops seguem a mesma conta do app
// (vai e volta em `period`, opacidade limitada a 0..1, um relógio para todos).
const ease = {
  linear: (x) => x,
  "ease-in": (x) => x * x * x,
  "ease-out": (x) => 1 - (1 - x) ** 3,
  "ease-in-out": (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
};
export const live = { loops: [], frames: [], missing: new Set() };
function tick() {
  const now = performance.now();
  for (const l of live.loops) {
    const phase = (now % l.period) / l.period;
    const x = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    let v = l.from + (l.to - l.from) * (ease[l.easing] || ease["ease-in-out"])(x);
    if (l.prop === "opacity") l.node.style.opacity = String(Math.min(1, Math.max(0, v)));
    else l.node.style[l.prop] = v + "px";
  }
  for (const f of live.frames) f.node.textContent = f.list[Math.floor(now / f.ms) % f.list.length];
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

const src = (p) => "./" + p;
class El {
  constructor(kind, path) { this.kind = kind; this.path = path; this.s = {}; this.kids = []; this.on = {}; this.loops = []; }
  _(k, v) { this.s[k] = v; return this; }
  absolute() { return this._("position", "absolute"); }
  relative() { return this._("position", "relative"); }
  left(v) { return this._("left", v + "px"); }
  top(v) { return this._("top", v + "px"); }
  right(v) { return this._("right", v + "px"); }
  bottom(v) { return this._("bottom", v + "px"); }
  w(v) { return this._("width", v + "px"); }
  h(v) { return this._("height", v + "px"); }
  min_w(v) { return this._("minWidth", v + "px"); }
  min_h(v) { return this._("minHeight", v + "px"); }
  max_w(v) { return this._("maxWidth", v + "px"); }
  size_full() { this.s.width = "100%"; this.s.height = "100%"; return this; }
  inset_0() { Object.assign(this.s, { left: 0, top: 0, right: 0, bottom: 0 }); return this; }
  p(v) { return this._("padding", v + "px"); }
  px(v) { this.s.paddingLeft = this.s.paddingRight = v + "px"; return this; }
  py(v) { this.s.paddingTop = this.s.paddingBottom = v + "px"; return this; }
  mt(v) { return this._("marginTop", v + "px"); }
  gap(v) { return this._("gap", v + "px"); }
  flex() { return this._("display", "flex"); }
  flex_row() { return this._("flexDirection", "row"); }
  flex_col() { return this._("flexDirection", "column"); }
  flex_wrap() { return this._("flexWrap", "wrap"); }
  flex_1() { return this._("flex", "1 1 0%"); }
  flex_none() { return this._("flex", "none"); }
  items_center() { return this._("alignItems", "center"); }
  justify_center() { return this._("justifyContent", "center"); }
  rounded(v) { return this._("borderRadius", v + "px"); }
  rounded_full() { return this._("borderRadius", "9999px"); }
  bg(c) { return this._("background", c); }
  border_1() { this.s.borderWidth = "1px"; this.s.borderStyle = "solid"; return this; }
  border_2() { this.s.borderWidth = "2px"; this.s.borderStyle = "solid"; return this; }
  border_color(c) { return this._("borderColor", c); }
  text_size(v) { return this._("fontSize", v + "px"); }
  text_color(c) { return this._("color", c); }
  font_semibold() { return this._("fontWeight", 600); }
  font_bold() { return this._("fontWeight", 700); }
  font_extrabold() { return this._("fontWeight", 800); }
  truncate() { Object.assign(this.s, { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }); return this; }
  opacity(v) { return this._("opacity", v); }
  overflow_hidden() { return this._("overflow", "hidden"); }
  overflow_y_scrollbar() { return this._("overflowY", "auto"); }
  cursor_pointer() { return this._("cursor", "pointer"); }
  id(v) { this.ident = v; return this; }
  track_focus() { return this; }
  tooltip(t) { this.title = t; return this; }
  transition() { return this; } // só anima mudanças de status; a prévia não muda status
  when(c, f) { return c ? f(this) : this; }
  child(c) { if (c != null && c !== false) this.kids.push(c); return this; }
  children(list) { for (const c of list) this.child(c); return this; }
  loop(prop, p) { this.loops.push({ prop, from: p.from, to: p.to, period: Math.max(100, p.period ?? 1000), easing: p.easing ?? "ease-in-out" }); return this; }
  frames(list, ms) { this.fr = { list, ms }; return this; }
  spin(ms) { this.spinMs = Math.max(100, ms); return this; }
  hover(f) { const h = {}; const proxy = { bg: (c) => (h.background = c, proxy), opacity: (v) => (h.opacity = v, proxy) }; f(proxy); this.hov = h; return this; }
  on_click(f) { this.on.click = f; return this; }
  on_size_change(f) { this.on.size = f; return this; }
  on_key_down(f) { this.on.key = f; return this; }
  build(cx) {
    let n;
    if (this.kind === "img") { n = document.createElement("img"); n.src = src(this.path); n.alt = ""; n.style.objectFit = "contain"; n.draggable = false; }
    else if (this.kind === "svg") {
      n = document.createElement("div");
      const u = `url(${src(this.path)})`;
      Object.assign(n.style, { webkitMaskImage: u, maskImage: u, webkitMaskSize: "100% 100%", maskSize: "100% 100%", webkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", background: "currentColor" });
    } else n = document.createElement("div");
    n.style.position = "relative";
    Object.assign(n.style, this.s);
    if (this.title) n.title = this.title;
    if (this.ident) n.dataset.id = this.ident;
    for (const l of this.loops) live.loops.push({ ...l, node: n });
    if (this.fr) live.frames.push({ ...this.fr, node: n });
    if (this.spinMs) {
      if (!document.getElementById("bees-spin")) { const st = document.createElement("style"); st.id = "bees-spin"; st.textContent = "@keyframes bees-spin{to{transform:rotate(360deg)}}"; document.head.append(st); }
      n.style.animation = `bees-spin ${this.spinMs}ms linear infinite`;
    }
    if (this.hov) {
      const before = {}; for (const k in this.hov) before[k] = n.style[k];
      n.addEventListener("mouseenter", () => Object.assign(n.style, this.hov));
      n.addEventListener("mouseleave", () => Object.assign(n.style, before));
    }
    if (this.on.click) n.addEventListener("click", (e) => { e.stopPropagation(); this.on.click(e, cx); });
    if (this.on.size) { const f = this.on.size; new ResizeObserver(([e]) => f({ width: e.contentRect.width, height: e.contentRect.height }, cx)).observe(n); }
    if (this.on.key) { const f = this.on.key; cx.keyHandler = (e) => f(e, cx); }
    for (const k of this.kids) n.append(typeof k === "object" ? k.build(cx) : document.createTextNode(String(k)));
    return n;
  }
}
export const div = () => new El("div");
export const image = (p) => new El("img", p);
export const svg = (p) => new El("svg", p);
export class View {}
