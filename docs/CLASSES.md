# Classes

A class is one coach, many students, and a list of work. It exists because the
course is good enough to teach with, and a teacher who has to say "do chapter 3
and tell me when you're done" is doing bookkeeping the app can do.

## The three tables

```
Classroom        code (unique, 6 chars), name, description, coachId, archivedAt
ClassroomMember  (classroomId, userId) — one row per enrolled student
Assignment       classroomId, title, note, lessonIds[], dueAt?, createdById
```

`ClassroomMember` has a composite primary key, so joining twice is the same row,
not two. Leaving deletes it; rejoining creates it again and `joinedAt` becomes
the current enrolment rather than the first ever.

## Completion is not stored

There is no `AssignmentCompletion` table, and that is deliberate.

`LessonProgress` already records, per account per lesson, whether it was
finished and when. An assignment is therefore a *question* — "these lessons, by
this date" — asked against data that exists anyway:

- a student who finished the lesson last month shows as done the moment the work
  is set, because they did do it;
- the coach's roster is a read, not a second ledger that can drift out of step
  with the student's own Learn page;
- removing an assignment cannot destroy anything, because it never held state;
- a student finishing a lesson in solo Learn, outside the class, still counts.

The cost is that "done" cannot be scoped to "done after it was assigned". That
was judged the right trade: a false "not done" would punish a student for
knowing the material, and the coach can see the completion date on the roster
anyway.

## Access

| Action | Who |
|---|---|
| Create a class | Signed in, **Pro** |
| Set / remove work | The class's coach, Pro |
| Rotate the code, edit details | The class's coach |
| Remove a student | The class's coach |
| Join with a code | Any signed-in account, free |
| Leave | Any enrolled student |
| Read the class page | The coach or an enrolled student — nobody else gets a view |

Every action re-derives the caller from the session and then re-proves the
relationship on the server (`coachId = viewer.id`, or a membership row). Role is
never sent from the browser.

A student sees their own progress and a headcount. The roster — who is in the
class, how each of them is doing — is the coach's alone.

## Pro work opens for the class

A coach pays for Pro; their students do not. If assignments could only use free
lessons the paid half of the course would be unteachable, and if a student were
sent to a Pro lesson they could not open, the assignment would be broken.

So `lessonsAssignedTo(userId)` returns the lessons any of a student's classes
have set, and `/learn/[id]` treats those as open even inside a Pro
chapter, with a "set by your class" badge on the lesson. `completeLessonForAccount`
applies the same rule, so the write path and the read path agree.

Nothing else unlocks: the rest of the Pro chapter stays behind the paywall, and
`/learn` marks only the assigned cards as open.

## Ending a class

Archiving is how a class finishes without anything being lost. An archived class
refuses new students and refuses new work, and both views say why; everything
already assigned stays readable, every student keeps their progress, and their
Learn strip keeps showing open work (a deadline is still a deadline). Restore it
and the code works again. The coach decides; there is no automatic expiry.

## Codes

Six characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — no I, O, 0 or 1, because
these get read out loud and typed off a whiteboard. Input is normalised
(case-folded, `O`→`0`, `I`→`1`, spaces stripped), so a student who types it with
the wrong case or reads I for 1 still gets in.

Replacing a code rotates it: old invite links stop working, enrolled students
stay enrolled. That is the answer to "someone posted the code in a group chat".

## Checking it

```bash
npm run check:classes
```

Creates a coach and two students, opens a class, hands out the code, refuses a
wrong code and the coach's own join, sets work, finishes lessons as one student,
and then asserts what all three of them can see — the 2×2 matrix, the Learn
strip emptying, the roster not leaking to students, and the cascade when the
coach's account is deleted. It deletes everything it made.

## Mail when work is set

Setting work writes the assignment first and mails second: a mail failure can
never lose the assignment, and every student sees it on Learn regardless.

- One message per student per class per hour (`ClassroomMember.notifiedAt`), so
  a coach setting five chapters in a row produces one mail, not five.
- Students with an unconfirmed address are skipped — a typo at signup should not
  become mail to a stranger. The roster marks them `email unconfirmed` and the
  coach is told how many were skipped.
- With no mail server configured the dev transport returns the link instead, and
  the coach sees "this is what would have gone out" with each address.

## Not built (deliberately)

- One coach per class. A co-teacher is a `ClassroomMember.role` column away.
- No per-assignment reminder: setting work sends one mail per student per class
  per hour, and that is the only message. No due-date nudge the night before.
- No per-class leaderboard. The roster's progress bars are the leaderboard.