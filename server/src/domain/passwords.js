import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const KEY_LENGTH = 32;
const COST = { N: 2 ** 14, r: 8, p: 1 };

export async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const hash = await derive(password, salt, KEY_LENGTH, COST);
  return { passwordSalt: salt, passwordHash: hash.toString("hex") };
}

export async function verifyPassword(password, { passwordSalt, passwordHash }) {
  const actual = await derive(password, passwordSalt, KEY_LENGTH, COST);
  const expected = Buffer.from(passwordHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const DUMMY_CREDENTIALS = Object.freeze({
  passwordSalt: "0123456789abcdef0123456789abcdef",
  passwordHash: "0".repeat(KEY_LENGTH * 2),
});
