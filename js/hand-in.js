// Exercises page: shows the opening hours of the exercises, what a student has submitted
// and the scores, and hands in the midterm and the final project. Needs schedule.js and pcloud.js.

const EXERCISE_COUNT = 12;
const FILE_PREFIX = { midterm: "pa-mid", final: "pa-fin" };
const page = {
  studentId: byId("student-id"),
  summary: byId("status-summary"),
  form: byId("hand-in-form"),
  dropArea: byId("drop-area"),
  fileInput: byId("file-input"),
  chosenFiles: byId("chosen-files"),
  work: byId("work"),
  problem: byId("form-problem"),
  button: byId("hand-in-button"),
  result: byId("result"),
  hours: [...document.querySelectorAll(".hours[data-work]")],
  statuses: [...document.querySelectorAll(".status[data-work]")],
  scores: [...document.querySelectorAll(".score-cell[data-work]")],
};

let files = [];
let submitted = new Map();   // work -> receipt, see findReceipts()
let finalScores = new Map(); // work -> score

// ---------- Table ----------

function describeStatus(receipt) {
  if (!receipt) return "Not yet";
  const count = receipt.versions > 1 ? ` (${receipt.versions}×)` : "";
  return `✓ ${taipeiTime.format(receipt.time)}${count}`;
}

// The score of a receipt is provisional, because the browser of the student computed it.
function describeScore(work) {
  if (finalScores.has(work)) return finalScores.get(work);
  const provisional = submitted.get(work)?.score;
  return provisional === undefined ? "–" : `${provisional}*`;
}

function showStatuses() {
  for (const cell of page.statuses) {
    const receipt = submitted.get(cell.dataset.work);
    cell.textContent = describeStatus(receipt);
    cell.classList.toggle("is-handed-in", Boolean(receipt));
  }
  page.scores.forEach((cell) => { cell.textContent = describeScore(cell.dataset.work); });
  const exercises = [...submitted.keys()].filter((work) => work.startsWith("ex")).length;
  page.summary.textContent = `You have submitted ${exercises} of ${EXERCISE_COUNT} exercises.`;
}

function clearStatuses(summary = "") {
  submitted = new Map();
  finalScores = new Map();
  page.scores.forEach((cell) => { cell.textContent = "–"; });
  page.statuses.forEach((cell) => {
    cell.textContent = "–";
    cell.classList.remove("is-handed-in");
  });
  page.summary.textContent = summary;
}

async function refreshStatuses() {
  if (!hasValidStudentId()) return clearStatuses();
  const studentId = currentStudentId();
  try {
    const folder = await readGradesFolder();
    const [receipts, scores] = await Promise.all([findReceipts(studentId, folder), findFinalScores(studentId, folder)]);
    if (studentId !== currentStudentId()) return;
    submitted = receipts;
    finalScores = scores;
    showStatuses();
  } catch {
    clearStatuses("The list could not be loaded. Please reload the page.");
  }
}

// ---------- Midterm and final project ----------

const extension = (file) => (/\.[^.]+$/.exec(file.name) ?? [""])[0].toLowerCase();
const chosenFile = (type) => files.find((file) => extension(file) === type);
const selectedWork = () => page.work.value;

// A new file replaces a chosen file with the same name.
function addFiles(newFiles) {
  const newNames = new Set(newFiles.map((file) => file.name));
  files = [...files.filter((file) => !newNames.has(file.name)), ...newFiles];
  showResult("");
  showForm();
}

function removeFile(file) {
  files = files.filter((other) => other !== file);
  showForm();
}

function findProblem() {
  if (!hasValidStudentId()) return "Type your student ID at the top of this page.";
  if (!selectedWork()) return "Choose the work.";
  if (files.length !== 2 || !chosenFile(".pdf") || !chosenFile(".rmd")) return "Choose exactly two files, the PDF and the .Rmd file.";
  return "";
}

// The .Rmd file must be written with the template and contain the student ID.
async function findTemplateProblem(studentId) {
  const text = await chosenFile(".rmd").text();
  if (!text.includes("UUIDgenerate(")) return "The .Rmd file has no UUID. Please use the project template.";
  if (!text.toUpperCase().includes(studentId)) return `The .Rmd file does not contain the student ID ${studentId}.`;
  return "";
}

function fileItem(file) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Remove";
  button.addEventListener("click", () => removeFile(file));
  item.append(file.name, button);
  return item;
}

function showForm() {
  const problem = findProblem();
  page.chosenFiles.replaceChildren(...files.map(fileItem));
  page.problem.textContent = files.length > 0 ? problem : "";
  page.button.disabled = files.length === 0 || problem !== "";
  page.button.textContent = hasValidStudentId() ? `Hand in as ${currentStudentId()}` : "Hand in";
}

function showResult(text, isProblem = false) {
  page.result.textContent = text;
  page.result.classList.toggle("is-problem", isProblem);
}

const nameForUpload = (file, work, studentId) => `${FILE_PREFIX[work]}-${studentId}${extension(file).replace("rmd", "Rmd")}`;

async function handIn(event) {
  event.preventDefault();
  const work = selectedWork();
  const studentId = currentStudentId();
  const namedFiles = files.map((file) => ({ file, name: nameForUpload(file, work, studentId) }));
  page.button.disabled = true;
  const templateProblem = await findTemplateProblem(studentId);
  if (templateProblem) {
    showResult(templateProblem, true);
    page.button.disabled = false;
    return;
  }
  showResult("Uploading. Please keep this page open.");
  try {
    await uploadFiles(linkCode(linkOf(`upload-${work}`)), studentId, namedFiles);
  } catch (error) {
    showResult(`The upload did not work (${error.message}). Please try again.`, true);
    page.button.disabled = false;
    return;
  }
  files = [];
  showForm();
  await confirmHandIn(work, studentId, namedFiles);
}

async function confirmHandIn(work, studentId, namedFiles) {
  const names = namedFiles.map(({ name }) => name).join(", ");
  const received = `Received for ${studentId} on ${taipeiTime.format(new Date())}: ${names}.`;
  showResult(received);
  try {
    await leaveReceipt(work, studentId);
    await refreshStatuses();
  } catch {
    showResult(`${received} The table above could not be updated, so please keep a screenshot of this message.`);
  }
}

// ---------- Events ----------

function studentIdChanged() {
  if (hasValidStudentId()) rememberStudentId(currentStudentId());
  showForm();
  refreshStatuses();
}

// Files can be dropped anywhere on the page. The drop area only shows where they go.
function setUpDropArea() {
  const highlight = (isOver) => page.dropArea.classList.toggle("is-over", isOver);
  document.addEventListener("dragover", (event) => { event.preventDefault(); highlight(true); });
  document.addEventListener("dragleave", (event) => { if (!event.relatedTarget) highlight(false); });
  document.addEventListener("drop", (event) => {
    event.preventDefault();
    highlight(false);
    if (event.dataTransfer.files.length === 0) return;
    page.dropArea.scrollIntoView({ block: "center" });
    addFiles([...event.dataTransfer.files]);
  });
  page.fileInput.addEventListener("change", () => {
    addFiles([...page.fileInput.files]);
    page.fileInput.value = "";
  });
}

page.hours.forEach((cell) => { cell.textContent = describeHours(openingHours(cell.dataset.work), "\n"); });
page.studentId.value = rememberedStudentId();
page.studentId.addEventListener("input", studentIdChanged);
page.work.addEventListener("change", showForm);
page.form.addEventListener("submit", handIn);
setUpDropArea();
studentIdChanged();
