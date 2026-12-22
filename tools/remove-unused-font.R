# Quarto runs this script after rendering (see _quarto.yml).
# Each slide file contains about 3 MB of "Source Sans Pro", which the slides do not use.
# The styles are stored in URL-encoded form: %40font%2Dface%20%7B ... %7D is one "@font-face { ... }" block.

font_block <- "%40font%2Dface%20%7B(?:(?!%7D).)*+%7D"

read_html  <- function(path) readChar(path, file.size(path), useBytes = TRUE)
write_html <- function(html, path) writeChar(html, path, eos = NULL, useBytes = TRUE)

remove_unused_font <- function(path) {
  html <- read_html(path)
  write_html(gsub(font_block, "", html, perl = TRUE, useBytes = TRUE), path)
}

rendered_files <- strsplit(Sys.getenv("QUARTO_PROJECT_OUTPUT_FILES"), "\n")[[1]]
invisible(lapply(grep("\\.html$", rendered_files, value = TRUE), remove_unused_font))
