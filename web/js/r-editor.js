// A box for R code with the same colors as the code on the pages.
// A transparent <textarea> lies on top of a colored copy of its text.

// The class names are those of Quarto's highlighter. The first pattern that matches wins.
const R_TOKENS = [
  ["co", /#.*/],
  ["st", /"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?/],
  ["st", /`[^`\n]*`/],
  ["cn", /\b(?:TRUE|FALSE|NULL|NA(?:_\w+_)?|NaN|Inf)\b(?![\w.])/],
  ["cf", /\b(?:if|else|repeat|while|function|for|in|next|break|switch)\b(?![\w.])/],
  ["at", /[A-Za-z.][\w.]*\s*=(?!=)/],
  ["fu", /[A-Za-z.][\w.]*(?=\s*\()/],
  ["", /[A-Za-z.][\w.]*/],
  ["fl", /\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+/],
  ["dv", /\d+L?/],
  ["ot", /<<?-|->>?/],
  ["sc", /%[^%\n]*%|\|>|[<>=!]=|&&|\|\||::?:?|[-+*\/^<>!&|$@~]/],
];
const R_PATTERN = new RegExp(R_TOKENS.map(([, pattern]) => `(${pattern.source})`).join("|"), "g");

function highlightedR(code) {
  const nodes = [];
  let end = 0;
  for (const match of code.matchAll(R_PATTERN)) {
    const [type] = R_TOKENS[match.slice(1).findIndex((group) => group !== undefined)];
    nodes.push(code.slice(end, match.index), ...(type === "st" ? stringTokens(match[0]) : [token(type, match[0])]));
    end = match.index + match[0].length;
  }
  return [...nodes, code.slice(end)];
}

// Escapes such as \n have their own color inside a string.
const stringTokens = (text) =>
  text.split(/(\\[^])/).filter(Boolean).map((part) => token(part.startsWith("\\") ? "sc" : "st", part));

function token(type, text) {
  const span = document.createElement("span");
  span.className = type;
  span.textContent = text;
  return span;
}

class REditor {
  constructor(code) {
    // Quarto's style sheet expects the colored parts inside a <span> of the <code> element.
    this.colored = document.createElement("span");
    const block = document.createElement("code");
    block.className = "sourceCode r";
    block.append(this.colored);
    const layer = document.createElement("pre");
    layer.setAttribute("aria-hidden", "true");
    layer.append(block);

    this.input = document.createElement("textarea");
    this.input.spellcheck = false;
    this.input.autocapitalize = "off";
    this.input.setAttribute("aria-label", "Your answer");
    this.input.addEventListener("input", () => this.color());

    this.node = document.createElement("div");
    this.node.className = "r-editor";
    this.node.append(layer, this.input);
    this.value = code;
  }

  get value() {
    return this.input.value;
  }

  set value(code) {
    this.input.value = code;
    this.color();
  }

  // The space at the end gives an empty last line its height.
  color() {
    this.colored.replaceChildren(...highlightedR(this.input.value), " ");
  }
}
