import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Subject from "../models/Subject.js";
import GradebookConfig from "../models/GradebookConfig.js";
import gradeService from "../services/gradeService.js";
import { addDailyGrade } from "../controllers/gradebookController.js";
import { academicExcellenceRetired } from "../middleware/academicExcellenceRetired.js";
import academicExcellenceRouter from "../routes/academicExcellenceRoutes.js";
import classRouter from "../routes/classRoutes.js";
import studentRouter from "../routes/studentRoutes.js";
import schoolRouter from "../routes/schoolRoutes.js";

const serverRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const readServerFile = (relativePath) => readFile(join(serverRoot, relativePath), "utf8");

test("grade saving no longer triggers the retired Academic Excellence sync", async () => {
  const sources = await Promise.all([
    readServerFile("controllers/gradebookController.js"),
    readServerFile("controllers/assignmentController.js"),
    readServerFile("server.js")
  ]);

  for (const source of sources) {
    assert.doesNotMatch(source, /syncObjectivesForGrade/);
    assert.doesNotMatch(source, /academicExcellenceSyncJob/);
    assert.doesNotMatch(source, /RUN_ACADEMIC_EXCELLENCE_NIGHTLY_JOB/);
  }

  assert.equal(existsSync(join(serverRoot, "jobs/academicExcellenceSyncJob.js")), false);
  assert.equal(existsSync(join(serverRoot, "tests/academicExcellenceSyncJob.test.js")), false);
});

const invoke = async (handler, req) => {
  const response = { statusCode: 200, body: null };
  let resolveResponse;
  const responseDone = new Promise((resolve) => {
    resolveResponse = resolve;
  });
  response.status = function setStatus(code) {
    this.statusCode = code;
    return this;
  };
  response.json = function sendJson(body) {
    this.body = body;
    resolveResponse();
    return this;
  };
  await handler(req, response, (error) => {
    throw error;
  });
  await responseDone;
  return response;
};

test("single grade response is unchanged after the sync removal", async (t) => {
  t.mock.method(Subject, "findById", async () => ({
    name: "English",
    nameAr: "الإنجليزية",
    dailyMaxMarks: 10
  }));
  t.mock.method(GradebookConfig, "findOne", () => ({
    lean: async () => null,
    sort: () => ({ lean: async () => null })
  }));
  const savedGrade = { _id: "grade-1", marks: 8, maxMarks: 10 };
  t.mock.method(gradeService, "addDailyGrade", async (payload) => {
    assert.equal(payload.school, "school-1");
    assert.equal(payload.title, "Fractions");
    return savedGrade;
  });

  const response = await invoke(addDailyGrade, {
    schoolId: "school-1",
    school: null,
    user: { role: "admin", _id: "admin-1" },
    body: {
      student: "student-1",
      subject: "subject-1",
      classId: "class-1",
      marks: 8,
      maxMarks: 10,
      academicYear: "2026-2027",
      title: "Fractions",
      sendNotification: false
    }
  });

  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.body, {
    success: true,
    message: "Grade added successfully",
    data: { grade: savedGrade }
  });
});

const runRetired = () => new Promise((resolve) => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      resolve({ statusCode: this.statusCode, payload });
      return this;
    }
  };
  academicExcellenceRetired({}, res);
});

test("the retired handler answers 410 with a clear message", async () => {
  const { statusCode, payload } = await runRetired();
  assert.equal(statusCode, 410);
  assert.equal(payload.success, false);
  assert.equal(payload.code, "ACADEMIC_EXCELLENCE_RETIRED");
  assert.match(payload.message, /retired/i);
});

const findRoute = (router, routePath, method) => router.stack.find(
  (layer) => layer.route?.path === routePath && layer.route.methods?.[method.toLowerCase()]
);

const lastHandler = (router, routePath, method) => {
  const route = findRoute(router, routePath, method);
  assert.ok(route, `${method} ${routePath} must stay mounted`);
  return route.route.stack.at(-1).handle;
};

test("every legacy /api/academic-excellence endpoint answers 410", () => {
  const catchAll = academicExcellenceRouter.stack.find(
    (layer) => layer.route?.path === "*" && layer.route.methods?._all
  );
  assert.ok(catchAll, "the retired router must end with an all-methods 410 handler");
  assert.equal(catchAll.route.stack.at(-1).handle, academicExcellenceRetired);

  const legacyRoutePaths = academicExcellenceRouter.stack
    .filter((layer) => layer.route && layer.route.path !== "*");
  assert.equal(legacyRoutePaths.length, 0, "no legacy academic-excellence route may stay alive");
});

test("class and student Academic Excellence routes answer 410", () => {
  assert.equal(lastHandler(classRouter, "/:id/academic-excellence", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(classRouter, "/:id/academic-excellence/objectives", "get"), academicExcellenceRetired);

  assert.equal(lastHandler(studentRouter, "/:id/academic-excellence", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(studentRouter, "/:id/academic-excellence/objectives", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(studentRouter, "/:id/academic-excellence/tasks", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(studentRouter, "/:id/academic-excellence/tasks/:taskId/complete", "patch"), academicExcellenceRetired);
});

test("school analytics, at-risk and export answer 410 while settings keep working", () => {
  assert.equal(lastHandler(schoolRouter, "/:schoolId/academic-excellence/analytics", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(schoolRouter, "/:schoolId/academic-excellence/at-risk", "get"), academicExcellenceRetired);
  assert.equal(lastHandler(schoolRouter, "/:schoolId/academic-excellence/export", "get"), academicExcellenceRetired);

  assert.notEqual(lastHandler(schoolRouter, "/:schoolId/academic-excellence/settings", "get"), academicExcellenceRetired);
  assert.notEqual(lastHandler(schoolRouter, "/:schoolId/academic-excellence/settings", "patch"), academicExcellenceRetired);
});
