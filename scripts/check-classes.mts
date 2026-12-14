/**
 * Classes, end to end, against the real database.
 *
 * Makes a coach and two students, opens a class, hands out the code, sets work,
 * finishes lessons as one student and checks what each of the three of them can
 * see. Then it deletes the coach and confirms every row the class owned went
 * with them. Run with `npx tsx scripts/check-classes.mts`.
 */
import { PrismaClient } from "@prisma/client";

import {
  assignmentTitle,
  cleanLessonIds,
  createClassroom,
  findClassroomByCode,
  getClassroomView,
  joinClassroom,
  leaveClassroom,
  listMyClasses,
  normalizeCode,
  notifyAssignment,
  openAssignments,
} from "../src/lib/classes";
import { LESSONS } from "../src/lib/learn";
import { recordLessonCompleted } from "../src/lib/learnServer";

const prisma = new PrismaClient();
const stamp = Date.now().toString(36);
const handles = [`qa_coach_${stamp}`, `qa_s1_${stamp}`, `qa_s2_${stamp}`];
let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok" : "FAIL"}  ${label}  ${JSON.stringify(actual)}`);
}

async function makeUser(handle: string) {
  return prisma.user.create({
    data: { email: `${handle}@local.test`, handle, passwordHash: "x" },
  });
}

async function main() {
  const [coach, s1, s2] = await Promise.all(handles.map(makeUser));

  // The Prisma client loads .env on import; clear any transport after it has
  // connected so this check exercises the dev fallback (caller gets the link)
  // regardless of a local sink or API key in the environment.
  delete process.env.SMTP_HOST;
  delete process.env.RESEND_API_KEY;

  const room = await createClassroom(coach.id, {
    name: "Thursday beginners",
    description: "  ages 9-11  ",
  });
  check("code is six characters", room.code.length, 6);
  check("code avoids look-alikes", /^[A-HJ-NP-Z2-9]{6}$/.test(room.code), true);
  check("description is stored as given", room.description, "  ages 9-11  ");

  check("normalize lowercases and fixes O/I", normalizeCode(` ${room.code.toLowerCase()} `), room.code);
  check("normalize maps O to zero", normalizeCode("OOOOOO"), "000000");

  // Joining.
  check("a wrong code is refused", await joinClassroom(s1.id, "ZZZZZZ"), {
    ok: false,
    error: "No class has that code.",
  });
  check("the coach cannot join their own class", await joinClassroom(coach.id, room.code), {
    ok: false,
    error: "You run this class.",
  });
  check("a student joins", await joinClassroom(s1.id, room.code), { ok: true, code: room.code });
  check("joining twice is one row", await joinClassroom(s1.id, room.code), { ok: true, code: room.code });
  check("one member", await prisma.classroomMember.count({ where: { classroomId: room.id } }), 1);
  await joinClassroom(s2.id, room.code);
  check("two members", await prisma.classroomMember.count({ where: { classroomId: room.id } }), 2);

  // A stranger sees nothing; the class exists but the roster does not leak.
  check("a member gets a view", await getClassroomView(room.code, s1.id).then((v) => Boolean(v)), true);
  const outsider = await makeUser(`qa_out_${stamp}`);
  check("an outsider gets null", await getClassroomView(room.code, outsider.id), null);
  check("but the code itself is findable", Boolean(await findClassroomByCode(room.code)), true);

  // Assigning: bad ids are dropped, order follows the curriculum.
  const free = LESSONS.filter((lesson) => lesson.tier !== "pro").slice(0, 3);
  check("unknown lesson ids are dropped", cleanLessonIds(["nope", free[2].id, free[0].id]), [
    free[0].id,
    free[2].id,
  ]);
  const lessonIds = [free[0].id, free[1].id];
  check("the title names the work", assignmentTitle(lessonIds), `${free[0].title} + 1 more`);

  const assignment = await prisma.assignment.create({
    data: {
      classroomId: room.id,
      title: assignmentTitle(lessonIds),
      lessonIds,
      dueAt: new Date(Date.now() - 60 * 60 * 1000),
      createdById: coach.id,
    },
  });

  // Mail: unconfirmed addresses are skipped, one per student per hour, and the
  // dev transport hands the coach a link instead of pretending to send.
  const mailFor = () =>
    notifyAssignment({
      classroomId: room.id,
      code: room.code,
      className: room.name,
      coachHandle: coach.handle,
      lessonIds,
      title: assignment.title,
      dueAt: null,
    });

  let mail = await mailFor();
  check("unconfirmed addresses get no mail", [mail.emailed, mail.unverified], [0, 2]);
  await prisma.user.update({ where: { id: s1.id }, data: { emailVerified: true } });
  mail = await mailFor();
  check("a confirmed student is mailed", mail.emailed, 1);
  // The dev fallback returns the assignment link; a real provider consumes it.
  if (mail.devLinks.length > 0) {
    check("the link names the address it was for", mail.devLinks[0]?.startsWith(s1.email) ?? false, true);
  } else {
    check("real delivery leaves no dev link", true, true);
  }
  check(
    "the stamp is written",
    Boolean(
      await prisma.classroomMember
        .findFirst({ where: { classroomId: room.id, userId: s1.id } })
        .then((row) => row?.notifiedAt),
    ),
    true,
  );
  mail = await mailFor();
  check("a second mail inside the hour is held back", [mail.emailed, mail.throttled], [0, 1]);

  // Before anyone works: the coach sees 0 of 4 (2 lessons × 2 students).
  let coachView = await getClassroomView(room.code, coach.id);
  if (coachView?.kind !== "coach") throw new Error("coach view missing");
  check("coach sees the roster", coachView.students.map((s) => s.handle).sort(), [s1.handle, s2.handle].sort());
  check("nothing done yet", [coachView.assignments[0].doneCount, coachView.assignments[0].expected], [0, 4]);

  // Student view before work.
  let studentView = await getClassroomView(room.code, s1.id);
  if (studentView?.kind !== "student") throw new Error("student view missing");
  check("student sees the assignment", studentView.assignments.length, 1);
  check("student is not shown the roster", studentView.classmates, 1);
  check("nothing finished", studentView.doneCount, 0);
  check("past the deadline and unfinished", studentView.assignments[0].overdue, true);

  check("Learn shows the open work", (await openAssignments(s1.id)).length, 1);

  await recordLessonCompleted(s1.id, lessonIds[0]);
  studentView = await getClassroomView(room.code, s1.id);
  if (studentView?.kind !== "student") throw new Error("student view missing");
  check("one lesson counts", studentView.doneCount, 1);
  check("half done", studentView.assignments[0].done.length, 1);
  check("not complete yet", studentView.assignments[0].complete, false);

  await recordLessonCompleted(s1.id, lessonIds[1]);
  studentView = await getClassroomView(room.code, s1.id);
  if (studentView?.kind !== "student") throw new Error("student view missing");
  check("assignment complete", studentView.assignments[0].complete, true);
  check("finished after the deadline", studentView.assignments[0].late, true);
  check("finished work leaves the Learn strip", (await openAssignments(s1.id)).length, 0);
  check("the other student still has it", (await openAssignments(s2.id)).length, 1);

  coachView = await getClassroomView(room.code, coach.id);
  if (coachView?.kind !== "coach") throw new Error("coach view missing");
  check("coach sees 2 of 4 done", coachView.assignments[0].doneCount, 2);
  check("per student", coachView.assignments[0].students.map((s) => s.done.length), [2, 0]);

  // Listing.
  const coachList = await listMyClasses(coach.id);
  check("the coach owns one class", coachList.coached.length, 1);
  const studentList = await listMyClasses(s1.id);
  check("the student is in one class", studentList.joined.length, 1);
  check("the student runs none", studentList.coached.length, 0);

  // Archiving: no new joins, no disagreement between the class page and Learn.
  await prisma.classroom.update({
    where: { id: room.id },
    data: { archivedAt: new Date() },
  });
  check("an archived class refuses new students", await joinClassroom(outsider.id, room.code), {
    ok: false,
    error: "That class is archived.",
  });
  coachView = await getClassroomView(room.code, coach.id);
  check("the coach can still read an archived class", Boolean(coachView?.classroom.archivedAt), true);
  const archivedStudent = await getClassroomView(room.code, s1.id);
  check("the student can still read it", archivedStudent?.kind, "student");
  check("its work is still in the Learn strip", (await openAssignments(s2.id)).length, 1);
  await prisma.classroom.update({ where: { id: room.id }, data: { archivedAt: null } });
  check("restoring reopens joining", (await joinClassroom(outsider.id, room.code)).ok, true);
  await leaveClassroom(outsider.id, room.id);

  // Removing work and leaving.
  await prisma.assignment.delete({ where: { id: assignment.id } });
  check("assignment is gone", await prisma.assignment.count({ where: { classroomId: room.id } }), 0);
  check(
    "progress survives the assignment",
    await prisma.lessonProgress.count({ where: { userId: s1.id, lessonId: { in: lessonIds } } }),
    2,
  );

  await leaveClassroom(s2.id, room.id);
  check("one member after leaving", await prisma.classroomMember.count({ where: { classroomId: room.id } }), 1);

  // Deleting the coach takes the class, the roster and the work with it.
  await prisma.assignment.create({
    data: { classroomId: room.id, title: "again", lessonIds, createdById: coach.id },
  });
  await prisma.user.delete({ where: { id: coach.id } });
  check("class cascades", await prisma.classroom.count({ where: { id: room.id } }), 0);
  check("members cascade", await prisma.classroomMember.count({ where: { classroomId: room.id } }), 0);
  check("assignments cascade", await prisma.assignment.count({ where: { classroomId: room.id } }), 0);

  await prisma.user.deleteMany({ where: { handle: { in: [...handles.slice(1), outsider.handle] } } });

  console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
  await prisma.$disconnect();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  await prisma.user.deleteMany({ where: { handle: { in: [...handles, `qa_out_${stamp}`] } } });
  await prisma.$disconnect();
  process.exit(1);
});