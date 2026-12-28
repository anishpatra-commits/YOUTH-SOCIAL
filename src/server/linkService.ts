import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseClientConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const configPath = path.resolve(__dirname, '../../firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
  } catch {
    return {};
  }
}

const fbConfig = loadFirebaseConfig();
const EPHEMERAL_FALLBACK_PEPPER = crypto.randomBytes(32).toString('hex');

function getOtpPepper(): string {
  return process.env.OTP_PEPPER?.trim() || process.env.GEMINI_API_KEY?.trim() || EPHEMERAL_FALLBACK_PEPPER;
}

function getFirestoreBaseUrl(): string {
  const projectId = fbConfig.projectId || 'ambient-zone-xf38q';
  const databaseId = fbConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

function getFirestoreDocResourceName(collectionName: string, docId: string): string {
  const projectId = fbConfig.projectId || 'ambient-zone-xf38q';
  const databaseId = fbConfig.firestoreDatabaseId || '(default)';
  return `projects/${projectId}/databases/${databaseId}/documents/${collectionName}/${docId}`;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeDocFields(doc: FirestoreDocument | null): Record<string, unknown> | null {
  if (!doc?.fields) return null;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc.fields)) {
    result[key] = decodeFirestoreValue(value);
  }
  return result;
}

function encodeFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function firestoreGetDoc(
  idToken: string,
  collectionName: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore read error (${collectionName}/${docId}): ${resp.status} ${errText}`);
  }
  return decodeDocFields((await resp.json()) as FirestoreDocument);
}

async function firestoreRunOwnerQuery(
  idToken: string,
  collectionId: string,
  ownerField: string,
  uid: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const url = `${getFirestoreBaseUrl()}:runQuery`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: ownerField },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: 100,
      },
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore query error (${collectionId}): ${resp.status} ${errText}`);
  }
  const rows = (await resp.json()) as Array<{ document?: FirestoreDocument }>;
  const results: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (!row.document?.fields || !row.document.name) continue;
    const id = row.document.name.split('/').pop() || '';
    const data = decodeDocFields(row.document);
    if (id && data) {
      results.push({ id, data });
    }
  }
  return results;
}

interface BatchWriteItem {
  collectionName: string;
  docId: string;
  fields: Record<string, FirestoreValue>;
  isCreate: boolean;
  serverTimeFields?: string[];
  updateMask?: string[];
}

async function firestoreBatchCommit(idToken: string, writes: BatchWriteItem[]): Promise<void> {
  const url = `${getFirestoreBaseUrl()}:commit`;
  const payloadWrites = writes.map((w) => {
    const writeObj: Record<string, unknown> = {
      update: {
        name: getFirestoreDocResourceName(w.collectionName, w.docId),
        fields: w.fields,
      },
      currentDocument: { exists: !w.isCreate },
    };
    if (w.updateMask && w.updateMask.length > 0) {
      writeObj.updateMask = { fieldPaths: w.updateMask };
    }
    if (w.serverTimeFields && w.serverTimeFields.length > 0) {
      writeObj.updateTransforms = w.serverTimeFields.map((fieldPath) => ({
        fieldPath,
        setToServerValue: 'REQUEST_TIME',
      }));
    }
    return writeObj;
  });

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: payloadWrites }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore commit error: ${resp.status} ${errText}`);
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Generates an OTP preimage and double-hashed SHA-256 verifier compatible with Firestore hashing.sha256().
 */
export function createOtpChallenge(
  requestId: string,
  otp: string,
  pepper: string = getOtpPepper()
): { preimage: string; otpVerifier: string } {
  const preimage = sha256Hex(`${pepper}:${requestId}:${otp}`);
  const otpVerifier = sha256Hex(preimage);
  return { preimage, otpVerifier };
}

/**
 * Constant-time SHA-256 verification against a stored OTP verifier hex string.
 */
export function verifyOtpChallenge(
  requestId: string,
  candidateCode: string,
  expectedVerifier: string,
  pepper: string = getOtpPepper()
): { valid: boolean; preimage: string; candidateVerifier: string } {
  const preimage = sha256Hex(`${pepper}:${requestId}:${candidateCode}`);
  const candidateVerifier = sha256Hex(preimage);
  const a = Buffer.from(candidateVerifier, 'utf8');
  const b = Buffer.from(expectedVerifier, 'utf8');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { valid, preimage, candidateVerifier };
}

async function sendOtpEmailIfConfigured(params: {
  toEmail: string;
  code: string;
  requesterName: string;
  requesterRole: 'parent' | 'school';
  requesterInstitution: string;
  studentName: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (!smtpUser || !smtpPass) {
    return { sent: false, reason: 'SMTP credentials not configured' };
  }

  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM?.trim() || `ProofCraft Verification <${smtpUser}>`;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      connectionTimeout: 4000,
      greetingTimeout: 4000,
      socketTimeout: 5000,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    const roleLabel =
      params.requesterRole === 'school'
        ? `${params.requesterInstitution || params.requesterName} (School / Educator)`
        : `${params.requesterName} (Parent / Guardian)`;

    await transporter.sendMail({
      from,
      to: params.toEmail,
      subject: `Your ProofCraft Verification Code: ${params.code}`,
      text: [
        `Hi ${params.studentName},`,
        '',
        `${roleLabel} requested to link with your ProofCraft student account.`,
        '',
        `Your 6-digit verification code is: ${params.code}`,
        '',
        'This code expires in 10 minutes. You can also open ProofCraft -> Link Requests bell to confirm or decline directly.',
        '',
        'If you did not expect this request, ignore this email or click Decline in ProofCraft.',
      ].join('\n'),
      html: `
        <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#070c1a;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
          <p style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;margin:0 0 8px;">ProofCraft Verification</p>
          <h2 style="margin:0 0 12px;color:#ffffff;font-size:20px;">Confirm your ${params.requesterRole === 'school' ? 'School Circle' : 'Parent Trust'} link</h2>
          <p style="font-size:14px;line-height:1.6;color:#cbd5e1;margin:0 0 18px;">
            Hi <strong>${params.studentName}</strong>,<br/>
            <strong>${roleLabel}</strong> requested to connect with your ProofCraft account.
          </p>
          <div style="background:#0f172a;border:1px solid #38bdf8;border-radius:12px;padding:18px;text-align:center;margin:0 0 18px;">
            <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:30px;font-weight:700;letter-spacing:0.25em;color:#ffffff;">${params.code}</span>
          </div>
          <p style="font-size:12px;color:#94a3b8;margin:0;">
            Expires in 10 minutes. You can also review and confirm or decline this request anytime from the <strong>Link Requests</strong> bell inside ProofCraft.
          </p>
        </div>
      `,
    });
    return { sent: true };
  } catch (err) {
    console.warn('SMTP send failed, falling back to in-app delivery:', err);
    return { sent: false, reason: 'SMTP delivery fallback' };
  }
}

export async function sendVerificationOtp(params: {
  idToken: string;
  callerUid: string;
  studentIdentifier: string;
}): Promise<{
  request_id: string;
  student_uid: string;
  student_id_name: string;
  student_name: string;
  requester_role: 'parent' | 'school';
  delivery_mode: 'email' | 'in_app_fallback';
  expires_at: string;
  dev_preview_code?: string;
}> {
  const callerDoc = await firestoreGetDoc(params.idToken, 'users', params.callerUid);
  if (!callerDoc || callerDoc.onboarding_complete !== true) {
    throw new Error('FORBIDDEN: Complete onboarding before linking a student.');
  }

  const callerRole = callerDoc.role;
  if (callerRole !== 'parent' && callerRole !== 'school') {
    throw new Error('FORBIDDEN: Only Parent / Guardian or School / Educator accounts can send verification requests.');
  }

  const rawInput = params.studentIdentifier.trim();
  if (!rawInput || rawInput.length < 3 || rawInput.length > 160) {
    throw new Error('BAD_REQUEST: Enter a valid student email address or @id_name.');
  }

  let studentUid = '';
  let studentIdName = '';
  let studentName = 'Student';
  let studentEmailForDoc = 'verified-handle-lookup';
  let emailToSend: string | null = null;

  const isEmailInput = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawInput);
  if (isEmailInput) {
    const normalizedEmail = rawInput.toLowerCase();
    const emailHash = sha256Hex(normalizedEmail);
    const dirDoc = await firestoreGetDoc(params.idToken, 'email_directory', emailHash);
    if (!dirDoc) {
      throw new Error(
        'NOT_FOUND: No ProofCraft student account was found for that email. Ask your student to sign in and complete onboarding first.'
      );
    }
    if (dirDoc.role !== 'student') {
      throw new Error('BAD_REQUEST: That email belongs to a Parent/School account, not a Student account.');
    }
    studentUid = String(dirDoc.owner_id || '');
    studentIdName = String(dirDoc.id_name || '');
    studentName = String(dirDoc.full_name || 'Student');
    studentEmailForDoc = normalizedEmail;
    emailToSend = normalizedEmail;
  } else {
    const cleanHandle = rawInput.replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(cleanHandle)) {
      throw new Error('BAD_REQUEST: Enter a student email or valid @handle (3–24 lowercase letters, numbers, or underscores).');
    }
    const handleDoc = await firestoreGetDoc(params.idToken, 'handles', cleanHandle);
    if (!handleDoc) {
      throw new Error(`NOT_FOUND: No ProofCraft account found with @${cleanHandle}.`);
    }
    if (handleDoc.role !== 'student') {
      throw new Error('BAD_REQUEST: That @id_name belongs to a Parent/School account, not a Student account.');
    }
    studentUid = String(handleDoc.owner_id || '');
    studentIdName = String(handleDoc.handle || cleanHandle);
    studentName = String(handleDoc.full_name || cleanHandle);
  }

  if (!studentUid) {
    throw new Error('NOT_FOUND: Student profile is incomplete.');
  }
  if (studentUid === params.callerUid) {
    throw new Error('BAD_REQUEST: You cannot link your own account as a student.');
  }

  const linkCollection = callerRole === 'parent' ? 'parent_links' : 'school_links';
  const ownerField = callerRole === 'parent' ? 'parent_id' : 'school_id';
  const existingLinks = await firestoreRunOwnerQuery(
    params.idToken,
    linkCollection,
    ownerField,
    params.callerUid
  ).catch(() => []);
  const existingLink = existingLinks.find((l) => l.id === `${params.callerUid}_${studentUid}`)?.data;
  if (existingLink?.relationship_status === 'verified') {
    throw new Error('CONFLICT: This student is already verified and linked to your account.');
  }

  const requestId = `lvr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const otp = String(crypto.randomInt(100000, 1000000));
  const { otpVerifier } = createOtpChallenge(requestId, otp);
  const expiresAtIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const requesterName = String(callerDoc.full_name || callerDoc.display_handle || 'Guardian');
  const requesterInstitution =
    callerRole === 'school' ? String(callerDoc.institution_name || requesterName) : '';

  const emailResult = emailToSend
    ? await sendOtpEmailIfConfigured({
        toEmail: emailToSend,
        code: otp,
        requesterName,
        requesterRole: callerRole,
        requesterInstitution,
        studentName,
      })
    : { sent: false };

  const deliveryMode: 'email' | 'in_app_fallback' = emailResult.sent ? 'email' : 'in_app_fallback';

  await firestoreBatchCommit(params.idToken, [
    {
      collectionName: 'link_verifications',
      docId: requestId,
      isCreate: true,
      serverTimeFields: ['created_at', 'updated_at'],
      fields: {
        request_id: encodeFirestoreValue(requestId),
        requester_uid: encodeFirestoreValue(params.callerUid),
        requester_role: encodeFirestoreValue(callerRole),
        requester_name: encodeFirestoreValue(requesterName.slice(0, 80)),
        requester_institution: encodeFirestoreValue(requesterInstitution.slice(0, 120)),
        student_uid: encodeFirestoreValue(studentUid),
        student_email: encodeFirestoreValue(studentEmailForDoc.slice(0, 160)),
        student_id_name: encodeFirestoreValue(studentIdName.slice(0, 24)),
        student_name: encodeFirestoreValue(studentName.slice(0, 80)),
        otp_verifier: encodeFirestoreValue(otpVerifier),
        submitted_preimage: encodeFirestoreValue(''),
        delivery_mode: encodeFirestoreValue(deliveryMode),
        attempts: encodeFirestoreValue(0),
        status: encodeFirestoreValue('pending'),
        expires_at: { timestampValue: expiresAtIso },
        verified_at: { nullValue: null },
      },
    },
  ]);

  return {
    request_id: requestId,
    student_uid: studentUid,
    student_id_name: studentIdName,
    student_name: studentName,
    requester_role: callerRole,
    delivery_mode: deliveryMode,
    expires_at: expiresAtIso,
    ...(process.env.NODE_ENV !== 'production' && deliveryMode === 'in_app_fallback'
      ? { dev_preview_code: otp }
      : {}),
  };
}

export async function verifyOtpAndCreateLink(params: {
  idToken: string;
  callerUid: string;
  requestId: string;
  code: string;
}): Promise<{
  status: 'verified';
  link_id: string;
  requester_role: 'parent' | 'school';
  student_uid: string;
  student_id_name: string;
  student_name: string;
}> {
  const cleanCode = params.code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('BAD_REQUEST: Enter the exact 6-digit verification code.');
  }

  const reqDoc = await firestoreGetDoc(params.idToken, 'link_verifications', params.requestId);
  if (!reqDoc) {
    throw new Error('NOT_FOUND: Verification request not found.');
  }
  if (reqDoc.requester_uid !== params.callerUid) {
    throw new Error('FORBIDDEN: Only the requester can verify this code.');
  }
  if (reqDoc.status !== 'pending') {
    throw new Error(`PRECONDITION_FAILED: Verification request is already ${String(reqDoc.status)}.`);
  }

  const expiresMs = typeof reqDoc.expires_at === 'string' ? Date.parse(reqDoc.expires_at) : 0;
  if (!expiresMs || Date.now() > expiresMs) {
    await firestoreBatchCommit(params.idToken, [
      {
        collectionName: 'link_verifications',
        docId: params.requestId,
        isCreate: false,
        updateMask: ['status', 'updated_at'],
        serverTimeFields: ['updated_at'],
        fields: {
          status: encodeFirestoreValue('expired'),
        },
      },
    ]).catch(() => undefined);
    throw new Error('PRECONDITION_FAILED: This 6-digit verification code has expired. Please send a new code.');
  }

  const attempts = Math.max(0, Math.round(Number(reqDoc.attempts) || 0));
  if (attempts >= 5) {
    throw new Error('PRECONDITION_FAILED: Too many invalid code attempts. Request a new code.');
  }

  const { valid: otpMatches, preimage: candidatePreimage } = verifyOtpChallenge(
    params.requestId,
    cleanCode,
    String(reqDoc.otp_verifier || '')
  );

  if (!otpMatches) {
    const nextAttempts = attempts + 1;
    const nextStatus = nextAttempts >= 5 ? 'expired' : 'pending';
    await firestoreBatchCommit(params.idToken, [
      {
        collectionName: 'link_verifications',
        docId: params.requestId,
        isCreate: false,
        updateMask: ['attempts', 'status', 'updated_at'],
        serverTimeFields: ['updated_at'],
        fields: {
          attempts: encodeFirestoreValue(nextAttempts),
          status: encodeFirestoreValue(nextStatus),
        },
      },
    ]);
    const remaining = Math.max(0, 5 - nextAttempts);
    throw new Error(
      remaining > 0
        ? `BAD_REQUEST: Incorrect 6-digit code (${remaining} attempt${remaining === 1 ? '' : 's'} remaining).`
        : 'PRECONDITION_FAILED: Too many incorrect attempts. Please send a fresh 6-digit code.'
    );
  }

  const requesterRole = reqDoc.requester_role === 'school' ? 'school' : 'parent';
  const studentUid = String(reqDoc.student_uid || '');
  const studentIdName = String(reqDoc.student_id_name || '');
  const studentName = String(reqDoc.student_name || 'Student');
  const requesterName = String(reqDoc.requester_name || '');
  const requesterInstitution = String(reqDoc.requester_institution || '');
  const linkId = `${params.callerUid}_${studentUid}`;

  const linkWrite: BatchWriteItem =
    requesterRole === 'parent'
      ? {
          collectionName: 'parent_links',
          docId: linkId,
          isCreate: true,
          serverTimeFields: ['verified_at', 'created_at'],
          fields: {
            parent_id: encodeFirestoreValue(params.callerUid),
            teen_id: encodeFirestoreValue(studentUid),
            parent_name: encodeFirestoreValue(requesterName.slice(0, 80)),
            student_id_name: encodeFirestoreValue(studentIdName.slice(0, 24)),
            student_name: encodeFirestoreValue(studentName.slice(0, 80)),
            relationship_status: encodeFirestoreValue('verified'),
            demo_mode: encodeFirestoreValue(false),
            verification_request_id: encodeFirestoreValue(params.requestId),
          },
        }
      : {
          collectionName: 'school_links',
          docId: linkId,
          isCreate: true,
          serverTimeFields: ['verified_at', 'created_at'],
          fields: {
            school_id: encodeFirestoreValue(params.callerUid),
            student_uid: encodeFirestoreValue(studentUid),
            school_name: encodeFirestoreValue(requesterName.slice(0, 80)),
            institution_name: encodeFirestoreValue((requesterInstitution || requesterName).slice(0, 120)),
            student_id_name: encodeFirestoreValue(studentIdName.slice(0, 24)),
            student_name: encodeFirestoreValue(studentName.slice(0, 80)),
            relationship_status: encodeFirestoreValue('verified'),
            verification_request_id: encodeFirestoreValue(params.requestId),
          },
        };

  await firestoreBatchCommit(params.idToken, [
    {
      collectionName: 'link_verifications',
      docId: params.requestId,
      isCreate: false,
      updateMask: ['status', 'submitted_preimage', 'verified_at', 'updated_at'],
      serverTimeFields: ['verified_at', 'updated_at'],
      fields: {
        status: encodeFirestoreValue('verified'),
        submitted_preimage: encodeFirestoreValue(candidatePreimage),
      },
    },
    linkWrite,
  ]);

  return {
    status: 'verified',
    link_id: linkId,
    requester_role: requesterRole,
    student_uid: studentUid,
    student_id_name: studentIdName,
    student_name: studentName,
  };
}

export async function respondToLinkRequest(params: {
  idToken: string;
  callerUid: string;
  requestId: string;
  decision: 'confirm' | 'reject';
}): Promise<{
  status: 'verified' | 'rejected';
  link_id?: string;
  requester_role: 'parent' | 'school';
}> {
  const reqDoc = await firestoreGetDoc(params.idToken, 'link_verifications', params.requestId);
  if (!reqDoc) {
    throw new Error('NOT_FOUND: Link request not found.');
  }
  if (reqDoc.student_uid !== params.callerUid) {
    throw new Error('FORBIDDEN: Only the invited student can confirm or decline this request.');
  }
  if (reqDoc.status !== 'pending') {
    throw new Error(`PRECONDITION_FAILED: Request is already ${String(reqDoc.status)}.`);
  }

  const requesterRole = reqDoc.requester_role === 'school' ? 'school' : 'parent';
  const requesterUid = String(reqDoc.requester_uid || '');
  const requesterName = String(reqDoc.requester_name || '');
  const requesterInstitution = String(reqDoc.requester_institution || '');
  const studentIdName = String(reqDoc.student_id_name || '');
  const studentName = String(reqDoc.student_name || 'Student');

  if (params.decision === 'reject') {
    await firestoreBatchCommit(params.idToken, [
      {
        collectionName: 'link_verifications',
        docId: params.requestId,
        isCreate: false,
        updateMask: ['status', 'updated_at'],
        serverTimeFields: ['updated_at'],
        fields: {
          status: encodeFirestoreValue('rejected'),
        },
      },
    ]);
    return { status: 'rejected', requester_role: requesterRole };
  }

  const expiresMs = typeof reqDoc.expires_at === 'string' ? Date.parse(reqDoc.expires_at) : 0;
  if (!expiresMs || Date.now() > expiresMs) {
    await firestoreBatchCommit(params.idToken, [
      {
        collectionName: 'link_verifications',
        docId: params.requestId,
        isCreate: false,
        updateMask: ['status', 'updated_at'],
        serverTimeFields: ['updated_at'],
        fields: {
          status: encodeFirestoreValue('expired'),
        },
      },
    ]).catch(() => undefined);
    throw new Error('PRECONDITION_FAILED: This link request expired. Ask your parent or school to send a fresh request.');
  }

  const linkId = `${requesterUid}_${params.callerUid}`;
  const linkWrite: BatchWriteItem =
    requesterRole === 'parent'
      ? {
          collectionName: 'parent_links',
          docId: linkId,
          isCreate: true,
          serverTimeFields: ['verified_at', 'created_at'],
          fields: {
            parent_id: encodeFirestoreValue(requesterUid),
            teen_id: encodeFirestoreValue(params.callerUid),
            parent_name: encodeFirestoreValue(requesterName.slice(0, 80)),
            student_id_name: encodeFirestoreValue(studentIdName.slice(0, 24)),
            student_name: encodeFirestoreValue(studentName.slice(0, 80)),
            relationship_status: encodeFirestoreValue('verified'),
            demo_mode: encodeFirestoreValue(false),
            verification_request_id: encodeFirestoreValue(params.requestId),
          },
        }
      : {
          collectionName: 'school_links',
          docId: linkId,
          isCreate: true,
          serverTimeFields: ['verified_at', 'created_at'],
          fields: {
            school_id: encodeFirestoreValue(requesterUid),
            student_uid: encodeFirestoreValue(params.callerUid),
            school_name: encodeFirestoreValue(requesterName.slice(0, 80)),
            institution_name: encodeFirestoreValue((requesterInstitution || requesterName).slice(0, 120)),
            student_id_name: encodeFirestoreValue(studentIdName.slice(0, 24)),
            student_name: encodeFirestoreValue(studentName.slice(0, 80)),
            relationship_status: encodeFirestoreValue('verified'),
            verification_request_id: encodeFirestoreValue(params.requestId),
          },
        };

  await firestoreBatchCommit(params.idToken, [
    {
      collectionName: 'link_verifications',
      docId: params.requestId,
      isCreate: false,
      updateMask: ['status', 'verified_at', 'updated_at'],
      serverTimeFields: ['verified_at', 'updated_at'],
      fields: {
        status: encodeFirestoreValue('verified'),
      },
    },
    linkWrite,
  ]);

  return {
    status: 'verified',
    link_id: linkId,
    requester_role: requesterRole,
  };
}
