import { z } from "zod";

export const createAttendanceSchema = z.object({
  body: z.object({
    studentId: z.string().min(1, "Student is required"),
    classRoomId: z.string().min(1, "ClassRoom is required"),
    date: z.string().or(z.date()).optional(),
    status: z.enum(["present", "absent", "late", "excused"]),
    remarks: z.string().optional(),
    markedBy: z.string().optional(), // ignored: the server records the authenticated user
  }),
});

export const bulkAttendanceSchema = z.object({
  body: z.object({
    classRoomId: z.string().min(1, "ClassRoom is required"),
    date: z.string().or(z.date()),
    markedBy: z.string().optional(), // ignored: the server records the authenticated user
    attendanceRecords: z.array(
      z.object({
        studentId: z.string().min(1, "Student is required"),
        status: z.enum(["present", "absent", "late", "excused"]),
        remarks: z.string().optional(),
      }),
    ),
  }),
});
