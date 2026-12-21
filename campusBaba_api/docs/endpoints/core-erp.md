# Core ERP Endpoints

> 91 endpoints · All require tenant context (`x-tenant-id` or subdomain `Host`) and `Authorization: Bearer <accessToken>`.
> All `GET` list routes accept `page`, `limit`, `sortBy`, `sortOrder` unless noted. `PUT` routes accept a partial copy of the `POST` body.

## 05 - People & Directory (24)

### Students (`/api/v1/students`)
- `POST /api/v1/students` (`students:write`) — `{ firstName, lastName, email, phone, dateOfBirth, gender, address, emergencyContact, parentId?, classRoomId?, enrollmentDate?, status?, profileImage?, medicalInfo? }`
- `GET /api/v1/students` (`students:read`, ABAC) — filters: `status`, `classRoomId`, `search`
- `GET /api/v1/students/stats` (`students:read`)
- `GET /api/v1/students/:id` (`students:read`)
- `PUT /api/v1/students/:id` (`students:write`)
- `DELETE /api/v1/students/:id` (`students:delete`)

### Parents (`/api/v1/parents`)
- `POST /api/v1/parents` (`parents:write`) — `{ firstName, lastName, email, phone, address, relationship: "father"|"mother"|"guardian", occupation?, profileImage? }`
- `GET /api/v1/parents` (`parents:read`) — filters: `search`
- `GET /api/v1/parents/:id` (`parents:read`)
- `GET /api/v1/parents/:id/children` (`parents:read`)
- `PUT /api/v1/parents/:id` (`parents:write`)
- `DELETE /api/v1/parents/:id` (`parents:delete`) — query: `force=true` when students are linked

### Teachers (`/api/v1/teachers`)
- `POST /api/v1/teachers` (`teachers:write`) — `{ firstName, lastName, email, phone, dateOfBirth, gender, address, qualification, specialization[], experience, salary, emergencyContact, joiningDate?, status?, departmentId?, profileImage? }`
- `GET /api/v1/teachers` (`teachers:read`) — filters: `status`, `departmentId`, `search`
- `GET /api/v1/teachers/stats` (`employees:read`)
- `GET /api/v1/teachers/:id` (`teachers:read`)
- `PUT /api/v1/teachers/:id` (`teachers:write`)
- `DELETE /api/v1/teachers/:id` (`teachers:delete`)

### Employees (`/api/v1/employees`)
- `POST /api/v1/employees` (`employees:write`) — `{ firstName, lastName, email, phone, dateOfBirth, gender, address, position, department, salary, emergencyContact, joiningDate?, status?, profileImage? }`
- `GET /api/v1/employees` (`employees:read`) — filters: `status`, `department`, `search`
- `GET /api/v1/employees/stats` (`employees:read`)
- `GET /api/v1/employees/:id` (`employees:read`)
- `PUT /api/v1/employees/:id` (`employees:write`)
- `DELETE /api/v1/employees/:id` (`employees:delete`)

*(Shared nested objects: `address = { street, city, state, zipCode, country }`, `emergencyContact = { name, relationship, phone }`.)*

## 06 - Core Academics & Schedule (31)

### Departments (`/api/v1/departments`)
- `POST /` (`academics:write`) — `{ name, code, description?, headOfDepartment?, status? }`
- `GET /` (`academics:read`) — filters: `status`, `search`
- `GET /:id` (`academics:read`) · `PUT /:id` (`academics:write`) · `DELETE /:id` (`academics:write`)

### Courses (`/api/v1/courses`)
- `POST /` (`academics:write`) — `{ name, code, departmentId, credits, duration, description?, status? }`
- `GET /` (`academics:read`) — filters: `status`, `departmentId`, `search`
- `GET /:id` (`academics:read`) · `PUT /:id` (`academics:write`) · `DELETE /:id` (`academics:write`)

### ClassRooms (`/api/v1/classrooms`)
- `POST /` (`academics:write`) — `{ name, roomNumber, departmentId, courseId, capacity, academicYear, semester, currentEnrollment?, status? }`
- `GET /` (`academics:read`) — filters: `status`, `departmentId`, `courseId`, `academicYear`, `semester`, `search`
- `GET /teacher/:teacherId` (`academics:read`)
- `GET /:id` (`academics:read`)
- `GET /:id/students` (`students:read`)
- `PUT /:id` (`academics:write`) · `DELETE /:id` (`academics:write`)

### Attendance (`/api/v1/attendance`)
- `POST /` (`attendance:mark`) — `{ studentId, classRoomId, status: "present"|"absent"|"late"|"excused", date?, remarks? }`
- `POST /bulk` (`attendance:mark`) — `{ classRoomId, date, attendanceRecords: [{ studentId, status, remarks? }] }`
- `GET /` (`attendance:read`) — filters: `classRoomId`, `studentId`, `status`, `startDate`, `endDate`
- `GET /stats` (`attendance:read`) — filters: `classRoomId`, `studentId`, `startDate`, `endDate`
- `GET /classroom/:classRoomId` (`attendance:read`) — query: `date?`
- `PUT /:id` (`attendance:mark`; `attendance:edit` outside edit window) — `{ status?, remarks?, checkInTime?, checkOutTime? }`
- `DELETE /:id` (`attendance:edit`)

### Routines (`/api/v1/routines`)
- `POST /` (`academics:write`) — `{ classRoomId, teacherId, dayOfWeek: "monday"|...|"sunday", startTime, endTime, subject, roomNumber, status? }`
- `GET /` (`academics:read`) — filters: `classRoomId`, `teacherId`, `dayOfWeek`, `status`
- `GET /classroom/:classRoomId` (`academics:read`) · `GET /teacher/:teacherId` (`academics:read`)
- `GET /:id` (`academics:read`) · `PUT /:id` (`academics:write`) · `DELETE /:id` (`academics:write`)

## 07 - Exams & Marks (14)

- `POST /api/v1/exams` (`exams:write`) — `{ name, examType: "midterm"|"final"|"quiz"|"assignment"|"practical", courseId, classRoomId, date, startTime, endTime, totalMarks, passingMarks, examId?, instructions?, status? }`
- `GET /api/v1/exams` (`exams:read`) — filters: `courseId`, `classRoomId`, `examType`, `status`, `academicYearId`, `startDate`, `endDate`
- `GET /api/v1/exams/classroom/:classRoomId` (`exams:read`) — filters: `examType`, `status`, `startDate`, `endDate`
- `GET /api/v1/exams/:id` (`exams:read`) · `PUT /api/v1/exams/:id` (`exams:write`) · `DELETE /api/v1/exams/:id` (`exams:write`)
- `POST /api/v1/exams/:id/workflow` (`exams:read` + action permission) — `{ action: "submit"|"moderate"|"approve"|"publish"|"reopen", note? }`
- `POST /api/v1/exams/marks` (`marks:evaluate`) — `{ examId, studentId, marksObtained, grade?, remarks?, evaluatedBy?, evaluatedAt?, status? }`
- `GET /api/v1/exams/marks` (`marks:read`) — filters: `examId`, `studentId`, `status`
- `GET /api/v1/exams/marks/classroom/:classRoomId` (`marks:read`) — filters: `status`
- `GET /api/v1/exams/marks/student/:studentId` (`marks:read`)
- `GET /api/v1/exams/marks/:id` (`marks:read`) · `PUT /api/v1/exams/marks/:id` (`marks:evaluate`) · `DELETE /api/v1/exams/marks/:id` (`marks:edit_published`)

## 08 - Legacy Finance & Notices (22)

### Payments (`/api/v1/payments`)
- `POST /` (`payments:write`) — `{ studentId, courseId, amount, paymentType: "tuition"|"exam"|"library"|"transport"|"hostel"|"other", dueDate, academicYear, semester, paymentMethod?, transactionId?, paidDate?, paymentStatus?, remarks? }`
- `GET /` (`payments:read`, ABAC) — filters: `studentId`, `courseId`, `paymentStatus`, `paymentType`, `academicYear`, `semester`, `startDate`, `endDate`, `includeVoided`
- `GET /stats` (`payments:read`) — filters: `academicYear`, `semester`
- `GET /enrollments` (`payments:read`) — filters: `page`, `limit`, `paymentStatus`, `courseId`, `academicYear`, `semester`
- `GET /student/:studentId` (`payments:read`)
- `GET /:id` (`payments:read`) · `PUT /:id` (`payments:write`)
- `PATCH /:id/activate-student` (`payments:write`) — activates linked student (payment must be `paid`)
- `DELETE /:id` (`payments:write` + `fees:void`) — soft-voids; accepts `reason` in body or query

### Expenses (`/api/v1/expenses`) — router guarded by `expenses:read`
- `POST /` (`expenses:read` + `expenses:write`) — `{ category: "salary"|"fixed"|"other", subcategory, amount, description, paymentMethod: "cash"|"card"|"bank-transfer"|"cheque", date?, transactionId?, employeeId?, approvedBy?, status?, attachments?, remarks? }`
- `GET /` (`expenses:read`) — filters: `category`, `subcategory`, `status`, `employeeId`, `startDate`, `endDate`
- `GET /stats` (`expenses:read`) — filters: `startDate`, `endDate`
- `GET /:id` (`expenses:read`) · `PUT /:id` (`expenses:read` + `expenses:write`) · `DELETE /:id` (`expenses:read` + `expenses:approve`)

### Notices (`/api/v1/notices`)
- `POST /` (`notices:write`) — `{ title, content, category: "general"|"academic"|"exam"|"event"|"holiday"|"urgent", targetAudience[], createdByModel: "Teacher"|"Employee", publishDate?, expiryDate?, attachments?, status?, priority? }`
- `GET /` (`notices:read`) — filters: `category`, `status`, `priority`, `targetAudience`
- `GET /active` (`notices:read`) — query: `targetAudience?`
- `GET /teacher/:teacherId` (`notices:read`) — filters: `category`, `status`, `priority`, `targetAudience`
- `GET /:id` (`notices:read`) · `PUT /:id` (`notices:write`) · `DELETE /:id` (`notices:write`)
