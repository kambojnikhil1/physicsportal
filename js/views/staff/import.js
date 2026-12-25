// Admin: import the question bank export (question-bank.normalized.json + images/).
// Runs in the browser as the logged-in admin, so no secret keys are needed.
// Safe to run again: papers, chapters and questions are matched by their codes.
import { sb, q } from '../../supa.js';
import { h, clear, card, pageHead, field, toast, errorToast, levelOptions, select, confirmBox, add } from '../../ui.js';
import { bankCheckCard } from './bank-check.js';

const DIFF = { easy: 1, medium: 2, hard: 3, L1: 1, L2: 2, L3: 3 };
const LEVEL_MAP = { igcse1: 'igcse1', igcse2: 'igcse2', as: 'as', a2: 'a2', 'IGCSE1': 'igcse1', 'IGCSE2': 'igcse2', 'AS': 'as', 'A2': 'a2', 'A Level': 'a2' };

export default async function importer(root) {
  let bank = null;
  let files = new Map();   // basename -> File
  const log = h('div', { class: 'log' });
  const summary = h('div', { class: 'muted' }, 'Choose the JSON file first.');
  const say = (msg, kind = '') => { log.append(h('div', { class: kind }, msg)); log.scrollTop = log.scrollHeight; };

  const jsonInput = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const qs = Array.isArray(data) ? data : data.questions;
      if (!Array.isArray(qs)) throw new Error('This file has no "questions" list.');
      bank = { chapters: data.chapters || [], questions: qs };
      const papers = new Set(qs.map((x) => x.paper).filter(Boolean));
      const imgs = qs.reduce((n, x) => n + (x.images?.length || 0), 0);
      clear(summary).append(`${qs.length} questions · ${papers.size} papers · ${bank.chapters.length} chapters · ${imgs} figures referenced.`);
      checkImages();
    } catch (err) { bank = null; errorToast(err); }
  } });

  const folderInput = h('input', { type: 'file', multiple: true, webkitdirectory: true, onchange: (e) => {
    files = new Map([...e.target.files].map((f) => [f.name, f]));
    checkImages();
  } });
  const imgStatus = h('div', { class: 'muted small' });
  function checkImages() {
    if (!bank) return;
    const needed = neededImages();
    const have = needed.filter((n) => files.has(n.file)).length;
    imgStatus.textContent = files.size ? `${have} of ${needed.length} figure files found in the chosen folder.` : `Choose the images folder (${needed.length} figure files).`;
  }

  // Prefer PNG (smaller, safe); fall back to SVG.
  function pickImage(img) {
    const png = img.png ? img.png.split('/').pop() : null;
    const svg = img.svg ? img.svg.split('/').pop() : null;
    if (png && (files.has(png) || !files.size)) return png;
    if (svg && files.has(svg)) return svg;
    return png || svg;
  }
  function neededImages() {
    const out = [];
    for (const x of bank.questions) for (const img of x.images || []) { const f = pickImage(img); if (f) out.push({ file: f }); }
    return out;
  }

  // IGCSE 1 (Sec 3) teaches blocks 1-3; IGCSE 2 (Sec 4) teaches blocks 4-6 and revises 1-3.
  const levelDefault = select([
    { value: 'auto', label: 'Automatic: IGCSE blocks 1–3 → IGCSE 1, blocks 4–6 → IGCSE 2' },
    { value: '', label: 'Leave empty (set later by chapter)' }, ...levelOptions().slice(1)], 'auto');
  const blockNo = (b) => Number((String(b || '').match(/^Block (\d+)/) || [])[1]) || null;
  const autoLevel = (block) => { const n = blockNo(block); return n ? (n <= 3 ? 'igcse1' : 'igcse2') : null; };
  const overwrite = h('input', { type: 'checkbox' });
  const skipImages = h('input', { type: 'checkbox' });
  const btn = h('button', { class: 'btn', onclick: run }, 'Start import');

  async function run() {
    if (!bank) return toast('Choose the JSON file first', 'err');
    if (!files.size && !skipImages.checked && !(await confirmBox('No images folder chosen. Import questions without figures?'))) return;
    btn.disabled = true; clear(log);
    try {
      // 1. Chapters
      if (bank.chapters.length) {
        const rows = bank.chapters.map((c, i) => {
          const n = blockNo(c.block);
          return {
            code: c.chapter_code || c.code, name: c.chapter || c.name, block: c.block || null,
            course: (c.classes || [])[0] || 'IGCSE', sort_order: c.order ?? i,
            levels: levelDefault.value === 'auto' && n ? (n <= 3 ? ['igcse1', 'igcse2'] : ['igcse2']) : [],
          };
        });
        await q(sb.from('chapters').upsert(rows, { onConflict: 'code' }));
        say(`✓ ${rows.length} chapters`);
      }
      // Make sure every chapter used by a question exists.
      const known = new Set((await q(sb.from('chapters').select('code'))).map((c) => c.code));
      const extra = [...new Set(bank.questions.map((x) => x.chapter_code).filter((c) => c && !known.has(c)))];
      if (extra.length) {
        await q(sb.from('chapters').insert(extra.map((code) => ({ code, name: bank.questions.find((x) => x.chapter_code === code)?.chapter || code }))));
        say(`✓ ${extra.length} extra chapters`);
      }

      // 2. Papers
      const paperRows = new Map();
      for (const x of bank.questions) {
        if (!x.paper || paperRows.has(x.paper)) continue;
        paperRows.set(x.paper, {
          code: x.paper, title: [x.exam_board_syllabus || x.exam, x.session, x.year, x.paper_number ? `Paper ${x.paper_number}` : null, x.variant ? `Variant ${x.variant}` : null].filter(Boolean).join(' · '),
          syllabus_code: x.syllabus_code || null, paper_number: x.paper_number ? String(x.paper_number) : null,
          variant: x.variant ? String(x.variant) : null, year: x.year || null, session: x.session || null,
        });
      }
      const papers = await q(sb.from('papers').upsert([...paperRows.values()], { onConflict: 'code' }).select('id, code'));
      const paperId = new Map(papers.map((p) => [p.code, p.id]));
      say(`✓ ${papers.length} papers`);

      // 3. Images
      const uploaded = new Map();  // file -> storage path
      if (!skipImages.checked && files.size) {
        const todo = [...new Set(neededImages().map((n) => n.file))].filter((f) => files.has(f));
        let done = 0; let failed = 0;
        const line = h('div', 'Uploading figures…'); log.append(line);
        const worker = async () => {
          while (todo.length) {
            const name = todo.shift();
            const file = files.get(name);
            const path = `bank/${name}`;
            const { error } = await sb.storage.from('question-images').upload(path, file, { upsert: true, contentType: name.endsWith('.svg') ? 'image/svg+xml' : 'image/png', cacheControl: '31536000' });
            if (error) { failed++; say(`✗ ${name}: ${error.message}`, 'bad'); } else uploaded.set(name, path);
            done++; line.textContent = `Uploading figures… ${done} done${failed ? `, ${failed} failed` : ''}`;
          }
        };
        await Promise.all(Array.from({ length: 6 }, worker));
        say(`✓ ${uploaded.size} figures uploaded`);
      }

      // 4. Questions
      const defLevel = levelDefault.value === 'auto' ? null : (levelDefault.value || null);
      const chapterBlock = new Map(bank.chapters.map((c) => [c.chapter_code || c.code, c.block]));
      const rows = bank.questions.map((x) => ({
        source_ref: x.id,
        paper_id: paperId.get(x.paper) || null,
        question_number: x.question_number ?? x.qno ?? null,
        type: String(x.type).toLowerCase() === 'mcq' ? 'mcq' : 'structured',
        stem: x.question_text_raw || x.question_text || x.question || '',
        answer_layout: x.answer_layout_raw || x.layout || null,
        options: (x.options || []).map((o, i) => (typeof o === 'string' ? { label: String.fromCharCode(65 + i), text: o } : { label: o.label, text: o.text })),
        answer: x.answer || null,
        mark_scheme: (x.mark_scheme || x.scheme || []).map((r) => (Array.isArray(r) ? { part: r[0], marks: r[1], answer: r[2] } : r)),
        marks: Number(x.total_marks || x.marks || 1),
        chapter_code: x.chapter_code || null,
        topic: x.topic || null,
        difficulty: DIFF[x.difficulty] || DIFF[x.difficulty_original] || null,
        level: LEVEL_MAP[x.level_detail] || (levelDefault.value === 'auto' ? autoLevel(x.block || chapterBlock.get(x.chapter_code)) : defLevel),
        images: (x.images || []).map((img) => {
          const f = pickImage(img);
          return { path: uploaded.get(f) || `bank/${f}`, placeholder: img.placeholder || '{{figure}}', width: img.width || null, height: img.height || null };
        }),
        is_active: true,
        ...(x.explanation ? { explanation: x.explanation } : {}),
      }));
      let n = 0;
      // Questions without an explanation go separately, so an explanation already in the bank is kept.
      for (const set of [rows.filter((r) => r.explanation), rows.filter((r) => !r.explanation)]) {
        for (let i = 0; i < set.length; i += 200) {
          const chunk = set.slice(i, i + 200);
          await q(sb.from('questions').upsert(chunk, { onConflict: 'source_ref', ignoreDuplicates: !overwrite.checked }));
          n += chunk.length;
          say(`… ${n} / ${rows.length} questions`);
        }
      }
      say(`✓ Done. ${rows.length} questions processed${overwrite.checked ? ' (existing ones updated)' : ' (existing ones left as they were)'}.`, 'good');
      toast('Import finished');
    } catch (err) {
      say(`✗ ${err.message}`, 'bad');
      errorToast(err);
    }
    btn.disabled = false;
  }

  add(root, 
    pageHead('Import question bank', 'Load the export from the old site (or any file in the same format).'),
    card('1. Files',
      field('Question file (question-bank.normalized.json)', jsonInput), summary,
      field('Images folder (the “images” folder next to it)', folderInput), imgStatus),
    card('2. Options',
      field('Class level for imported questions', levelDefault, 'Automatic uses your split: Sec 3 learns blocks 1–3, Sec 4 learns blocks 4–6 and revises 1–3. You can change it later with “Set level by chapter” in the Question bank.'),
      h('label', { class: 'check' }, overwrite, 'Overwrite questions that were already imported (replaces any edits you made to them)'),
      h('label', { class: 'check' }, skipImages, 'Skip figure upload (figures already uploaded before)')),
    card('3. Import', h('div', { class: 'actions' }, btn), log),
    bankCheckCard());
}
