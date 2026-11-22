import crypto from "node:crypto";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export function hashSecret(secret) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(String(secret), salt, 64, SCRYPT_PARAMS)
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifySecret(secret, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(String(secret), salt, 64, SCRYPT_PARAMS);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

function getVaultKeyBuffer() {
  const raw =
    process.env.VAULT_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    "default-dev-only-key-do-not-use-in-prod-0000";
  return crypto.createHash("sha256").update(String(raw)).digest();
}

export function isVaultEncryptionConfigured() {
  const key = process.env.VAULT_ENCRYPTION_KEY;
  return Boolean(key && key.length >= 32 && !key.includes("<"));
}

export function encryptVaultValue(plaintext) {
  const key = getVaultKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext ?? ""), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptVaultValue(ciphertext) {
  if (!ciphertext || typeof ciphertext !== "string") return "";
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted vault payload");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = getVaultKeyBuffer();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
