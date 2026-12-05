/**
 * Rules for choosing a new password. Length alone lets "password1" through, so these also turn away
 * the most common passwords and ones built from the person's own name, username or email. No
 * composition rules ("one capital, one symbol"): they push people to predictable patterns.
 */

/** bcrypt reads only the first 72 bytes, so anything longer would be silently cut. */
export const MAX_PASSWORD_BYTES = 72;

export const passwordBytes = (p: string) => new TextEncoder().encode(p).length;

// The most-used passwords, matched after lowercasing and dropping spaces and punctuation.
const COMMON = new Set(
  `password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword 12345678 123456789 1234567890 12345678910 123123123 111111111 000000000
  qwertyui qwerty123 qwertyuiop qwerty12 1q2w3e4r 1q2w3e4r5t 1qaz2wsx qazwsxedc zaq12wsx asdfghjk asdfghjkl zxcvbnm1 zxcvbnm123
  iloveyou iloveyou1 iloveyou2 letmein1 letmein123 welcome1 welcome123 welcome12 admin123 administrator adminadmin changeme changeme1
  abc12345 abcd1234 abcdefgh abcdefg1 monkey123 dragon123 football1 baseball1 superman1 trustno1 sunshine1 princess1 whatever1 starwars1
  student123 student1 school123 teacher123 flashcards flashcard1 studying1 cardio123 cardio1234 samplepassword mypassword mypassword1 mypassword123
  passwordpassword password0 password01 password11 passwort1 contrasena1 motdepasse`
    .split(/\s+/)
    .filter(Boolean),
);

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9@]/g, "");

export function isCommonPassword(p: string): boolean {
  const s = squash(p);
  if (COMMON.has(s)) return true;
  // One character repeated, or a plain run like 12345678 / abcdefgh.
  if (/^(.)\1+$/.test(s)) return true;
  if (s.length >= 8 && "0123456789".includes(s)) return true;
  if (s.length >= 8 && "abcdefghijklmnopqrstuvwxyz".includes(s)) return true;
  // A common password with a few digits on the end ("password2024!").
  const stem = s.replace(/[0-9]{1,4}$/, "");
  return stem.length >= 6 && COMMON.has(stem);
}

/** True when the password is built around the person's own details. */
export function containsPersonalInfo(p: string, info: { email?: string; username?: string; name?: string }): boolean {
  const s = squash(p);
  const bits = [info.username, info.email?.split("@")[0], ...(info.name ?? "").split(/\s+/)].map((b) => squash(b ?? "")).filter((b) => b.length >= 4);
  return bits.some((b) => s.includes(b));
}
