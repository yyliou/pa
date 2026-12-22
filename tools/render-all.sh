#!/bin/bash
# Render the slides, exercises, website and PDF documents.
# Usage: tools/render-all.sh [slides|exercises|web|documents]   (default: everything)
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

render_slides()    { for f in ch*/ch*.qmd; do render_quarto "$f"; done; }
render_exercises() { for f in pa-ps/ex*.qmd; do render_quarto "$f"; done; }
render_web()       { render_quarto web; }
render_documents() { for f in sylla/*.Rmd guide/*.Rmd prompt/*.Rmd; do render_pdf "$f"; done; }

case "${1:-all}" in
  slides|exercises|web|documents) "render_$1" ;;
  all) render_slides; render_exercises; render_web; render_documents ;;
  *) echo "Unknown target: $1"; exit 1 ;;
esac

if [ ${#failed[@]} -gt 0 ]; then
  printf 'FAILED: %s\n' "${failed[@]}"
  exit 1
fi
echo "All files rendered."
