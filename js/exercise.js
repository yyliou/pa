// An exercise page: students run R code, submit all answers at once, and see their score.
// Needs schedule.js, pcloud.js, r-editor.js, grader.js and the key of the exercise.
//
// Each ".question" block of the page has the name of its question in "data-question". It contains
//   nothing                 an empty box for code
//   a code block            the code that stands in the box at the beginning
//   a list                  the choices, of which one is right

const [exerciseKey] = Object.values(window.EXERCISE_KEYS);
const MAX_SUBMISSIONS = 2;
const BLANK = "______";
const TYPING_PAUSE = 600; // milliseconds after which the student ID counts as complete

const exerciseName = `Exercise ${exerciseKey.id.replace("ex", "")}`;
const hours = openingHours(exerciseKey.id);
const isPreview = location.protocol === "file:"; // the teacher opens the page from the folder
const uploadCode = linkCode(linkOf("upload-page"));
const view = {
  hours: byId("opening-hours"),
  studentId: byId("student-id"),
  submissionCount: byId("submission-count"),
  rStatus: byId("r-status"),
  data: byId("data-output"),
  notice: byId("submit-notice"),
  button: byId("submit-button"),
  score: byId("score"),
};

let session = null;      // R, as soon as it is ready
let data = null;         // the data of the current student
let owner = null;        // the student whose answers are on the page
let submissions = 0;
let bestScore;           // of the submissions, undefined without one
let isBusy = false;

// ---------- Page elements ----------

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function runButton(onClick) {
  const node = element("button", "run-button", "Run");
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function chart(image) {
  const canvas = element("canvas", "r-chart");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas;
}

function showOutput(target, { text, images }) {
  target.replaceChildren(...(text ? [element("pre", "", text)] : []), ...images.map(chart));
}

// Phone keyboards type curly quotation marks, which R does not accept.
const withStraightQuotes = (code) => code.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

// ---------- Questions ----------

class Question {
  constructor(block) {
    this.name = block.dataset.question;
    this.key = exerciseKey.questions[this.name];
    this.result = element("div", "question-result");
    this.result.setAttribute("role", "status");
    block.prepend(element("p", "question-points", `${this.key.points} points`));
    block.append(this.result);
    block.addEventListener("input", answersChanged);
  }

  showResult({ points, notes }) {
    const list = element("ul");
    list.append(...notes.map(({ text, passed }) => element("li", passed ? "is-passed" : "is-failed", `${passed ? "✓" : "✗"} ${text}`)));
    this.result.replaceChildren(element("strong", "", `${points} of ${this.key.points} points`), list);
  }

  clearResult() {
    this.result.replaceChildren();
  }

  clearOutput() {}
}

class CodeQuestion extends Question {
  constructor(block) {
    const start = block.querySelector("pre");
    const startCode = start?.textContent.trim() ?? "";
    if (start) [...block.children].find((child) => child.contains(start)).remove();
    super(block);

    this.startCode = startCode;
    this.editor = new REditor(startCode);
    this.output = element("div", "r-output");
    this.result.before(this.editor.node, this.output);
    if (this.key.type !== "typed") this.allowRunning();
  }

  allowRunning() {
    this.editor.node.after(runButton(() => this.run()));
    this.editor.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) this.run();
    });
  }

  get answer() {
    const code = withStraightQuotes(this.editor.value).trim();
    return code === this.startCode && code.includes(BLANK) ? "" : code;
  }

  set answer(code) {
    this.editor.value = code || this.startCode;
  }

  clearOutput() {
    this.output.replaceChildren();
  }

  async run() {
    const say = (text) => showOutput(this.output, { text, images: [] });
    if (!hasValidStudentId()) return say("Type your student ID at the top of this page first.");
    if (!data) return say(view.rStatus.textContent);
    try {
      showOutput(this.output, await session.run(withStraightQuotes(this.editor.value), data));
    } catch (error) {
      say(error.message);
    }
  }
}

class ChoiceQuestion extends Question {
  constructor(block) {
    super(block);
    this.options = [...block.querySelectorAll(":scope > ul > li")].map((item) => this.option(item));
  }

  option(item) {
    const text = item.textContent.trim();
    const label = element("label", "choice");
    const input = element("input");
    input.type = "radio";
    input.name = `question-${this.name}`;
    input.value = text;
    const description = element("span");
    description.append(...item.childNodes);
    label.append(input, description);
    item.replaceChildren(label);
    return input;
  }

  // The chosen text as an R value, so that all answers are graded in the same way.
  get answer() {
    const chosen = this.options.find((input) => input.checked);
    return chosen ? JSON.stringify(chosen.value) : "";
  }

  set answer(code) {
    this.options.forEach((input) => { input.checked = JSON.stringify(input.value) === code; });
  }
}

function createQuestion(block) {
  const isChoice = exerciseKey.questions[block.dataset.question].type === "choice";
  return isChoice ? new ChoiceQuestion(block) : new CodeQuestion(block);
}

const currentAnswers = () => Object.fromEntries(questions.map(({ name, answer }) => [name, answer]));

// ---------- Answers on this computer ----------

const storageKey = () => `pa-${exerciseKey.id}-${currentStudentId()}`;

function savedWork() {
  try { return JSON.parse(localStorage.getItem(storageKey())) ?? {}; } catch { return {}; }
}

function saveWork(work) {
  try { localStorage.setItem(storageKey(), JSON.stringify(work)); } catch { /* not stored */ }
}

function answersChanged() {
  if (currentStudentId() === owner) saveWork({ answers: currentAnswers() });
  showForm();
}

// Another student must not see the answers of the previous one. Answers without an owner stay.
function showAnswersOf(studentId) {
  if (studentId === owner) return;
  const { answers } = savedWork();
  if (answers || owner) questions.forEach((question) => { question.answer = answers?.[question.name] ?? ""; });
  owner = studentId;
}

// ---------- Student ID, data and number of submissions ----------

let typingTimer;

function studentIdTyped() {
  data = null;
  submissions = 0;
  bestScore = undefined;
  view.data.replaceChildren();
  view.score.textContent = "";
  questions.forEach((question) => {
    question.clearResult();
    question.clearOutput();
  });
  showForm();
  clearTimeout(typingTimer);
  typingTimer = setTimeout(openStudentWork, TYPING_PAUSE);
}

async function openStudentWork() {
  if (hasValidStudentId()) {
    rememberStudentId(currentStudentId());
    showAnswersOf(currentStudentId());
    await Promise.all([loadData(), countSubmissions()]);
  }
  showForm();
}

async function loadData() {
  if (!session) return;
  const studentId = currentStudentId();
  const dataSet = dataSetOf(studentId, exerciseKey.dataSets);
  const newData = await session.createData(exerciseKey.dataCode, dataSet);
  const output = await session.run(`my_seed <- ${dataSet}\n${view.data.dataset.show}`, newData);
  if (studentId !== currentStudentId()) return;
  data = newData;
  showOutput(view.data, { ...output, text: `my_seed <- ${dataSet}   # your data set\n${output.text}` });
}

async function countSubmissions() {
  const studentId = currentStudentId();
  const receipts = await findReceipts(studentId).catch(() => new Map());
  if (studentId !== currentStudentId()) return;
  const receipt = receipts.get(exerciseKey.id);
  if ((receipt?.versions ?? 0) > submissions) {
    submissions = receipt.versions;
    bestScore = receipt.score;
  }
}

// ---------- Opening hours ----------

const isOpen = () => isPreview || (hours !== null && isOpenAt(hours, currentTime()));

function describeOpening() {
  if (isPreview) return `Teacher's preview: the page is open only because you opened the file on your computer. Students can open it on the website: ${describeHours(hours)}.`;
  if (!hours) return "The opening hours of this exercise will be announced in class.";
  const range = `${describeHours(hours)} (UTC+8)`;
  if (isOpen()) return `Open: ${range}. You cannot submit after the closing time.`;
  return currentTime() < hours.opens ? `This exercise is not open yet. Opening hours: ${range}.` : `This exercise is closed. It was open: ${range}.`;
}

function showOpening() {
  document.body.classList.toggle("is-open", isOpen());
  view.hours.textContent = describeOpening();
}

// ---------- Submitting ----------

function describeSubmissions() {
  if (!hasValidStudentId()) return "";
  const score = bestScore === undefined ? "" : ` Your score: ${bestScore} of 100.`;
  return `You have used ${submissions} of ${MAX_SUBMISSIONS} submissions.${score}`;
}

function describeEmptyAnswers() {
  const count = questions.filter((question) => !question.answer).length;
  if (count === 0) return "All questions have an answer.";
  return count === 1 ? "One question has no answer yet." : `${count} questions have no answer yet.`;
}

function showForm() {
  const isReady = Boolean(data) && hasValidStudentId();
  const isAllowed = submissions < MAX_SUBMISSIONS;
  view.submissionCount.textContent = describeSubmissions();
  view.notice.textContent = isAllowed ? describeEmptyAnswers() : "You have no submissions left for this exercise.";
  view.studentId.disabled = isBusy;
  view.button.disabled = isBusy || !isReady || !isAllowed;
  view.button.textContent = hasValidStudentId() ? `Submit ${exerciseName} as ${currentStudentId()}` : "Type your student ID first";
}

function showScore(text, isProblem = false) {
  view.score.textContent = text;
  view.score.classList.toggle("is-problem", isProblem);
}

async function submit() {
  isBusy = true;
  showForm();
  questions.forEach((question) => question.clearResult());
  showScore("Grading. Please keep this page open.");
  try {
    await gradeAndHandIn(currentStudentId(), currentAnswers());
  } catch (error) {
    showScore(`Your answers were not submitted (${error.message}). Please try again.`, true);
  }
  isBusy = false;
  showForm();
}

// The score appears only after the answers have arrived, so every score belongs to a submission.
async function gradeAndHandIn(studentId, answers) {
  await Promise.all([countSubmissions(), readServerClock().catch(() => {})]);
  showOpening();
  if (submissions >= MAX_SUBMISSIONS || !isOpen()) return showScore("");

  const results = await gradeExercise(session, exerciseKey, answers, dataSetOf(studentId, exerciseKey.dataSets));
  const score = scoreOf(results);
  const time = new Date();
  const record = writeRecord({ exercise: exerciseKey.id, studentId, score, time, answers });
  await uploadFiles(uploadCode, studentId, [{ file: new Blob([record], { type: "text/plain" }), name: `${exerciseKey.id}-${studentId}.R` }]);

  submissions += 1;
  bestScore = Math.max(score, bestScore ?? 0);
  questions.forEach((question) => question.showResult(results[question.name]));
  showScore(`Score: ${score} of 100. Received on ${taipeiTime.format(time)}, submission ${submissions} of ${MAX_SUBMISSIONS}.`);
  await leaveReceipt(exerciseKey.id, studentId, score).catch(() => {
    showScore(`${view.score.textContent} The list of handed-in work could not be updated, so please keep a screenshot of this page.`);
  });
}

// ---------- Start ----------

const questions = [...document.querySelectorAll(".question")].map(createQuestion);

// The clock of the computer is used if the server does not answer.
async function watchOpeningHours() {
  if (!isPreview) await readServerClock().catch(() => {});
  showOpening();
  setInterval(showOpening, MINUTE / 4);
}

async function startSession() {
  const newSession = await RSession.start();
  await newSession.loadPackages(exerciseKey.packages);
  session = newSession;
  if (hasValidStudentId()) await loadData();
}

view.studentId.value = rememberedStudentId();
view.studentId.addEventListener("input", studentIdTyped);
view.button.addEventListener("click", submit);
watchOpeningHours();
openStudentWork();
startSession()
  .then(() => { view.rStatus.textContent = "R is ready."; })
  .catch(() => { session = null; data = null; view.rStatus.textContent = NO_R_MESSAGE; })
  .finally(showForm);
