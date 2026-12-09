import { createHash, randomBytes } from "node:crypto";
import { UniqueConstraintError } from "sequelize";
import { conflict, ApiError } from "./errors.js";
import { DUMMY_CREDENTIALS, hashPassword, verifyPassword } from "./passwords.js";

export const hashToken = (rawToken) => createHash("sha256").update(rawToken).digest("hex");

export function toPublicUser(user) {
  return Object.freeze({ id: user.id, email: user.email, fullName: user.fullName, role: user.role });
}

const invalidCredentials = () => new ApiError(401, "invalid_credentials", "Email sau parolă incorectă");

export function createAuthService(db, { tokenTtlHours }) {
  const { User, Token } = db;

  async function issueToken(userId, now) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + tokenTtlHours * 60 * 60 * 1000);
    await db.serializeWrite(() => Token.create({ userId, tokenHash: hashToken(token), expiresAt }));
    return { token, tokenType: "Bearer", expiresAt: expiresAt.toISOString() };
  }

  return {
    async register({ email, fullName, password }, now) {
      const credentials = await hashPassword(password);
      try {
        const user = await db.serializeWrite(() => User.create({ email, fullName, role: "student", ...credentials }));
        return { user: toPublicUser(user), ...await issueToken(user.id, now) };
      } catch (error) {
        if (error instanceof UniqueConstraintError) throw conflict("email_taken", "Există deja un cont cu acest email");
        throw error;
      }
    },

    async login({ email, password }, now) {
      const user = await User.findOne({ where: { email }, raw: true });
      const valid = await verifyPassword(password, user ?? DUMMY_CREDENTIALS);
      if (!user || !valid) throw invalidCredentials();
      return { user: toPublicUser(user), ...await issueToken(user.id, now) };
    },

    async authenticate(rawToken, now) {
      const token = await Token.findOne({ where: { tokenHash: hashToken(rawToken) }, raw: true });
      if (!token || token.revokedAt) return null;
      if (new Date(token.expiresAt).getTime() <= now.getTime()) return null;
      const user = await User.findByPk(token.userId, { raw: true });
      if (!user) return null;
      return { principal: toPublicUser(user), tokenId: token.id };
    },

    revoke(tokenId, now) {
      return db.serializeWrite(() => Token.update({ revokedAt: now }, { where: { id: tokenId } }));
    },
  };
}
