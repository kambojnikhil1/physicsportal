# Adding questions to the bank

## Which file to give Claude

| Way | Use it? | Why |
|---|---|---|
| **PDF: question paper + mark scheme** | **Best** | Text, equations and figures stay exact. The mark scheme gives the answers. |
| PDF converted to Word | No | Conversion breaks equations, tables and figures. Use Word only for questions you wrote in Word. |
| Claude downloads the PDFs itself | Sometimes | Works only for public pages that the Claude environment is allowed to open. Most Cambridge papers are behind the School Support Hub login, so download those yourself. |

Past papers belong to the exam board. Check that your school's licence covers using them here. Do not put the PDFs in this repository: the website files are public.

## Steps

1. Download each question paper (`qp`) **and** its mark scheme (`ms`). Keep the original names, e.g. `0625_s25_qp_21.pdf` and `0625_s25_ms_21.pdf`.
2. Attach them in a Claude session (3 to 5 papers at a time) and write:
   > Add these papers to the question bank. Make the import file and figures, take the answers from the mark schemes, and add a short explanation to every question.
3. Claude gives you one JSON file and one `images` folder. Look through the list of questions it was unsure about.
4. In the portal: **Import** → choose the JSON file and the images folder → **Start import**.
5. On the same page press **Check the bank**. It lists missing answers, wrong mark totals, missing figures and missing explanations.

One or two questions only? Use **Question bank → Add question** instead.

## Correcting questions already in the bank

1. **Import → Download the bank** saves every question, answer and mark scheme in one file.
2. Give that file and the official mark schemes to Claude. It returns a corrections file.
3. Load it under **Corrections file**, look at each “Now / New”, then **Apply the corrections**. Only the fields in the file change.

The downloaded file contains all the answers. Do not share it with students or put it in this repository.

## Import file format

```json
{
  "chapters": [],
  "questions": [
    {
      "id": "0625/21/M/J/25-2",
      "paper": "0625/21/M/J/25", "syllabus_code": "0625", "paper_number": 2, "variant": 1, "year": 2025, "session": "M/J",
      "question_number": 2, "type": "mcq",
      "question_text": "A car travels 150 m in 6.0 s. What is its average speed? {{figure}}",
      "options": ["0.040 m/s", "25 m/s", "156 m/s", "900 m/s"],
      "answer": "B", "marks": 1,
      "chapter_code": "1.2", "difficulty": "easy", "level_detail": "igcse1",
      "explanation": "speed = distance ÷ time = 150 ÷ 6.0 = 25 m/s",
      "images": [{ "png": "0625_21_M_J_25-2.png", "placeholder": "{{figure}}" }]
    }
  ]
}
```

Written questions use `"type": "structured"` and `"mark_scheme": [["(a)", "2", "answer"], …]` in place of `options` and `answer`. Write maths as `\\( v = u + at \\)`.
Corrections file: `{ "questions": [{ "source_ref": "0625/21/M/J/25-2", "explanation": "…" }] }`.
