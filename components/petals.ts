/** A burst of the sky's petals, for moments worth it: a payment settled, a group made, an expense added. */
export function petals(from: { x: number; y: number }, count = 26, spread = 1) {
  if (typeof document === "undefined" || !document.body.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:65";
  const colors = ["#ffc81a", "#ef3a2c", "#2f55ff", "#9cc0f5", "#111"];
  let last = 0;
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span"), size = 9 + Math.random() * 11;
    p.style.cssText = `position:absolute;left:${from.x}px;top:${from.y}px;width:${size}px;height:${size * 0.64}px;border-radius:50%;background:${colors[i % colors.length]};will-change:transform`;
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.3, far = (110 + Math.random() * 190) * spread, x = Math.cos(a) * far, y = Math.sin(a) * far, turn = (Math.random() - 0.5) * 900, time = 1100 + Math.random() * 900;
    last = Math.max(last, time);
    p.animate([
      { transform: "translate(-50%,-50%) scale(.2)", opacity: 1, easing: "cubic-bezier(.1,.8,.3,1)" },
      { transform: `translate(calc(-50% + ${x}px),calc(-50% + ${y}px)) rotate(${turn * 0.6}deg) scale(1)`, opacity: 1, offset: 0.38, easing: "cubic-bezier(.5,0,.8,.6)" },
      { transform: `translate(calc(-50% + ${x * 1.25}px),calc(-50% + ${y + 380 * spread}px)) rotate(${turn}deg) scale(.9)`, opacity: 0 },
    ], { duration: time, fill: "both" });
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), last + 80);
}
export const centre = (y = 0.42) => ({ x: innerWidth / 2, y: innerHeight * y });
