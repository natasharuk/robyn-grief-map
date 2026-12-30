/* "Download my results": draws the map onto pages and saves them as one PDF, all in the browser.
 * Nothing is uploaded, and no library is needed: each page is a JPEG inside a small PDF. */
(function () {
  const W = 1700, H = 2200, M = 170; // US Letter at 200 dpi
  const HEAD = '"Outfit"', SANS = '"Instrument Sans"';
  const COLOR = { first: ["#d2f1da", "#7fd196", "#1c7a43"], second: ["#fdecc9", "#fbcb6b", "#935700"] };

  async function draw(map) {
    await Promise.all([`40px ${HEAD}`, `40px ${SANS}`, `700 40px ${SANS}`].map((f) => document.fonts.load(f)));
    const pages = []; let c, y;
    const page = () => {
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, W, H); c.textBaseline = "alphabetic";
      pages.push(cv); y = M;
    };
    const lines = (text, font, width) => {
      c.font = font; const out = [""];
      for (const word of text.split(" ")) {
        const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
        if (c.measureText(next).width > width && out.at(-1)) out.push(word); else out[out.length - 1] = next;
      }
      return out;
    };
    const text = (str, { font, size, x = M, width = W - 2 * M, lead = 1.45, color = "#111", after = 0 }) => {
      const f = font.replace("$", `${size}px`), ls = lines(str, f, width);
      for (const l of ls) { c.font = f; c.fillStyle = color; c.fillText(l, x, y + size); y += size * lead; }
      y += after;
    };
    const measure = (str, font, size, width, lead = 1.45) => lines(str, font.replace("$", `${size}px`), width).length * size * lead;
    const room = (need) => { if (y + need > H - M) page(); };

    function bar(s, x, top, width) {
      const [pale, mid, deep] = COLOR[s.kind], h = 52, w = width / 5;
      c.save(); c.beginPath(); c.roundRect(x, top, width, h, h / 2); c.clip();
      for (let n = 0; n < 5; n++) {
        c.fillStyle = n < s.v ? mid : n === s.v ? deep : pale; c.fillRect(x + n * w, top, w + 1, h);
        c.fillStyle = n === s.v ? "#fff" : "#222"; c.font = `${n === s.v ? "700 " : ""}26px ${SANS}`; c.textAlign = "center";
        c.fillText(String(n), x + n * w + w / 2, top + 35);
      }
      c.restore(); c.textAlign = "left";
    }
    // Both scales side by side, with her own answer in words under each.
    function scales(area) {
      const gap = 80, width = (W - 2 * M - gap) / 2, top = y; let end = y;
      area.scales.forEach((s, i) => {
        const x = M + i * (width + gap); y = top;
        text(s.label, { font: `700 $ ${SANS}`, size: 28, x, width });
        bar(s, x, y + 4, width); y += 66;
        text(`${s.v}  ${s.text}`, { font: `$ ${SANS}`, size: 27, x, width, lead: 1.35 });
        end = Math.max(end, y);
      });
      y = end;
    }

    page();
    text(map.title, { font: `$ ${HEAD}`, size: 96, lead: 1.4 });
    text(map.date, { font: `$ ${SANS}`, size: 32, color: "#464646", after: 40 });
    for (const area of map.areas) { room(270); text(area.name, { font: `$ ${HEAD}`, size: 46, lead: 1.3 }); scales(area); y += 42; }

    page();
    text(map.heading, { font: `$ ${HEAD}`, size: 68, lead: 1.2, after: 20 });
    for (const p of map.whole) { room(measure(p, `$ ${SANS}`, 34, W - 2 * M)); text(p, { font: `$ ${SANS}`, size: 34, after: 22 }); }
    y += 50;
    for (const area of map.areas) {
      const need = 90 + area.letter.reduce((n, p) => n + measure(p, `$ ${SANS}`, 34, W - 2 * M) + 22, 0);
      room(need); // keeps each area's words together on one page
      text(area.name, { font: `$ ${HEAD}`, size: 60, lead: 1.2, after: 14 });
      for (const p of area.letter) text(p, { font: `$ ${SANS}`, size: 34, after: 22 });
      y += 50;
    }
    room(140); text(map.care, { font: `$ ${SANS}`, size: 28, color: "#464646" });
    return pages;
  }

  async function pdf(pages) {
    const enc = new TextEncoder(), parts = [], offsets = []; let size = 0;
    const put = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); size += b.length; };
    const obj = (n, body) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put("\nendobj\n"); };
    put("%PDF-1.4\n");
    obj(1, () => put("<</Type/Catalog/Pages 2 0 R>>"));
    obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`));
    for (const [i, cv] of pages.entries()) {
      const n = 3 + i * 3, blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.88));
      const jpg = new Uint8Array(await blob.arrayBuffer()), draw = "q 612 0 0 792 0 0 cm /I Do Q";
      obj(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`));
      obj(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`); put(jpg); put("\nendstream"); });
      obj(n + 2, () => put(`<</Length ${draw.length}>>stream\n${draw}\nendstream`));
    }
    const start = size;
    put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
    put(`trailer<</Size ${offsets.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
    return new Blob(parts, { type: "application/pdf" });
  }

  window.downloadGriefMap = async (map) => {
    const file = new File([await pdf(await draw(map))], `my-grief-map-${map.day}.pdf`, { type: "application/pdf" });
    // Browsers inside Facebook and Instagram block downloads, so offer the phone's own save/share sheet there.
    if (/FBAN|FBAV|Instagram/.test(navigator.userAgent)) {
      if (!navigator.canShare?.({ files: [file] })) throw new Error("downloads are blocked here");
      return navigator.share({ files: [file] });
    }
    const url = URL.createObjectURL(file), a = document.createElement("a");
    a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
})();
