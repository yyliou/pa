#!/bin/bash
# Render the slides, the lecture notes, the website with its exercises, and the PDF documents.
# Usage: tools/render-all.sh [slides|notes|web|documents]   (default: everything)
cd "$(dirname "$0")/.." || exit 1

rstudio_quarto="/Applications/RStudio.app/Contents/Resources/app/quarto/bin"
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/Applications/quarto/bin:$rstudio_quarto"
if ! command -v pandoc >/dev/null && [ -x "$rstudio_quarto/tools/aarch64/pandoc" ]; then
  export RSTUDIO_PANDOC="$rstudio_quarto/tools/aarch64"
fi

failed=()

render_quarto() {
  echo "RENDER $1"
  quarto render "$1" --quiet || failed+=("$1")
}

render_pdf() {
  echo "RENDER $1"
  Rscript -e "rmarkdown::render('$1', quiet = TRUE)" || failed+=("$1")
}

# Lecture notes: draw the figures, run the R code, and compile twice for the table of contents.
render_notes() {
  for f in ch*/ch*-figures.R; do (cd "$(dirname "$f")" && Rscript "$(basename "$f")") || failed+=("$f"); done
  for f in ch*/ch*-notes-*.tex; do
    echo "RENDER $f"
    Rscript tools/run-notes.R "$f" || failed+=("$f")
    (cd "$(dirname "$f")" && for run in 1 2; do xelatex -interaction=batchmode "$(basename "$f")" >/dev/null; done) || failed+=("$f")
  done
}

render_slides()    { for f in ch*/ch*.qmd; do render_quarto "$f"; done; }
render_web()       { Rscript tools/make-keys.R || failed+=("tools/make-keys.R"); render_quarto web; }
render_documents() { for f in sylla/*.Rmd guide/project-sample.Rmd guide/pa-*.Rmd prompt/*.Rmd; do render_pdf "$f"; done; }

case "${1:-all}" in
  slides|notes|web|documents) "render_$1" ;;
  all) render_slides; render_notes; render_web; render_documents ;;
  *) echo "Unknown target: $1"; exit 1 ;;
esac

if [ ${#failed[@]} -gt 0 ]; then
  printf 'FAILED: %s\n' "${failed[@]}"
  exit 1
fi
echo "All files rendered."
