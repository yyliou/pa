# Creates web/js/keys/ from the answers in pa-key/ and the data code in web/exercise*.qmd.
# Run it in the folder "pa" after every change of a question, its data or an answer:
#
#   Rscript tools/make-keys.R
#
# pa-key/ contains the answers. Git ignores that folder. The files in web/js/keys/ are
# public. They contain fingerprints, from which the answers cannot be read.

library(jsonlite)
source("tools/grader.R")

DATA_SETS <- 1:50   # the student ID chooses one of these data sets

# ---------- How pa-key/ex*.R describes a question ----------

code_of <- function(expression) paste(deparse(expression, width.cutoff = 500), collapse = "\n")

# Any code that gives the right result, also with other data.
# "tests" are expressions that use the student's objects, for example a function.
code_question <- function(points, solution, tests = "answer") {
  list(type = "code", points = points, solution = code_of(substitute(solution)), tests = tests)
}

# A value that the student works out without code.
typed_question <- function(points, solution) {
  list(type = "typed", points = points, solution = code_of(substitute(solution)), tests = "answer")
}

# The text of the right choice on the page.
choice_question <- function(points, solution) {
  list(type = "choice", points = points, solution = code_of(substitute(solution)), tests = "answer")
}

# A chart. The points are divided equally among the checks.
chart_question <- function(points, solution, checks) {
  list(type = "chart", points = points, solution = code_of(substitute(solution)), checks = checks)
}

# ---------- From a question to its public key ----------

read_data_code <- function(page) {
  lines <- readLines(page, encoding = "UTF-8")
  start <- grep("^```.*\\.exercise-data", lines)
  end <- start + grep("^```", lines[-seq_len(start)])[1]
  paste(lines[(start + 1):(end - 1)], collapse = "\n")
}

fingerprint_key <- function(question, name, data_code) {
  prints <- answer_fingerprints(question$solution, question$tests, data_code, DATA_SETS, name)
  if (any(c("error", "failed") %in% prints)) stop("The solution of ", name, " does not run.")
  matrix(prints, nrow = length(DATA_SETS), byrow = TRUE)
}

check_solution <- function(question, name, data_code) {
  for (seed in DATA_SETS) {
    passed <- answer_checks(question$solution, question$checks, data_code, seed)
    if (any(passed != "TRUE")) stop("The solution of ", name, " fails with data set ", seed, ": ", toString(passed))
  }
}

strings_in <- function(expression) {
  if (is.character(expression)) return(expression)
  if (is.call(expression) || is.expression(expression)) unlist(lapply(as.list(expression), strings_in))
}

# Every text that a solution can return must be a choice on the page.
check_choices <- function(question, name, page) {
  items <- grep("^- ", readLines(page, encoding = "UTF-8"), value = TRUE)
  choices <- gsub("`", "", sub("^- ", "", items))
  missing <- setdiff(strings_in(parse(text = question$solution)), choices)
  if (length(missing) > 0) stop(name, " is not a choice on the page: ", toString(missing))
}

public_key <- function(question, name, data_code) {
  key <- list(type = unbox(question$type), points = unbox(question$points))
  if (question$type == "chart") {
    check_solution(question, name, data_code)
    return(c(key, list(checks = unname(question$checks), checkNames = names(question$checks))))
  }
  c(key, list(tests = question$tests, fingerprints = fingerprint_key(question, name, data_code)))
}

write_key <- function(key_file) {
  exercise <- source(key_file, local = new.env(parent = globalenv()))$value
  id <- sub("\\.R$", "", basename(key_file))
  total <- sum(vapply(exercise$questions, `[[`, numeric(1), "points"))
  if (total != 100) stop(id, " has ", total, " points instead of 100.")

  invisible(lapply(exercise$packages, library, character.only = TRUE))
  page <- sprintf("web/exercise%s.qmd", sub("ex", "", id))
  data_code <- read_data_code(page)
  names <- paste(id, names(exercise$questions), sep = "-")
  is_choice <- vapply(exercise$questions, `[[`, "", "type") == "choice"
  Map(check_choices, exercise$questions[is_choice], names[is_choice], page)
  questions <- Map(public_key, exercise$questions, names, MoreArgs = list(data_code = data_code))
  key <- list(id = unbox(id), packages = as.character(exercise$packages), dataSets = unbox(length(DATA_SETS)),
              dataCode = unbox(data_code), questions = questions)
  write_script(sprintf("(window.EXERCISE_KEYS ??= {}).%s = %s;", id, toJSON(key)), paste0(id, ".js"))
}

write_script <- function(text, file) {
  dir.create("web/js/keys", showWarnings = FALSE)
  writeLines(enc2utf8(text), file.path("web/js/keys", file), useBytes = TRUE)
  message("web/js/keys/", file)
}

grader_code <- paste(readLines("tools/grader.R", encoding = "UTF-8"), collapse = "\n")
write_script(sprintf("window.GRADER_CODE = %s;", toJSON(unbox(grader_code))), "grader-code.js")
invisible(lapply(list.files("pa-key", "^ex[0-9]+\\.R$", full.names = TRUE), write_key))
