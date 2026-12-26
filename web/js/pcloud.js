// pCloud: uploads work through "Request files" links, and finds out what a student has
// handed in and which scores the student has.
//
// After every successful upload the page leaves a small receipt in the folder pa-grades.
// That folder can be read through a public link, so the name of the receipt holds the score
// and a fingerprint of the student ID, but not the ID itself.

const PCLOUD_API = "https://api.pcloud.com/";
const STUDENT_ID_PATTERN = /^[A-Z][0-9]{8,9}$/;
const RECEIPT_PATTERN = /^(ex\d+|midterm|final)-([0-9a-f]{16})(?:-(\d+))?/;
const GRADE_FILES = { mid: "midterm", fin: "final" }; // mid.csv and fin.csv have a column "Score"
const STUDENT_ID_KEY = "pa-student-id";

const byId = (id) => document.getElementById(id);

function linkCode(url) {
  const match = /[?&]code=(\w+)/.exec(url ?? "");
  return match ? match[1] : null;
}

const linkOf = (id) => byId(id).href ?? byId(id).dataset.href;
const receiptUploadCode = linkCode(linkOf("receipt-page"));
const gradesFolderCode = linkCode(linkOf("grades-folder"));

const taipeiTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

// ---------- Student ID ----------

const currentStudentId = () => byId("student-id").value.trim().toUpperCase();
const hasValidStudentId = () => STUDENT_ID_PATTERN.test(currentStudentId());

async function fingerprint(studentId) {
  const bytes = new TextEncoder().encode(`pa:${studentId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Browsers can block storage. The page then simply forgets the ID.
function rememberStudentId(studentId) {
  try { localStorage.setItem(STUDENT_ID_KEY, studentId); } catch { /* not stored */ }
}

function rememberedStudentId() {
  try { return localStorage.getItem(STUDENT_ID_KEY) ?? ""; } catch { return ""; }
}

// ---------- pCloud ----------

async function callPcloud(method, parameters, body) {
  const request = body ? { method: "POST", body } : {};
  const response = await fetch(`${PCLOUD_API}${method}?${new URLSearchParams(parameters)}`, request);
  const reply = await response.json();
  if (reply.result !== 0) throw new Error(reply.error ?? `pCloud error ${reply.result}`);
  return reply;
}

function uploadFiles(code, senderName, namedFiles) {
  const body = new FormData();
  namedFiles.forEach(({ file, name }) => body.append("file", file, name));
  return callPcloud("uploadtolink", { code, names: senderName, nopartial: 1 }, body);
}

async function leaveReceipt(work, studentId, score) {
  const owner = await fingerprint(studentId);
  const name = [work, owner, score].filter((part) => part !== undefined).join("-");
  const receipt = { file: new Blob([name], { type: "text/plain" }), name: `${name}.txt` };
  return uploadFiles(receiptUploadCode, owner, [receipt]);
}

const readGradesFolder = async () =>
  (await callPcloud("showpublink", { code: gradesFolderCode })).metadata;

const filesInside = (folder) =>
  folder.contents.flatMap((item) => (item.isfolder ? filesInside(item) : [item]));

// Returns work -> { time of the latest version, number of versions, best score }.
async function findReceipts(studentId, folder) {
  const owner = await fingerprint(studentId);
  const receipts = new Map();
  for (const file of filesInside(folder ?? await readGradesFolder())) {
    const [, work, receiptOwner, score] = RECEIPT_PATTERN.exec(file.name) ?? [];
    if (receiptOwner === owner) receipts.set(work, addVersion(receipts.get(work), new Date(file.created), score));
  }
  return receipts;
}

function addVersion(earlier, time, score) {
  const best = Math.max(earlier?.score ?? -1, Number(score ?? -1));
  return {
    time: new Date(Math.max(earlier?.time ?? 0, time)),
    versions: (earlier?.versions ?? 0) + 1,
    score: best >= 0 ? best : undefined,
  };
}

// ---------- Final scores ----------
// The teacher puts CSV files directly into pa-grades. Uploads of students always arrive in
// a subfolder, so files in subfolders are ignored. A newer file replaces an older one.

async function findFinalScores(studentId, folder) {
  const files = folder.contents.filter((item) => !item.isfolder && item.name.toLowerCase().endsWith(".csv"));
  files.sort((a, b) => new Date(a.modified) - new Date(b.modified));
  const scores = new Map();
  for (const file of files) {
    scoresOf(studentId, await readTextFile(file), file.name).forEach((score, work) => scores.set(work, score));
  }
  return scores;
}

async function readTextFile({ fileid }) {
  const response = await fetch(`${PCLOUD_API}getpubtextfile?${new URLSearchParams({ code: gradesFolderCode, fileid })}`);
  return response.text();
}

// The first column holds the student ID. The other columns are "ex1" to "ex12", or "Score".
function scoresOf(studentId, csv, fileName) {
  const cells = (line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
  const [header, ...rows] = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map(cells);
  const own = rows.find(([id]) => id.toUpperCase() === studentId) ?? [];
  const scores = new Map();
  header.forEach((column, i) => {
    const name = column.toLowerCase();
    const work = name === "score" ? GRADE_FILES[fileName.toLowerCase().replace(".csv", "")] : name;
    if (i > 0 && work && own[i]) scores.set(work, own[i]);
  });
  return scores;
}
