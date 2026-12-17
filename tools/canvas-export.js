// Canvas course export for the portal's "Import from Canvas" tool.
//
// How to use: sign in to Canvas, open any page on your Canvas site
// (e.g. https://YOUR-SCHOOL.instructure.com/courses/123), open the browser
// console (F12 → Console), paste this whole file, then run:
//
//     await canvasExport([523, 574])
//
// It reads the courses' modules, pages, discussions, assignments and files
// with your own Canvas login (read-only: nothing on Canvas is changed) and
// saves canvas-export.zip:
//   canvas.json            modules, items, page HTML, file details
//   files/<course>-<file>  every image / file the pages use
// Then upload that zip in the portal: Courses → Import from Canvas.

async function canvasExport(courseIds, { filename = 'canvas-export.zip', log = console.log } = {}) {
  const api = async (url) => {
    let all = null; let next = url;
    while (next) {
      const r = await fetch(next, { headers: { Accept: 'application/json' } });
      if (!r.ok) return { error: r.status, url: next };
      const j = await r.json();
      if (!Array.isArray(j)) return j;
      all = (all || []).concat(j);
      const m = (r.headers.get('Link') || '').match(/<([^>]+)>;\s*rel="next"/);
      next = m ? m[1] : null;
    }
    return all;
  };

  const courses = {};
  for (const id of courseIds) {
    const course = await api(`/api/v1/courses/${id}`);
    const modules = await api(`/api/v1/courses/${id}/modules?include[]=items&per_page=100`);
    for (const m of modules) if (m.items_count > (m.items || []).length) m.items = await api(`/api/v1/courses/${id}/modules/${m.id}/items?per_page=100`);
    const pages = {}; const other = {};
    for (const m of modules) for (const it of m.items || []) {
      log(`${id}: ${it.title}`);
      if (it.type === 'Page' && !pages[it.page_url]) pages[it.page_url] = await api(`/api/v1/courses/${id}/pages/${encodeURIComponent(it.page_url)}`);
      else if (it.type !== 'Page' && it.url) other[it.id] = await api(it.url);
    }
    courses[id] = { course, modules, pages, other };
  }

  // Files used by the pages, plus module File items and embedded Canvas media.
  const keys = new Set();
  for (const [cid, c] of Object.entries(courses)) {
    const bodies = [...Object.values(c.pages).map((p) => p.body || ''), ...Object.values(c.other).map((o) => o.description || o.message || '')];
    for (const b of bodies) {
      for (const m of b.matchAll(/\/courses\/(\d+)\/files\/(\d+)/g)) keys.add(`${m[1]}/${m[2]}`);
      for (const m of b.matchAll(/media_attachments_iframe\/(\d+)/g)) keys.add(`${cid}/${m[1]}`);
    }
    for (const m of c.modules) for (const it of m.items || []) if (it.type === 'File' && it.content_id) keys.add(`${cid}/${it.content_id}`);
  }
  const files = {};
  const blobs = {};
  const list = [...keys]; let i = 0; let done = 0;
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
    while (i < list.length) {
      const k = list[i++]; const [c, f] = k.split('/');
      try {
        let meta = await api(`/api/v1/courses/${c}/files/${f}`);
        if (meta.error) meta = await api(`/api/v1/files/${f}`);
        files[k] = meta;
        for (let tries = 0; meta.url && !blobs[k] && tries < 3; tries++) {
          try {
            const r = await fetch(meta.url);
            if (r.ok) blobs[k] = new Uint8Array(await r.arrayBuffer());
            else meta.download_error = r.status;
          } catch (e) { meta.download_error = String(e); }
        }
      } catch (e) { files[k] = { error: String(e) }; }
      if (++done % 20 === 0) log(`files ${done}/${list.length}`);
    }
  }));

  // Minimal ZIP writer (stored, no compression: images and Office files are already compressed).
  const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (buf) => { let c = 0xffffffff; for (let j = 0; j < buf.length; j++) c = crcTable[(c ^ buf[j]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder();
  const parts = []; const central = []; let offset = 0;
  const addFile = (name, data) => {
    const nm = enc.encode(name); const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    parts.push(lh.buffer, nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, nm);
    offset += 30 + nm.length + data.length;
  };
  addFile('canvas.json', enc.encode(JSON.stringify({ exported_at: new Date().toISOString(), origin: location.origin, courses, files })));
  for (const [k, data] of Object.entries(blobs)) addFile(`files/${k.replace('/', '-')}`, data);
  const cdSize = central.reduce((n, b) => n + b.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, central.length / 2, true); end.setUint16(10, central.length / 2, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const zip = new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });

  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  const missing = list.filter((k) => !blobs[k]);
  return { courses: Object.keys(courses).length, files: Object.keys(blobs).length, missing, mb: +(zip.size / 1e6).toFixed(1) };
}
