---
description: English-only text, no comments, and Glossary terms in every file
---

1. Write every identifier, string, document, and commit message in English. Do not write text in another language, except in a file under an i18n folder.
2. Do not write comments, docstrings, or JSDoc. Name things so that the code explains itself.
3. If a human notice asks for a comment, start it with `keep:`. Do not add a kept comment on your own.
4. Before you name anything, look up the concept in docs/Glossary.md. Use the listed term. Do not use a word from the Avoid column.
5. If the concept has no term, add a row to docs/Glossary.md in the same change.
6. After each edit, the hygiene check runs as a hook. Fix every finding that it prints.
