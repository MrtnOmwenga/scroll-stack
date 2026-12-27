// Android's reported keyboard height is sometimes a little short (Samsung keyboard with its bottom bar), so the box at
// the bottom ended up half behind the keyboard (his screenshot, 27 Dec). After lifting by the reported height, measure
// where the box really is and lift by the rest.
type Box = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };

export function fitAbove(box: Box | null, kbTop: number, base: number, set: (lift: number) => void) {
  setTimeout(() => {
    box?.measureInWindow((_x, y, _w, h) => {
      const over = y + h - kbTop;
      if (over > 0 && over < 160) set(base + over + 6);
    });
  }, 250);
}
