# Figures of the lecture notes of Chapter 3. Run it in the folder ch3.

library(lattice)

BLUE <- "#1F497D"
LIGHT_BLUE <- "#A9B8D3"
FONTS <- c(en = "TeX Gyre Pagella", zh = "cwTeX Q Yuan")

LABELS <- list(
  en = c(temperature = "Daily maximum temperature (°F)", days = "Days",
         weight = "Weight (1000 lb)", economy = "Miles per gallon", cylinders = "cylinders"),
  zh = c(temperature = "每日最高氣溫（°F）", days = "天數",
         weight = "車重（千磅）", economy = "每加侖英里數", cylinders = "汽缸")
)

save_figure <- function(language, number, width, height, draw) {
  folder <- file.path("figures", language)
  dir.create(folder, recursive = TRUE, showWarnings = FALSE)
  cairo_pdf(file.path(folder, sprintf("ch3-fig%02d.pdf", number)), width, height,
            family = FONTS[[language]], pointsize = 9)
  par(mar = c(4, 4, 0.5, 0.5), mgp = c(2.4, 0.7, 0), las = 1, bty = "l")
  draw()
  dev.off()
}

draw_histogram <- function(labels) {
  hist(airquality$Temp, breaks = seq(55, 100, by = 5), main = "", col = LIGHT_BLUE, border = "white",
       xlab = labels[["temperature"]], ylab = labels[["days"]])
}

draw_scatter_plot <- function(labels) {
  plot(mtcars$wt, mtcars$mpg, pch = 19, col = BLUE, xlab = labels[["weight"]], ylab = labels[["economy"]])
  abline(lm(mpg ~ wt, data = mtcars), col = "#AB241A", lwd = 1.5)
}

draw_panels <- function(labels, font) {
  groups <- factor(mtcars$cyl, labels = paste(sort(unique(mtcars$cyl)), labels[["cylinders"]]))
  print(xyplot(mpg ~ wt | groups, data = mtcars, layout = c(3, 1), pch = 19, par.strip.text = list(lines = 1.4), col = BLUE,
               xlab = labels[["weight"]], ylab = labels[["economy"]],
               par.settings = list(strip.background = list(col = "#E8EDF5"), axis.line = list(col = "grey50"),
                                   grid.pars = list(fontfamily = font), fontsize = list(text = 9, points = 6))))
}

for (language in names(LABELS)) {
  labels <- LABELS[[language]]
  save_figure(language, 1, 4.6, 2.7, function() draw_histogram(labels))
  save_figure(language, 2, 4.6, 3.0, function() draw_scatter_plot(labels))
  save_figure(language, 3, 5.6, 2.4, function() draw_panels(labels, FONTS[[language]]))
}
