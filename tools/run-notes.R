# Runs the R code of lecture notes and writes the output into the .tex file.
#
#   Rscript tools/run-notes.R ch3/ch3-notes-en.tex
#
# The code stands in "verbatim" blocks. All blocks of a file share one R session.
# Lines that start with "# " are output. They are replaced each time the script runs,
# so comments in the code must stand at the end of a line.

options(width = 74, useFancyQuotes = FALSE)

is_output <- function(line) grepl("^#( |$)", line)

# Errors and warnings in the form in which the R console shows them.
message_lines <- function(condition) {
  is_error <- inherits(condition, "error")
  call <- conditionCall(condition)
  place <- if (is.null(call)) "" else paste("in", paste(deparse(call), collapse = " "))
  start <- if (is_error) trimws(paste("Error", place)) else sub("^in", "In", place)
  message <- conditionMessage(condition)
  separator <- if (is.null(call)) ": " else " : "
  text <- paste0(start, separator, message)
  if (nchar(text) > getOption("width")) text <- c(sub(" $", "", paste0(start, separator)), paste0("  ", message))
  if (is_error) text else c("Warning message:", text)
}

run_expression <- function(expression, session) {
  output <- character()
  note <- function(condition) output <<- c(output, message_lines(condition))
  printed <- capture.output(tryCatch(
    withCallingHandlers({
      result <- withVisible(eval(expression, session))
      if (result$visible) print(result$value)
    }, warning = function(w) { note(w); invokeRestart("muffleWarning") }),
    error = note
  ))
  c(printed, output)
}

run_block <- function(lines, session) {
  code <- lines[!is_output(lines)]
  expressions <- parse(text = code, keep.source = TRUE)
  ends <- vapply(attr(expressions, "srcref"), function(ref) ref[3], integer(1))
  for (i in rev(seq_along(ends))) {
    if (i > 1 && ends[i] == ends[i - 1]) stop("Write one expression per line: ", code[ends[i]])
  }
  outputs <- lapply(expressions, run_expression, session = session)
  for (i in rev(seq_along(ends))) {
    code <- append(code, sub(" +$", "", paste("#", outputs[[i]], recycle0 = TRUE)), after = ends[i])
  }
  code
}

run_file <- function(file) {
  lines <- readLines(file, encoding = "UTF-8")
  starts <- grep("^\\\\begin\\{verbatim\\}", lines)
  ends <- grep("^\\\\end\\{verbatim\\}", lines)
  session <- new.env(parent = globalenv())
  blocks <- Map(function(from, to) run_block(lines[(from + 1):(to - 1)], session), starts, ends)
  for (i in rev(seq_along(starts))) {
    lines <- c(lines[seq_len(starts[i])], blocks[[i]], lines[ends[i]:length(lines)])
  }
  too_wide <- unlist(blocks)[nchar(unlist(blocks), "width") > 80]
  if (length(too_wide) > 0) message("Wider than the page:\n", paste(too_wide, collapse = "\n"))
  writeLines(enc2utf8(lines), file, useBytes = TRUE)
}

grDevices::pdf(NULL)
invisible(lapply(commandArgs(trailingOnly = TRUE), run_file))
