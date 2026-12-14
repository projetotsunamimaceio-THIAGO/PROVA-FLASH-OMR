export type ObjectiveOption = 'A' | 'B' | 'C' | 'D' | 'E';
export const OBJECTIVE_OPTIONS: ObjectiveOption[] = ['A', 'B', 'C', 'D', 'E'];

export type QuestionType = 'objective' | 'open';

export interface School {
  id: string;
  name: string;
}

export interface Student {
  code: string; // e.g. '001'
  name: string;
}

export interface StudentClass {
  id: string;
  schoolId: string;
  name: string;
  students: Student[];
}

export interface Professor {
  id: string;
  name: string;
  schoolId: string;
  classIds: string[];
  password: string;
}

export interface Question {
  number: number;
  type: QuestionType;
  answer: string; // 'A'-'E' for objective, expected answer string for open
}

export interface Exam {
  id: string;
  schoolId: string;
  professorId: string;
  classId: string;
  title: string;
  subject: string;
  totalScore: number;
  questions: Question[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface OmrAnchors {
  tl: Point2D;
  tr: Point2D;
  br: Point2D;
  bl: Point2D;
}

export type QuestionReadFlag = 'marked' | 'blank' | 'double' | 'manual';
export type ExamCodeStatus = 'match' | 'mismatch' | 'undetected';

export interface BatchItem {
  id: string;
  fileName: string;
  rawDataUrl: string;
  annotatedUrl: string;
  studentCode: string;
  studentName: string;
  readCodeRaw: string;
  answers: Record<number, ObjectiveOption | number | null>;
  flags: Record<number, QuestionReadFlag>;
  anchors?: OmrAnchors;
  anchorConfidence?: number;
  examCodeStatus?: ExamCodeStatus;
  matchedOtherExamId?: string;
  matchedOtherExamTitle?: string;
}

export interface ExamResult {
  schoolId: string;
  professorId: string;
  classId: string;
  examId: string;
  examTitle: string;
  studentCode: string;
  studentName: string;
  hits: number;
  score: number;
  answers?: Record<number, ObjectiveOption | number | null>;
  updatedAt?: string;
}

export interface SessionState {
  role: 'professor' | null;
  schoolId: string;
  professorId: string;
  classId: string;
}

export interface PersistedState {
  schools: School[];
  classes: StudentClass[];
  professors: Professor[];
  session: SessionState;
  exam: Exam;
  savedExams: Exam[];
  results: ExamResult[];
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
}
