# Bundled quiz questions

`questions.<language>.json`: the categories and questions PlayLog brings for Quiz Fight. They were
written for PlayLog, are not taken from any other collection and need no attribution. Each language
has its own categories and questions; none is a translation of another.

Each question lists its right answer first, then three wrong ones; players see them shuffled. `k`
is the question's key within its category: keep it when correcting a question, and give a new
question a new key. On start, PlayLog adds what it does not have yet (by language, category and
key) and leaves the rest alone, so what the team corrected or retired stays as it is.
