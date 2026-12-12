GOAL
Automate the NBA overall CO/PO attainment workbook. The teacher enters question-wise marks after correcting each ISA and the assignment. The app calculates CO attainment and PO attainment and exports an Excel workbook.

INPUTS
- Course details: name, code, program, instructor, semester. Never hardcode a course code.
- COs and CO-PO matrix: load from the course plan this software already generates. Never ask the user to retype them.
- ISA tests (IT1, IT2, IT3, more if needed): per question, maximum marks and one CO tag. Marks per student per question.
- Assignment: same structure as ISA.
- Absent students: the teacher types AB (or ab, any case) in every question cell of that student's row for that test. A row must be all AB or all marks; flag mixed rows.
- Course exit survey: CSV or XLSX exported from Google Forms. One column per CO with values Disagree, Agree, Strongly Agree.
- End-sem: MANUAL. The user types a level 0, 1, 2 or 3 per CO. No calculation.
- Weights per CO: weight of each direct tool (ISA, assignment, end-sem). Must add up to 1. Warn if a tool has questions tagged to a CO but weight 0.

DEFAULTS (from the first sheet of the existing workbook)
- Direct 80%, indirect (survey) 20%.
- ISA threshold 50% of marks. Assignment threshold 70% of marks.
- ISA level bands (% of students attained): >=50 level 3, 40 to 49.9 level 2, 30 to 39.9 level 1, below 30 level 0.
- Assignment bands: >=70 level 3, 60 to 69.9 level 2, 40 to 59.9 level 1, below 40 level 0.
- Survey bands (% choosing Agree or Strongly Agree): >=80 level 3, 65 to 79.9 level 2, above 40 up to 64.9 level 1, 40 or below level 0. Survey bands are fixed.

THRESHOLD SCREEN
Before calculating, show: Default thresholds are ISA 50%, Assignment 70%. Do you want to change any of them? Only thresholds are editable. Level bands scale in proportion: new cut-off = old cut-off x (new threshold / old threshold). Cap at 100, round to 1 decimal. Example: ISA 50 to 60 gives bands 60, 48, 36. Show the final bands before calculating.

CALCULATION
For ISA and assignment, per CO:
1. Student CO marks = sum of the student's marks on all questions tagged to that CO, across all tests.
2. CO total marks = sum of maximum marks of those questions (computed from tags, never typed).
3. Threshold marks = threshold % x CO total marks.
4. Attained = 1 if CO marks >= threshold marks, else 0.
5. N = students counted for this CO. A student marked AB in any test that has questions tagged to this CO is left out of N for that CO. N is counted from data, never typed, and differs per CO.
6. Attainment % = (students attained / N) x 100.
7. Level = look up the scaled bands. The software always calculates the level; the user never types it.
Survey, per CO: % = (Agree + Strongly Agree) / respondents x 100, then level from the fixed bands.
CO attainment per CO = 0.8 x SUM(weight x level for each direct tool with a weight, including ISA, assignment and end-sem) + 0.2 x survey level.
PO attainment: per cell = matrix value x CO attainment / 3. Per PO, Ratio = MAX(cells in PO column) x SUM(cells in PO column) / SUM(matrix values in PO column). Keep the Ratio formula in one isolated function so it can be changed later.

OUTPUT
Export one Excel workbook with sheets in this order: Attainment levels, Internal test, Assignment, Course Exit Survey, CO attainment, PO Attainment. Use live Excel formulas, not pasted values. No RANDBETWEEN or any random or volatile formula. Put the thresholds and the scaled bands actually used on the Attainment levels sheet. Header block on each sheet: department, instructor, program, course name, and an Instructor In-Charge signature line.

VALIDATION
- Marks cannot exceed the question maximum.
- Every question has exactly one CO tag.
- Roll numbers are unique.
- Weights per CO add up to 1.
- Every CO in the course plan has a result; flag a CO with no marks or no survey data.
- Flag survey values other than Disagree, Agree, Strongly Agree.

MISTAKES IN THE OLD WORKBOOK TO AVOID
Levels typed by hand; random marks; a CO's ISA result ignored; assignment weight left out of a CO formula; a PO row pointing at another CO; one CO compared with another CO's threshold; N typed in; inconsistent course codes.
