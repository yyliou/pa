#!/bin/bash
# Round-4 re-render (originality and clarity revision): all 26 chapters, en + zh
cd "$(dirname "$0")"
export RSTUDIO_PANDOC="/Applications/RStudio.app/Contents/Resources/app/quarto/bin/tools/aarch64"
command -v quarto >/dev/null 2>&1 || export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/Applications/quarto/bin:/Applications/RStudio.app/Contents/Resources/app/quarto/bin"

missing=$(Rscript -e 'p <- c("foreach", "ggplot2", "iterators", "knitr", "maps", "plyr", "reshape", "MASS", "boot", "class", "cluster", "lattice", "rpart"); cat(p[!vapply(p, requireNamespace, logical(1), quietly = TRUE)])')
if [ -n "$missing" ]; then
  echo "Missing R packages: $missing"
  echo "Install them first, e.g. in R: install.packages(c(\"${missing// /\", \"}\"))"
  exit 1
fi

fail=0
for n in $(seq 1 26); do
  for f in ch$n/ch$n.qmd ch$n/ch$n-zh.qmd; do
    echo "=== RENDER $f ==="
    quarto render "$f" || { echo "FAILED: $f"; fail=1; }
  done
done
[ $fail -eq 0 ] && echo R4_DONE_OK || echo R4_FAILED
