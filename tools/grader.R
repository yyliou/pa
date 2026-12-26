# Compares the answers of students with the answer key.
#
# The same functions run in three places: make-keys.R (creates the key), the exercise
# pages (webR in the browser) and pa-key/regrade.html. They therefore always agree.

# ---------- Data and answers ----------

# Every data set has its own folder, because some exercises write files.
create_data <- function(data_code, seed) {
  folder <- file.path(tempdir(), paste0("data-set-", seed))
  dir.create(folder, showWarnings = FALSE)
  data <- new.env(parent = globalenv())
  attr(data, "folder") <- folder
  data$my_seed <- seed
  in_folder_of(data, eval(parse(text = data_code), data))
  data
}

in_folder_of <- function(data, expression) {
  previous <- setwd(attr(data, "folder"))
  on.exit(setwd(previous))
  expression
}

# Runs the code of one answer. Its last value is called "answer".
run_answer <- function(code, data) {
  workspace <- new.env(parent = data)
  note_base_charts(workspace)
  workspace$answer <- eval(parse(text = code), workspace)
  workspace
}

without_graphics_window <- function(expression) {
  grDevices::pdf(NULL)
  on.exit(grDevices::dev.off())
  expression
}

# ---------- Fingerprints of values ----------
# The key holds fingerprints instead of the answers. Names and row names do not count,
# and numbers are compared to six significant digits.

number_text <- function(x) sprintf("%.6g", signif(as.vector(x), 10) + 0)

describe <- function(value) {
  if (is.list(value)) return(unlist(lapply(value, describe)))
  if (is.factor(value) || is.character(value)) return(paste("text", value))
  if (is.logical(value)) return(paste("logical", value))
  if (is.numeric(value)) return(paste("number", number_text(value)))
  stop("Results of this type cannot be compared.")
}

fingerprint <- function(value, salt) {
  file <- tempfile()
  on.exit(unlink(file))
  text <- enc2utf8(paste(c(salt, describe(value)), collapse = "\n"))
  writeBin(charToRaw(text), file)
  substr(unname(tools::md5sum(file)), 1, 12)
}

# One fingerprint for each test and each seed: "error" if the code does not run,
# and "failed" if only this test does not run.
answer_fingerprints <- function(code, tests, data_code, seeds, question) {
  test_fingerprint <- function(test, workspace, salt) {
    tryCatch(fingerprint(eval(parse(text = test), workspace), salt), error = function(e) "failed")
  }
  for_seed <- function(seed) {
    data <- create_data(data_code, seed)
    in_folder_of(data, tryCatch({
      workspace <- run_answer(code, data)
      vapply(tests, test_fingerprint, "", workspace = workspace, salt = paste(question, seed))
    }, error = function(e) rep("error", length(tests))))
  }
  suppressWarnings(without_graphics_window(unlist(lapply(seeds, for_seed), use.names = FALSE)))
}

# ---------- Checks of charts ----------

# "TRUE" or "FALSE" for each check; "error" if the code does not run.
answer_checks <- function(code, checks, data_code, seed) {
  passes <- function(check, workspace) {
    tryCatch(isTRUE(eval(parse(text = check), workspace)), error = function(e) FALSE)
  }
  data <- create_data(data_code, seed)
  suppressWarnings(without_graphics_window(in_folder_of(data, tryCatch({
    workspace <- run_answer(code, data)
    as.character(vapply(checks, passes, logical(1), workspace = workspace))
  }, error = function(e) rep("error", length(checks))))))
}

has_unit <- function(label) grepl("[(（].+[)）]", label)

# ---------- Checks of base charts ----------
# Base charts leave no object behind. Therefore the arguments of these functions are noted
# in "base_charts" while the code of an answer runs.

BASE_CHARTS <- list(barplot = graphics::barplot, hist = graphics::hist, boxplot = graphics::boxplot)

note_base_charts <- function(workspace) {
  workspace$base_charts <- list()
  for (name in names(BASE_CHARTS)) assign(name, noting(name, workspace), workspace)
}

noting <- function(name, workspace) {
  force(name)
  function(...) {
    workspace$base_charts[[name]] <- list(...)
    BASE_CHARTS[[name]](...)
  }
}

# The values that a base chart shows: its first argument without a name, or "height" or "x".
charted_values <- function(chart) {
  named <- intersect(c("height", "x"), names(chart))
  if (length(named) > 0) return(chart[[named[1]]])
  is_unnamed <- if (is.null(names(chart))) rep(TRUE, length(chart)) else names(chart) == ""
  chart[[which(is_unnamed)[1]]]
}

bars_are <- function(chart, values) {
  heights <- charted_values(chart)
  labels <- if (is.null(chart$names.arg)) names(heights) else chart$names.arg
  isTRUE(all.equal(as.numeric(heights), as.numeric(values))) && identical(as.character(labels), names(values))
}

axis_starts_at_zero <- function(chart) is.null(chart$ylim) || min(chart$ylim) == 0

# ---------- Checks of ggplot2 charts ----------

layer_with <- function(plot, geoms) {
  has_geom <- vapply(plot$layers, function(layer) inherits(layer$geom, geoms), logical(1))
  ggplot2::layer_data(plot, which(has_geom)[1])
}

points_of <- function(plot) layer_with(plot, "GeomPoint")
pair_text <- function(x, y) paste(number_text(x), number_text(y))
match_one_to_one <- function(a, b) {
  pairs <- unique(data.frame(a = as.character(a), b = as.character(b)))
  !anyDuplicated(pairs$a) && !anyDuplicated(pairs$b)
}

shows_points <- function(plot, x, y) {
  points <- points_of(plot)
  identical(sort(pair_text(points$x, points$y)), sort(pair_text(x, y)))
}

colors_show <- function(plot, x, y, group) {
  points <- points_of(plot)
  color_scale <- ggplot2::ggplot_build(plot)$plot$scales$get_scales("colour")
  color_scale$is_discrete() &&
    match_one_to_one(points$colour, group[match(pair_text(points$x, points$y), pair_text(x, y))])
}

panels_show <- function(plot, x, y, group) {
  points <- points_of(plot)
  match_one_to_one(points$PANEL, group[match(pair_text(points$x, points$y), pair_text(x, y))])
}

all_points_are <- function(plot, color) {
  all(grDevices::col2rgb(points_of(plot)$colour) == as.vector(grDevices::col2rgb(color)))
}

bars_show_counts <- function(plot, group) {
  bars <- layer_with(plot, c("GeomBar", "GeomCol"))
  heights <- tapply(bars$ymax - bars$ymin, bars$x, sum)
  identical(as.numeric(heights), as.numeric(table(group)))
}

# A unit stands in brackets, for example "Weight (1000 lb)".
have_units <- function(plot) {
  labels <- ggplot2::get_labs(plot)
  all(has_unit(c(labels$x, labels$y)))
}

has_no_legend <- function(plot) {
  parts <- ggplot2::ggplotGrob(plot)
  legends <- parts$grobs[startsWith(parts$layout$name, "guide-box")]
  all(vapply(legends, inherits, logical(1), what = "zeroGrob"))
}

shows_linear_trend <- function(plot, x, y) {
  trend <- stats::coef(stats::lm(y ~ x))
  line <- layer_with(plot, c("GeomSmooth", "GeomLine", "GeomAbline"))
  if (!is.null(line$slope)) return(isTRUE(all.equal(c(line$intercept[1], line$slope[1]), unname(trend), tolerance = 0.01)))
  isTRUE(all.equal(line$y, trend[[1]] + trend[[2]] * line$x, tolerance = 0.01))
}

# ---------- Checks of lattice charts ----------

panel_points <- function(plot) lapply(plot$panel.args, function(panel) pair_text(panel$x, panel$y))

lattice_shows_points <- function(plot, x, y) {
  inherits(plot, "trellis") && identical(sort(unlist(panel_points(plot))), sort(pair_text(x, y)))
}

lattice_panels_show <- function(plot, x, y, group) {
  expected <- split(pair_text(x, y), group)
  sorted_text <- function(panels) sort(vapply(panels, function(points) toString(sort(points)), ""))
  identical(unname(sorted_text(panel_points(plot))), unname(sorted_text(expected)))
}
