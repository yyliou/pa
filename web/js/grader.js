// Runs R in the browser (webR) and grades answers with the public key of an exercise.
// Needs keys/grader-code.js and the key of the exercise, for example keys/ex1.js.

const WEBR_URL = "https://webr.r-wasm.org/v0.6.0/webr.mjs";
const TIME_LIMIT = 30000; // milliseconds for one answer
const CHART_SIZE = { width: 600, height: 400 };

// Safari does not let R read its own files when a page is opened from a folder of the computer.
const NO_R_MESSAGE = location.protocol === "file:"
  ? "R does not run in this browser when the page is opened from a file. Open the page on the course website, or open the file in Google Chrome."
  : "R could not be loaded. Check your internet connection and reload the page.";

const NOTES = {
  empty: "No answer.",
  error: "Your code stops with an error.",
  notTyped: "Type the values themselves, not code.",
  onlyOwnData: "This is right for your own data, but the code does not work with other data. Let R compute the answer.",
};

function withTimeLimit(promise) {
  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error("The code takes too long. It may contain a loop that never ends. Reload the page. Your answers are kept.")), TIME_LIMIT);
  });
  return Promise.race([promise, timeout]);
}

// ---------- R ----------

class RSession {
  static async start() {
    const { WebR } = await import(WEBR_URL);
    const session = new RSession();
    session.webR = new WebR();
    await session.webR.init();
    await session.webR.evalRVoid(window.GRADER_CODE);
    return session;
  }

  async loadPackages(names) {
    if (names.length === 0) return;
    await this.webR.installPackages(names, { quiet: true });
    for (const name of names) await this.webR.evalRVoid(`library(${name})`);
  }

  createData(dataCode, dataSet) {
    return this.webR.evalR("create_data(code, seed)", { env: { code: dataCode, seed: dataSet } });
  }

  // Returns the printed text and the charts, as the R console would show them.
  async run(code, data) {
    const shelter = await new this.webR.Shelter();
    try {
      await this.webR.evalRVoid("setwd(attr(data, 'folder'))", { env: { data } });
      const env = await shelter.evalR("new.env(parent = data)", { env: { data } });
      const options = { env, withAutoprint: true, captureConditions: false, throwJsException: false, captureGraphics: CHART_SIZE };
      const { output, images } = await withTimeLimit(shelter.captureR(code, options));
      return { text: output.map((line) => line.data).join("\n"), images };
    } finally {
      shelter.purge();
    }
  }

  strings(code, env) {
    return withTimeLimit(this.webR.evalRRaw(code, "string[]", { env }));
  }
}

// ---------- Grading ----------

// The student's own data set comes first. The two others show whether the code works in general.
const testedDataSets = (dataSet, count) => [0, 17, 34].map((step) => ((dataSet - 1 + step) % count) + 1);

// Every answer gets { points, notes }. A note is { text, passed }.
const resultOf = (question, share, notes) => ({ points: Math.round(question.points * share), notes });
const failed = (question, text) => resultOf(question, 0, [{ text, passed: false }]);

async function gradeAnswer(session, key, name, answer, dataSet) {
  const question = key.questions[name];
  if (!answer) return failed(question, NOTES.empty);
  if (question.type === "chart") return gradeChart(session, key, question, answer, dataSet);
  return gradeValue(session, key, name, answer, dataSet);
}

async function gradeChart(session, key, question, answer, dataSet) {
  const passed = await session.strings("answer_checks(code, checks, data_code, seed)", {
    code: answer, checks: question.checks, data_code: key.dataCode, seed: dataSet,
  });
  if (passed[0] === "error") return failed(question, NOTES.error);
  const notes = question.checkNames.map((text, i) => ({ text, passed: passed[i] === "TRUE" }));
  return resultOf(question, shareOf(notes.map((note) => note.passed)), notes);
}

async function gradeValue(session, key, name, answer, dataSet) {
  const question = key.questions[name];
  const isCode = question.type === "code";
  const dataSets = isCode ? testedDataSets(dataSet, key.dataSets) : [dataSet];
  const found = await session.strings("answer_fingerprints(code, tests, data_code, seeds, question)", {
    code: answer, tests: question.tests, data_code: isCode ? key.dataCode : "", seeds: dataSets, question: `${key.id}-${name}`,
  });
  if (found[0] === "error") return failed(question, isCode ? NOTES.error : NOTES.notTyped);

  const testCount = question.tests.length;
  const isRight = (test, position) =>
    found[position * testCount + test] === question.fingerprints[dataSets[position] - 1][test];
  const withOwnData = question.tests.map((_, test) => isRight(test, 0));
  const withAllData = question.tests.map((_, test) => dataSets.every((_, position) => isRight(test, position)));

  const share = shareOf(withAllData);
  const text = share < shareOf(withOwnData) ? NOTES.onlyOwnData : describeShare(withAllData);
  return resultOf(question, share, [{ text, passed: share === 1 }]);
}

const shareOf = (passed) => passed.filter(Boolean).length / passed.length;

function describeShare(passed) {
  const rightCount = passed.filter(Boolean).length;
  if (rightCount === passed.length) return "Correct.";
  return rightCount === 0 ? "Not correct." : `${rightCount} of ${passed.length} tests passed.`;
}

async function gradeExercise(session, key, answers, dataSet) {
  const results = {};
  for (const name of Object.keys(key.questions)) {
    results[name] = await gradeAnswer(session, key, name, answers[name], dataSet);
  }
  return results;
}

const scoreOf = (results) => Object.values(results).reduce((sum, { points }) => sum + points, 0);

const dataSetOf = (studentId, count) => (Number(studentId.slice(1)) % count) + 1;

// ---------- Record of a submission ----------
// An R file with a first line about the submission and the code of every answer.

const RECORD_HEADER = /^# (ex\d+) \| ([A-Z]\d{8,9}) \| score (\d+) \| (\S+)/;
const QUESTION_LINE = /^# ---- Question (\S+) ----$/m;

function writeRecord({ exercise, studentId, score, time, answers }) {
  const sections = Object.entries(answers).map(([name, code]) => `# ---- Question ${name} ----\n${code}\n`);
  return [`# ${exercise} | ${studentId} | score ${score} | ${time.toISOString()}\n`, ...sections].join("\n");
}

function readRecord(text) {
  const [, exercise, studentId, score, time] = RECORD_HEADER.exec(text) ?? [];
  if (!exercise) return null;
  const [, ...parts] = text.split(QUESTION_LINE);
  const answers = {};
  for (let i = 0; i < parts.length; i += 2) answers[parts[i]] = parts[i + 1].trim();
  return { exercise, studentId, score: Number(score), time, answers };
}
