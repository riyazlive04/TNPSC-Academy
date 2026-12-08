"""Import one practice topic: a bilingual quiz .docx + a slide-deck notes .pdf.

    python scripts/practice/import_topic.py --slug ambedkar \
        --quiz "AMBEDKAR PART 1 - 10 QUESTIONS.docx" --notes "TNPSCMentors-Ambedkar-part 1.pdf" \
        --title "Dr. B. R. Ambedkar - Part 1" --title-ta "டாக்டர் பி.ஆர். அம்பேத்கர் பகுதி 1"

Writes (then run `node scripts/practice/build.mjs`):
  server/content/practice/<slug>.json   questions + answers  (served only to signed-in users)
  server/content/practice/<slug>.pdf    compressed notes     (served only to signed-in users)
  public/notespdf-<slug>/slide-N.webp   the first PREVIEW slides, public

Quiz .docx shape, per question: "N. English stem" (+ more stem lines), "A) .." x4,
"Answer: X", "Explanation: ..", then the Tamil block: stem lines, "A) .." x4,
"விடை: X" (or "பதில்: X"), "விளக்கம்: ..". Anything else is a stem line.
"""
import argparse
import io
import json
import re
from pathlib import Path

import docx
import fitz  # PyMuPDF
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PREVIEW = 3

Q_START = re.compile(r'^(\d+)\.\s+(.*)$')
OPT = re.compile(r'^([A-D])[.)]\s*(.*)$')
OPT_SPLIT = re.compile(r'\t+|\s+(?=[B-D][.)]\s)')  # "A. x<TAB>B. y" or "C. x D. y" on one line
ANS = re.compile(r'^(?:Answer|விடை|பதில்)\s*:\s*([A-D])\b')
EXP = re.compile(r'^(?:Explanation|விளக்கம்)\s*:\s*(.*)$')
INLINE_A = re.compile(r'\s+A\)\s+')  # "stem? A) first option" on one line
SOURCE = re.compile(r'^[A-Za-z0-9 (),.]{2,60}\s(?:19|20)\d\d$')  # "Group 4 2022": the exam a question was asked in
TAMIL = re.compile(r'[஀-௿]')
KEY_START = re.compile(r'^answer key\b', re.I)
KEY_PAIR = re.compile(r'(\d+)\.\s*([A-D])\b')


def plain_dashes(text):
    """No long dashes on the site (user, 2026-12-01): ' – ' / ' — ' read as ': ', any other one as '-'."""
    return re.sub(r'\s+[–—]\s+', ': ', text).replace('–', '-').replace('—', '-')


def blank():
    return {'stem': [], 'options': {}, 'answer': None, 'explanation': None}


def parse_quiz(path):
    """Two layouts are read: per-language Answer/விடை + Explanation/விளக்கம் (Ambedkar), or one shared
    "Answer:" after the Tamil block, no explanations, "A." options two to a line and an exam-source line
    under the English stem (Bhagat Singh). A trailing "Answer key" list is cross-checked, not parsed as questions."""
    lines = [plain_dashes(p.text.rstrip()) for p in docx.Document(path).paragraphs]
    qs, q, lang, key = [], None, None, {}
    for raw in lines:
        line = raw.strip(' ')
        if not line.strip():
            continue
        if KEY_START.match(line):
            key = {}
            lang = 'key'
            continue
        if lang == 'key':
            key.update({int(n): a for n, a in KEY_PAIR.findall(line)})
            continue
        m = Q_START.match(line)
        if m and (q is None or q['ta']['answer'] is not None):
            q = {'n': int(m.group(1)), 'source': None, 'en': blank(), 'ta': blank()}
            qs.append(q)
            lang = 'en'
            q['en']['stem'].append(m.group(2).strip())
            continue
        if q is None:
            continue  # title lines above question 1
        if lang == 'en' and len(q['en']['options']) == 4 and TAMIL.search(line):
            lang = 'ta'  # first Tamil line once the English options are in
        side = q[lang]
        if (m := ANS.match(line)):
            side['answer'] = m.group(1)
        elif (m := EXP.match(line)):
            side['explanation'] = m.group(1).strip()
        elif OPT.match(line):
            for part in OPT_SPLIT.split(line):
                if part.strip():
                    m = OPT.match(part.strip())
                    assert m, f"Q{q['n']} {lang}: cannot read option line {line!r}"
                    side['options'][m.group(1)] = m.group(2).strip()
        elif not side['options'] and INLINE_A.search(line):
            stem, first = INLINE_A.split(line, maxsplit=1)
            side['stem'].append(stem.strip())
            side['options']['A'] = first.strip()
        elif lang == 'en' and len(side['stem']) == 1 and q['source'] is None and SOURCE.match(line):
            q['source'] = line
        else:
            side['stem'].append(line)

    for q in qs:
        if q['en']['answer'] is None:
            q['en']['answer'] = q['ta']['answer']  # one shared answer line
        for lang in ('en', 'ta'):
            s = q[lang]
            assert s['stem'], f"Q{q['n']} {lang}: no stem"
            assert sorted(s['options']) == list('ABCD'), f"Q{q['n']} {lang}: options {sorted(s['options'])}"
            assert s['answer'] and s['answer'] in 'ABCD', f"Q{q['n']} {lang}: no answer"
        assert q['en']['answer'] == q['ta']['answer'], f"Q{q['n']}: English and Tamil answers differ"
        assert bool(q['en']['explanation']) == bool(q['ta']['explanation']), f"Q{q['n']}: explanation in one language only"
        if key:
            assert key.get(q['n']) == q['en']['answer'], f"Q{q['n']}: answer {q['en']['answer']} but the key says {key.get(q['n'])}"
    assert [q['n'] for q in qs] == list(range(1, len(qs) + 1)), 'questions out of order'
    assert not key or len(key) == len(qs), f'answer key has {len(key)} entries for {len(qs)} questions'
    return [
        {
            'n': q['n'],
            'answer': q['en']['answer'],
            **({'source': q['source']} if q['source'] else {}),
            **{lang: {k: q[lang][k] for k in ('stem', 'options', 'explanation')} for lang in ('en', 'ta')},
        }
        for q in qs
    ]


def compress_notes(src, out_pdf, preview_dir):
    """Re-save each page's image as JPEG (the slides are 4 MB PNGs) and the first slides as WebP."""
    doc, new = fitz.open(src), fitz.open()
    preview_dir.mkdir(parents=True, exist_ok=True)
    for i, page in enumerate(doc):
        zoom = 1920 / page.rect.width  # always 1920 px wide, whatever the deck's point size
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        img = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
        buf = io.BytesIO()
        img.save(buf, 'JPEG', quality=82, optimize=True, progressive=True)
        np = new.new_page(width=page.rect.width, height=page.rect.height)
        np.insert_image(np.rect, stream=buf.getvalue())
        if i < PREVIEW:
            img.resize((1280, 720), Image.LANCZOS).save(preview_dir / f'slide-{i + 1}.webp', 'WEBP', quality=78)
    new.set_metadata({'title': doc.metadata.get('title') or '', 'author': 'TNPSC Mentors'})
    new.save(out_pdf, garbage=4, deflate=True)
    return len(doc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slug', required=True)
    ap.add_argument('--quiz', help='omit for a notes-only topic')
    ap.add_argument('--notes', required=True)
    ap.add_argument('--title', required=True)
    ap.add_argument('--title-ta', required=True)
    a = ap.parse_args()
    assert re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', a.slug), 'slug: lowercase letters, digits, hyphens'

    content = ROOT / 'server/content/practice'
    content.mkdir(parents=True, exist_ok=True)
    questions = parse_quiz(a.quiz) if a.quiz else []
    pdf = content / f'{a.slug}.pdf'
    pages = compress_notes(a.notes, pdf, ROOT / f'public/notespdf-{a.slug}')
    data = {
        'slug': a.slug,
        'title': a.title,
        'title_ta': a.title_ta,
        'pdf_pages': pages,
        'pdf_bytes': pdf.stat().st_size,
        'preview_slides': min(PREVIEW, pages),
        'questions': questions,
    }
    (content / f'{a.slug}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'{a.slug}: {len(questions)} questions, {pages} pages, PDF {pdf.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
