/**
 * Security Rules Specification Verification Matrix for Prova Flash OMR.
 * Documents expected ALLOW / PERMISSION_DENIED assertions across all 6 collections.
 */

export interface SecurityAssertionCase {
  id: string;
  collection: 'users' | 'schools' | 'classes' | 'professors' | 'exams' | 'results';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'ALLOW' | 'PERMISSION_DENIED';
  description: string;
}

export const SECURITY_TEST_CASES: SecurityAssertionCase[] = [
  {
    id: 'DD-01',
    collection: 'schools',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Reject unauthenticated read on schools',
  },
  {
    id: 'DD-02',
    collection: 'schools',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Reject admin email spoof when email_verified is false',
  },
  {
    id: 'DD-03',
    collection: 'results',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Reject listing results without matching ownerId == auth.uid',
  },
  {
    id: 'DD-04',
    collection: 'schools',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject school creation with spoofed ownerId',
  },
  {
    id: 'DD-05',
    collection: 'schools',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reject shadow update injecting unlisted ghost field',
  },
  {
    id: 'DD-06',
    collection: 'classes',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject class referencing non-existent or foreign schoolId',
  },
  {
    id: 'DD-07',
    collection: 'results',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject result referencing non-existent or foreign examId',
  },
  {
    id: 'DD-08',
    collection: 'schools',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject malformed or oversized document ID',
  },
  {
    id: 'DD-09',
    collection: 'exams',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject client-spoofed createdAt timestamp',
  },
  {
    id: 'DD-10',
    collection: 'exams',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Reject update attempting to mutate immutable ownerId or createdAt',
  },
  {
    id: 'DD-11',
    collection: 'classes',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Reject class with oversized students array (> 100) or name (> 100)',
  },
  {
    id: 'DD-12',
    collection: 'users',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Reject cross-user PII read on /users/{otherUid}',
  },
];
