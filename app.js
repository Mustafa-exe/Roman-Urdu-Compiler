const $ = (id) => document.getElementById(id);

const starterFiles = {
  "main.rc": [
    "// RomanC example",
    "adad a = 10;",
    "adad b = 20;",
    "adad result = a + b;",
    "",
    "agar (result >= 30) {",
    '  likho("Pass");',
    "} warna {",
    '  likho("Fail");',
    "}",
    "",
    "likho(result);",
    "",
  ].join("\n"),
  "functions.rc": "// Add reusable RomanC functions here.\n",
  "grammar.cfg": "Program → Statement*\nStatement → Declaration | Output\n",
};

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    $("status-analysis").textContent = "Browser storage unavailable";
  }
}

const files = new Map(readStorage("romanc-files", Object.entries(starterFiles)));
let activeFile = files.has("main.rc") ? "main.rc" : files.keys().next().value;
const source = $("source");
const phases = [
  ["Lexical Analysis", "tokens"],
  ["Syntax Analysis", "ast"],
  ["Semantic Analysis", "symbols"],
  ["Intermediate Code", "intermediate"],
  ["Code Optimization", "optimized"],
  ["Target Code Generation", "assembly"],
];
const tabs = [
  ["output", "Output"], ["terminal", "Terminal"], ["problems", "Problems"],
  ["tokens", "Tokens"], ["symbols", "Symbol Table"], ["ast", "AST"],
  ["intermediate", "Intermediate Code"], ["optimized", "Optimized Code"],
  ["assembly", "Assembly"],
];
const emptyPanels = {
  output: "RomanC workspace ready.\nSelect Analyze to preview tokens from the active source file.",
  terminal: "Execution requires the compiler backend.",
  problems: "Run Analyze to check for unrecognized characters.",
  tokens: "Run Analyze to inspect the token stream.",
};
let panels = { ...emptyPanels };
let activeTab = "output";
const keywords = new Set(["adad", "agar", "warna", "likho"]);
const pattern = /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<string>"(?:\\[^\r\n]|[^"\\\r\n])*")|(?<number>\d+(?:\.\d+)?)|(?<identifier>[A-Za-z_]\w*)|(?<operator>==|!=|<=|>=|&&|\|\||[=+\-*/%<>!])|(?<delimiter>[()[\]{},;])|(?<space>\s+)|(?<invalid>[\s\S])/g;

function scan(text) {
  return Array.from(text.matchAll(pattern), (match) => {
    const kind = Object.keys(match.groups).find((key) => match.groups[key] !== undefined);
    return {
      value: match[0],
      offset: match.index,
      kind: kind === "identifier" && keywords.has(match[0]) ? "keyword" : kind,
    };
  });
}

function cursorPosition(offset = source.selectionStart) {
  const preceding = source.value.slice(0, offset);
  const line = preceding.split("\n").length;
  const column = offset - preceding.lastIndexOf("\n");
  return { line, column };
}

function syncScroll() {
  $("lines").scrollTop = source.scrollTop;
  $("highlight").scrollTop = source.scrollTop;
  $("highlight").scrollLeft = source.scrollLeft;
}

function renderSource() {
  const layer = document.createDocumentFragment();
  const tokens = activeFile.endsWith(".rc") ? scan(source.value) : [{ value: source.value }];
  for (const { kind, value } of tokens) {
    if (["keyword", "number", "string", "comment", "invalid"].includes(kind)) {
      const span = document.createElement("span");
      span.className = kind;
      span.textContent = value;
      layer.append(span);
    } else {
      layer.append(value);
    }
  }
  layer.append("\n");
  $("highlight").replaceChildren(layer);
  $("lines").textContent = source.value.split("\n").map((_, index) => index + 1).join("\n") + "\n";
  updateCursor();
  syncScroll();
}

function updateCursor() {
  const { line, column } = cursorPosition();
  $("cursor").textContent = "Ln " + line + ", Col " + column;
}

function openFile(name) {
  activeFile = name;
  source.value = files.get(name);
  source.setSelectionRange(0, 0);
  source.scrollTop = source.scrollLeft = 0;
  for (const id of ["editor-file", "status-file"]) $(id).textContent = name;
  $("breadcrumb").textContent = "Project  ›  " + name;
  $("analyze").disabled = !name.endsWith(".rc");
  const buttons = Array.from(files.keys(), (filename) => {
    const button = document.createElement("button");
    const icon = document.createElement("span");
    const label = document.createElement("span");
    icon.className = "file-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "◇";
    label.textContent = filename;
    button.className = "file";
    if (filename === name) button.setAttribute("aria-current", "true");
    button.append(icon, label);
    button.addEventListener("click", () => {
      openFile(filename);
      source.focus();
    });
    return button;
  });
  $("file-list").replaceChildren(...buttons);
  renderSource();
  resetAnalysis();
}

function saveFiles() {
  store("romanc-files", Array.from(files));
}

function addFile(filename, contents) {
  let name = filename;
  const extension = filename.lastIndexOf(".");
  const stem = extension > 0 ? filename.slice(0, extension) : filename;
  const suffix = extension > 0 ? filename.slice(extension) : "";
  for (let copy = 2; files.has(name); copy += 1) {
    name = stem + "-" + copy + suffix;
  }
  files.set(name, contents);
  openFile(name);
  saveFiles();
  source.focus();
}

function switchTab(id) {
  activeTab = id;
  for (const button of $("console-tabs").children) {
    const selected = button.id === "tab-" + id;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  $("console-content").setAttribute("aria-labelledby", "tab-" + id);
  $("console-output").textContent = panels[id] ?? "This phase requires the compiler backend.";
  $("console-content").scrollTop = 0;
  $("console-content").scrollLeft = 0;
}

function setAnalysis(status, state, summary = status) {
  for (const id of ["pipeline-status", "lexical-status"]) {
    $(id).textContent = status;
    $(id).dataset.state = state;
  }
  $("status-analysis").textContent = summary;
}

function resetAnalysis() {
  panels = { ...emptyPanels };
  setAnalysis("Pending", "pending", "Ready");
  switchTab(activeTab);
}

function analyze() {
  const tokens = scan(source.value).filter(({ kind }) => kind !== "space" && kind !== "comment");
  const diagnostics = [];
  const rows = tokens.map(({ offset, kind, value }) => {
    const { line, column } = cursorPosition(offset);
    const location = line + ":" + column;
    if (kind === "invalid") diagnostics.push(location + "  Unrecognized character " + JSON.stringify(value));
    return location.padEnd(9) + kind.padEnd(13) + value;
  });
  panels.tokens = rows.join("\n") || "No tokens found.";
  panels.problems = diagnostics.join("\n") || "No unrecognized characters found.";
  panels.output = activeFile + " · " + tokens.length + " tokens · " + diagnostics.length + " lexical issues";
  setAnalysis(diagnostics.length ? "Issues" : "Scanned", diagnostics.length ? "issues" : "complete", panels.output);
  switchTab(diagnostics.length ? "problems" : "tokens");
}

for (const [id, label] of tabs) {
  const button = document.createElement("button");
  button.id = "tab-" + id;
  button.setAttribute("role", "tab");
  button.setAttribute("aria-controls", "console-content");
  button.textContent = label;
  button.addEventListener("click", () => switchTab(id));
  $("console-tabs").append(button);
}
$("console-tabs").addEventListener("keydown", (event) => {
  const index = tabs.findIndex(([id]) => id === activeTab);
  const targets = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 };
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  const [id] = tabs[(targets[event.key] + tabs.length) % tabs.length];
  switchTab(id);
  $("tab-" + id).focus();
});
for (const [index, [label, tab]] of phases.entries()) {
  const card = document.createElement("article");
  const header = document.createElement("header");
  const badge = document.createElement("span");
  const details = document.createElement("button");
  card.className = "phase";
  badge.className = "badge";
  badge.textContent = index === 0 ? "Pending" : "Unavailable";
  if (index === 0) badge.id = "lexical-status";
  details.textContent = "View details";
  details.setAttribute("aria-label", "View " + label + " details");
  details.addEventListener("click", () => {
    switchTab(tab);
    $("tab-" + tab).focus();
  });
  header.append(label, badge);
  card.append(header, details);
  $("phases").append(card);
}

for (const id of ["explorer", "pipeline"]) {
  const toggle = $("toggle-" + id);
  const panel = $(id);
  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  setOpen(!matchMedia("(max-width: 650px)").matches);
  toggle.addEventListener("click", () => setOpen(panel.hidden));
}

source.addEventListener("input", () => {
  files.set(activeFile, source.value);
  renderSource();
  resetAnalysis();
  saveFiles();
});
source.addEventListener("scroll", syncScroll);
source.addEventListener("selectionchange", updateCursor);
$("new-file").addEventListener("click", () => addFile("untitled.rc", ""));
$("open-file").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    addFile(file.name, await file.text());
  } catch {
    $("status-analysis").textContent = "Could not open " + file.name;
  }
});
$("download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([source.value], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = activeFile;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("analyze").addEventListener("click", analyze);
$("show-problems").addEventListener("click", () => {
  switchTab("problems");
  $("tab-problems").focus();
});
function updateParser() {
  $("status-parser").textContent = "Parser: " + $("parser").value;
}
$("parser").addEventListener("change", updateParser);

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").textContent = theme === "light" ? "Dark theme" : "Light theme";
}
applyTheme(readStorage("romanc-theme", "dark"));
$("theme").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(theme);
  store("romanc-theme", theme);
});
updateParser();
openFile(activeFile);
